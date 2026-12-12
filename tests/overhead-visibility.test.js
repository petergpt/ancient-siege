import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createGame,snapshot} from '../game/core.js';
import {heightAt,BUILDINGS,FOUNTAINS} from '../game/map.js';
import {eyeHeight,tickCombat} from '../game/combat.js';
import {createCreepDefeatView} from '../client/creep-defeat-view.js';
import {overheadFieldState,personalOverheadFrame} from '../client/overhead-visibility.js';
import {createFrameInterpolator} from '../client/frame-poses.js';
import {createOwnerWalk} from '../client/owner-walk.js';

const base=(x,z)=>({x,y:heightAt(x,z),z});
const clear=base(-30,-70),behind=base(-32,-72);
function player(id,team,position){
  return {id,team,kind:'player',connected:true,deaths:0,hp:100,weapon:'rifle',pitch:0,...position};
}
function fixture(){
  const owner=player('p0',0,base(-46,-82));
  owner.yaw=Math.atan2(clear.x-owner.x,owner.z-clear.z);
  const state={matchId:'regular',phase:'live',tick:100,time:5,observerId:owner.id,players:[owner],
    creeps:[],field:[],effects:[],structures:[]};
  return {state,owner};
}
// Same first-person camera, near actors and held geometry used by the production renderer.
function present(state,options={}){
  const owner=state.players[0], eye={...owner,y:owner.y+eyeHeight(owner),fov:78,aspect:16/9,...options.eye};
  const camera=new T.PerspectiveCamera(eye.fov,eye.aspect,.04,300);
  camera.position.set(eye.x,eye.y,eye.z);camera.rotation.set(eye.pitch,-eye.yaw,0,'YXZ');camera.updateMatrixWorld();
  const validator=createCreepDefeatView({getContext:()=>({})},new T.Scene());
  const opaqueAt=(_,point,id)=>!validator.clearSight(state,{ownerId:owner.id},camera,
    point.x,point.y,point.z,id,options.heldRoot,options.heldCamera);
  try{
    return overheadFieldState(state,owner.id,{now:110,receivedAt:100,ownView:true,opaqueAt,...options,eye});
  }finally{validator.dispose();}
}
function creep(position){
  return {id:'enemy-wave',kind:'creep',type:'ranged',team:1,hp:35,...position,windupEnd:9,lastFired:4.9};
}
const ids=(rows)=>rows.map(r=>r.id);
test('the overhead caster shows only the remaining scoped windup while visible',()=>{
  const {state}=fixture();
  const c={...creep(clear),windupEnd:state.time+.125,targetId:'p0',toX:123};
  state.creeps=[c];
  const body=present(state).creeps[0];
  assert.equal(body.windupEnd,c.windupEnd);
  for(const key of ['targetId','toX','lastFired'])assert.ok(!(key in body));
  assert.equal(present(state,{now:225}).creeps[0].windupEnd,undefined);
  assert.equal(present(state,{opaqueAt:()=>true}).creeps.length,0);
  c.windupEnd=state.time+5;assert.equal(present(state).creeps[0].windupEnd,undefined);
  c.type='melee';c.windupEnd=state.time+.125;assert.equal(present(state).creeps[0].windupEnd,undefined);
});
test('a genuinely retained wave row in the recipient cache is cut immediately on cover or Veil and can reappear',()=>{
  const g=createGame({seed:10101});
  const p=g.players[0];
  Object.assign(p,fixture().owner);g.time=5;g.tick=100;g.phase='live';
  const c=creep(clear);g.creeps=[c];
  const frame=()=>({...snapshot(g,p.id),matchId:'production-receiver'});
  assert.deepEqual(ids(present(frame()).creeps),[c.id]);
  Object.assign(c,behind);g.tick++;
  const obscured=frame();
  assert.ok(obscured.creeps.some(row=>row.id===c.id),'server still sends a cached actor on this tick');
  assert.deepEqual(present(obscured).creeps,[]);
  Object.assign(c,clear);g.tick++;g.effects=[{kind:'smoke',id:'veil',burst:true,radius:4,ends:15,
    x:(p.x+c.x)/2,y:p.y+1.1,z:(p.z+c.z)/2}];
  const smoky=frame();assert.ok(smoky.creeps.some(row=>row.id===c.id));
  assert.equal(present(smoky).creeps.length,0);
  g.effects=[];g.tick++;assert.deepEqual(ids(present(frame()).creeps),[c.id]);
  g.creeps=[];g.tick++;assert.deepEqual(present(frame()).creeps,[]);
});
test('ordinary nearby scoped camp and ammo are cut by cover; clear props have no stock, clocks, target or camp marker',()=>{
  const g=createGame({seed:1004}),p=g.players[0];Object.assign(p,fixture().owner);g.time=5;g.tick=100;g.phase='live';
  const neutral={id:'prowler',kind:'neutral',team:-1,type:'medium',hp:310,state:'engaged',windupEnd:40,...behind};
  const pickup={id:'case',kind:'pickup',team:-1,type:'ammo',charge:2,expires:12,...behind};
  const camp={id:'site',kind:'site',type:'camp',stock:9,readyAt:15,...behind};
  g.field=[camp,neutral,pickup];g.creeps=[];
  const get=()=>({...snapshot(g,p.id),matchId:'real-field'});
  assert.deepEqual(ids(get().field),['site','prowler','case']);assert.deepEqual(present(get()).field,[]);
  Object.assign(neutral,clear);Object.assign(pickup,base(-42,-79));g.tick++;
  const seen=present(get());
  assert.deepEqual(ids(seen.field),['prowler','case']);
  assert.ok(seen.field.every(row=>!('stock' in row||'charge' in row||'windupEnd' in row||'expires' in row)));
  g.time=12;g.tick++;assert.deepEqual(ids(present(get()).field),['prowler']);
});
test('current receiver plus first-person frustum, physical cover, actor and near held geometry control operator admission',()=>{
  const {owner,state}=fixture(),target=player('rival',1,clear);
  state.players.push(target);
  assert.deepEqual(ids(present(state).players),['p0','rival']);
  const blocker=player('blocker',0,base((owner.x+target.x)/2,(owner.z+target.z)/2));
  state.players.push(blocker);assert.deepEqual(ids(present(state).players),['p0','blocker']);state.players.pop();
  const heldRoot=new T.Group(),heldCamera=new T.PerspectiveCamera(60,16/9,.01,50);
  const mesh=new T.Mesh(new T.BoxGeometry(2,2,.05),new T.MeshBasicMaterial());mesh.position.z=-.3;heldRoot.add(mesh);
  assert.deepEqual(ids(present(state,{heldRoot,heldCamera}).players),['p0']);
  mesh.position.x=3;assert.deepEqual(ids(present(state,{heldRoot,heldCamera}).players),['p0','rival']);
  mesh.geometry.dispose();mesh.material.dispose();
  assert.deepEqual(ids(present(state,{eye:{yaw:owner.yaw+Math.PI}}).players),['p0']);
  const yaw=owner.yaw;owner.yaw+=Math.PI;
  assert.deepEqual(ids(present(state,{eye:{yaw}}).players),['p0']);
  owner.yaw=yaw;Object.assign(target,behind);assert.deepEqual(ids(present(state).players),['p0']);
  delete target.x;assert.deepEqual(ids(present(state).players),['p0']);
});
test('public ground stays independent of combat effects, ear, ally/observer state, flash, age and timing',()=>{
  const {state,owner}=fixture();
  const tower={...BUILDINGS[0],kind:'structure',hp:600,maxHp:620,targetId:'p0',lastFired:4.95};
  Object.assign(state,{structures:[tower],sockets:[{x:1,z:2,channel:{actor:'p1'}}],marks:[{x:3,z:4}],
    waveFronts:[{x:9,z:8}],events:[{type:'shot',actor:'p4',toX:3}],effects:[{kind:'bolt',x:0,y:10,z:0}],
    roshan:{pit:'top',at:70},tormentorPulseUntil:20,wisdomSnapshot:{x:1}});
  state.players.push(player('enemy',1,clear));state.creeps=[creep(clear)];
  const view=present(state);assert.deepEqual(view.players[0],owner);
  for(const k of ['events','effects','marks','waveFronts','sockets'])assert.deepEqual(view[k],[]);
  for(const k of ['roshan','tormentorPulseUntil','wisdomSnapshot'])assert.ok(!(k in view));
  assert.equal(view.structures[0].hp,600);assert.ok(!('targetId' in view.structures[0]||'lastFired' in view.structures[0]));
  assert.ok(state.sockets[0].channel&&state.events[0].actor==='p4');
  assert.equal(present(state,{receivedAt:111}),null);assert.equal(present(state,{now:251}),null);
  assert.equal(present(state,{ownView:false}),null);assert.equal(present(state,{eye:{y:40}}),null);
  for(const opaqueAt of [undefined,()=>undefined,()=>true])assert.deepEqual(ids(present(state,{opaqueAt}).players),['p0']);
  owner.flashUntil=9;assert.equal(present(state),null);owner.flashUntil=0;
  state.observerId='enemy';assert.equal(present(state),null);state.observerId=owner.id;
  owner.hp=0;assert.equal(present(state),null);owner.hp=100;
  owner.connected=false;assert.equal(present(state),null);owner.connected=true;
  state.paused=true;assert.equal(present(state),null);state.paused=false;
  state.phase='ended';assert.equal(present(state),null);
});
test('a registered live tower and a real terrain crest hide a scoped body from the owner eye',()=>{
  const {state,owner}=fixture(),tower=BUILDINGS[0];
  Object.assign(owner,base(tower.x-3,tower.z),{yaw:Math.PI/2});
  state.structures=[{...tower,hp:200}];state.creeps=[creep(base(tower.x+3,tower.z))];
  assert.deepEqual(present(state).creeps,[]);
  state.structures[0].hp=0;
  assert.deepEqual(ids(present(state).creeps),['enemy-wave']);
  Object.assign(owner,base(-62,-21));state.creeps=[creep(base(-50,-21))];
  assert.deepEqual(present(state).creeps,[]);
});

