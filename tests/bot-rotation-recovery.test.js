import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame} from '../game/core.js';
import {heightAt,canStand} from '../game/map.js';
import {rejoinRoute,walkable} from '../game/bot-routes.js';
import {tickBots} from '../game/bots.js';
import {tickCombat} from '../game/combat.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function breach(){
  const g=createGame({mode:'practice',variant:'loadout',roster:'6v6',seed:70142});
  Object.assign(g,{phase:'live',time:1400,tick:89600});
  for(const b of g.structures)if(b.lane==='mid'||b.tier===4)b.hp=0;
  for(const p of g.players)p.hp=0;
  Object.assign(g.sockets[0],{exposed:true,shieldOpen:true});
  return g;
}
function place(p,x,z,yaw){
  Object.assign(p,{hp:100,x,z,y:heightAt(x,z),yaw});
}
function advance(g,seconds){
  // Keep the public breach open. Use actual decisions and movement for every tick.
  for(let i=0;i<seconds*64;i++){
    g.time+=1/64;g.tick++;
    tickBots(g,1/64);tickCombat(g,1/64,false);
  }
}

test('a stranded Quartermaster can start an apparently clear road at the Radiant fountain corner',()=>{
  const g=createGame({mode:'practice',variant:'ancient-assault',difficulty:'recruit',seed:906});
  Object.assign(g,{phase:'live',time:706,tick:706*64});
  for(const a of g.players)Object.assign(a,{hp:0,bot:false,respawnAt:1000});
  // The route sampler skips a thin diagonal corner of the terrain cell
  // here. The first real walking step can only leave on the other side.
  const start={x:-88.02182172836599,z:71.36641371964983},p=g.players[2];
  place(p,start.x,start.z,.56);
  Object.assign(p,{hp:80,bot:true,slot:'primary',weapon:'support',primary:{id:'support',mag:36,reserve:111}});
  Object.assign(g.sockets[1],{exposed:true,shieldOpen:true});
  const [leg]=rejoinRoute(p,g.sockets[1],g.structures,p.team);
  assert(walkable(p,leg,g.structures,p.team));
  advance(g,6);
  assert(distance(start,p)>12);
  assert(distance(g.sockets[1],p)<distance(g.sockets[1],start)-10);
  assert(canStand(p.x,p.z,.34,g.structures,p.team));
});

test('a Medic on the former six-a-side rotation loop reaches the objective through the trail graph',()=>{
  const g=breach(),p=g.players[8],away=g.sockets[0];
  place(p,12.2,26.7,-2);
  assert(distance(p,away)>85);
  advance(g,32);
  assert(distance(p,away)<1.18);
  assert(p.input.interact);
});

test('the northern forest pocket has a verified bend back to the lane',()=>{
  const g=breach(),from={x:-39.3,z:-43.9,team:0},to={x:-35.1,z:-70.2};
  assert(!walkable(from,to,g.structures));
  const route=rejoinRoute(from,to,g.structures);
  assert(route.length>1);
  assert.deepEqual(route.at(-1),to);
  for(const [i,end] of route.entries())assert(walkable(i?route[i-1]:from,end,g.structures,from.team));
});

test('the team holding an armed socket fans out to reachable positions and looks back toward the site',()=>{
  const g=breach(),site=g.sockets[0];
  site.armedAt=g.time;site.fuseEnd=g.time+35;
  const guards=g.players.filter(p=>p.team===1);
  for(const p of guards)place(p,site.x,site.z,0);
  advance(g,6);
  for(const p of guards){
    assert(canStand(p.x,p.z,.34,g.structures,p.team));
    assert(walkable(p,site,g.structures,p.team));
    assert(distance(p,site)>3);
    const yaw=Math.atan2(site.x-p.x,p.z-site.z);
    assert(Math.cos(p.yaw-yaw)>.98);
  }
  assert(new Set(guards.map(p=>Math.round(p.x)+','+Math.round(p.z))).size>=4);
});

test('the southern blind corner allows a short step back before turning toward the breach',()=>{
  const g=breach(),p=g.players[2],site=g.sockets[1];
  Object.assign(g.sockets[0],{exposed:false,shieldOpen:false});
  Object.assign(site,{exposed:true,shieldOpen:true});
  for(const b of g.structures)b.hp=0;
  place(p,26.20831476075115,43.960966496978585,.36);
  const from={x:p.x,z:p.z};
  advance(g,8);
  assert(distance(p,from)>8,JSON.stringify({x:p.x,z:p.z}));
});

