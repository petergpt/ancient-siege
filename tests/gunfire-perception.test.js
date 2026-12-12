import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,stepGame,snapshot,snapshotFrame} from '../game/core.js';
import {canStand,heightAt} from '../game/map.js';

const clearRoad={x:-80,z:-76},wallRoad={x:-74,z:-78};
const ranges=[32,38,38.01,46,59.9,60,60.1];
const exactFields=['x','y','z','toX','toY','toZ'];
function place(g,p,x,z){
  assert.ok(canStand(x,z,.36,g.structures,p.team),'fixture must use standing ground');
  Object.assign(p,{x,y:heightAt(x,z),z,yaw:0,pitch:0,grounded:true,hp:100});
}
function scenario(range,cover='clear',lateral=0){
  const g=createGame({seed:714,mode:'practice'}),eye=g.players[0],shooter=g.players[5];
  for(const p of g.players)p.bot=false;
  g.time=10;g.phase='live';
  const start=cover==='wall'?wallRoad:clearRoad;
  place(g,eye,start.x,start.z);
  place(g,shooter,start.x+Math.sqrt(range**2-lateral**2),start.z+lateral);
  if(cover==='smoke'){
    g.effects.push({id:'fixture-cloud',kind:'smoke',type:'smoke',burst:true,radius:3,
      x:(eye.x+shooter.x)/2,y:(eye.y+shooter.y)/2+1.45,z:(eye.z+shooter.z)/2,ends:g.time+8});
  }
  assert.equal(setInput(g,shooter.id,{seq:1,yaw:0,pitch:.15,fire:true}),true);
  stepGame(g);
  const shot=g.events.find(e=>e.type==='shot'&&e.actor===shooter.id);
  assert.ok(shot,'normal weapon input must produce an authoritative shot');
  return {g,eye,shooter,shot};
}
const projectedShot=(state,shot)=>state.events.find(e=>e.id===shot.id);
function coarse(row,shot,observer,obscured){
  assert.ok(row,'an in-range shot must reach the authorized listener');
  const keys=['id','tick','t','type','weapon','x','y','z'];
  if(obscured)keys.push('occluded');
  assert.deepEqual(Object.keys(row).sort(),keys.sort(),'sound-only projection excludes identity, allegiance, serial and trajectory');
  assert.equal(row.occluded,obscured?true:undefined);
  for(const k of ['id','tick','t','type','weapon'])assert.equal(row[k],shot[k]);
  const dx=shot.x-observer.x,dz=shot.z-observer.z;
  const bearing=Math.round(Math.atan2(dx,dz)/(Math.PI/4))*(Math.PI/4);
  const distance=Math.max(3,Math.round(Math.hypot(dx,dz)/5)*5);
  assert.ok(Math.abs(row.x-(observer.x+Math.sin(bearing)*distance))<1e-7);
  assert.ok(Math.abs(row.z-(observer.z+Math.cos(bearing)*distance))<1e-7);
  assert.equal(row.y,observer.y+1);
}

for(const range of ranges){
  test('clear gunfire at '+range+' m preserves nearby tracers and the 60 m acoustic boundary',()=>{
    const {g,eye,shooter,shot}=scenario(range),state=snapshot(g,eye.id);
    assert.ok(Number.isFinite(state.players.find(p=>p.id===shooter.id).x),'shooter must be in direct sight');
    assert.deepEqual(state.marks,[],'gunfire alone cannot create an authorized map sighting');
    const event=projectedShot(state,shot);
    if(range<=38){
      assert.deepEqual(event,shot);
      assert.ok(exactFields.every(k=>Number.isFinite(event[k])),'nearby visible shot carries its server tracer');
    }else if(range<=60)coarse(event,shot,eye,false);
    else assert.equal(event,undefined);
  });
}
for(const cover of ['smoke','wall']){
  for(const range of [32,46,59.9,60,60.1]){
    test(cover+'-obscured gunfire at '+range+' m protects the hostile pose and marker',()=>{
      const {g,eye,shooter,shot}=scenario(range,cover),state=snapshot(g,eye.id);
      assert.equal(state.players.find(p=>p.id===shooter.id).x,undefined,'the fixture must obscure the shooter');
      assert.deepEqual(state.marks,[]);
      const event=projectedShot(state,shot);
      if(range<=60)coarse(event,shot,eye,true);
      else assert.equal(event,undefined);
    });
  }
}
test('unspotted non-cardinal gunfire has a rounded bearing and distance without promoting stale marks',()=>{
  for(const cover of ['clear','smoke']){
    const {g,eye,shot,shooter}=scenario(46,cover,-6);
    const mark={id:shooter.id,x:shooter.x-11,z:shooter.z+6,t:g.time-.8,ends:g.time+.7};
    g.sightings[eye.team][shooter.id]=mark;
    const state=snapshot(g,eye.id),event=projectedShot(state,shot);
    assert.equal(Number.isFinite(state.players.find(p=>p.id===shooter.id).x),cover==='clear');
    assert.deepEqual(state.marks,[mark]);
    coarse(event,shot,eye,cover==='smoke');
    assert.ok(Math.abs(event.z-shot.z)>2,'the quantized source must differ from the true firing angle');
  }
});
test('one shared snapshot frame scopes the same shot independently to a dead seat, its living ally and the shooter',()=>{
  const {g,eye,shooter,shot}=scenario(46);
  const owner=g.players[2];owner.hp=0;owner.spectating=eye.id;
  Object.assign(owner,{x:shooter.x,y:shooter.y,z:shooter.z});
  const frame=snapshotFrame(g);
  const dead=snapshot(g,owner.id,frame),own=snapshot(g,shooter.id,frame),living=snapshot(g,eye.id,frame);
  assert.equal(dead.observerId,eye.id);
  assert.deepEqual(projectedShot(dead,shot),projectedShot(living,shot));
  coarse(projectedShot(dead,shot),shot,eye,false);
  assert.deepEqual(projectedShot(own,shot),shot,'the firing seat receives its own authoritative tracer and serial');
  owner.spectating=shooter.id;
  assert.equal(snapshot(g,owner.id,frame).observerId,eye.id,'an opponent cannot become the dead seat’s observer');
  for(const p of g.players)if(p.team===owner.team)p.hp=0;
  assert.equal(projectedShot(snapshot(g,owner.id),shot),undefined,'a team without a living viewpoint receives no combat sound');
});
test('a covered dead-seat camera inherits its living teammate’s coarsened shot, even beside the shooter corpse position',()=>{
  const {g,eye,shooter,shot}=scenario(46,'smoke');
  const dead=g.players[1];dead.hp=0;dead.spectating=eye.id;
  Object.assign(dead,{x:shooter.x,y:shooter.y,z:shooter.z});
  const state=snapshot(g,dead.id);
  assert.equal(state.observerId,eye.id);
  assert.equal(state.players.find(p=>p.id===shooter.id).x,undefined);
  coarse(projectedShot(state,shot),shot,eye,true);
});
test('a relocated shooter and the teammate watching that shooter never receive an anonymous second local report',()=>{
  const {g,eye,shooter,shot}=scenario(46);
  const own=snapshot(g,shooter.id);
  assert.deepEqual(projectedShot(own,shot),shot);
  place(g,shooter,eye.x,eye.z);
  assert.equal(projectedShot(snapshot(g,shooter.id),shot),undefined);
  const spectating=g.players[6];spectating.hp=0;spectating.spectating=shooter.id;
  const state=snapshot(g,spectating.id);
  assert.equal(state.observerId,shooter.id);
  assert.equal(projectedShot(state,shot),undefined);
});
