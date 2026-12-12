import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,stepGame} from '../game/core.js';
import {BOT_DIFFICULTIES,committedSquad,tickBots} from '../game/bots.js';
import {duelFootwork,planDuelMove} from '../game/bot-gunfight.js';
import {projectLane,walkable} from '../game/bot-routes.js';
import {tickCombat,visibleEntity} from '../game/combat.js';
import {heightAt,LANES,laneAt} from '../game/map.js';
import {issueOrder} from '../game/squad-orders.js';

const dt=1/64,skill=BOT_DIFFICULTIES.regular;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function race(time){
  const g=createGame({mode:'practice',variant:'tower-race',seed:2,difficulty:'regular'});
  Object.assign(g,{phase:'live',time,tick:time*64,nextWave:999});
  for(const p of g.players)Object.assign(p,{hp:0,bot:false,respawnAt:999});
  return g;
}
function place(p,x,z){
  return Object.assign(p,{x,z,y:heightAt(x,z),yaw:Math.PI/4,hp:100,grounded:true,
    protectionUntil:0,toolReadyAt:999,slot:'primary',weapon:'rifle',
    primary:{id:'rifle',mag:16,reserve:96},utility:[]});
}
function crossing(seat){
  const g=race(40);
  const p=place(g.players[seat],-9,9),mate=place(g.players[(seat+1)%5],-10,7),foe=place(g.players[5],0,0);
  Object.assign(p,{bot:true,lastFired:g.time-.1,burst:8});
  Object.assign(mate,{hp:60,reloadUntil:g.time+1});
  assert(visibleEntity(g,p,foe));
  const m={seat,activity:'escort',targetSince:g.time-1,phase:0};
  const decide=(extra={},target=foe)=>planDuelMove(g,p,{...m,...extra},target,skill);
  return {g,p,mate,foe,m,decide};
}

test('Mid Rush opens with mirrored wings, a central Warden and room for each gun',()=>{
  const g=createGame({mode:'practice',variant:'tower-race',singleLane:true,seed:350001,difficulty:'regular'});
  // Measure the live formation on the straight stretch before the first sighting.
  while(g.time<14)stepGame(g);
  const sides=[{},{}];
  for(const p of g.players){
    const {progress}=projectLane(LANES.mid,p);
    const c=laneAt(LANES.mid,progress),r=laneAt(LANES.mid,progress,1);
    const lateral=(p.x-c.x)*(r.x-c.x)+(p.z-c.z)*(r.z-c.z);
    sides[p.team][p.role]=p.team?-lateral:lateral;
  }
  const roles=['scout','quartermaster','warden','medic','trickster'];
  for(const side of sides){
    assert(Math.abs(side.warden)<.25);
    for(let i=1;i<roles.length;i++)assert(side[roles[i]]-side[roles[i-1]]>1.2);
  }
  for(const role of roles)assert(Math.abs(sides[0][role]-sides[1][role])<.25,role);
});

test('the same visible firefight leads to a flank, a tower guard or cover for the reloading ally',()=>{
  for(const seat of [0,1,2,3,4]){
    const {g,p,mate,foe,decide}=crossing(seat);
    const move=decide();
    assert(move?.roleStep,p.role);
    assert(walkable(p,move.goal,g.structures,p.team));
    if(p.role==='scout'||p.role==='trickster'){
      assert.equal(move.roleStep,'flank');
      assert(distance(move.goal,foe)<distance(p,foe)-1);
      assert(distance(move.goal,mate)>distance(p,mate)+2);
    }else if(p.role==='warden'){
      assert.equal(move.roleStep,'guard');
      const post=g.siegeLanes[p.team].mid.towers[0];
      assert(distance(move.goal,post)<distance(p,post)-1);
    }else{
      assert.equal(move.roleStep,'cover');
      assert(distance(move.goal,foe)>distance(mate,foe)+2);
      assert(distance(move.goal,mate)<5);
    }
  }
});

test('role steps wait for a real shot and yield to human calls, lost sight, flashes and ordinary self-preservation',()=>{
  for(const seat of [0,1,2,3,4]){
    const {p,foe,mate,g,decide}=crossing(seat);
    const prior=decide();
    assert(prior);
    assert.equal(decide({duelMove:prior}),prior);
    assert.equal(decide({targetSince:g.time}),null);
    assert.equal(decide({duelMove:prior},null),null);
    assert.equal(decide({duelMove:prior,squad:{caller:mate}}),null);
    if(prior.partner){
      mate.hp=0;
      assert.equal(decide({duelMove:prior}),null);
      mate.hp=60;
    }
    assert.equal(decide({leavingTower:true}),null);
    assert.equal(decide({supportAngle:{opponent:foe.id}}),null);
    p.flashUntil=g.time+1;
    assert.equal(decide({duelMove:prior}),null);
    p.flashUntil=0;
    p.lastFired=g.time-2;
    assert.equal(decide(),null);
    p.lastFired=g.time-.1;
    p.reloadUntil=g.time+1.5;
    const retreat=decide({duelMove:prior});
    assert(!retreat?.roleStep);
    assert(retreat && distance(retreat.goal,foe)>distance(p,foe));
  }
});