function loneEscort(variant,seed,seat,x,z){
  const g=createGame({mode:'practice',variant,roster:'5v5',seed});
  Object.assign(g,{phase:'live',time:201,tick:201*64});
  for(const q of g.players)q.hp=0;
  const p=g.players[seat];
  g.structures.find(b=>b.id==='tower-'+(1-p.team)+'-mid-1').hp=0;
  place(p,x,z,0);
  return {g,p};
}

test('an escort rounds the shop corner even when its first road bend is already within arrival range',()=>{
  const {g,p}=loneEscort('ancient-assault',1151414350,2,58,11);
  const corner={x:59.16,z:10.45,team:p.team};
  const route=rejoinRoute(corner,{x:24.8,z:-21.2},g.structures);
  assert(distance(corner,route[0])<1.05);
  assert(!walkable(corner,route[1],g.structures));
  advance(g,8);
  assert(p.z<0,'the escort must get around the corner and head toward mid');
  assert(canStand(p.x,p.z,.34,g.structures,p.team));
});

test('an escort backs out of the winding forest pocket and rejoins mid without a new order',()=>{
  const {g,p}=loneEscort('lane-camp',70142,7,-16.98,-20.83);
  const goal={x:-8.49,z:4.14};
  assert(!walkable(p,goal,g.structures));
  assert.deepEqual(rejoinRoute(p,goal,g.structures),[goal]);
  advance(g,8);
  assert(p.z<-28,'the way out starts by walking away from the lane');
  for(let i=0;i<20 && distance(p,goal)>=5;i++)advance(g,1);
  assert(distance(p,goal)<5,'the escort must also turn back toward mid');
  assert(canStand(p.x,p.z,.34,g.structures,p.team));
});

test('a shifting escort point on the same curved lane keeps the way out of the forest',()=>{
  const g=createGame({mode:'practice',variant:'loadout',roster:'6v6',seed:1151414350});
  Object.assign(g,{phase:'live',time:591,tick:591*64});
  for(const b of g.structures)if(b.team===1 && b.lane==='top')b.hp=0;
  for(const q of g.players)q.hp=0;
  const p=g.players[4];
  place(p,-39,-27,0);
  advance(g,18);
  assert(p.x<-70 && p.z<-35,'the escort should regain the top lane and turn toward the opposing base');
  assert(canStand(p.x,p.z,.34,g.structures,p.team));
});

function bottomEscort(seed,seat,time,start){
  const g=createGame({mode:'practice',variant:'ancient-assault',difficulty:'regular',roster:'5v5',seed});
  Object.assign(g,{phase:'live',time,tick:time*64,nextWave:time+30,combatPulse:Math.floor(time/30)});
  for(const a of g.players)Object.assign(a,{hp:0,bot:false,respawnAt:time+60});
  for(const b of g.structures)if(b.team===1&&b.lane==='bottom')b.hp=0;
  const p=g.players[seat];
  place(p,start.x,start.z,start.yaw);
  Object.assign(p,{bot:true,vx:start.vx,vz:start.vz,slot:'primary',weapon:'rifle',primary:{id:'rifle',mag:23,reserve:82}});
  return {g,p};
}

test('a pinned escort takes a clear turn out of the narrow Bottom shop corner',()=>{
  const start={x:63.26850206631714,z:14.252202237228582,yaw:1.4924368301921123,vx:-4.345471873186216,vz:-2.0388413865103576};
  const {g,p}=bottomEscort(1850895123,2,753.25,start);
  g.creeps.push({id:'ally',team:0,hp:100,kind:'creep',type:'melee',lane:'bottom',wave:24,x:74,z:22.35});
  const [leg]=rejoinRoute(p,{x:71.83,z:16.98},g.structures,p.team);
  assert(walkable(p,leg,g.structures,p.team));
  advance(g,10);
  assert(distance(start,p)>6,'remained at '+p.x+', '+p.z);
  assert(canStand(p.x,p.z,.34,g.structures,p.team));
});

test('a Bottom Trickster completes a forward step across a hairpin instead of alternating between its two sides',()=>{
  const start={x:-44.55084719173616,z:74.95477619252479,yaw:39.759915058126005,vx:-2.4329568488885838,vz:.5750834473762348};
  const {g,p}=bottomEscort(2076277269,4,709,start);
  for(const b of g.structures)if(b.team===1&&b.tier===4)b.hp=0;
  g.sockets[1].exposed=true;
  advance(g,6);
  assert(p.x>-30,'reversed at '+p.x+', '+p.z);
  assert(canStand(p.x,p.z,.34,g.structures,p.team));
});
