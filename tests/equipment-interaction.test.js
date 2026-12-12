import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,snapshot,snapshotFrame} from '../game/core.js';
import {equipmentInteraction,tickCombat} from '../game/combat.js';
import {tickField} from '../game/field.js';
import {tickSiege} from '../game/siege.js';
import {heightAt} from '../game/map.js';

function fixture(team=0) {
  const s=createGame({mode:'private',seed:4320}),p=s.players[team*5],friend=s.players[team*5+1],enemy=s.players[(1-team)*5];
  Object.assign(s,{time:12,phase:'live',nextWave:Infinity});
  for(const operator of s.players){operator.bot=false;operator.input={};}
  function place(actor,x=0,z=0){Object.assign(actor,{x,z,y:heightAt(x,z),vx:0,vz:0,yaw:0,pitch:0});}
  place(p);
  function gun(reserve=60){return {id:'rifle',mag:22,reserve,groundTime:20};}
  function bag(x=.7,z=0){const e={id:'bag'+s.effects.length,kind:'satchel',x,z,y:heightAt(x,z),owner:friend.id,team,starts:s.time,ends:s.time+12,_used:[],_visits:{}};s.effects.push(e);return e;}
  function drop(x=1,z=0){const e={id:'loose'+s.effects.length,kind:'drop',x,z,y:heightAt(x,z)+.15,team:-1,gun:gun(92),weapon:'rifle',ends:s.time+15};s.effects.push(e);return e;}
  function step(n=1,field=false,siege=false){for(let i=0;i<n;i++){s.tick++;s.time+=1/64;tickCombat(s,1/64);if(field)tickField(s,1/64);if(siege)tickSiege(s,1/64);}}
  function view(viewer=p,actor=p,frame){return snapshot(s,viewer.id,frame).players.find(op=>op.id===actor.id).equipmentInteraction;}
  return {s,p,friend,enemy,place,gun,bag,drop,step,view};
}

for(const team of [0,1]){
  test('side '+team+' selects and exchanges nearest paid chassis exactly once per held press',()=>{
    const {s,p,gun,drop,bag,step,view}=fixture(team);
    p.primary={id:'smg',mag:19,reserve:75,groundTime:10};
    const loose=drop(.6),supply=bag(1.1);s.effects.reverse();
    assert.deepEqual(view(),{id:loose.id,kind:'drop',status:'ready',weapon:'rifle',mag:22,reserve:92,swap:true});
    p.input.interact=true;step();
    assert.deepEqual(p.primary,{...gun(92),groundTime:15-1/64});
    assert.equal(p.drawUntil,s.time+.55);
    const old=s.effects.find(e=>e.kind==='drop');
    assert.deepEqual(old.gun,{id:'smg',mag:19,reserve:75,groundTime:10});
    assert.equal(old.ends-s.time,10);
    assert.equal(view(),undefined);
    step(60);
    assert.equal(s.events.filter(e=>e.type==='pickup').length,1);
    assert.equal(supply._used.length,0);
    p.input.interact=false;step();assert.equal(view().id,old.id);
  });

  test('side '+team+' holds a nearer bag for 48 ticks, only one capped transfer per ally and no concurrent loose gun swap',()=>{
    const {s,p,friend,place,gun,bag,drop,step,view}=fixture(team);
    const loose=drop(1.1),supply=bag(.5);p.primary=gun(92);friend.primary=gun(36);place(friend,-.2);
    assert.deepEqual(view(),{id:supply.id,kind:'satchel',status:'ready',amount:4});
    p.input.interact=true;friend.input.interact=true;step();
    const start=s.time;
    assert.deepEqual(view(),{id:supply.id,kind:'satchel',status:'holding',amount:4,start,end:start+.75});
    step(47);assert.equal(p.primary.reserve,92);assert.equal(friend.primary.reserve,36);
    step();
    assert.equal(p.primary.reserve,96);assert.equal(friend.primary.reserve,60);
    assert.equal(view().status,'used');assert.equal(loose.gun.mag,22);
    assert.equal(s.events.filter(e=>e.type==='pickup').length,0);
    step(52);
    assert.equal(s.events.filter(e=>e.type==='resupply').length,2);
    p.input.interact=false;step();assert.equal(view().id,loose.id);
  });
}

test('missing primary, full, previously supplied and hostile bags offer individual reasons, and usable gear wins over any refused bag',()=>{
  const {s,p,gun,bag,drop,view}=fixture();
  const supply=bag(.1);
  assert.equal(view().status,'no-primary');p.primary=gun(96);assert.equal(view().status,'full');
  supply._used.push(p.id);assert.equal(view().status,'used');
  supply.team=1;assert.deepEqual(view(),{id:supply.id,kind:'satchel',status:'enemy'});
  const loose=drop(1.5);assert.equal(view().id,loose.id);
  p.primary=null;assert.equal(view().swap,false);
  supply.ends=s.time;loose.x=1.65;assert.equal(view(),undefined);
  loose.x=1.649;assert.equal(view().id,loose.id);
  loose.ends=s.time;supply.x=1.6;supply.team=p.team;supply.ends=s.time+1;assert.equal(view().status,'used');
  supply.x=1.6001;assert.equal(view(),undefined);
});