test('turning or covering the held gun keeps clear teammates and allied waves without revealing combat tells',()=>{
  for(const team of [0,1]){
    const {owner,state}=fixture();owner.team=team;
    const ally={...player('friend',team,base(-42,-79)),scoped:true,lastFired:4.97,recoil:.3};
    const wave={...creep(clear),team,windupEnd:5.2,targetId:'unseen'};
    const enemy=player('rival',1-team,base(-42,-81));
    state.players.push(ally,enemy);state.creeps=[wave];
    const options={groundArtSight:()=>true};
    for(const eye of [{yaw:owner.yaw+Math.PI},{pitch:1.4}]){
      const view=present(state,{...options,eye});
      assert.deepEqual(ids(view.players),[owner.id,ally.id]);assert.deepEqual(ids(view.creeps),[wave.id]);
      for(const k of ['scoped','recoil','lastFired'])assert.ok(!(k in view.players[1]),k);
      for(const k of ['windupEnd','targetId','lastFired'])assert.ok(!(k in view.creeps[0]),k);
    }
    assert.deepEqual(ids(present(state,{...options,opaqueAt:()=>true}).players),[owner.id,ally.id]);
    assert.equal(present(state,{...options,inOverheadFrame:()=>false}).creeps.length,0);
    assert.deepEqual(ids(present(state,{...options,groundArtSight:()=>false}).players),[owner.id]);
    // A real Veil and a registered opaque obstacle each still remove clear-ground friendlies.
    state.effects=[{kind:'smoke',id:'veil',burst:true,radius:4,ends:15,
      x:(owner.x+ally.x)/2,y:owner.y+1,z:(owner.z+ally.z)/2}];
    assert.deepEqual(ids(present(state,options).players),[owner.id]);
    state.effects=[];Object.assign(wave,behind);
    assert.deepEqual(present(state,options).creeps,[]);
    state.creeps=[];delete ally.x;assert.deepEqual(ids(present(state,options).players).filter(x=>x===ally.id),[]);
  }
});