test('solo wings, allied calls and hostile tower coverage take priority over a new attack angle',()=>{
  const {g,p,mate,foe,decide}=crossing(4);
  mate.hp=100;
  mate.reloadUntil=0;
  assert.equal(decide(),null,'a passing runner is not a firefight');
  mate.lastFired=g.time-.25;
  assert.equal(decide().roleStep,'flank');
  mate.hp=0;
  assert.equal(decide(),null);
  mate.hp=60;
  for(const variant of ['ancient-assault','regular','loadout','lane-camp']){
    g.options.variant=variant;
    assert.equal(decide(),null);
  }
  g.options.variant='tower-race';
  place(p,-4,4);place(foe,7,-7);place(mate,-5,2);
  assert(visibleEntity(g,p,foe));
  assert.equal(decide(),null);
});

test('role movement keeps the normal planted shots and chooses a new angle only on a strafe',()=>{
  const {p,m,g,decide}=crossing(4);
  const duelMove=decide(),stationary={},strafe={yaw:p.yaw};
  duelFootwork(p,{...m,duelMove},20,g.time,false,stationary,false);
  assert(stationary.crouch && stationary.scope && !stationary.mx && !stationary.mz);
  duelFootwork(p,{...m,duelMove},20,g.time,true,strafe,false);
  assert(strafe.mz>0 && Math.abs(strafe.mx)>.5 && !strafe.scope && !strafe.crouch);
  assert(Math.abs(Math.hypot(strafe.mx,strafe.mz)-.8)<1e-9);
});

test('a smoke screen stops the real shooter and a new sighting costs another reaction',()=>{
  for(const seat of [0,1,2,3,4]){
    const {g,p,foe}=crossing(seat);
    p.lastFired=-999;
    p.burst=0;
    function advance(ticks){
      for(let i=0;i<ticks;i++){
        g.time+=dt;g.tick++;
        tickBots(g,dt);tickCombat(g,dt,false);
      }
    }
    advance(18);
    assert.equal(p.primary.mag,16);
    advance(8);
    assert(p.primary.mag<16 && foe.hp>0,p.role);
    const rounds=p.primary.mag;
    g.effects.push({id:'screen',kind:'smoke',x:(p.x+foe.x)/2,z:(p.z+foe.z)/2,y:(p.y+foe.y)/2+1.3,
      radius:4,burst:true,resting:true,starts:g.time-2,burstAt:g.time-1,ends:g.time+5});
    assert(!visibleEntity(g,p,foe));
    advance(15);
    assert.equal(p.primary.mag,rounds);
    g.effects=[];
    assert(visibleEntity(g,p,foe));
    advance(16);
    assert.equal(p.primary.mag,rounds);
    advance(20);
    assert(p.primary.mag<rounds,p.role);
  }
});

test('after a quiet wave the bot keeps the nearby road for one life and honors a new lane call',()=>{
  for(const scenario of ['quiet','recent','redirect','respawn']){
    const g=race(161),start=72,at=laneAt(LANES.top,start),caller=g.players[0];
    const p=place(g.players[4],at.x,at.z);
    p.bot=true;
    if(scenario==='recent')p.lastFired=g.time-2;
    function advance(ticks){
      for(let i=0;i<ticks;i++){
        g.time+=dt;g.tick++;
        tickBots(g,dt);tickCombat(g,dt,false);
      }
    }
    advance(20);
    // A shot after committing must not erase the choice for this life.
    p.lastFired=g.time;
    if(scenario==='redirect'){
      caller.hp=100;
      issueOrder(g,caller,{lane:'bottom',label:'Bottom lane',inputSeq:1});
    }
    if(scenario==='respawn')p.deaths++;
    advance(3*64);
    if(scenario==='redirect'){
      const order=committedSquad(g,caller);
      assert.equal(order.lane,'bottom');
      assert.deepEqual(order.members,[p.id]);
    }
    const travel=projectLane(LANES.top,p).progress-start;
    assert(scenario==='quiet'?travel>10:travel< -8,scenario+' moved '+travel);
  }
});