test('same-distance equipment selection is stable under effect reordering; reserve and progress stay private including dead teammate spectating',()=>{
  const {s,p,friend,enemy,place,gun,bag,drop,step,view}=fixture();
  p.primary=gun();const loose=drop(.5),supply=bag(-.5);supply.id='a';loose.id='z';
  assert.equal(view().id,'a');s.effects.reverse();assert.equal(view().id,'a');
  place(enemy,0,3);p.input.interact=true;step();
  friend.hp=0;friend.spectating=p.id;
  const frame=snapshotFrame(s);
  assert.equal(view(p,p,frame).status,'holding');
  for(const viewer of [friend,enemy]){
    assert.equal(view(viewer,p,frame),undefined);
    const state=snapshot(s,viewer.id,frame);assert(!JSON.stringify(state.effects).includes('_visits'));
    assert(!JSON.stringify(state.effects).includes('_used'));
  }
  p.connected=false;assert.equal(equipmentInteraction(s,p),null);
  p.connected=true;s.paused=true;assert.equal(view(),undefined);
  s.paused=false;s.phase='ended';assert.equal(view(),undefined);
});

test('opaque cover suppresses the remote destroy and loose-gear cues, preserving established ally refill range',()=>{
  const {p,gun,bag,drop,place,view}=fixture();p.primary=gun();
  // Two legal ground points 1.59 m apart on opposite sides of tree-1.
  place(p,-31.577857722322378,104.56323655078782);
  const supply=bag(-30.10888926562943,105.17170320824832);
  assert.equal(view().status,'ready');
  supply.team=1;assert.equal(view(),undefined);
  drop(supply.x,supply.z);assert.equal(view(),undefined);
});

test('release resets the hold; destruction at the final tick cancels transfer',()=>{
  const {s,p,gun,bag,step,view}=fixture();p.primary=gun();
  const supply=bag();p.input.interact=true;step(48);assert.equal(p.primary.reserve,60);
  p.input.interact=false;step();assert.equal(view().status,'ready');
  p.input.interact=true;step(48);assert.equal(p.primary.reserve,60);
  supply.ends=s.time+1/64;step();
  assert.equal(view(),undefined);assert.equal(p.primary.reserve,60);assert(!s.events.some(e=>e.type==='resupply'));
});

test('a real Watcher capture takes precedence over overlapping gear for its whole press',()=>{
  const {s,p,place,drop,bag,gun,view,step}=fixture();
  const watcher=s.field.find(e=>e.type==='watcher');place(p,watcher.x,watcher.z);p.primary=gun();
  drop(p.x,p.z);bag(p.x,p.z);assert.equal(view(),undefined);
  p.input.interact=true;step(1,true);assert.equal(p.fieldChannel.action,'watcher');step(129,true);
  assert.equal(watcher.owner,p.team);assert.equal(view(),undefined);
  assert(!s.events.some(e=>e.type==='resupply'||e.type==='pickup'));
  p.input.interact=false;step(1,true);assert.ok(view());
});

test('an armed socket takes precedence over nearby salvage while defusing; an unarmed friendly socket permits salvage',()=>{
  const {s,p,place,drop,view,step}=fixture();const b=s.sockets[p.team];
  place(p,b.x+1,b.z);const loose=drop(p.x,p.z);
  assert.equal(view().id,loose.id);
  b.armedAt=s.time;b.fuseEnd=s.time+35;assert.equal(view(),undefined);
  p.input.interact=true;step(1,false,true);assert.equal(b.channel?.type,'defuse');
  assert.equal(p.primary,null);
});

test('an enemy shot that destroys the satchel on its completion tick prevents the refill',()=>{
  const {s,p,enemy,place,gun,bag,step,view}=fixture();
  p.primary=gun();place(p,1,0);place(enemy,0,2);
  const supply=bag(0,0);
  p.input.interact=true;step(48);
  assert.equal(view().end,s.time+1/64);assert.equal(p.primary.reserve,60);
  const distance=Math.hypot(supply.x-enemy.x,supply.z-enemy.z);
  enemy.input={seq:1,yaw:0,pitch:Math.atan2(supply.y+.2-(enemy.y+1.62),distance),fire:true};
  step();assert(s.events.some(e=>e.type==='shot'&&e.actor===enemy.id));
  assert(!s.effects.includes(supply));assert.equal(p.primary.reserve,60);assert.equal(view(),undefined);
  assert(!s.events.some(e=>e.type==='resupply'));
});

test('smoke bars a hostile satchel hint and gun salvage while leaving a friendly supply within reach usable',()=>{
  const {s,p,gun,bag,drop,view}=fixture();p.primary=gun();const loose=drop(.8),supply=bag(.5);
  supply.team=1;assert.equal(view().id,loose.id);
  s.effects.push({id:'dense',kind:'smoke',x:.3,y:p.y+.7,z:0,burst:true,radius:4,ends:s.time+10});
  assert.equal(view(),undefined);supply.team=0;assert.equal(view().id,supply.id);
});