test('only matching, still-clear received ally motion can interpolate on the overhead frame',()=>{
  const {owner,state}=fixture(),ally=player('friend',0,base(-42,-79)),wave={...creep(clear),team:0};
  const rival=player('rival',1,base(-42,-81));
  state.players.push(ally,rival);state.creeps=[wave];
  const prior=structuredClone(state);prior.tick--;prior.time-=1/20;
  prior.players[1].x-=.4;prior.players[2].x-=.25;prior.creeps[0].z+=.3;
  const visual=createFrameInterpolator().sample(state,prior,.5);
  const opts={friendlyPrevious:prior,friendlyPoses:visual,groundArtSight:()=>true,opaqueAt:()=>false};
  const x=opts=>present(state,opts).players.find(p=>p.id===ally.id)?.x;
  assert.equal(x(opts),ally.x-.2);
  assert.equal(present(state,opts).creeps[0].z,wave.z+.15);
  assert.equal(present(state,opts).players.find(p=>p.id===rival.id).x,rival.x);
  assert.equal(x({...opts,eye:{x:owner.x+.001},groundArtSight:(eye,p)=>eye.x!==owner.x||p.x!==ally.x-.2}),ally.x);
  assert.equal(x({...opts,groundArtSight:(_,p)=>p.x!==ally.x}),undefined);
  assert.equal(x({...opts,inOverheadFrame:(p)=>p.x===ally.x-.2}),ally.x-.2);
  assert.equal(x({...opts,inOverheadFrame:()=>false}),undefined);
  for(const change of [{hp:0},{deaths:8},{team:1},{kind:'creep'},{x:ally.x-2.01},{x:NaN}]){
    const old=structuredClone(prior);Object.assign(old.players[1],change);
    assert.equal(x({...opts,friendlyPrevious:old}),ally.x);
  }
  for(const change of [{team:1},{x:ally.x+1},{z:ally.z+.1},{x:Infinity}]){
    const display=structuredClone(visual);Object.assign(display.players[1],change);
    assert.equal(x({...opts,friendlyPoses:display}),ally.x);
  }
  for(const change of [{matchId:'next'},{observerId:'p5'},{tick:state.tick}]){
    assert.equal(x({...opts,friendlyPrevious:{...prior,...change}}),ally.x);
  }
  prior.players[0].deaths++;
  assert.equal(x(opts),ally.x);
  state.players=state.players.filter(p=>p.id!==ally.id);
  assert.equal(x(opts),undefined);
});

