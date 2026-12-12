import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,snapshot,setInput} from '../game/core.js';
import {tickCombat} from '../game/combat.js';
import {heightAt} from '../game/map.js';
import {createWireEncoder,encodeState,applyStateDelta} from '../game/wire.js';
import {createDressingAudio} from '../client/dressing-audio.js';
import {contactRig,poseContact} from '../client/interaction-rig.js';

function setup(){
 const g=createGame({mode:'private'});g.time=50;g.phase='live';
 for(const p of g.players){p.bot=false;p.lastOperatorDamage=-999;}
 const medic=g.players[3],patient=g.players[0],rival=g.players[6];
 const pose=(p,x,y,z)=>Object.assign(p,{x,y,z,lift:y-heightAt(x,z),grounded:true,vy:0,vx:0,vz:0});
 const aim=()=>{medic.yaw=Math.atan2(patient.x-medic.x,medic.z-patient.z);
  medic.pitch=Math.atan2(patient.y-medic.y,Math.hypot(patient.x-medic.x,patient.z-medic.z));};
 const input=extra=>{setInput(g,medic.id,{seq:medic.input.seq+1,yaw:medic.yaw,pitch:medic.pitch,...extra});tickCombat(g,0,false);};
 const advance=t=>{g.time+=t;tickCombat(g,0,false);};
 patient.hp=48;return {g,medic,patient,rival,pose,aim,input,advance};
}
for(const dy of [0,2]){
 test('3 m Medic acquisition and continuation on '+(dy?'an elevated target':'level ground'),()=>{
   const dx=Math.sqrt(9-dy*dy),{g,medic,patient,pose,aim,input,advance}=setup();
   pose(medic,0,20,0);pose(patient,dx+.0001,20+dy,0);aim();input({tool:true});
   assert(medic.toolChannel==null);assert(medic.toolReadyAt<=g.time);
   pose(patient,dx,20+dy,0);assert.equal(Math.hypot(patient.x-medic.x,patient.y-medic.y),3);
   aim();input({tool:true});assert.equal(medic.toolChannel.target,patient.id);
   advance(.7);assert.equal(medic.toolChannel.target,patient.id);
   pose(patient,dx+.0001,20+dy,0);advance(.01);assert(medic.toolChannel==null);assert(medic.toolReadyAt>g.time+44);
   advance(1.5);assert.equal(patient.hp,48);
 });
}
test('the surveyed clear terrain stair cannot start a treatment at 2.90 planar and 3.434 spatial metres',()=>{
 const {g,medic,patient,pose,aim,input}=setup();
 pose(medic,-38,heightAt(-38,-11.400000000000006),-11.400000000000006);
 pose(patient,-40.725108600279135,heightAt(-40.725108600279135,-10.408141584355565),-10.408141584355565);
 assert(Math.abs(Math.hypot(patient.x-medic.x,patient.y-medic.y,patient.z-medic.z)-3.43390)<.00001);
 aim();input({tool:true});assert(medic.toolChannel==null);assert(medic.toolReadyAt<=g.time);
});
test('only the visible rival sees a target-free pose during the entire legal channel',()=>{
 const {g,medic,patient,rival,pose,aim,input,advance}=setup();
 pose(medic,-38,20,-42);pose(patient,-37,20,-42);pose(rival,-34,20,-44);aim();input({tool:true});
 const cache=createWireEncoder(),row=s=>s.players.find(p=>p.id===medic.id);
 const begin=encodeState(cache,snapshot(g,rival.id)).state;
 assert.equal(row(begin).dressingActive,true);assert(!row(begin).toolChannel);assert(!row(begin).target);
 advance(1.26);
 const middle=applyStateDelta(begin,encodeState(cache,snapshot(g,rival.id)).delta);assert.equal(row(middle).dressingActive,true);
 pose(rival,150,20,150);const hidden=snapshot(g,rival.id);
 assert(!('dressingActive' in row(hidden)));assert(!('x' in row(hidden)));
 pose(rival,-34,20,-44);advance(.74);
 const end=applyStateDelta(middle,encodeState(cache,snapshot(g,rival.id)).delta);
 assert.equal(row(end).dressingActive,undefined);assert.equal(patient.hp,78);
 assert(!end.events.some(e=>e.type==='dressing'));
});
test('the active palms and stowed dressing have matching contacts for both factions and perspectives',()=>{
 for(const side of [0,1]){
  const near=contactRig(side,true,null,true),far=contactRig(side,false,null,true);
  const last=near.userData.limbs[0].hand.position.clone();
  for(const t of [.15,.56,1.4]){
    for(const r of [near,far]){poseContact(r,'medic',t);assert(r.getObjectByName('Field dressing roll')?.visible);
     assert.equal(r.userData.limbs.filter(l=>l.hand.getObjectByName('Illuminated dressing glove')).length,2);}
    assert.deepEqual(near.userData.limbs[0].hand.position.toArray(),far.userData.limbs[0].hand.position.toArray());
    assert(near.userData.limbs[0].hand.position.distanceTo(last)>.001);last.copy(near.userData.limbs[0].hand.position);
  }
 }
});
test('one native loop per running, audible channel cancels promptly on fire, occlusion, death and muted cleanup',()=>{
 const nodes=[],sources=[],projections=[],param=()=>({value:0,setTargetAtTime(n){this.value=n},cancelScheduledValues(){}});
 const node=()=>({connect(v){this.to=v},disconnect(){this.disconnected=true}});
 const ctx={currentTime:0,sampleRate:8000,createBuffer:(_channels,n)=>({getChannelData:()=>new Float32Array(n)}),
  createBufferSource(){const s={...node(),start(){this.starts=(this.starts??0)+1},stop(t){this.until=t}};sources.push(s);return s;},
  createBiquadFilter(){const s={...node(),frequency:param(),Q:param()};nodes.push(s);return s;},createGain:()=>({...node(),gain:param()}),
  createStereoPanner:()=>({...node(),pan:param()})};
 const a=createDressingAudio(ctx,node(),origin=>{projections.push(origin);return {gain:origin?.x>=28?0:1,blocked:false,front:1,pan:origin?.x?-.56:0}});
 const medic={id:'m',role:'medic',hp:100,x:5,y:1,z:2,dressingActive:true};
 a.sync([medic],'listener',1,false);ctx.currentTime+=.25;a.sync([medic],'listener',1.25,true);
 assert.equal(sources.length,1);assert(sources[0].loop);assert.equal(sources[0].until,2);
 assert.equal(sources[0].to.frequency.value,2150);
 const panner=sources[0].to.to.to.to;assert.equal(panner.pan.value,0);
 for(const inactive of [{...medic,dressingActive:false},{id:'m',role:'medic'},{...medic,hp:0},{...medic,x:30}]){
  ctx.currentTime+=.1;a.sync([medic],'listener',1.3,false);
  ctx.currentTime+=.1;a.sync([inactive],'listener',1.4,false);
  assert(Math.abs(sources.at(-1).until-ctx.currentTime-.018)<1e-9);
 }
 ctx.currentTime+=.1;a.sync([medic],'m',1.5,false);assert.equal(projections.at(-1),null);a.clear();
 assert(Math.abs(sources.at(-1).until-ctx.currentTime-.018)<1e-9);
});
