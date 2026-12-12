import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createGame,snapshot} from '../game/core.js';
import {damageSiege} from '../game/siege.js';
import {BUILDINGS,canStand,heightAt} from '../game/map.js';
import {towerFaceVisible} from '../game/tower-window.js';
import {centerTowerHit,createTowerFeedback,displayedTowerChanged,guardBinding,presentTowerFireAim,towerReadout} from '../client/tower-feedback.js';
import {towerShutters} from '../client/tower-shutters.js';

function aim(state,player,tower,distance){
  for(let n=0;n<360;n++){
    const a=n*Math.PI/180,dx=Math.cos(a)*distance,dz=Math.sin(a)*distance;
    const x=tower.x-dx,z=tower.z-dz;
    if(!canStand(x,z,.36,state.structures,player.team))continue;
    Object.assign(player,{x,y:heightAt(x,z),z,yaw:Math.atan2(dx,-dz)});
    if(towerFaceVisible(state,player,tower))return;
  }
  assert.fail('no clear approach on registered tower');
}
function siege(){
  const state=createGame(),attacker=state.players[0],defender=state.players[5];
  Object.assign(state,{time:42,tick:420,phase:'live'});
  const tower=state.siegeLanes[1].mid.towers[0];
  aim(state,attacker,tower,20);aim(state,defender,tower,18);
  const escort={id:'test-creep',type:'siege',kind:'creep',hp:180,maxHp:180,team:0,lane:'mid',x:tower.x+2,y:tower.y,z:tower.z};
  const view=(player=attacker)=>snapshot(state,player.id);
  const read=(player=attacker)=>{const snap=view(player);return towerReadout(snap,snap.players.find(p=>p.id===player.id));};
  const record=(player=attacker)=>view(player).structures.find(s=>s.id===tower.id);
  return {state,attacker,defender,tower,escort,view,read,record};
}
test('blocked shot, open wave and rifle HP, range, actual grace expiration and defender response',()=>{
  const {state,attacker,defender,tower,escort,read,record}=siege();
  assert.equal(damageSiege(state,tower,34,attacker),false);
  state.emit('shield_hit',{actor:attacker.id,target:tower.id,amount:0});
  assert.equal(read().state,'blocked');assert.match(read().action,/16 m/);
  state.creeps.push(escort);
  assert.ok(damageSiege(state,tower,60,escort));
  assert.equal(read().state,'open');assert.equal(read().verb,'fire');
  assert.match(read().shield,/Siege −60 · 1140\/1200 HP/);assert.equal(read(defender).verb,'defend');
  assert.equal(record(defender).waveHit,undefined);
  assert.equal(record().graceUntil,undefined);
  state.time=42.25;
  assert.ok(damageSiege(state,tower,34,attacker));
  state.emit('hit',{actor:attacker.id,target:tower.id,amount:11});
  assert.match(read().shield,/Your shot −11 · 1129\/1200 HP/);
  aim(state,attacker,tower,26);
  assert.equal(read().verb,'approach');assert.equal(damageSiege(state,tower,34,attacker),false);
  state.creeps.length=0;state.time=45.5;
  assert.equal(read(defender).action,'Cover the exposed tower');
  assert.equal(record().graceUntil,46.25);assert.equal(record(defender).graceUntil,undefined);
  assert.match(read().shield,/closes in 1 s/);
  state.time=46.25;assert.equal(damageSiege(state,tower,34,attacker),false);
  assert.equal(record().shieldOpen,false);assert.equal(read().state,'sealed');
});
test('the local plaque names the owner and turns an unreachable closing window into a regroup',()=>{
  const {state,attacker,defender,tower,escort,view,read}=siege();
  state.creeps.push(escort);
  assert.ok(damageSiege(state,tower,60,escort));
  assert.match(read().shield,/^Their Mid T1/);
  assert.match(read(defender).shield,/^Our Mid T1/);
  const es=p=>towerReadout(view(p),p,undefined,'es');
  assert.match(es(attacker).shield,/Central T1 rival/);
  assert.match(es(defender).shield,/Central T1 aliada/);
  aim(state,attacker,tower,30.1);
  assert.match(read().action,/Move 7 m closer/);
  state.creeps.length=0;
  state.time+=3.6;
  assert.equal(read().state,'grace');
  assert.equal(read().verb,'regroup');
  assert.match(es(attacker).action,/próxima oleada/);
  assert.equal(towerReadout(view(),attacker,()=>true).verb,'regroup');
  tower.targetId=attacker.id;
  assert.equal(towerReadout(view(),attacker,()=>true).verb,'cover');
});
test('Guard refers to this exact last escort and yields to danger, ammo, distance and cooldown',()=>{
  const {state,attacker,tower,escort,view}=siege();
  state.creeps.push(escort);
  assert.ok(damageSiege(state,tower,60,escort));
  const s=structuredClone(view()),p=s.players.find(q=>q.id===attacker.id);
  const b=s.structures.find(t=>t.id===tower.id),unit=s.creeps.find(c=>c.id===escort.id);
  b.lastEscort=unit.id;
  Object.assign(p,{cryReadyAt:s.time,cryCount:1});
  Object.assign(unit,{x:(b.x+p.x)*.5,z:(b.z+p.z)*.5,y:(b.y+p.y)*.5});
  const read=(language='en')=>towerReadout(s,p,()=>true,language,undefined,undefined,{bind:'G'});
  assert.match(read().shield,/One escort left/);
  assert.equal(read().action,'G · Guard the last escort');
  assert.match(read('es').action,/G · Protege/);
  b.targetId=p.id;
  assert.equal(read().verb,'cover');
  b.targetId=null;
  p.cryReadyAt=s.time+2;
  assert.equal(read().verb,'fire');
  p.cryReadyAt=s.time;
  unit.cryLockUntil=s.time+2;
  assert.equal(read().verb,'fire');
  delete unit.cryLockUntil;
  unit.guardUntil=s.time+2;
  assert.match(read().shield,/Last escort shielded/);
  assert.equal(read().verb,'fire');
  delete unit.guardUntil;
  p.slot='knife';p.primary=null;p.sidearm=null;
  assert.equal(read().verb,'regroup');
  p.slot='sidearm';p.sidearm={id:'pistol',mag:2};
  unit.x=b.x;unit.z=b.z;
  assert.equal(read().verb,'fire');
});
test('a visible lock can invite Guard before the shield opens, only for the exact eligible allied troop',()=>{
  const {state,attacker,tower,escort,view}=siege();
  state.creeps.push(escort);
  const s=structuredClone(view()),p=s.players.find(q=>q.id===attacker.id);
  const b=s.structures.find(t=>t.id===tower.id),unit=s.creeps.find(c=>c.id===escort.id);
  b.targetId=unit.id;
  Object.assign(p,{cryReadyAt:s.time,cryCount:1});
  Object.assign(unit,{x:p.x*.85+b.x*.15,z:p.z*.85+b.z*.15,y:p.y});
  const witness=b.id+'/'+unit.id;
  const read=(guard={bind:'H',witness},lang='en')=>towerReadout(s,p,()=>true,lang,undefined,undefined,guard);
  assert.equal(read().state,'sealed');
  assert.equal(read().action,'H · Guard now · Tower targeting your troop');
  assert.match(read(undefined,'es').action,/H · Guardia/);
  for(const guard of [null,{bind:'H'},{bind:'H',witness:witness+'x'},{bind:'',witness}])
    assert.equal(read(guard).verb,'escort');
  unit.cryLockUntil=s.time+1;
  assert.equal(read().verb,'escort');
  delete unit.cryLockUntil;
  b.shieldOpen=true;
  assert.equal(read().verb,'guard');
  unit.team=b.team;
  assert.notEqual(read().verb,'guard');
  unit.team=p.team;b.targetId=p.id;
  assert.equal(read().verb,'cover');
});
test('direct Guard, held and toggled crouch use the player’s own bindings',()=>{
  const keys={guard:'H',crouch:'Shift',cry:'V'},key=k=>keys[k];
  assert.equal(guardBinding(key,true,false),'H');
  delete keys.guard;
  assert.equal(guardBinding(key,true,false),'V');
  assert.equal(guardBinding(key,false,false),'Shift + V');
  assert.equal(guardBinding(key,false,true),'Shift → V');
  delete keys.crouch;
  assert.equal(guardBinding(key,false,false),'');
});
test('the tower amount follows the last personal round even when a round pierces two targets',()=>{
  const {state,attacker,defender,tower,escort,view}=siege();
  state.creeps.push(escort);
  assert.ok(damageSiege(state,tower,34,attacker));
  state.emit('hit',{actor:attacker.id,target:tower.id,amount:11});
  const snap=view();
  const me=snap.players.find(p=>p.id===attacker.id);
  const text=language=>towerReadout(snap,me,undefined,language).shield;
  const time=snap.time;
  snap.events.push({type:'shot',actor:attacker.id,t:time},
    {type:'hit',actor:attacker.id,target:defender.id,amount:25,t:time});
  assert.match(text('en'),/Your shot −11/);
  snap.time+=.1;
  snap.events.push({type:'shot',actor:defender.id,t:snap.time});
  assert.match(text('es'),/Tu disparo −11/);
  snap.events.push({type:'shot',actor:attacker.id,t:snap.time});
  assert.doesNotMatch(text('en'),/Your shot/);
  assert.doesNotMatch(text('es'),/Tu disparo/);
  snap.events.push({type:'hit',actor:attacker.id,target:tower.id,amount:9,t:snap.time});
  assert.match(text('en'),/Your shot −9/);
});
test('smoke, flash and looking away at impact cannot become a later wave receipt',()=>{
  for(const cause of ['smoke','flash','turned']){
    const {state,attacker,tower,escort,record}=siege();
    state.creeps.push(escort);
    const yaw=attacker.yaw;
    if(cause==='smoke')state.effects.push({id:'smoke',kind:'smoke',burst:true,team:0,x:attacker.x,y:attacker.y+1.62,z:attacker.z,radius:4,ends:100});
    if(cause==='flash')attacker.flashUntil=44;
    if(cause==='turned')attacker.yaw+=Math.PI;
    assert.ok(damageSiege(state,tower,60,escort));
    attacker.yaw=yaw;attacker.flashUntil=0;state.effects.length=0;state.time+=.1;
    assert.equal(record().waveHit,undefined,cause);
  }
});
test('UI clears previous tower and action availability when down or entering assembly',()=>{
  const {state,attacker,view}=siege(),shell={dataset:{}},action={dataset:{}};
  const hud=createTowerFeedback();hud.update(view(),attacker,shell,action);
  assert.equal(shell.hidden,false);assert.equal(action.dataset.available,'false');
  state.phase='assembly';hud.update(view(),attacker,shell,action);
  assert.equal(shell.hidden,true);assert.equal(action.textContent,'');assert.deepEqual(action.dataset,{});
  state.phase='live';attacker.hp=0;
  hud.update(view(),attacker,shell,action);assert.equal(action.hidden,true);
});
test('shutters retract on an actual open flag, close on the reverse, disappear on destruction and dispose',()=>{
  const root=new THREE.Group(),shutters=towerShutters(root),mesh=root.children[0];
  const id=BUILDINGS.find(b=>b.type==='tower').id,pose=new THREE.Matrix4();
  function update(time,shieldOpen,hp=100){
    shutters.update(time,[{id,shieldOpen,hp}]);mesh.getMatrixAt(0,pose);
    return Math.hypot(pose.elements[4],pose.elements[5],pose.elements[6]);
  }
  const closed=update(40,false),inMotion=update(40.08,true),opened=update(40.40,true),returning=update(44.40,true);
  assert.ok(inMotion<closed&&opened<inMotion);assert.equal(opened,returning);
  assert.ok(update(44.48,false)>opened);assert.equal(update(44.85,false),closed);
  assert.equal(update(45,false,0),0);shutters.dispose();assert.equal(root.children.length,0);
});
test('only a current camera-visible hostile lock on my live seat overrides the tower action',()=>{
  const {state,attacker,tower,escort,view}=siege();
  tower.targetId=attacker.id;
  const read=(inCamera=true)=>{
    const s=view();return towerReadout(s,s.players.find(p=>p.id===attacker.id),()=>inCamera);
  };
  assert.equal(read().verb,'cover');assert.equal(read().state,'sealed');
  assert.equal(read().action,'Tower targeting you · Leave range or take cover');
  state.creeps.push(escort);assert.ok(damageSiege(state,tower,60,escort));
  assert.equal(read().verb,'cover');assert.equal(read().state,'open');
  assert.match(read().shield,/Siege −60 · 1140\/1200 HP/);
  assert.equal(read(false).action,'Face the tower'); // viewport/scope guard
  tower.targetId=escort.id;assert.equal(read().verb,'fire');
  tower.targetId=attacker.id;attacker.flashUntil=state.time+.2;
  assert.equal(read(),undefined);attacker.flashUntil=0;
  state.effects.push({id:'smoke',kind:'smoke',team:0,burst:true,x:attacker.x,y:attacker.y+1.62,z:attacker.z,radius:3,ends:state.time+2});
  assert.notEqual(read()?.verb,'cover');
  state.effects=[];state.phase='ended';assert.equal(read(),undefined);
  state.phase='live';attacker.hp=0;assert.equal(read(),undefined);
});
test('a retained impact cannot authorize a warning from an occluded tower',()=>{
  const {state,attacker,tower,view}=siege();
  tower.targetId=attacker.id;
  let blocked=false;
  for(let n=0;n<360&&!blocked;n++){
    const a=n*Math.PI/180,dx=17*Math.cos(a),dz=17*Math.sin(a);
    const x=tower.x-dx,z=tower.z-dz;
    if(!canStand(x,z,.36,state.structures,attacker.team))continue;
    Object.assign(attacker,{x,z,y:heightAt(x,z),yaw:Math.atan2(dx,-dz)});
    blocked=!towerFaceVisible(state,attacker,tower);
  }
  assert.ok(blocked,'solid cover found on the registered pad');
  state.emit('shield_hit',{actor:attacker.id,target:tower.id,amount:0});
  const s=view(),me=s.players.find(p=>p.id===attacker.id);
  assert.notEqual(towerReadout(s,me,()=>true)?.verb,'cover');
  me.hp=100;s.observerId='p5';
  assert.notEqual(towerReadout(s,me,()=>true)?.verb,'cover');
});