test('breakable role devices require current personal sight and reveal only their physical model',()=>{
  const {owner,state}=fixture();
  const eye={...clear,id:'eye',kind:'eye',elevated:true,team:1,hp:1,ends:8,owner:'p9',next:7,yaw:0};
  eye.y+=1;
  state.effects=[eye];
  const model=present(state).effects[0];
  assert.equal(model.elevated,true);
  for(const key of ['owner','next','ends'])assert.ok(!(key in model));
  assert.deepEqual(present(state,{opaqueAt:()=>true}).effects,[]);
  assert.deepEqual(present(state,{eye:{yaw:owner.yaw+Math.PI}}).effects,[]);
  assert.deepEqual(present(state,{groundArtSight:()=>false}).effects,[]);
  state.effects.push({kind:'smoke',id:'veil',burst:true,radius:4,ends:15,
    x:(owner.x+eye.x)/2,y:owner.y+1.1,z:(owner.z+eye.z)/2});
  assert.deepEqual(present(state).effects,[]);
  state.effects.pop();
  eye.ends=state.time+.005;
  assert.deepEqual(present(state).effects,[]);
  const g=createGame({mode:'private',variant:'ancient-assault'}),warden=g.players[1];
  Object.assign(g,{time:5,tick:320,phase:'live'});
  warden.input={seq:1,tool:true,yaw:warden.yaw};
  tickCombat(g,1/64,false);
  const chime=g.effects.find(e=>e.kind==='chime');
  assert.ok(chime);
  // Face down toward the wire so both posts are in the same view.
  Object.assign(owner,warden,{id:'p0',pitch:-.36});
  state.effects=[chime];
  assert.deepEqual(ids(present(state,{opaqueAt:()=>false}).effects),[chime.id]);
  assert.deepEqual(present(state,{opaqueAt:(_,point)=>point.x===chime.ax}).effects,[]);
});

const grounded={groundArtSight:()=>true,inOverheadFrame:()=>true};
const nearby=base(-42,-79);
const pickup=(type,extra={})=>({id:type,kind:'pickup',type,team:-1,...nearby,expires:7,...extra});
const dropped=()=>({id:'equipment',kind:'drop',team:-1,...nearby,weapon:'rifle',ends:7,gun:{mag:6}});

