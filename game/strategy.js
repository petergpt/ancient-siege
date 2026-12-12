// Postmatch analysis runs exclusively on authoritative events from the pinned match build.
import {LANES} from './map.js';

function nearestLane(x,z) {
  if(!Number.isFinite(x)||!Number.isFinite(z))return null;
  let best=14*14,lane=null;
  for(const [name,path] of Object.entries(LANES))for(let i=1;i<path.length;i++) {
    const a=path[i-1],b=path[i],dx=b.x-a.x,dz=b.z-a.z;
    const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
    const d=(x-a.x-t*dx)**2+(z-a.z-t*dz)**2;
    if(d<best){best=d;lane=name;}
  }
  return lane;
}
export function retainStrategyEvent(e) {
  return ['elimination','structure_destroyed','shield','boss-defeated'].includes(e.type) ||
    e.type==='hit' && (e.target==='roshan'||e.target==='tormentor');
}

export function analyzeStrategy(events,players) {
  const seats=new Map(players.map(p=>[p.id,p])),picks=new Map(),shields=new Map();
  const raids=[],active=new Map(),territory=[],summaries=[];
  for(const e of events) {
    if(e.type==='elimination') {
      const lane=nearestLane(e.x,e.z),killer=seats.get(e.actor),victim=seats.get(e.target);
      if(lane && killer && victim && killer.team!==victim.team)picks.set(killer.team+lane,{lane,killer:killer.id,victim:victim.id,t:e.t});
    }else if(e.type==='shield') {
      if(e.open)shields.set(e.entity,e.t);else shields.delete(e.entity);
    }else if(e.type==='structure_destroyed') {
      const pick=picks.get(e.team+e.lane),window=shields.get(e.entity);
      territory.push(e);
      if(window!==undefined && pick && e.t-pick.t<=30 && e.t>=pick.t) {
        summaries.push({type:'strategy_pick',t:e.t,team:e.team,actor:pick.killer,target:pick.victim,lane:e.lane,
          entity:e.entity,building:e.building,tier:e.tier,pickAt:pick.t,shieldAt:window,gap:e.t-pick.t,windowSeconds:e.t-window});
        picks.delete(e.team+e.lane);
      }
      shields.delete(e.entity);
    }else if(e.type==='hit' && (e.target==='roshan'||e.target==='tormentor')){
      const player=seats.get(e.actor);
      if(!player)continue;
      const key=player.team+e.target;
      let raid=active.get(key);
      if(!raid || e.t-raid.end>6){
        raid={boss:e.target,team:player.team,start:e.t,end:e.t,participants:new Set(),damage:0,killed:false};
        raids.push(raid);active.set(key,raid);
      }
      raid.participants.add(e.actor);raid.damage+=e.amount||0;raid.end=e.t;
    }else if(e.type==='boss-defeated'){
      const killer=seats.get(e.killer),raid=killer && active.get(killer.team+e.boss);
      if(raid && e.t-raid.end<=6)raid.killed=true;
    }
  }
  for(const raid of raids){
    // Six seconds without a confirmed hit closes an attempt. A single scouting shot carries less evidence.
    if(raid.end-raid.start<3 || raid.damage<300)continue;
    const participants=[...raid.participants];
    const gains=territory.filter(e=>e.team!==raid.team && e.t>=raid.start && e.t<=raid.end);
    for(const gain of gains)summaries.push({type:'strategy_trade',t:gain.t,team:raid.team,boss:raid.boss,damage:raid.damage,
      participants,raidStart:raid.start,raidEnd:raid.end,entity:gain.entity,tier:gain.tier,building:gain.building,lane:gain.lane,defeated:raid.killed});
    summaries.push({type:'strategy_raid',t:raid.end,team:raid.team,boss:raid.boss,damage:raid.damage,participants,
      raidStart:raid.start,raidEnd:raid.end,defeated:raid.killed});
  }
  return summaries.sort((a,b)=>a.t-b.t);
}

export function strategyText(e,names={}) {
  const stronghold=team=>team===0?'Radiant':'Dire';
  const objective=e.building==='tower'?(e.tier===4?'inner tower':'tier '+e.tier+' tower'):(e.building||'structure');
  const actor=id=>names[id]||id;
  const boss=e.boss==='roshan'?'Roshan':'the Tormentor';
  if(e.type==='strategy_pick')return actor(e.actor)+' eliminated '+actor(e.target)+' on '+e.lane+'. '+
    stronghold(e.team)+' took the '+objective+' '+e.gap.toFixed(1)+' s later. Its escort window had been open for '+e.windowSeconds.toFixed(1)+' s.';
  const participants=new Intl.ListFormat('en',{style:'long',type:'conjunction'}).format(e.participants.map(actor));
  if(e.type==='strategy_trade')return stronghold(1-e.team)+' took the '+e.lane+' '+objective+' while '+participants+' engaged '+boss+'.';
  return participants+' dealt '+e.damage+' confirmed damage to '+boss+' across '+(e.raidEnd-e.raidStart).toFixed(1)+' s.'+
    (e.defeated?' Their team secured the kill.':'');
}