test('a sealed enemy tower keeps identical off-camera status with or without a scoped lock',()=>{
  const {state,attacker,tower,view}=siege();
  tower.hp=1118;
  for(const language of ['en','es']){
    const hud=createTowerFeedback(),status={dataset:{}},action={dataset:{}};
    function draw(visible,targetId){
      tower.targetId=targetId;
      const scoped=view(),owner=scoped.players.find(p=>p.id===attacker.id);
      const row=hud.update(scoped,owner,status,action,()=>visible,false,language);
      return structuredClone({row,status,action});
    }
    const escort=draw(true,null);
    assert.equal(escort.row.verb,'escort');
    assert.equal(escort.action.hidden,false);
    const cover=draw(true,attacker.id);
    assert.equal(cover.row.verb,'cover');
    const offscreen=draw(false,attacker.id);
    assert.equal(offscreen.status.hidden,false);
    assert.match(offscreen.status.textContent,/1118\/1200/);
    assert.equal(offscreen.action.hidden,true);
    assert.equal(offscreen.action.textContent,'');
    assert.equal(offscreen.action.dataset.state,undefined);
    assert.deepEqual(draw(false,null),offscreen);
    assert.deepEqual(draw(true,null),escort);
    assert.deepEqual(draw(true,attacker.id),cover);
    state.emit('shield_hit',{actor:attacker.id,target:tower.id,amount:0});
    const impact=draw(false,null);
    assert.equal(impact.row.state,'blocked');
    assert.match(impact.status.textContent,language==='es'?/Disparo bloqueado/:/Shot blocked/);
    assert.equal(impact.action.hidden,true);
    assert.deepEqual(draw(false,attacker.id),impact);
    state.events.length=0;
  }
});

