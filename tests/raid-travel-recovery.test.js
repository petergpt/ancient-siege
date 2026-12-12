import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,stepGame} from '../game/core.js';
import {tickBots} from '../game/bots.js';
import {tickField} from '../game/field.js';
import {walkable,roadRoute} from '../game/bot-routes.js';
import {heightAt} from '../game/map.js';

const dt=1/64;
const snag={x:44.86534155668009,z:63.139542823086046};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

function place(p,x,z){
  Object.assign(p,{x,z,y:heightAt(x,z),vx:0,vz:0});
}

function raid(){
  const g=createGame({mode:'private',seed:70151,difficulty:'regular'});
  Object.assign(g,{phase:'live',time:970,tick:100});
  for(const p of g.players)Object.assign(p,{hp:0,bot:false,respawnAt:9999});
  tickField(g,dt);
  const p=g.players[8];
  for(const id of [5,7,8]){
    const member=g.players[id];
    place(member,83.8071+id/100,73.6784);
    Object.assign(member,{hp:100,bot:member===p,slot:'primary',weapon:'rifle',primary:{id:'rifle',mag:24,reserve:96}});
  }
  // Read the Medic's native decision once, without exporting production memory.
  const set=WeakMap.prototype.set;
  let m;
  WeakMap.prototype.set=function(key,value){
    if(key===p && value && Object.hasOwn(value,'decisionAt'))m=value;
    return set.call(this,key,value);
  };
  try{tickBots(g,dt);}finally{WeakMap.prototype.set=set;}
  assert.equal(m.watch.type,'tormentor');
  const goal=m.raidRoute.at(-1);
  assert.deepEqual(m.raidRoute,[goal]);
  // Restore the measured tree-418 contact with that same raid leg still assigned.
  place(p,snag.x,snag.z);
  p.yaw=Math.atan2(goal.x-p.x,p.z-goal.z);
  m.turnSide=1;m.steerAt=0;m.decisionAt=-Infinity;
  function decide(){
    g.tick++;g.time+=dt;tickBots(g,dt);
  }
  decide();
  assert.equal(m.activity,'boss');
  assert.equal(m.goal,goal);
  assert.ok(!m.target);
  return {g,p,m,goal,decide};
}

test('the former tree-418 snag now lets the raider slide past without waiting for recovery',()=>{
  const {g,p,m,goal}=raid(),start={x:p.x,z:p.z};
  for(let i=0;i<48;i++)stepGame(g,dt);
  assert.ok(distance(start,goal)-distance(p,goal)>2.5);
  assert.ok(!m.raidWalk?.route);
  assert.equal(m.goal,goal);
});

test('a stationary raider takes a traversable road back to its existing Tormentor leg after 48 ticks',()=>{
  const {g,p,m,goal,decide}=raid(),key=m.raidKey,start={x:p.x,z:p.z};
  const road=roadRoute(p,goal,g.structures,p.team);
  assert.equal(walkable(p,goal,g.structures,p.team),false);
  assert.ok(road.length>1);
  for(const [i,end] of road.entries())assert.ok(walkable(i?road[i-1]:p,end,g.structures,p.team));

  // Supply stationary observations to the bot until the recovery deadline.
  // The former physical snag is passable now, as verified above.
  for(let i=1;i<48;i++){
    decide();
    assert.equal(distance(p,start),0);
    assert.ok(Math.hypot(p.input.mx,p.input.mz)>.98);
    assert.ok(!m.raidWalk?.route);
  }
  stepGame(g,dt);
  assert.deepEqual(m.raidWalk?.route,road.slice(0,-1));
  assert.equal(m.goal,goal);
  assert.equal(m.raidKey,key);
  for(let i=0;i<64;i++)stepGame(g,dt);
  assert.ok(distance(p,start)>3);
  assert.ok(distance(p,road[0])<distance(start,road[0])-3);
  assert.equal(m.activity,'boss');
  assert.ok(!m.target);
});

test('the no-progress threshold uses measured ground displacement',()=>{
  for(const [displacement,recovers] of [[.11,true],[.13,false]]){
    const {p,m,decide}=raid();
    for(let i=1;i<48;i++)decide();
    place(p,p.x-displacement,p.z);
    decide();
    assert.equal(!!m.raidWalk?.route?.length,recovers);
    assert.equal(m.raidWalk.x,p.x);
  }
});

test('a gap in raid travel, a new life, a new call, or a new leg starts a fresh measurement',()=>{
  for(const change of ['guard','target','life','call','leg']){
    const {g,p,m,goal,decide}=raid();
    // Hold the selected task stable to exercise a single transition at the timer boundary.
    m.decisionAt=Infinity;
    for(let i=1;i<48;i++)decide();
    if(change==='guard')m.activity='guard';
    if(change==='target')m.target={...m.watch};
    if(change==='life')p.deaths++;
    if(change==='call')m.raidKey+='-new';
    if(change==='leg')m.goal=m.raidRoute[0]={x:goal.x-.1,z:goal.z};
    decide();
    assert.ok(!m.raidWalk?.route,change);
    if(change==='target'||change==='guard'){
      m.activity='boss';m.target=null;decide();
    }
    assert.equal(m.raidWalk.checkAt,g.time+.75,change);
  }
});

test('pit positioning and a reached waypoint bypass road recovery, and an invalid road keeps its existing leg',()=>{
  for(const mode of ['pit','hold','invalid','blockedRoad']){
    const {p,m,g,decide}=raid();
    m.decisionAt=Infinity;
    if(mode==='pit')place(p,m.watch.homeX,m.watch.homeZ);
    if(mode==='hold')m.goal=m.raidRoute[0]={x:p.x+.15,z:p.z};
    if(mode==='invalid'){
      const tower=g.structures.find(b=>b.team===p.team&&b.type==='tower'&&b.tier===1);
      m.goal=m.raidRoute[0]={x:tower.x,z:tower.z};
      assert.equal(walkable(p,m.goal,g.structures,p.team),false);
      assert.deepEqual(roadRoute(p,m.goal,g.structures,p.team),[m.goal]);
    }
    if(mode==='blockedRoad'){
      const boss=g.field.find(b=>b.type==='roshan'&&b.kind==='boss');
      m.watch=boss;
      m.goal=m.raidRoute[0]={x:boss.homeX,z:boss.homeZ};
      const road=roadRoute(p,m.goal,g.structures,p.team);
      const blocked=road.findIndex((end,i)=>!walkable(i?road[i-1]:p,end,g.structures,p.team));
      assert.ok(blocked>0,'the public road has a traversable first segment and a blocked later segment');
    }
    const original=m.goal,lastSample=m.raidWalk.tick;
    for(let i=0;i<60;i++)decide();
    assert.equal(m.goal,original);
    assert.ok(!m.raidWalk?.route);
    if(mode==='pit'||mode==='hold')assert.equal(m.raidWalk.tick,lastSample);
  }
});
