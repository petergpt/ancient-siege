import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,setInput,snapshot,snapshotFrame} from '../game/core.js';
import {eyeHeight,sightClear,tickCombat} from '../game/combat.js';
import {tickField} from '../game/field.js';
import {heightAt} from '../game/map.js';
import {overheadFieldState} from '../client/overhead-visibility.js';
import {delayedObserverView} from './observer-harness.js';

const dt=1/64;
function put(p,x,z) {
  Object.assign(p,{x,z,y:heightAt(x,z),vx:0,vz:0});
}
function scopeFixture(seat=0,type='armor') {
  const g=createGame({variant:'loadout',mode:'practice',seed:8713,difficulty:'regular'});
  Object.assign(g,{phase:'live',time:4});
  const owner=g.players[seat],victim=g.players[seat===0?5:0];
  const neighbor=g.players[seat===0?1:6];
  function advance(n=1) {
    for(let i=0;i<n;i++){g.tick++;g.time+=dt;tickCombat(g,dt,false);tickField(g,dt);}
  }
  assert(setInput(g,victim.id,{seq:1,buy:[type]}));
  advance();
  assert(victim.utility.includes(type));
  put(victim,-6,6);put(owner,1.8,6);
  assert.equal(g.damage(victim,100,owner,'rifle','head'),100);
  const bag=g.field.find(f=>f.id.startsWith('gear-drop-'));
  assert(bag);
  function look(p) {
    p.yaw=Math.atan2(bag.x-p.x,p.z-bag.z);
    p.pitch=Math.atan2(bag.y+.16-p.y-eyeHeight(p),Math.hypot(bag.x-p.x,bag.z-p.z));
  }
  function view(p) {return snapshot(g,p.id);}
  const field=s=>s?.field.find(f=>f.id===bag.id);
  return {g,owner,victim,neighbor,bag,look,field,view,advance};
}

test('both camera paths admit the current physical bag and deny opaque, flashed, distant and stale views',()=>{
  const {g,owner,neighbor,bag,look,field,view}=scopeFixture();
  look(owner);
  function overhead(state,overrides={}) {
    const eye={x:owner.x,y:owner.y+eyeHeight(owner),z:owner.z,yaw:owner.yaw,pitch:owner.pitch,fov:80,aspect:16/9};
    return overheadFieldState({...state,matchId:'local-scope-control'},owner.id,
      {eye,now:1000,receivedAt:1000,ownView:true,opaqueAt:()=>false,...overrides});
  }
  const row=field(view(owner));
  assert.deepEqual(Object.keys(row).sort(),['charge','id','kind','name','team','type','x','y','z']);
  assert.equal(row.team,-1,'the neutral marker must not identify either competing faction');
  assert.equal(row.charge,1);
  assert.equal(row.type,'armor');
  assert.match(row.id,/^gear-drop-\d+$/);
  const seenAbove=field(overhead(view(owner)));
  assert.equal(seenAbove.id,row.id);
  assert.equal(seenAbove.charge,1);
  assert.equal(field(overhead(view(owner),{opaqueAt:()=>true})),undefined);
  assert.equal(overhead(view(owner),{receivedAt:849}),null);

  const [x,z]=[owner.x,owner.z];
  put(owner,-13.329602,3.332243);look(owner);
  const eye={x:owner.x,y:owner.y+eyeHeight(owner),z:owner.z};
  assert.equal(sightClear(g,eye,{x:bag.x,y:bag.y+.24,z:bag.z}),false,'registered mid planks must physically block the ground ray');
  assert.equal(field(view(owner)),undefined);
  assert.equal(field(overhead(view(owner))),undefined);
  put(owner,x,z);look(owner);
  assert.equal(field(view(owner)).id,row.id);
  owner.flashUntil=g.time+1;
  assert.equal(field(view(owner)),undefined);
  assert.equal(overhead(view(owner)),null);
  owner.flashUntil=-1;
  g.effects.push({kind:'smoke',id:'veil',burst:true,x:(bag.x+x)/2,y:(bag.y+owner.y+1.8)/2,z:(bag.z+z)/2,radius:3,ends:g.time+4});
  assert.equal(field(view(owner)),undefined);
  assert.equal(field(overhead(view(owner))),undefined);
  g.effects.pop();
  // This surveyed radial line stays open on both sides of the range gate.
  const bearing=2*Math.PI/180;
  function atDistance(meters){
    put(owner,bag.x+meters*Math.cos(bearing),bag.z+meters*Math.sin(bearing));look(owner);
    assert(sightClear(g,{x:owner.x,y:owner.y+eyeHeight(owner),z:owner.z},
      {x:bag.x,y:bag.y+.24,z:bag.z}));
  }
  atDistance(49.99);
  assert(field(view(owner)));
  atDistance(50.01);
  put(neighbor,bag.x+1,bag.z);
  assert.equal(field(view(owner)),undefined);
  assert(field(view(neighbor)),'a physically present ally may independently see the bag');
  assert.equal(view(owner).events.some(e=>e.entity===bag.id),false);
});