test('reticle identifies the exact blocked inner and leaves the independently selected tower and urgent warning intact', async()=>{
  const {blockedImpactLabel}=await import('../client/tower-feedback.js');
  const {state,attacker,tower,escort,view}=siege();
  state.creeps.push(escort); damageSiege(state,tower,60,escort);
  const s=view(),me=s.players.find(p=>p.id===attacker.id);
  const other=s.structures.find(b=>b.type==='tower'&&b.team===tower.team&&b.id.endsWith('inner-0'));
  assert.equal(blockedImpactLabel(other,s.teamNames),'Dire · Inner tower 1 · Blocked');
  assert.equal(blockedImpactLabel(other,s.teamNames,'es'),'Dire · Torre interior 1 · Bloqueado');
  assert.equal(blockedImpactLabel({...other,id:'tower-1-inner-1'},s.teamNames),'Dire · Inner tower 2 · Blocked');
  assert.equal(blockedImpactLabel(s.structures.find(b=>b.type==='barracks'),s.teamNames),'Shielded');
  const active=s.structures.find(b=>b.id===tower.id);
  assert.match(towerReadout(s,me,null,'es').shield,/Asedio −60/);
  active.targetId=me.id;
  assert.equal(towerReadout(s,me,()=>true,'es').action,'La torre te apunta · Sal de su alcance o cúbrete');
  s.observerId='another-seat';assert.equal(towerReadout(s,me,()=>true,'es'),undefined);
});

