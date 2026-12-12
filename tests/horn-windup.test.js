import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,snapshot,snapshotFrame,stepGame} from '../game/core.js';
import {heightAt} from '../game/map.js';
import {seatPlayer} from '../server/protocol.js';

const dt=1/64;
const chasm={x:93.3012048192771,z:74.79518072289157};
const visibleSpot={x:101.02861142958965,z:76.86573308371175};
const hiddenSpot={x:99.64803154160698,z:79.66527215496134};
const place=(p,at)=>Object.assign(p,{x:at.x,y:at.y??heightAt(at.x,at.z),z:at.z,vx:0,vz:0});
function fixture(team=0){
  const g=createGame({mode:'private',seed:9001});g.phase='live';g.time=65;g.nextWave=Infinity;
  for(const p of g.players)p.bot=false;
  const carrier=g.players[team*5+2],enemies=g.players.filter(p=>p.team!==team);
  place(carrier,chasm);carrier.hornUntil=g.time+50;
  place(enemies[0],visibleSpot);place(enemies[1],hiddenSpot);
  const command=(seq,action)=>{assert.ok(setInput(g,carrier.id,{seq,...action}));stepGame(g,dt);};
  return {g,carrier,enemies,command};
}
const windup=(state)=>state.events.find(e=>e.type==='horn_windup');
for(const side of [0,1])test('both clear and terrain-hidden opposing ears receive the real interruptible Horn on side '+side,()=>{
  const f=fixture(side),[clear,covered,far,dead]=f.enemies;f.command(1,{useItem:true});
  const frame=snapshotFrame(f.g),at=p=>snapshot(f.g,p.id,frame),own=at(f.carrier);
  const exact=windup(at(clear)),anonymous=windup(at(covered));
  assert.equal(exact.actor,f.carrier.id);assert.equal(exact.x,chasm.x);assert.equal(exact.z,chasm.z);
  assert.deepEqual(windup(own),exact);assert.equal(exact.duration,2);
  assert.deepEqual(Object.keys(anonymous).sort(),['id','t','tick','type','duration','occluded','covered','x','y','z'].sort());
  assert.equal(anonymous.occluded,true);assert.equal(anonymous.covered,true);assert.equal(anonymous.id,exact.id);
  assert.ok(Math.hypot(anonymous.x-chasm.x,anonymous.z-chasm.z)>.1);
  assert.equal(anonymous.duration,2);assert.equal(f.carrier.fieldChannel.end-exact.t,2);
  assert.equal(at(covered).players.find(p=>p.id===f.carrier.id).hornUntil,undefined);
  assert.equal(windup(at(far)),undefined);
  // Active observer ears follow the selected living ally, irrespective of the dead seat's own corpse.
  dead.hp=0;dead.spectating=covered.id;const followed=snapshot(f.g,dead.id);
  assert.equal(followed.observerId,covered.id);assert.deepEqual(windup(followed),anonymous);
  dead.spectating=far.id;assert.equal(windup(snapshot(f.g,dead.id)),undefined);
  // Same event ID and coarse coordinates persist on resync, seat rejoin and listener movement.
  seatPlayer(f.g,{playerId:covered.id,ack:0},false);seatPlayer(f.g,{playerId:covered.id,ack:0},true);
  place(covered,visibleSpot);assert.deepEqual(windup(snapshot(f.g,covered.id)),anonymous);
  place(clear,hiddenSpot);assert.equal(windup(snapshot(f.g,clear.id)).actor,undefined);
  place(far,visibleSpot);assert.equal(windup(snapshot(f.g,far.id)),undefined);
  f.command(2,{mz:1});assert.equal(f.carrier.fieldChannel,null);assert.equal(windup(snapshot(f.g,covered.id)),undefined);
  place(f.carrier,chasm);place(covered,hiddenSpot);f.command(3,{useItem:true});
  const retry=windup(snapshot(f.g,covered.id));assert.ok(retry.id>anonymous.id);
  for(let i=0;i<128;i++)stepGame(f.g,dt);
  assert.equal(f.carrier.hornUntil,0);assert.equal(f.carrier.fieldChannel,null);assert.equal(windup(snapshot(f.g,covered.id)),undefined);
  for(const p of f.g.players){
    const state=snapshot(f.g,p.id),completed=state.events.filter(e=>e.type==='horn_used');assert.equal(completed.length,1);
    assert.deepEqual(Object.keys(completed[0]).sort(),['id','t','tick','type','team'].sort());assert.equal(completed[0].team,side);
    assert.deepEqual(state.waveAmplifiers[side],['top','mid','bottom']);
  }
});
test('smoke alone withholds identity while preserving clear-path Horn attenuation',()=>{
  const f=fixture(),ear=f.enemies[0];
  f.g.effects.push({id:'screen',kind:'smoke',type:'smoke',x:(chasm.x+ear.x)/2,y:1.4,z:(chasm.z+ear.z)/2,radius:4,ends:f.g.time+15});
  f.command(1,{useItem:true});const hint=windup(snapshot(f.g,ear.id));
  assert.equal(hint.occluded,true);assert.equal(hint.covered,false);assert.equal(hint.actor,undefined);
  assert.ok(!Object.hasOwn(hint,'target'));assert.ok(!Object.hasOwn(hint,'yaw'));
});
test('Horn 42m acoustic boundary uses 3D source-to-ear distance, includes 38–42m and excludes the outer surface',()=>{
  const f=fixture(),[inner,edge,outer,elevated,wiped]=f.enemies;
  // A level source/ear pair isolates the exact radial boundary from the .82m difference in body heights.
  const source={x:0,y:1.62,z:0};place(f.carrier,source);
  const offset=(p,r,y=0)=>place(p,{x:r,y,z:0});offset(inner,41.999);offset(edge,42);offset(outer,42.001);offset(elevated,40,16);
  const raw=f.g.emit('horn_windup',{actor:f.carrier.id,...source,duration:2});f.carrier.fieldChannel={action:'horn',start:raw.t,end:raw.t+2};
  const inside=windup(snapshot(f.g,inner.id));assert.ok(inside);assert.equal(inside.id,raw.id);
  for(const p of [edge,outer,elevated])assert.equal(windup(snapshot(f.g,p.id)),undefined);
  for(const p of f.enemies)p.hp=0;
  assert.equal(windup(snapshot(f.g,wiped.id)),undefined);
});