test('a full turn in either faction keeps visible wave, camp and supplies while removing personal details',()=>{
  for(const team of [0,1]){
    const {state,owner}=fixture();owner.team=team;
    state.players.push(player('rival',1-team,clear));
    state.creeps=['ranged','melee','siege'].map(type=>({...creep(clear),id:type,type,team:1-team,
      targetId:'secret',windupEnd:5.25,origin:'camp'}));
    state.field=[
      {id:'camp-body',kind:'neutral',team:-1,type:'medium',hp:310,state:'engaged',windupEnd:6,targetId:'secret',...nearby},
      pickup('ammo',{id:'lane-ammo-1',charge:1,expires:undefined}),
      pickup('armor',{id:'gear-drop-2',charge:1,expires:undefined}),
      pickup('medpack'),pickup('dressing'),pickup('crest'),pickup('reform',{bearer:'secret'}),pickup('aegis'),pickup('horn')
    ];
    state.effects=[dropped(),{id:'device',kind:'eye',team:1-team,...clear,hp:1,ends:20}];
    const witnessedBodies=new WeakSet();
    const yaw=owner.yaw;
    for(let step=0;step<16;step++){
      owner.yaw=yaw+step*Math.PI/8;
      const eye={yaw:owner.yaw+Math.PI,pitch:step%2?1.3:0,fov:32};
      const view=present(state,{...grounded,eye,witnessedBodies});
      assert.deepEqual(ids(view.players),[owner.id]);
      assert.deepEqual(ids(view.creeps),ids(state.creeps));
      assert.deepEqual(ids(view.field),ids(state.field));
      assert.deepEqual(view.effects,[{id:'equipment',kind:'drop',team:-1,...nearby,weapon:'rifle'}]);
      for(const row of [...view.creeps,...view.field]){
        assert.equal(witnessedBodies.has(row),false);
        for(const key of ['targetId','windupEnd','lastFired','state','expires','bearer','origin'])assert.ok(!(key in row),key);
      }
    }
  }
});

test('the actual held scene and a nearer passing actor can hide a tell without erasing the body or case',()=>{
  const {state,owner}=fixture(),witnessedBodies=new WeakSet();
  state.creeps=[{...creep(clear),windupEnd:5.25}];
  state.field=[pickup('ammo')];
  const options={...grounded,witnessedBodies};
  const direct=present(state,options).creeps[0];
  assert.equal(direct.windupEnd,5.25);assert.equal(witnessedBodies.has(direct),true);
  const heldRoot=new T.Group(),heldCamera=new T.PerspectiveCamera(60,16/9,.01,50);
  const mesh=new T.Mesh(new T.BoxGeometry(2,2,.05),new T.MeshBasicMaterial());mesh.position.z=-.3;heldRoot.add(mesh);
  const blocked=opts=>{
    const view=present(state,{...options,...opts});
    assert.deepEqual(ids(view.creeps),['enemy-wave']);assert.deepEqual(ids(view.field),['ammo']);
    assert.ok(!('windupEnd' in view.creeps[0]));assert.equal(witnessedBodies.has(view.creeps[0]),false);
  };
  blocked({heldRoot,heldCamera});mesh.geometry.dispose();mesh.material.dispose();
  blocked({opaqueAt:undefined});
  state.players.push(player('passing',0,base((owner.x+clear.x)/2,(owner.z+clear.z)/2)));
  blocked({});
  state.players.pop();
  const fresh=present(state,options).creeps[0];assert.equal(witnessedBodies.has(fresh),true);
});

test('ordinary packet gaps preserve current ground rows only and expire items against the displayed clock',()=>{
  const {state}=fixture(),witnessedBodies=new WeakSet();
  state.creeps=[{...creep(clear),windupEnd:5.4}];
  state.field=[pickup('ammo',{expires:5.25}),pickup('armor',{id:'gear-drop-1',charge:1,expires:undefined})];
  state.players.push(player('rival',1,clear));state.effects=[{...dropped(),ends:5.25},{id:'eye',kind:'eye',hp:1,team:1,ends:8,...clear}];
  const frame=age=>present(state,{...grounded,witnessedBodies,opaqueAt:()=>false,now:100+age});
  for(const age of [0,149,150,151,249,250,499]){
    const view=frame(age),personal=age<=150;
    assert.deepEqual(ids(view.creeps),['enemy-wave']);assert.equal(witnessedBodies.has(view.creeps[0]),personal);
    assert.equal('windupEnd' in view.creeps[0],personal);
    assert.deepEqual(ids(view.players),personal?['p0','rival']:['p0']);
    assert.deepEqual(ids(view.field),age<250?['ammo','gear-drop-1']:['gear-drop-1']);
    assert.deepEqual(ids(view.effects),personal?['equipment','eye']:age<250?['equipment']:[]);
  }
  for(const age of [-1,500,501,Infinity])assert.equal(frame(age),null);
  state.creeps=[];state.effects=[];state.field=[];
  const removed=frame(151);
  assert.deepEqual([...removed.creeps,...removed.effects,...removed.field],[]);
});