test('a tower requires a drawable firearm and usable ammunition, with separate truthful bound actions',()=>{
  const {state,attacker,tower,escort,view}=siege();
  state.creeps.push(escort);damageSiege(state,tower,60,escort);
  const s=view(),p=s.players.find(x=>x.id===attacker.id);
  const keys={primary:'P',sidearm:'K',reload:'J',fire:'V',map:'L'};
  const read=(locale='en')=>towerReadout(s,p,()=>true,locale,k=>keys[k]);
  p.primary={id:'carbine',mag:0,reserve:0};p.sidearm={id:'pistol',mag:0,reserve:0};p.slot=p.weapon='knife';
  for(const until of [s.time+.25,s.time]){
    p.drawUntil=until;
    assert.equal(read().action,'Knife cannot damage towers · L · Find ammo');
    assert.equal(read().available,false);
    assert.match(read('es').action,/cuchillo no daña torres · L · Busca munición/);
  }
  p.primary.reserve=5;p.sidearm.mag=2;
  assert.equal(read().action,'K · Draw Service pistol');
  assert.equal(read('es').action,'K · Saca Pistola de servicio');
  p.sidearm.mag=0;
  assert.equal(read().action,'P · Draw Carbine to reload');
  p.slot='primary';p.weapon='carbine';
  assert.equal(read().action,'J · Reload your weapon');
  p.reloadUntil=s.time+1;assert.equal(read().duplicatesReloadClock,true);
  const shield={dataset:{}},action={dataset:{}};
  createTowerFeedback().update(s,p,shield,action,()=>false,true,'es',k=>keys[k]);
  assert.equal(action.hidden,true);assert.equal(shield.hidden,false);
  p.reloadUntil=0;p.primary.mag=5;
  p.drawUntil=s.time+.1;assert.equal(read().available,false);
  p.drawUntil=s.time;assert.equal(read().available,true);
  assert.match(read().action,/^V · Fire on the tower/);assert.match(read('es').action,/^V · Dispara/);
  assert.equal(towerReadout(s,p,()=>false).available,false);
  const yaw=p.yaw;p.yaw+=Math.PI;
  assert.notEqual(towerReadout(s,p)?.verb,'fire');p.yaw=yaw;
  p.primary.mag=p.primary.reserve=0;p.fieldChannel={action:'recall',end:s.time+1};
  assert.equal(read().action,'Returning to fountain · Stand still');
  delete p.fieldChannel;
  p.primary={id:'unknown',mag:20,reserve:0};p.sidearm=null;
  assert.equal(read().available,false);assert.match(read().action,/Find ammo/);
});

