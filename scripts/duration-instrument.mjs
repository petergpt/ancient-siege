// Observation only. All game methods execute once with the original arguments and return value.
const sum = (map,key,n)=>{map[key]=(map[key]??0)+n;};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const actor=(g,id)=>g.players.find(p=>p.id===id);
const unique=items=>[...new Set(items)].sort();

function escorts(g,b,range) {
  const ingress=b.type==='socket'||b.tier===4;
  return unique(g.creeps.filter(c=>{
    if(c.hp<=0||c.team===b.team||distance(c,b)>range)return false;
    const lane=g.siegeLanes[b.team][c.lane];
    if(ingress)return lane.racks.every(r=>r.hp<=0);
    if(c.lane!==b.lane)return false;
    if(b.type==='barracks')return lane.towers[2].hp<=0;
    return b.tier===1||lane.towers[b.tier-2].hp<=0;
  }).map(c=>c.lane+'/'+c.wave));
}

export function defendersAt(g,b,fuseEnd) {
  return g.players.filter(p=>p.team===b.team).map(p=>{
    const alive=p.hp>0, eta=alive?null:(p.reforming?p.reviveAt:p.respawnAt);
    return {id:p.id,alive,hp:p.hp,distance:distance(p,b),
      returnIn:Number.isFinite(eta)&&eta>0?Math.max(0,eta-g.time):null,
      returnType:alive?null:p.reforming?'aegis':'respawn',
      canReturnBeforeFuse:!alive&&Number.isFinite(eta)&&eta>0&&eta<=fuseEnd};
  });
}
function cancellation(g,b,p,reach) {
  if(!p)return ['missing player'];
  const reasons=[],start=b.channel.start;
  if(p.hp<=0)reasons.push('dead');
  if(p.connected===false)reasons.push('disconnected');
  if(!p.input?.interact)reasons.push('released use');
  if(p.input?.fire)reasons.push('fire');
  if(p.lastOperatorDamage>start)reasons.push('operator damage');
  if(p.lastWeaponDraw>start)reasons.push('weapon action');
  if(p.rearmUntil>g.time)reasons.push('rearming');
  if(distance(p,b)>reach)reasons.push('out of reach');
  if((p.team===b.team)!==(b.armedAt!==null))reasons.push('device changed');
  return reasons;
}
export function attachTimingRecorder(g,rules) {
  const all=[...g.structures,...g.sockets],byId=new Map(all.map(b=>[b.id,b])), records={},active=new Map();
  const objectives=[],destroyed=[],life=[],producedWaves=[];
  for(const b of all)records[b.id]={id:b.id,defender:b.team,attacker:1-b.team,
    lane:b.type==='socket'||b.tier===4?'base':b.lane,type:b.type,tier:b.tier??null,
    barracks:b.barracks??null,hpStart:b.hp??null,windows:[]};
  function close(id,reason) {
    const w=active.get(id);
    if(!w)return;
    w.end=g.time;w.closedBy=reason;active.delete(id);
  }
  const emit=g.emit.bind(g),damage=g.damage.bind(g);
  g.emit=(type,data={})=>{
    const event=emit(type,data);
    if(type==='shield'){
      if(data.open){
        if(active.has(data.entity))throw Error('Overlapping windows '+data.entity);
        const w={start:g.time,openingWaves:escorts(g,byId.get(data.entity),rules.escort),
          creep:{},operator:{},operatorSupport:{},firstHit:null,lastHit:null,hits:0};
        records[data.entity].windows.push(w);active.set(data.entity,w);
      }else close(data.entity,'escort expired');
    }else if(type==='structure_destroyed'){
      destroyed.push({time:g.time,...data});
      // damage() closes the window after attributing the lethal hit.
    }else if(['plant_start','planted','defuse_start','defused','channel_cancel','detonation'].includes(type)){
      const b=byId.get(data.socket),p=actor(g,data.player);
      const row={time:g.time,type,socket:b.id,defender:b.team,team:data.team??p.team,player:data.player??null};
      if(type==='planted'||type==='plant_start'){
        row.fuseEnd=data.fuseEnd??g.time+rules.plant+rules.fuse;
        row.defenders=defendersAt(g,b,row.fuseEnd);
        row.escorts=escorts(g,b,rules.escort);
      }
      if(type==='channel_cancel'){
        row.action=data.action;row.reasons=cancellation(g,b,p,rules.socketReach);
        row.lastOperatorAttacker=p?.lastOperatorDamage>b.channel.start?p.lastOperatorAttacker:null;
      }
      objectives.push(row);
    }else if(type==='wave'){
      producedWaves.push({time:g.time,wave:data.wave,siege:data.siege});
    }else if(type==='elimination'||type==='respawn'){
      // Preserve deaths and returns during channels and the fuse for either socket.
      const sockets=g.sockets.filter(b=>b.channel||b.armedAt!==null).map(b=>b.id);
      if(sockets.length){
        const p=actor(g,data.target??data.actor);
        life.push({time:g.time,type,player:p.id,team:p.team,source:data.source??null,killer:type==='elimination'?data.actor??null:null,sockets});
      }
    }
    return event;
  };
  g.damage=(target,n,source)=>{
    const dealt=damage(target,n,source);
    if(dealt>0&&target.kind==='structure'){
      const w=active.get(target.id);
      if(!w||source.team===target.team)throw Error('Unattributable damage '+target.id);
      w.firstHit??=g.time;w.lastHit=g.time;w.hits++;
      if(source.kind==='player'){
        sum(w.operator,source.id,dealt);
        // Simultaneous qualifying waves share one label, preserving the HP total.
        const support=escorts(g,target,rules.escort);
        sum(w.operatorSupport,support.length?support.join('+'):'grace',dealt);
      }
      else if(source.kind==='creep')sum(w.creep,source.lane+'/'+source.wave+'/'+source.type,dealt);
      else throw Error('Unknown structure source '+source.kind);
      if(target.hp<=0){
        w.lethal={kind:source.kind,actor:source.id,hp:dealt};
        close(target.id,'destroyed');
      }
    }
    return dealt;
  };
  return ()=>{
    for(const id of active.keys())close(id,'match ended');
    for(const b of g.structures){
      const r=records[b.id];r.hpEnd=b.hp;
      const dealt=r.windows.reduce((d,w)=>d+[...Object.values(w.creep),...Object.values(w.operator)].reduce((a,v)=>a+v,0),0);
      if(r.hpStart-r.hpEnd!==dealt)throw Error('HP conservation '+b.id);
    }
    return {structures:Object.values(records),destroyed,objectives,life,producedWaves};
  };
}
