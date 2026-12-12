import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,snapshot,stepGame,setInput,stoppedPlanningPing} from '../game/core.js';
import {tickBots} from '../game/bots.js';
import {projectLane} from '../game/bot-routes.js';
import {LANES,heightAt,laneAt} from '../game/map.js';
import {tickSiege} from '../game/siege.js';
import {tickReinforcements} from '../game/combat.js';
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js';
import {delayedObserverView} from './observer-harness.js';

const d=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const run=(g,ticks)=>{for(let i=0;i<ticks;i++)stepGame(g);};
function fixture(team=0,variant='regular'){
  const g=createGame({mode:'private',seed:1041,variant});
  const hero=g.players[team*5],ally=g.players[team*5+3],other=g.players[(1-team)*5];
  for(const p of [hero,ally,other])p.bot=false;
  g.time=-.75;
  const order=(p=hero)=>snapshot(g,p.id).squadOrder;
  const send=(ping,extra={})=>assert(setInput(g,hero.id,{seq:hero.input.seq+1,ping,yaw:hero.yaw,...extra}));
  return {g,hero,ally,other,send,order};
}

test('both teams can direct two allies to a lane from assembly and override it while live',()=>{
  for(const team of [0,1]){
    const {g,hero,ally,other,order,send}=fixture(team,'ancient-assault');
    assert(stoppedPlanningPing(g,hero.id,{seq:1,ping:'Top lane'}));
    assert.equal(order(),null);
    run(g,48+64*7);
    const push=order();
    assert.equal(push.actor,hero.id);
    assert.equal(push.kind,'push');assert.equal(push.lane,'top');
    assert.equal(push.members.length,2);
    assert.deepEqual(order(ally),push);
    assert.equal(order(other),null);
    assert(!Object.hasOwn(delayedObserverView(g),'squadOrder'));
    for(const id of push.members){
      const p=g.players.find(p=>p.id===id);
      assert(p.bot && p.team===team && d(p,hero)>24);
      assert(projectLane(LANES.top,p).distance<5,'accepted bot traveled on top');
    }
    send('Bottom lane');
    run(g,22);
    assert.equal(order().lane,'bottom');
    const ping=g.events.findLast(e=>e.type==='ping');
    assert.equal(ping.anchor,g.siegeLanes[1-team].bottom.towers[0].id);
    assert(!snapshot(g,other.id).events.some(e=>e.id===ping.id));
    send('Group up');run(g,20);
    assert.equal(order().lane,'bottom','existing signal cooldown also applies to orders');
  }
});

test('a group follows a moving human in distinct positions and drops absent members on the next snapshot',()=>{
  const {g,hero,send,order}=fixture();
  run(g,48);send('Group up',{mz:1});
  const start={x:hero.x,z:hero.z};
  run(g,64*6);
  const group=order();
  assert.equal(group.kind,'group');assert.equal(group.lane,null);
  assert(d(hero,start)>26);
  assert(d(hero,group)<.1,'the marker follows the leader');
  const pair=group.members.map(id=>g.players.find(p=>p.id===id));
  assert.equal(pair.length,2);
  assert(d(...pair)>1.1,'the paired slots fan out');
  for(const p of pair)assert(d(p,hero)<6,'both follow well beyond the original ping point');
  const encoder=createWireEncoder();
  const first=encodeState(encoder,snapshot(g,hero.id)).state;
  pair[0].bot=false;
  assert.deepEqual(order().members,[pair[1].id]);
  pair[1].hp=0;
  const cleared=applyStateDelta(first,encodeState(encoder,snapshot(g,hero.id)).delta);
  assert.equal(cleared.squadOrder,null);
  pair[1].hp=100;pair[1].deaths++;
  assert.equal(order(),null);
});