test('dry tower fallback yields only to an actual displayed recovery, while a real urgent lock stays visible',()=>{
  const {state,attacker,tower,escort,view}=siege();
  state.creeps.push(escort);damageSiege(state,tower,60,escort);
  const s=view(),p=s.players.find(player=>player.id===attacker.id);
  const active=s.structures.find(b=>b.id===tower.id);
  p.slot=p.weapon='knife';p.sidearm={id:'pistol',mag:0,reserve:0};p.primary=null;
  const hud=createTowerFeedback(),shell={dataset:{}},action={dataset:{}};
  const update=shown=>hud.update(s,p,shell,action,()=>true,false,'es',()=>'',shown);
  assert.equal(update(false).deferToResupply,true);assert.equal(action.hidden,false);
  assert.equal(update(true).deferToResupply,true);assert.equal(action.hidden,true);
  assert.equal(shell.hidden,false);assert.match(shell.textContent,/Asedio/);
  active.targetId=p.id;
  assert.equal(update(true).verb,'cover');assert.equal(action.hidden,false);
  active.targetId=null;p.sidearm.mag=1;
  assert.equal(update(true).drawSlot,'sidearm');assert.equal(action.hidden,false);
});

// Original 6060F1 has a single cleared lane (Bottom), a live Mid T3 and both inners.
function innerApproach(){
  const state=createGame();
  Object.assign(state,{phase:'live',time:85});
  const p=state.players.find(p=>p.id==='p7');
  Object.assign(p,{x:-41.55189653,y:1.54216867,z:36.77993851,yaw:-2.248,pitch:.056,crouched:false});
  for(const b of state.structures){
    if(b.team===0 && (b.lane==='bottom' && b.tier!==4 || b.lane==='mid' && b.type==='tower' && b.tier<3))b.hp=0;
  }
  const mid=state.structures.find(b=>b.id==='tower-0-mid-3');
  const inner=state.structures.find(b=>b.id==='tower-0-inner-0');
  mid.shieldOpen=true;
  const view=structuredClone(snapshot(state,p.id));
  return {view,p:view.players.find(q=>q.id===p.id),mid,inner};
}
test('the centered tower wins over a different recent hit; a real personal lock wins over both',()=>{
  const {view,p,mid,inner}=innerApproach();
  view.events=[{type:'hit',actor:p.id,target:mid.id,t:view.time,amount:8}];
  let traces=0,center=inner.id;
  const read=lang=>towerReadout(view,p,()=>true,lang,()=>'',()=>{traces++;return center;});
  assert.equal(read('en').tower,inner.id);
  assert.equal(traces,1);
  assert.equal(read('en').action,'Escort a Bottom troop within 16 m');
  assert.equal(read('es').action,'Acerca un súbdito del carril inferior a 16 m');
  assert.match(read('es').shield,/Torre interior 1/);
  center=null;
  assert.equal(read('en').tower,mid.id);
  center=inner.id;
  view.structures.find(t=>t.id===mid.id).targetId=p.id;
  assert.equal(read('en').verb,'cover');
  view.structures.find(t=>t.id===mid.id).targetId=null;
  for(const b of view.structures)if(b.id==='barracks-0-bottom-melee')b.hp=100;
  view.events=[{type:'shield_hit',actor:p.id,target:inner.id,t:view.time}];
  assert.equal(read('en').action,'Destroy both barracks in one lane');
  assert.match(read('es').action,/los dos cuarteles de un carril/);
  p.flashUntil=view.time+1;
  assert.equal(read('es'),undefined);
});
test('tower center uses the first clear firearm surface, with body and smoke occlusion',()=>{
  const {view,p,inner}=innerApproach();
  const eye={x:p.x,y:p.y+1.62,z:p.z};
  const d={x:Math.sin(p.yaw)*Math.cos(p.pitch),y:Math.sin(p.pitch),z:-Math.cos(p.yaw)*Math.cos(p.pitch)};
  const read=()=>centerTowerHit(view,eye,d)?.id;
  assert.equal(read(),inner.id);
  const body={id:'front',kind:'creep',type:'melee',hp:100,team:p.team,x:eye.x+d.x*4,y:eye.y+d.y*4-.6,z:eye.z+d.z*4};
  view.creeps.push(body);
  assert.equal(read(),inner.id);
  body.team=1-p.team;
  assert.equal(read(),undefined);
  body.team=p.team;
  view.effects.push({kind:'smoke',id:'veil',burst:true,x:body.x,y:eye.y,z:body.z,radius:2,ends:view.time+2});
  assert.equal(read(),undefined);
});


