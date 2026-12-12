import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,snapshot,snapshotFrame} from '../game/core.js';
import {tickBots} from '../game/bots.js';
import {walkable} from '../game/bot-routes.js';
import {heightAt,LANES,canStand} from '../game/map.js';
import {tickSiege} from '../game/siege.js';

const dt=1/64;
const d=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function place(p,x,z){Object.assign(p,{x,z,y:heightAt(x,z)});}
function scene(ids=['p7'],lane='mid',team=1,variant='lane-camp',mode='practice'){
  const g=createGame({variant,mode,difficulty:'regular',seed:1065037145});
  Object.assign(g,{phase:'live',time:40,tick:4160});
  tickSiege(g,0);
  const tower=g.siegeLanes[team][lane].towers[0];
  const creep=g.creeps.find(c=>c.team!==team && c.lane===lane && c.type==='melee');
  g.creeps=[creep];
  for(const p of g.players)p.bot=ids.includes(p.id);
  const volunteers=g.players.filter(p=>p.bot);
  for(const p of volunteers){
    if(team===1 && lane==='mid')place(p,41.6818899,-35.7727187);
    else {
      // Select a standing point on this registered lane on the friendly side of the tower.
      const home=g.sockets[team];
      const points=LANES[lane].flatMap((a,i,line)=>i===0?[]:Array.from({length:50},(_,j)=>{
        const u=j/50,b=line[i-1];return {x:a.x+(b.x-a.x)*u,z:a.z+(b.z-a.z)*u};
      }));
      const point=points.find(q=>d(q,tower)>20 && d(q,tower)<35 && d(q,home)<d(tower,home) && canStand(q.x,q.z,.38,g.structures,team));
      assert(point);place(p,point.x,point.z);
    }
  }
  // A real lane body supplies both the opening and the actual damage call.
  place(creep,tower.x+4,tower.z+2);
  const brains=new Map();
  const think=()=>{
    // Observe decisions without adding a production export or actor field.
    const native=WeakMap.prototype.set;
    WeakMap.prototype.set=function(key,value){
      if(key?.kind==='player' && value && Object.hasOwn(value,'decisionAt'))brains.set(key,value);
      return native.call(this,key,value);
    };
    try{tickBots(g,dt);}finally{WeakMap.prototype.set=native;}
  };
  const advance=(ticks=11)=>{g.tick+=ticks;g.time+=ticks*dt;think();};
  const hit=()=>assert.equal(g.damage(tower,8,creep),8);
  return {g,tower,creep,volunteers,brains,think,advance,hit};
}

test('a real escorted outer debit sends one Dire mid volunteer down a walkable short road; the shared and recipient views stay ordinary',()=>{
  const {g,tower,creep,volunteers:[p],brains,think,advance,hit}=scene();
  think();const m=brains.get(p);
  assert.equal(m.activity,'escort');assert.equal(m.outerSeen.hp,1200);
  hit();advance();assert.equal(m.activity,'outer-defense');
  const duty=m.outerDuty;
  assert.equal(duty.towerId,tower.id);assert.equal(duty.until,g.time+10);
  let previous=p,length=0;
  for(const point of duty.route){assert(walkable(previous,point,g.structures,p.team));length+=d(previous,point);previous=point;}
  assert(length>40 && length<48);assert(p.input.mx || p.input.mz);
  const exposed=[...g.players.map(q=>snapshot(g,q.id)),snapshotFrame(g),...g.events];
  for(const state of exposed)assert.doesNotMatch(JSON.stringify(state),/outerSeen|outerDuty|outer-defense/);
  creep.hp=0;tower.shieldOpen=false;advance();
  assert.equal(m.outerDuty,duty);assert.equal(m.activity,'outer-defense');
  // Continue real decision cadence; no further debit occurs while the shield is up.
  for(let i=0;i<58;i++)advance();
  assert.equal(m.outerDuty,null);assert.equal(m.activity,'escort');
});

test('the analogous Radiant defender can answer, and two free bots never abandon a wing together',()=>{
  const mirror=scene(['p2'],'mid',0);
  mirror.think();mirror.hit();mirror.advance();
  assert.equal(mirror.brains.get(mirror.volunteers[0]).activity,'outer-defense');
  const wing=scene(['p1','p4'],'top',0);
  wing.think();assert(wing.volunteers.every(p=>wing.brains.get(p).lane==='top'));
  wing.hit();wing.advance();
  assert.equal(wing.volunteers.filter(p=>wing.brains.get(p).activity==='outer-defense').length,1);
  wing.hit();wing.advance();
  assert.equal(wing.volunteers.filter(p=>wing.brains.get(p).activity==='outer-defense').length,1);
});

