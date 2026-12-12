import {lanePerks,SIGILS} from './assault-support.js';
import {changeCredits,spottedAtImpact} from './combat.js';
import {sightClear} from './sight.js';

const d2=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
const centre=c=>({x:c.x,y:c.y+(c.type==='siege'?1.55:1),z:c.z});

// Only the equipped item can trigger a sigil. Secondary arc damage, tools,
// other players and the major world bosses never trigger a second effect.
export function laneSigil(s,p,target,action){
  if(p?.kind!=='player'||action!==p.weapon||p.hp<=0||!p.connected||
     p.team===target.team||s.phase!=='live'||!lanePerks(s.options))return;
  if(action==='marksman'){
    if(target.kind==='creep'&&(target.vanguard||target.type==='siege')||
       target.kind==='neutral'&&['hard','ancient'].includes(target.type))return 'giant';
    return;
  }
  if(target.kind!=='creep')return;
  if(action==='carbine'&&!(p._mendAt>s.time))return 'mend';
  if(action==='scatter'&&!(p._arcAt>s.time))return 'arc';
  if(action==='smg'&&p.hp<p.maxHp)return 'siphon';
  if(action==='heavy')return 'bounty';
}

export function resolveSigil(s,p,target,effect){
  const finish=effect==='siphon'||effect==='bounty';
  if(finish&&target.hp>0)return;
  if(!spottedAtImpact(s,p,target))return;
  let amount=0;
  switch(effect){
    case 'giant':amount=SIGILS.giant;break;
    case 'bounty':amount=changeCredits(s,p,SIGILS.bounty,'Bounty sigil').delta;break;
    case 'siphon':
      amount=Math.min(p.maxHp-p.hp,SIGILS.siphon);
      p.hp+=amount;break;
    case 'mend':{
      let ally;
      for(const c of s.creeps){
        if(c.team!==p.team||c.hp<=0||c.hp>=c.maxHp||d2(p,c)>100||
           ally&&c.hp/c.maxHp>=ally.hp/ally.maxHp||!sightClear(s,centre(p),centre(c)))continue;
        ally=c;
      }
      if(!ally)return;
      amount=Math.min(ally.maxHp-ally.hp,SIGILS.mend);
      ally.hp+=amount;p._mendAt=s.time+.3;
      break;
    }
    case 'arc':{
      const others=s.creeps.filter(c=>c!==target&&c.hp>0&&c.team===target.team&&
        d2(target,c)<=25&&spottedAtImpact(s,p,c)&&sightClear(s,centre(target),centre(c)));
      others.sort((a,b)=>d2(target,a)-d2(target,b));
      if(!others.length)return;
      p._arcAt=s.time+1;
      for(const c of others.slice(0,2))if(s.damage(c,SIGILS.arc,p,'arc')>0)amount++;
      break;
    }
  }
  if(amount>0&&!p.bot)p._lanePerk={effect,amount,at:s.time,life:p.deaths,weapon:p.weapon};
}

// Brief, owner-only confirmation replaces the current item label. A swap,
// death, flash or seat hand-off cannot disclose a past effect.
export function lanePerkView(s,p){
  const cue=p._lanePerk;
  if(!cue||p.bot||!p.connected||p.hp<=0||cue.life!==p.deaths||s.phase!=='live'||
    cue.weapon!==p.weapon||p.flashUntil>s.time||s.time<cue.at||s.time-cue.at>=1.15)return;
  return {lanePerk:{effect:cue.effect,amount:cue.amount}};
}