test('the fire binding follows this frame’s exact tower; smoke, another body, a turn or a missing view clears it',()=>{
  const {state,attacker,defender,tower,escort,view}=siege();
  // The base fixture places both operators facing this tower. Leave the ray clear until the blocking control.
  defender.hp=0;
  state.creeps.push(escort);
  assert.ok(damageSiege(state,tower,60,escort));
  const s=view(),me=s.players.find(p=>p.id===attacker.id);
  const shield={dataset:{}},action={dataset:{}};
  const hud=createTowerFeedback();
  const row=hud.update(s,me,shield,action,()=>true,false,'en',key=>key==='fire'?'V':key);
  assert.equal(row.verb,'fire');
  assert.equal(row.tower,tower.id);
  assert.equal(action.hidden,true);
  assert.equal(shield.hidden,false);
  assert.match(shield.textContent,/1140\/1200 HP/);

  const eye=new THREE.Vector3(me.x,me.y+1.62,me.z);
  const forward=new THREE.Vector3(tower.x,tower.y+2.25,tower.z).sub(eye).normalize();
  const center=(state,axis=forward)=>centerTowerHit(state,eye,axis)?.id;
  assert.equal(center(s),tower.id);

  function present(visible,which=center,state=s){
    presentTowerFireAim(action,state,which);
    assert.equal(action.hidden,!visible);
    if(visible)assert.match(action.textContent,/^V · Fire/);
    assert.equal(shield.hidden,false);
  }
  present(true);
  const other=s.structures.find(t=>t.type==='tower'&&t.id!==tower.id);
  present(false,()=>other.id);
  present(true);
  present(false,current=>center(current,forward.clone().negate()));
  present(true);
  const front=eye.clone().addScaledVector(forward,4);
  s.creeps.push({id:'between',kind:'creep',type:'melee',team:1-me.team,hp:80,x:front.x,y:front.y-.6,z:front.z});
  assert.equal(center(s),undefined);
  present(false);
  s.creeps.pop();
  present(true);
  s.effects.push({id:'veil',kind:'smoke',burst:true,x:front.x,y:front.y,z:front.z,radius:2,ends:s.time+2});
  assert.equal(center(s),undefined);
  present(false);
  s.effects.pop();
  present(true);
  present(false,()=>null);
  present(true);
  present(false,()=>{assert.fail('no camera query on a missing view');},null);
});

