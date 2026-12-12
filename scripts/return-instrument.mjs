// The frozen bots create their ten WeakMap records on the first simulation step.
// Capture references during exactly that step, forwarding every insertion unchanged.
export function observeFirstBotStep(g,stepGame) {
  const memories=new Map(),original=WeakMap.prototype.set,players=new Set(g.players);
  WeakMap.prototype.set=function(key,value){
    const result=original.call(this,key,value);
    if(players.has(key)&&value&&'decisionAt' in value&&'targetSince' in value&&'seat' in value)
      memories.set(key.id,value);
    return result;
  };
  try{stepGame(g);}finally{WeakMap.prototype.set=original;}
  if(memories.size!==10)throw Error('Could not observe all ten initialized bot memories');
  return memories;
}
const round=n=>Math.round(n*1000)/1000;
const pt=p=>[round(p.x),round(p.z)];
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const inc=(obj,k,dt)=>{obj[k]=(obj[k]??0)+dt;};
function pose(g,p,b,m) {
  const due=p.hp>0?null:p.reforming?p.reviveAt:p.respawnAt;
  return {x:p.x,z:p.z,distance:dist(p,b),alive:p.hp>0,hp:p.hp,activity:m.activity??null,
    goal:m.goal?pt(m.goal):null,target:m.target?.id??null,returnAt:due>0?due:null};
}
function state(g,p,b,m) {
  const current=pose(g,p,b,m);
  return {at:g.time,start:current,end:null,firstHomeTask:null,firstHomewardMotion:null,firstWithin16:null,
    firstWithinReach:null,minDistance:current.alive?current.distance:null,
    walked:0,teleportDistance:0,geometryLimitedSeconds:0,geometryLostMeters:0,blockedWalkSeconds:0,blockedNearAllySeconds:0,nearAllySeconds:0,nearFallenInnerSeconds:0,
    enemyFountainBoundarySeconds:0,deadSeconds:0,fireInputSeconds:0,targetPlayerSeconds:0,
    moveInputSeconds:0,activitySeconds:{},route:[],life:[],arrivals:[],activityChanges:[],
    _previous:{x:p.x,z:p.z,alive:p.hp>0},_wasNear:false,_turnSince:null,_turnGain:0,_lastTick:null};
}
function update(g,p,b,m,s,map,force=false) {
  if(s._lastTick===g.tick)return;
  const dt=s._lastTick===null?0:1/64;s._lastTick=g.tick;
  const d=dist(p,b),alive=p.hp>0,old=s._previous,step=dist(p,old),travel=step>.35,now=g.time;
  const task=m.activity??'none',target=m.target;
  if(alive){
    if(!s.activityChanges.length||s.activityChanges.at(-1)[1]!==task)s.activityChanges.push([now,task]);
    inc(s.activitySeconds,task,dt);
    if((task==='defuse'||task==='guard'&&m.goal&&dist(m.goal,b)<12)&&s.firstHomeTask===null)s.firstHomeTask=now;
    s.minDistance=s.minDistance===null?d:Math.min(s.minDistance,d);
    if(d<=16&&s.firstWithin16===null)s.firstWithin16=now;
    const near=d<=1.5;
    if(near&&!s._wasNear){s.arrivals.push(now);s.firstWithinReach??=now;}
    s._wasNear=near;
    if(old.alive&&!travel)s.walked+=step;
    if(travel)s.teleportDistance+=step;
    const mx=p.input.mx??0,mz=p.input.mz??0;
    const ix=mx*Math.cos(p.yaw)+mz*Math.sin(p.yaw),iz=mx*Math.sin(p.yaw)-mz*Math.cos(p.yaw);
    const movement=Math.hypot(ix,iz);
    const toward=movement>0&&d>.001?((b.x-p.x)*ix+(b.z-p.z)*iz)/(d*movement):0;
    if(toward>=.55&&old.alive&&!travel){
      s._turnSince??=now;s._turnGain+=dist(b,old)-d;
      if(now-s._turnSince>=.25&&s._turnGain>=.30)s.firstHomewardMotion??=s._turnSince;
    }else{s._turnSince=null;s._turnGain=0;}
    if(p.input.fire)s.fireInputSeconds+=dt;
    if(target?.kind==='player')s.targetPlayerSeconds+=dt;
    if(movement>.15)s.moveInputSeconds+=dt;
    const ally=g.players.some(q=>q!==p&&q.team===p.team&&q.hp>0&&dist(p,q)<1);
    if(ally)s.nearAllySeconds+=dt;
    if(g.structures.some(o=>o.team===b.team&&o.tier===4&&o.hp===0&&dist(p,o)<4))s.nearFallenInnerSeconds+=dt;
    if(dt&&old.alive&&!travel&&movement>.35&&p.speed>1&&(p.rearmUntil??-Infinity)<=now){
      const desired=p.speed*dt;
      if(desired-step>.003){
        const ux=old.x+p.vx*dt,uz=old.z+p.vz*dt;
        if(!map.canStand(ux,old.z,.34,g.structures)||!map.canStand(p.x,uz,.34,g.structures)){
          s.geometryLimitedSeconds+=dt;s.geometryLostMeters+=Math.max(0,desired-step);
        }
      }
    }
    if(dt&&old.alive&&!travel&&movement>.35&&p.speed>1&&step<.08*dt&&(p.rearmUntil??-Infinity)<=now){
      s.blockedWalkSeconds+=dt;
      if(ally)s.blockedNearAllySeconds+=dt;
    }
    if(map.FOUNTAINS&&dist(p,map.FOUNTAINS[1-p.team])<7.2)s.enemyFountainBoundarySeconds+=dt;
  }else{
    s.deadSeconds+=dt;s._wasNear=false;s._turnSince=null;s._turnGain=0;
  }
  if(force||g.tick%64===0||travel||old.alive!==alive){
    s.route.push([now,...pt(p),alive?1:0,task,target?.kind??null]);
  }
  s._previous={x:p.x,z:p.z,alive};
  s.end=pose(g,p,b,m);
}
function finishStage(s,now) {
  s.stop=now;
  for(const k of Object.keys(s))if(k.startsWith('_'))delete s[k];
}
export function observeCalls(g,map,memories,core) {
  const episodes=[],active=new Map(),emit=g.emit.bind(g);
  const mask=()=>g.structures.filter(s=>s.hp<=0).map(s=>s.id);
  const seats=b=>g.players.filter(p=>p.team===b.team);
  function start(e,b){
    const r={socket:b.id,team:e.team,defender:b.team,actor:e.player,start:e.t,armed:null,
      startMask:mask(),events:[],players:Object.fromEntries(seats(b).map(p=>[p.id,{}]))};
    active.set(b.id,{r,b,phase:'beforeArm'});episodes.push(r);
    return active.get(b.id);
  }
  function enter(a,phase,event){
    const {r,b}=a;a.phase=phase;
    const frame=core.snapshotFrame(g);
    for(const p of seats(b)){
      const s=state(g,p,b,memories.get(p.id));
      const snap=core.snapshot(g,p.id,frame);
      s.cueProjected=snap.events.some(e=>e.id===event.id);
      s.snapshotObserver=snap.observerId;
      r.players[p.id][phase]=s;update(g,p,b,memories.get(p.id),s,map,true);
    }
  }
  function closePhase(a){
    for(const p of seats(a.b)){
      const s=a.r.players[p.id][a.phase];
      update(g,p,a.b,memories.get(p.id),s,map,true);
      finishStage(s,g.time);
    }
  }
  g.emit=(type,data={})=>{
    const event=emit(type,data);
    if(type==='plant_start'){
      const b=g.sockets.find(b=>b.id===data.socket);
      if(active.has(b.id))throw Error('Unexpected overlapping plant on one socket');
      enter(start(event,b),'beforeArm',event);
    }
    const a=active.get(data.socket);
    if(a){
      a.r.events.push({type,time:g.time,player:data.player??null,action:data.action??null,team:data.team??null});
      if(type==='planted'){
        closePhase(a);a.r.armed=g.time;a.r.fuseEnd=data.fuseEnd;a.r.armMask=mask();
        enter(a,'armed',event);
      }else if(type==='detonation'||type==='defused'||type==='channel_cancel'&&data.action==='plant'){
        closePhase(a);a.r.stop=g.time;a.r.outcome=type;active.delete(data.socket);
      }
    }
    if(['elimination','respawn','aegis_revived','travel_arrived','recall_complete'].includes(type)){
      const p=g.players.find(p=>p.id===(data.target??data.actor));
      for(const a of active.values())if(p?.team===a.b.team){
        const s=a.r.players[p.id][a.phase];
        s.life.push({time:g.time,type,position:pt(p),distance:dist(p,a.b),source:data.source??null});
      }
    }
    if(type==='result')for(const a of active.values()){
      closePhase(a);a.r.stop=g.time;a.r.outcome='match ended';active.delete(a.b.id);
    }
    return event;
  };
  return {episodes,sample(){
    for(const a of active.values())for(const p of seats(a.b)){
      update(g,p,a.b,memories.get(p.id),a.r.players[p.id][a.phase],map);
    }
  }};
}
