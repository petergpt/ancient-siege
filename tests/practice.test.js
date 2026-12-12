import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,stepGame,setInput,snapshot} from '../game/core.js';
import {walkable} from '../game/bot-routes.js';
import {canStand,heightAt} from '../game/map.js';
import {operatorRadius} from '../game/neutrals.js';

function start(mode,team){
  const g=createGame({mode,seed:243}),p=g.players[team*5];
  p.bot=false;stepGame(g);
  function act(input){setInput(g,p.id,{seq:(p.input.seq??0)+1,yaw:p.yaw,pitch:p.pitch,...input});stepGame(g);}
  function aim(t,y=.95){const dx=t.x-p.x,dz=t.z-p.z;return {yaw:Math.atan2(dx,-dz),pitch:Math.atan2((t.y??0)+y-p.y-1.62,Math.hypot(dx,dz))};}
  return {g,p,act,aim};
}
for(const team of [0,1])test('Range resolves rifle damage and free chassis swaps on team '+team,()=>{
  const {g,p,act,aim}=start('range',team);
  const target=g.players.find(q=>q.id===g._practice.targets[1]);
  for(let i=0;i<96;i++)act({...aim(target,1.38),fire:true});
  assert.ok(g.range.shots>=5);assert.ok(g.range.hits>0);assert.ok(g.range.kills>0);
  act({buy:'marksman'});assert.equal(p.primary.id,'marksman');
});
for(const team of [0,1])test('Training reaches result through movement, bullets, plant and defuse on team '+team,()=>{
  const {g,p,act,aim}=start('training',team);
  for(let i=0;i<64*150&&!g.result;i++){
    const n=g._practice.stage,t=g.lesson.goal;
    if(n===1){const e=g.players.find(v=>v.id===g._practice.target);act({...aim(e,1.25),fire:true,reload:p.primary?.mag===0});}
    else if(n===3||n===4)act({interact:true});
    else {const goal=n===5 && team===1?g._practice.tower:t;act({...aim(goal),pitch:0,mz:1});}
  }
  assert.ok(g.result?.reason.includes('Training complete'),JSON.stringify({step:g.lesson,p:{x:p.x,z:p.z,hp:p.hp},result:g.result}));
  assert.equal(snapshot(g,p.id).phase,'ended');
  const escort=g.events.find(e=>e.type==='training_escort');
  assert.ok(escort?.creeps>0&&escort.footsteps>0);
  const outcome=g.events.find(e=>e.type==='training_consequence');
  assert.equal(outcome?.choice,team===0?'pit':'tower');
  assert.equal(outcome.towerHp>0,team===1);
  assert.equal(outcome.bossAlive,team===1);
  assert.equal(outcome.aegis,team===0);
  assert.ok(g.result.time-outcome.t>=4);
  assert.equal(g.lesson.title,team===0?'Mid tower lost':'Mid tower held');
});

function innerTowerTour(){
  const {g,p,act,aim}=start('tour',0);
  const marker={x:-66.14,z:61.24};g._practice.stage=1;g._practice.guidance=[marker,{x:-52.94,z:49.36},{x:-35.78,z:30.22},g._practice.route[1]];
  g.lesson.step=2;g.lesson.goal=marker;
  const follow=()=>act({...aim(g.lesson.goal),pitch:0,mz:1});
  return {g,p,marker,follow};
}

test('the recorded glancing approach now clears the inner tower before recovery is necessary',()=>{
  const {g,p,marker,follow}=innerTowerTour();
  p.x=-66.46745053869456;p.z=62.78317849449574;p.y=heightAt(p.x,p.z);
  for(let i=0;i<40;i++)follow();
  assert(!g._practice.guidance.includes(marker));
  for(let i=0;i<64*25&&g._practice.stage===1;i++)follow();
  assert.equal(g._practice.stage,2);
});

test('a stalled tour operator gets a reachable recovery marker and completes the next landmark',()=>{
  const {g,p,marker,follow}=innerTowerTour();
  // Approach the marker squarely through a standing tower. A glancing
  // approach can now slide around the edge without the guide intervening.
  const tower=g.structures.find(b=>b.id==='tower-0-inner-1');
  const dx=tower.x-marker.x,dz=tower.z-marker.z;
  const scale=(tower.radius+operatorRadius+.005)/Math.hypot(dx,dz);
  p.x=tower.x+dx*scale;p.z=tower.z+dz*scale;p.y=heightAt(p.x,p.z);
  const startX=p.x,startZ=p.z;
  assert(canStand(p.x,p.z,operatorRadius,g.structures,p.team));
  assert(!walkable(p,marker,g.structures,p.team));
  for(let i=0;i<45;i++)follow();
  assert(Math.hypot(p.x-startX,p.z-startZ)<.12);
  assert.equal(g._practice.guidance[0],marker);
  follow();
  assert(g._practice.guidance.indexOf(marker)>0,'detour precedes the original objective');
  assert(walkable(p,g.lesson.goal,g.structures,p.team));
  for(let i=0;i<64*25&&g._practice.stage===1;i++)follow();
  assert.equal(g._practice.stage,2);
});

for(const team of [0,1])test('scripted socket transfer stops queued movement, and a new walk-away cancels for team '+team,()=>{
  const {g,p,act,aim}=start('training',team);
  for(let i=0;i<64*45&&g._practice.stage<3;i++){
    if(g._practice.stage===1){
      const enemy=g.players.find(q=>q.id===g._practice.target);act({...aim(enemy,1.25),fire:true});
    }else act({...aim(g.lesson.goal),pitch:0,mz:1});
  }
  assert.equal(g.lesson.step,4);assert.equal(g.lesson.transferTick,g.tick);
  const socket=g.sockets[1-team],arrival={x:p.x,z:p.z};
  for(let i=0;i<64;i++)act({mz:1,interact:true});
  assert.equal(Math.hypot(p.x-arrival.x,p.z-arrival.z),0);
  assert.equal(socket.channel.type,'plant');
  act({interact:true});
  const direction=Array.from({length:16},(_,i)=>Math.PI*i/8).find(yaw=>walkable(p,{x:p.x+3*Math.sin(yaw),z:p.z-3*Math.cos(yaw)},g.structures));
  assert.ok(Number.isFinite(direction));
  for(let i=0;i<42;i++)act({yaw:direction,mz:1,interact:true});
  assert.ok(Math.hypot(p.x-socket.x,p.z-socket.z)>1.5);
  assert.equal(socket.channel,null);
  assert.ok(g.events.some(e=>e.type==='channel_cancel'&&e.player===p.id));
  for(let i=0;i<42;i++)act({...aim(arrival),pitch:0,mz:1,interact:false});
  for(let i=0;i<64*5&&g.lesson.step===4;i++)act({interact:true});
  assert.equal(g.lesson.step,5);
  assert.ok(g.events.some(e=>e.type==='planted'&&e.player===p.id));
});