for(const [seat,type] of [[0,'armor'],[5,'medpack']]){
  test('active bag channel and claim stay with claimant p'+seat+' through both delayed-observer seat unions',()=>{
    const {g,owner,neighbor,bag,field,view,advance}=scopeFixture(seat,type);
    put(owner,bag.x+1,bag.z);put(neighbor,bag.x-.9,bag.z);
    assert(setInput(g,owner.id,{seq:1,interact:true}));
    advance();
    assert.equal(owner.fieldChannel.id,bag.id);
    const activeFrame=snapshotFrame(g);
    for(const p of g.players){
      const state=snapshot(g,p.id,activeFrame),row=state.players.find(r=>r.id===owner.id);
      assert.equal(row.fieldChannel?.id===bag.id,p===owner,p.id);
      assert.equal(state.events.some(e=>e.entity===bag.id),false);
    }
    const activeDelayed=delayedObserverView(g,activeFrame);
    assert.equal(field(activeDelayed),undefined);
    assert(!JSON.stringify(activeDelayed).includes(bag.id));
    advance(48);
    assert(owner.utility.includes(type));
    const frame=snapshotFrame(g);
    for(const p of g.players){
      const state=snapshot(g,p.id,frame);
      assert.equal(field(state),undefined);
      const claims=state.events.filter(e=>e.type==='gear_claimed');
      assert.equal(claims.length,p===owner?1:0,p.id);
      if(p===owner){
        assert.equal(claims[0].actor,p.id);
        assert(!Object.keys(claims[0]).some(k=>k.startsWith('_')));
      }else{
        assert(!('armorRemaining' in state.players.find(r=>r.id===owner.id)));
      }
    }
    const final=delayedObserverView(g,frame);
    assert(!final.events.some(e=>e.type==='gear_claimed'));
    assert(!JSON.stringify(final).includes(bag.id));
    assert.equal(view(neighbor).players.find(r=>r.id===owner.id).utility.includes(type),true,
      'the existing same-team loadout remains visible independently of the private claim');
  });
}

test('same-tick corrections remove a cached bag and its tentative personal hold',()=>{
  for(const correction of ['spent','expiry','flash','smoke']){
    const {g,bag,owner,field,advance}=scopeFixture();
    put(owner,bag.x+1,bag.z);
    assert(setInput(g,owner.id,{seq:1,interact:true}));
    advance();
    const frame=snapshotFrame(g);
    const present=()=>snapshot(g,owner.id,frame);
    const hasHold=state=>state.players.find(p=>p.id===owner.id).fieldChannel?.id===bag.id;
    assert(field(present())&&hasHold(present()));
    if(correction==='spent')bag.taken=true;
    if(correction==='expiry')bag.expires=g.time;
    if(correction==='flash')owner.flashUntil=g.time+1;
    if(correction==='smoke')g.effects.push({id:'dense',kind:'smoke',burst:true,radius:3,
      x:owner.x,y:owner.y+.8,z:owner.z,ends:g.time+1});
    const current=present();
    assert.equal(current.tick,g.tick);
    assert.equal(field(current),undefined,correction);
    assert.equal(hasHold(current),false,correction);
    assert(!current.events.some(e=>e.type==='gear_claimed'),correction);
  }
});