test('a contact reports a fixed point, while the team ammo signal keeps its own behavior',()=>{
  const {g,order,send,hero}=fixture();
  run(g,48);send(true);run(g,70);
  const contact=order();
  assert.equal(contact.kind,'contact');assert.equal(contact.members.length,2);
  send('Need ammo',{mx:1});run(g,70);
  const current=order();assert.equal(current.kind,'contact');
  assert.equal(current.x,contact.x);assert.equal(current.z,contact.z);
  assert.equal(current.until,contact.until);
  hero.hp=0;
  assert.equal(order(),null);
});

test('a real exposed lane draws a defensive rotation, with or without a human call',()=>{
  for(const call of [false,true]){
    const {g,hero,order,send}=fixture();
    Object.assign(g,{phase:'live',time:40,tick:2560});
    tickSiege(g,0);
    const tower=g.siegeLanes[0].mid.towers[0];
    const creep=g.creeps.find(c=>c.team===1 && c.lane==='mid' && c.type==='melee');
    g.creeps=[creep];g.nextWave=Infinity;
    Object.assign(creep,{x:tower.x+3,z:tower.z+2,y:tower.y});
    assert.equal(g.damage(tower,8,creep),8);
    const at=projectLane(LANES.mid,tower).progress;
    const pair=[g.players[1],g.players[2]];
    pair.forEach((p,i)=>{
      const goal=laneAt(LANES.mid,at-34-i*3);
      Object.assign(p,{...goal,y:heightAt(goal.x,goal.z)});
    });
    const before=pair.map(p=>d(p,tower));
    if(call)send('Mid lane');
    run(g,28);
    const defense=order();
    assert.equal(defense.kind,'defend');assert.equal(defense.lane,'mid');
    assert.equal(defense.actor,call?hero.id:null);
    assert.deepEqual(new Set(defense.members),new Set(pair.map(p=>p.id)));
    run(g,76);
    pair.forEach((p,i)=>assert(d(p,tower)<before[i]-4,'closing on the attacked tower'));
    tower.shieldOpen=false;assert.equal(order(),null);
  }
});

test('an open push window draws a proactive escort from the allied wave alone',()=>{
  const {g,order}=fixture();
  Object.assign(g,{phase:'live',time:45,tick:2880});
  tickSiege(g,0);
  const tower=g.siegeLanes[1].mid.towers[0];
  const creep=g.creeps.find(c=>c.team===0 && c.lane==='mid');
  g.creeps=[creep];
  const at=projectLane(LANES.mid,tower).progress;
  for(const [unit,back] of [[creep,22],[g.players[1],38],[g.players[2],47]]){
    const pos=laneAt(LANES.mid,at-back);
    Object.assign(unit,{...pos,y:heightAt(pos.x,pos.z)});
  }
  tickBots(g,1/64);
  assert.equal(order().actor,null);
  assert.equal(order().kind,'push');assert.equal(order().lane,'mid');
  assert.equal(order().members.length,2);
  g.time=order().until;
  assert.equal(order(),null);
});

test('every hero can hold forward through the inner gate on first spawn and after returning to the fountain',()=>{
  for(const respawn of [false,true]){
    const g=createGame({mode:'private',variant:'loadout',roster:'6v6'});
    g.time=30;g.phase='live';g.nextWave=Infinity;
    for(const p of g.players){
      p.bot=false;
      if(respawn){
        p.hp=0;p.respawnAt=g.time;
        setInput(g,p.id,{seq:1,yaw:Math.PI,pitch:1,viewTime:g.time-.1});
      }
    }
    if(respawn){tickReinforcements(g,1/64);run(g,3);}
    const starts=g.players.map(({x,z})=>({x,z}));
    for(const p of g.players){
      assert.equal(p.pitch,0);
      assert(setInput(g,p.id,{seq:2,mz:1,yaw:p.yaw}));
    }
    run(g,8*64);
    g.players.forEach((p,i)=>assert(d(p,starts[i])>35,p.id+' advanced '+d(p,starts[i]).toFixed(1)+' m'));
  }
});