test('the per-frame fire check leaves cover, escort, dry and equipment guidance available',()=>{
  const {state,attacker,tower,escort,view}=siege();
  const shield={dataset:{}},action={dataset:{}},hud=createTowerFeedback();
  function check(verb,text,mutate){
    const snap=view(),me=snap.players.find(p=>p.id===attacker.id);
    mutate?.(snap,me);
    const row=hud.update(snap,me,shield,action,()=>true,false,'en',k=>({map:'M',sidearm:'K'}[k]??k));
    assert.equal(row.verb,verb);
    assert.match(action.textContent,text);
    assert.equal(action.hidden,false);
    for(const live of [snap,null]){
      presentTowerFireAim(action,live,()=>{assert.fail('non-fire actions do not need a camera ray');});
      assert.match(action.textContent,text);
      assert.equal(action.hidden,false);
    }
  }
  check('escort',/Escort a Mid troop within 16 m of the tower/);
  state.creeps.push(escort);
  assert.ok(damageSiege(state,tower,60,escort));
  check('cover',/Tower targeting you/,(s,p)=>{s.structures.find(b=>b.id===tower.id).targetId=p.id;});
  check('regroup',/M · Find ammo/,(_,p)=>{p.slot=p.weapon='knife';p.primary=null;p.sidearm={id:'pistol',mag:0,reserve:0};});
  check('regroup',/K · Draw Service pistol/,(_,p)=>{p.slot=p.weapon='knife';p.primary=null;p.sidearm={id:'pistol',mag:2,reserve:0};});
});