test('both ground rays, the overhead frame and the participant scope still gate every current body',()=>{
  const {owner,state}=fixture();
  state.creeps=[creep(nearby)];state.field=[pickup('ammo')];state.effects=[dropped()];
  const drawn=opts=>{
    const view=present(state,{...grounded,now:360,eye:{y:owner.y+eyeHeight(owner)+.1,yaw:owner.yaw+Math.PI},...opts});
    return view&&ids([...view.creeps,...view.field,...view.effects]);
  };
  assert.deepEqual(drawn(),['enemy-wave','ammo','equipment']);
  for(const groundArtSight of [o=>o.y===owner.y+eyeHeight(owner),o=>o.y!==owner.y+eyeHeight(owner),()=>undefined])
    assert.deepEqual(drawn({groundArtSight}),[]);
  assert.deepEqual(drawn({inOverheadFrame:()=>false}),[]);
  assert.equal(drawn({ownView:false}),null);
  owner.flashUntil=8;assert.equal(drawn(),null);delete owner.flashUntil;
  owner.connected=false;assert.equal(drawn(),null);owner.connected=true;
  state.observerId='someone-else';assert.equal(drawn(),null);state.observerId=owner.id;
  state.effects.push({kind:'smoke',id:'veil',burst:true,radius:4,ends:15,...nearby,y:nearby.y+1});
  assert.deepEqual(drawn(),[]);state.effects.pop();
  for(const row of [...state.creeps,...state.field,...state.effects])Object.assign(row,behind);
  assert.deepEqual(drawn(),[]);
  const tower=BUILDINGS[0];
  Object.assign(owner,base(tower.x-3,tower.z));
  for(const row of [...state.creeps,...state.field,...state.effects])Object.assign(row,base(tower.x+3,tower.z));
  state.structures=[{...tower,hp:200}];assert.deepEqual(drawn(),[]);
  state.structures[0].hp=0;assert.deepEqual(drawn(),['enemy-wave','ammo','equipment']);
  Object.assign(owner,base(-62,-21));
  for(const row of [...state.creeps,...state.field,...state.effects])Object.assign(row,base(-50,-21));
  assert.deepEqual(drawn(),[]);
});

test('spent, dead or malformed entries do not survive a live turn',()=>{
  const {state}=fixture();
  state.creeps=[{...creep(clear),hp:0},{...creep(clear),state:'dead'}];
  state.field=[pickup('ammo',{charge:0}),pickup('dressing',{taken:true}),pickup('crest',{active:false}),
    pickup('reform',{expires:4}),pickup('unknown'),pickup('armor',{x:NaN}),pickup('aegis',{hp:0}),
    {kind:'neutral',type:'medium',id:'sleeping',hp:200,state:'waiting',...clear}];
  state.effects=[{weapon:'unknown'},{ends:Infinity},{taken:true},{ends:5},{active:false},{x:NaN}].map(p=>({...dropped(),...p}));
  const view=present(state,grounded);
  assert.deepEqual([...view.creeps,...view.field,...view.effects],[]);
});

test('a real dropped equipment packet is drawable directly under the owner without projecting inventory',()=>{
  const g=createGame({seed:301}),p=g.players[0];
  Object.assign(g,{time:5,tick:320,phase:'live'});
  Object.assign(p,fixture().owner,{slot:'primary',primary:{id:'rifle',mag:17,reserve:40,groundTime:20},
    input:{seq:1,drop:true,yaw:0,pitch:0}});
  tickCombat(g,1/64,false);
  const state={...snapshot(g,p.id),matchId:'equipment'};
  const row=state.effects.find(e=>e.kind==='drop');
  assert.ok(row);assert.ok(Math.hypot(p.x-row.x,p.z-row.z)<.01);
  const view=present(state,{...grounded,eye:{pitch:1.4}});
  assert.deepEqual(view.effects.find(e=>e.id===row.id),
    {id:row.id,kind:'drop',team:row.team,x:row.x,y:row.y,z:row.z,weapon:'rifle'});
});

