// Capture task selections at warnings from the same opaque WeakMap records the bot uses.
// All structure and socket references belong to the defending terrain named by the event.
const d=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const round=v=>Math.round(v*1000)/1000;
export function labelTask(p,m,g) {
  if(p.hp<=0)return 'dead';
  switch(m.activity){
    case 'defend':return m.watch?.team!==p.team?'unclassified defend':
      m.watch.tier===4?'defend own inner':'defend own lane';
    case 'defuse':return m.goal?.type==='socket'&&m.goal.team===p.team?'defuse own socket':'unclassified defuse';
    case 'guard':{
      if(!m.goal)return 'unclassified guard';
      const home=g.sockets.find(b=>b.team===p.team),away=g.sockets.find(b=>b.team!==p.team);
      const nearHome=d(m.goal,home)<=7.001,nearAway=d(m.goal,away)<=7.001;
      if(nearHome===nearAway)return 'unclassified guard';
      return nearHome?'guard own socket':'guard enemy socket';
    }
    case 'plant':return m.goal?.type==='socket'&&m.goal.team!==p.team?'plant enemy socket':'unclassified plant';
    default:return m.activity??'unclassified task';
  }
}
function selection(g,p,m){
  const b=g.sockets[p.team],v=m.goal&&d(p,m.goal)>.25?d(p,b)-d(m.goal,b):null;
  return {at:g.time,task:labelTask(p,m,g),activity:p.hp>0?m.activity??null:null,health:p.hp,x:p.x,z:p.z,
    homeDistance:d(p,b),goal:m.goal?{id:m.goal.id??null,x:round(m.goal.x),z:round(m.goal.z),team:m.goal.team??null}:null,
    goalHomeGain:v!==null?round(v):null,watch:m.watch?.id??null,target:m.target?.id??null,
    targetKind:m.target?.kind??null,fire:!!p.input.fire,returnAt:p.hp>0?null:p.reforming?p.reviveAt:p.respawnAt};
}
const group=t=>({team:t,firstBreach:null,firstInnerOpen:null,innersDown:0,bothDown:null,firstArm:null,timeline:[],_state:new Map()});
export function observeDefenderDecisions(g,core,brains){
  const groups=[group(0),group(1)],warnings=[],pending=new Set(),racks=new Map(),emit=g.emit.bind(g);
  function warn(e,defender,stage,extra){
    const frame=core.snapshotFrame(g),players={};
    for(const p of g.players.filter(p=>p.team===defender)){
      const m=brains.get(p.id),s=core.snapshot(g,p.id,frame);
      players[p.id]={current:selection(g,p,m),firstChoice:null,atOne:null,atFour:null,
        projected:s.events.some(v=>v.id===e.id),_decision:m.decisionAt};
    }
    const r={id:e.id,tick:e.tick,time:g.time,event:e.type,defender,stage,...extra,players,
      enemySocketArmed:g.sockets[1-defender].armedAt!==null,homeSocketArmed:g.sockets[defender].armedAt!==null,
      participatingShieldIds:g.structures.filter(s=>s.team===defender&&s.shieldOpen&&s.hp>0).map(s=>s.id),
      fallen:g.structures.filter(s=>s.hp<=0).map(s=>s.id)};
    warnings.push(r);pending.add(r);return r;
  }
  g.emit=(type,data={})=>{
    const e=emit(type,data);
    if(type==='structure_destroyed'){
      const defender=data.defender,side=groups[defender];
      if(data.building==='barracks'){
        const key=defender+'/'+data.lane,n=(racks.get(key)??0)+1;racks.set(key,n);
        if(n===2){
          const first=side.firstBreach===null;
          if(first)side.firstBreach=g.time;
          warn(e,defender,first?'first lane breached':'additional lane breached',{entity:data.entity,lane:data.lane});
        }
      }else if(data.tier===4){
        side.innersDown++;
        if(side.innersDown===2)side.bothDown=g.time;
        warn(e,defender,side.innersDown===2?'both own inners lost':'first own inner lost',{entity:data.entity,lane:'base'});
      }
    }else if(type==='shield'&&data.open){
      const b=g.structures.find(o=>o.id===data.entity);
      if(b?.tier===4&&groups[b.team].firstInnerOpen===null){
        groups[b.team].firstInnerOpen=g.time;
        warn(e,b.team,'first own inner shield opened',{entity:b.id,lane:'base'});
      }
    }else if(type==='plant_start'||type==='planted'){
      const defender=g.sockets.find(s=>s.id===data.socket).team,s=groups[defender];
      if(type==='planted')s.firstArm??=g.time;
      warn(e,defender,type==='planted'?'enemy device armed':'enemy plant started',{entity:data.socket,actor:data.player});
    }
    return e;
  };
  function sample(){
    for(const r of pending){
      const age=g.time-r.time;
      for(const p of g.players.filter(p=>p.team===r.defender)){
        const row=r.players[p.id],m=brains.get(p.id);
        if(!row.firstChoice&&p.hp>0&&m.decisionAt>g.time&&m.decisionAt!==row._decision)row.firstChoice=selection(g,p,m);
        if(row.atOne===null&&age>=1)row.atOne=selection(g,p,m);
        if(row.atFour===null&&age>=4)row.atFour=selection(g,p,m);
      }
      if(age>=4||g.result)pending.delete(r);
    }
    for(const s of groups){
      if(s.firstBreach===null||s.firstArm!==null)continue;
      for(const p of g.players.filter(p=>p.team===s.team)){
        const m=brains.get(p.id),task=labelTask(p,m,g),watch=task.startsWith('defend own')?m.watch?.id??null:null;
        const key=task+'|'+watch;
        if(s._state.get(p.id)===key)continue;
        s._state.set(p.id,key);s.timeline.push({player:p.id,watch,...selection(g,p,m)});
      }
    }
  }
  function finish(){
    for(const w of warnings)for(const p of Object.values(w.players))delete p._decision;
    for(const s of groups)delete s._state;
    return {warnings,groups};
  }
  return {sample,finish};
}