test('refresh the selected tower on its shield, grace, survival, presence or personal lock transition',()=>{
  const {tower,attacker,view}=siege(),before=view();
  const id=tower.id,other=before.structures.find(b=>b.type==='tower'&&b.id!==id).id;
  const edit=(state,which,fields)=>({...state,structures:state.structures.map(b=>b.id===which?{...b,...fields}:b)});
  function check(next,dirty=true,prior=before){
    assert.equal(displayedTowerChanged(id,prior,next),dirty);
    assert.equal(displayedTowerChanged(id,next,prior),dirty);
  }
  check(edit(before,id,{shieldOpen:true}));
  const grace=edit(before,id,{shieldOpen:true,graceUntil:before.time+4});
  check(grace,true,edit(before,id,{shieldOpen:true}));
  check(edit(grace,id,{graceUntil:before.time+2}),true,grace);
  check(edit(before,id,{hp:0}));
  check({...before,structures:before.structures.filter(b=>b.id!==id)});
  check(edit(before,id,{targetId:attacker.id}));
  check(edit(before,id,{targetId:'p8'}),false,edit(before,id,{targetId:'p9'}));
  check(edit(before,id,{hp:400}),false);
  check(edit(before,other,{hp:0,shieldOpen:true,targetId:attacker.id}),false);
  check({...before,time:before.time+.05,tick:before.tick+3},false);
  assert.equal(displayedTowerChanged(null,before,grace),false);
});

test('an overhead edge cue points at the selected open tower and clears on camera or threat changes',()=>{
  const {state,attacker,defender,tower,escort,view}=siege()
  defender.hp=0
  state.creeps.push(escort)
  assert.ok(damageSiege(state,tower,60,escort))
  const s=view(),me=s.players.find(p=>p.id===attacker.id)
  const shield={dataset:{}},action={dataset:{}},hud=createTowerFeedback()
  const arrow=t=>{assert.equal(t.id,tower.id);return '↗'}
  const update=(project,lang='en')=>hud.update(s,me,shield,action,()=>true,false,lang,undefined,false,undefined,undefined,project)
  assert.equal(update(arrow).verb,'pan')
  assert.match(shield.textContent,/^↗ 20 m · /)
  assert.equal(action.textContent,'Pan toward tower ↗')
  assert.equal(action.dataset.available,'false')
  assert.equal(update(arrow,'es').verb,'pan')
  assert.match(action.textContent,/Desplaza/)
  assert.equal(update(null).verb,'fire')
  assert.doesNotMatch(shield.textContent,/↗/)
  assert.equal(action.hidden,true)
  s.structures.find(t=>t.id===tower.id).targetId=me.id
  assert.equal(update(arrow).verb,'cover')
  assert.match(action.textContent,/targeting you/)
})