test('the actual walk predictor can cross the personal limit during a run or jump without losing grounded rows',()=>{
  for(const motion of ['walk','run','jump']){
    const {owner,state}=fixture(),walk=createOwnerWalk(),home=FOUNTAINS[0];
    const jumping=motion==='jump',speed=motion==='run'?8.4:jumping?0:4.8;
    Object.assign(owner,base(home.x,home.z),{yaw:Math.PI/2,vx:speed,vz:0,grounded:!jumping,vy:jumping?4.5:0});
    if(motion==='run')owner.fountainRun={until:10};
    const axes={yaw:0,mx:jumping?0:1,mz:0};
    const target=base(owner.x+4,owner.z);
    state.players.push(player('rival',1,target));
    state.creeps=[{...creep(target),windupEnd:5.45}];
    state.field=[pickup('ammo',target)];
    walk.receive(state,owner,0);
    for(const age of [50,150,200,250,350,499]){
      const predicted=walk.sample(state,owner,age,[{seq:1,sent:0,axes}],axes);
      const eye={...predicted,y:predicted.y+eyeHeight(owner)};
      const opts={...grounded,now:100+age,eye,opaqueAt:()=>false};
      const view=present(state,opts);
      assert.ok(view,motion+' at '+age);
      assert.deepEqual(ids(view.creeps),['enemy-wave']);assert.deepEqual(ids(view.field),['ammo']);
      assert.equal(view.players.length,age<=150?2:1);
      assert.equal('windupEnd' in view.creeps[0],age<=150);
      if(age===250&&motion!=='walk'){
        assert.equal(personalOverheadFrame(owner,eye,10),false,'predicted eye actually leaves the strict personal envelope');
        // A delayed receipt can leave a prediction ahead even at low local packet age.
        const early=present(state,{...opts,now:110});
        assert.deepEqual(ids(early.creeps),['enemy-wave']);assert.deepEqual(ids(early.players),[owner.id]);
        assert.ok(!('windupEnd' in early.creeps[0]));
        assert.deepEqual(present(state,{...opts,groundArtSight:o=>o.x===owner.x&&o.y===owner.y+eyeHeight(owner)}).creeps,[]);
      }
    }
    for(const eye of [{x:owner.x+2.5},{y:owner.y+eyeHeight(owner)+2}]){
      assert.equal(present(state,{...grounded,eye}),null,'a camera detached from the participant cannot project bodies');
    }
  }
});

test('moving opposition interpolates only on a short visible segment in consecutive compatible views',()=>{
  const {state}=fixture();
  state.creeps=[{...creep(clear),windupEnd:5.4}];
  const prior=structuredClone(state);prior.tick--;prior.time-=.05;prior.creeps[0].y+=.2;
  const shown=createFrameInterpolator().sample(state,prior,.5);
  const options={...grounded,friendlyPrevious:prior,friendlyPoses:shown,opaqueAt:()=>false};
  const project=opts=>present(state,{...options,...opts}).creeps[0];
  const y=clear.y,mid=shown.creeps[0].y;
  assert.equal(project().y,mid);
  assert.equal(project({opaqueAt:(_,p)=>p.y===mid+.8}).windupEnd,undefined);
  for(const blocked of [mid,prior.creeps[0].y]){
    assert.equal(project({groundArtSight:(_,p)=>p.y!==blocked+.8}).y,y);
  }
  assert.equal(project({groundArtSight:(_,p)=>p.y!==y+.8}),undefined);
  for(const change of [{hp:0},{state:'dead'},{type:'melee'},{team:0},{y:y+3}]){
    const old=structuredClone(prior);Object.assign(old.creeps[0],change);
    assert.equal(project({friendlyPrevious:old}).y,y);
  }
  assert.equal(project({friendlyPrevious:{...prior,matchId:'different'}}).y,y);
  assert.equal(project({friendlyPrevious:{...prior,creeps:[]}}).y,y);
  assert.equal(project({friendlyPrevious:{...prior,time:state.time-.5}}).y,y);
  const flashed={...prior.players[0],flashUntil:7};
  assert.equal(project({friendlyPrevious:{...prior,players:[flashed]}}).y,y);
  const smoke={kind:'smoke',id:'veil',burst:true,radius:4,ends:15,...clear,y:y+1};
  assert.equal(project({friendlyPrevious:{...prior,effects:[smoke]}}).y,y);
  state.creeps=[];assert.equal(project(),undefined);
});