test('Dire top takes the other flank when the first ends on solid ground; the second volunteer stays on the wing',()=>{
  const side=scene(['p5','p8'],'top',1);
  const defender=side.volunteers[0],range=d(side.tower,defender);
  assert(range<48);
  const dx=(defender.x-side.tower.x)/range,dz=(defender.z-side.tower.z)/range;
  const post={x:side.tower.x+2*dx+6*dz,z:side.tower.z+2*dz-6*dx};
  assert(!canStand(post.x,post.z,.37,side.g.structures,1));
  side.think();side.hit();side.advance();
  const responders=side.volunteers.filter(p=>side.brains.get(p).activity==='outer-defense');
  assert.equal(responders.length,1);
  const route=side.brains.get(responders[0]).outerDuty.route;
  const mirrored={x:side.tower.x+2*dx-6*dz,z:side.tower.z+2*dz+6*dx};
  const end=route.at(-1);
  assert(d(end,mirrored)<1e-8);assert(canStand(end.x,end.z,.37,side.g.structures,1));
  let previous=responders[0],length=0;
  for(const point of route){assert(walkable(previous,point,side.g.structures,1));length+=d(previous,point);previous=point;}
  assert(Math.abs(length-28.818031333)<.001);
});

test('a low tower on first observation, shield transition, missing recent samples or wrong lane cannot call a defender',()=>{
  for(const cause of ['missing baseline','still full','old sample','other lane','closed','dead tower','new life']){
    const {g,tower,volunteers:[p],brains,think,advance,hit}=scene();
    if(cause==='missing baseline')hit();
    think();
    if(cause==='other lane'){const other=g.siegeLanes[p.team].top.towers[0];other.hp-=8;other.shieldOpen=true;}
    else if(cause==='still full')tower.shieldOpen=true;
    else if(cause!=='missing baseline')hit();
    if(cause==='closed')tower.shieldOpen=false;
    if(cause==='dead tower')tower.hp=0;
    if(cause==='new life')p.deaths++;
    advance(cause==='old sample'?40:11);
    assert.notEqual(brains.get(p).activity,'outer-defense',cause);
  }
});

test('do not redirect a duel, a return or a higher-priority objective, or dispatch an unreachable or spent defender',()=>{
  for(const reason of ['visible rival','recent operator hit','defuse','plant','recall','rearm','newly protected','injured','empty guns','too far','flash','team ping']){
    const {g,tower,volunteers:[p],brains,think,advance,hit}=scene();
    think();
    switch(reason){
      case 'visible rival': {const e=g.players[2];place(e,p.x+1,p.z-1);p.yaw=Math.PI/4;break;}
      case 'recent operator hit': p.lastOperatorDamage=g.time;break;
      case 'defuse':g.sockets[p.team].armedAt=g.time;g.sockets[p.team].fuseEnd=g.time+35;break;
      case 'plant':g.sockets[1-p.team].exposed=g.sockets[1-p.team].shieldOpen=true;break;
      case 'recall':p.fieldChannel={action:'recall'};break;
      case 'rearm':p.rearmUntil=g.time+2;break;
      case 'newly protected':p.protectionUntil=g.time+2;break;
      case 'injured':p.hp=31;break;
      case 'empty guns':p.primary=null;p.sidearm.mag=0;break;
      case 'too far':place(p,tower.x+55,tower.z+10);break;
      case 'flash':p.flashUntil=g.time+2;break;
      case 'team ping':g.emit('ping',{team:p.team,x:p.x,z:p.z});break;
    }
    hit();advance();assert.notEqual(brains.get(p).activity,'outer-defense',reason);
  }
});

test('the additional T1 defender serves the Lane & camp room only',()=>{
  const variants=['lane-camp','regular','tower-race','loadout'];
  const rooms=variants.map(variant=>scene(['p7'],'mid',1,variant));
  for(const room of rooms)room.think();
  for(const room of rooms){room.hit();room.advance();}
  assert.deepEqual(rooms.map(room=>room.brains.get(room.volunteers[0]).activity),
    ['outer-defense','escort','escort','escort']);
});

test('drills with a stale Lane & camp preference retain ordinary outer-defense behavior',()=>{
  for(const mode of ['range','tour','training']){
    const room=scene(['p7'],'mid',1,'lane-camp',mode);
    room.think();room.hit();room.advance();
    assert.notEqual(room.brains.get(room.volunteers[0])?.activity,'outer-defense');
  }
});
