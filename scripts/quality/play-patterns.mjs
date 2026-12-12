// node scripts/quality/play-patterns.mjs [seed ...]
// Observe only successful damage in a private simulation. No RNG, bot memory,
// input or game event mutations. The CLI writes a single JSON document.
import {pathToFileURL} from 'node:url';
import * as localGame from '../../game/core.js';
import {BUILD} from '../../server/build.js';

const radius=18,pairSeconds=6,defenseSeconds=8;
const nearby=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)<=radius;
const count=(rows,test)=>rows.filter(test).length;
export const definitions={
  waves:'One lane and horn number, counted once if any live bot damages an enemy creep from it. A participant is one bot per such wave. Lanes refer to targets, not bot locations.',
  proximity:`A participant has company if a living teammate is within ${radius} m of them on any of their hits. Alone means none on any hit.`,
  pairs:`Paired participants damaged that wave alongside another teammate. Contested waves have hits by opposing bots. Both require hits within ${pairSeconds} s and creep impact positions within ${radius} m. Pairing and company are independent.`,
  pvp:`A participant dealt or took player damage within ${pairSeconds} s before or after their creep hit, with the damaged player within ${radius} m of that creep at the respective impacts. The opponent need not touch a creep.`,
  towers:`An operator or creep damaging a tower starts a non-overlapping ${defenseSeconds} s window [start, end). Response is a living defender damaging an enemy player or creep within ${radius} m of the tower after pressure starts. A tower falling or match ending early without response is reported separately.`,
  returns:'Seconds from a death to the next positive damage by that living bot to an enemy player, lane creep, building or Ancient. Another death first closes that life without a hit. Pending deaths at match end are censored. Nearest-rank percentiles use completed returns only and include respawn time.',
};
export const limitations=[
  'Regular-difficulty 5v5 bots only. Damage and proximity cannot establish intent, communication, enjoyment or player experience.',
  'Unhit waves, healing, scouting, neutral combat and preemptive defenses are outside these measures. One hit can respond to overlapping threats at different towers.',
  'Positions are horizontal, without a visibility test. Shortened observations can miss later contributions. Completed return times may understate delays.',
];

// Keep the reduction separate from the simulation so edge cases can be replayed
// with exact event times. References to moving entities never enter hit history.
export function patterns(players){
  const waves=new Map(),participants=[],windows=[],latest=new Map(),pending=new Map(),delays=[];
  const seats=new Map(players.map(p=>[p.id,{id:p.id,team:p.team,top:0,mid:0,bottom:0}]));
  let deaths=0,diedAgain=0;
  const recent=new Map();
  function link(id,time,point,member=null){
    const history=(recent.get(id)??[]).filter(h=>time-h.time<=pairSeconds);
    for(const h of history){
      if(Boolean(h.member)!==Boolean(member) && nearby(h,point))(member??h.member).pvp=true;
    }
    history.push({time,x:point.x,z:point.z,member});
    recent.set(id,history);
  }
  function hit(time,source,target,amount){
    if(!(amount>0))return;
    if(target.kind==='player' && target.hp<=0){
      deaths++;
      if(pending.has(target.id))diedAgain++;
      pending.set(target.id,time);
    }
    if(!source || source.team===target.team)return;
    if(target.kind==='structure' && target.type==='tower'){
      let w=latest.get(target.id);
      if(!w || time>=w.until){
        w={x:target.x,z:target.z,team:target.team,until:time+defenseSeconds,answered:false,fell:false};
        latest.set(target.id,w);
        windows.push(w);
      }
      if(target.hp<=0)w.fell=true;
    }
    if(source.kind!=='player'||source.hp<=0||!['creep','player','structure'].includes(target.kind))return;
    if(pending.has(source.id)){
      delays.push(time-pending.get(source.id));
      pending.delete(source.id);
    }
    if(target.kind==='structure')return;
    for(const w of latest.values()){
      if(!w.fell && !w.answered && w.team===source.team && time<w.until && nearby(w,target))w.answered=true;
    }
    if(target.kind==='player'){
      link(source.id,time,target);
      link(target.id,time,target);
      return;
    }
    const key=target.lane+':'+target.wave;
    if(!waves.has(key))waves.set(key,{members:new Map(),recent:[],contested:false});
    const wave=waves.get(key);
    if(!wave.members.has(source.id)){
      const member={id:source.id,team:source.team,company:false,paired:false};
      wave.members.set(source.id,member);
      participants.push(member);
      seats.get(source.id)[target.lane]++;
    }
    const member=wave.members.get(source.id);
    link(source.id,time,target,member);
    member.company ||= players.some(p=>p.id!==source.id && p.team===source.team && p.hp>0 && nearby(p,source));
    wave.recent=wave.recent.filter(h=>time-h.time<=pairSeconds);
    for(const h of wave.recent){
      if(h.member===member || !nearby(h,target))continue;
      if(h.member.team===source.team)h.member.paired=member.paired=true;
      else wave.contested=true;
    }
    wave.recent.push({time,x:target.x,z:target.z,member});
  }
  function summary(end){
    const sorted=delays.slice().sort((a,b)=>a-b);
    const percentile=q=>sorted.length?sorted[Math.ceil(q*sorted.length)-1]:null;
    const company=count(participants,p=>p.company);
    const bySeat=[...seats.values()];
    return {
      waves:{contacted:waves.size,contested:count([...waves.values()],w=>w.contested),participants:participants.length,
        company,alone:participants.length-company,paired:count(participants,p=>p.paired),pvp:count(participants,p=>p.pvp)},
      lanes:{seats:bySeat.length,multiple:count(bySeat,p=>[p.top,p.mid,p.bottom].filter(Boolean).length>=2),bySeat},
      towers:{windows:windows.length,answered:count(windows,w=>w.answered),
        unansweredFull:count(windows,w=>!w.answered&&!w.fell&&end>=w.until),
        fellBeforeResponse:count(windows,w=>!w.answered&&w.fell),
        censoredAtEnd:count(windows,w=>!w.answered&&!w.fell&&end<w.until)},
      returns:{deaths,completed:delays.length,diedAgain,censoredAtEnd:pending.size,
        medianSeconds:percentile(.5),p90Seconds:percentile(.9),maxSeconds:sorted.at(-1)??null},
    };
  }
  return {hit,summary};
}

export function playPatterns(seed,until=2400,{createGame,stepGame}=localGame){
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error('Expected an unsigned 32-bit seed');
  const g=createGame({mode:'practice',variant:'ancient-assault',difficulty:'regular',seed});
  const meter=patterns(g.players),damage=g.damage,ancient=g.hitAncient;
  g.damage=function(target,amount,source,...args){
    const dealt=damage.call(this,target,amount,source,...args);
    meter.hit(g.time,source,target,dealt);
    return dealt;
  };
  // The exposed Ancient uses a separate damage path from towers and barracks.
  g.hitAncient=function(collider,source,amount){
    const result=ancient.call(this,collider,source,amount);
    if(result)meter.hit(g.time,source,g.sockets[1-source.team]._ancientHull,result.amount);
    return result;
  };
  while(!g.result && g.time<until)stepGame(g);
  return {seed,seconds:g.time,result:g.result,...meter.summary(g.time)};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2);
  const seeds=args.length?args.map(s=>/^\d+$/.test(s)?Number(s):NaN):[70142];
  const matches=seeds.map(seed=>playPatterns(seed));
  console.log(JSON.stringify({build:BUILD,variant:'ancient-assault',definitions,limitations,matches},null,2));
}
