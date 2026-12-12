import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,snapshot} from '../game/core.js';
import {tickCombat} from '../game/combat.js';
import {heightAt} from '../game/map.js';

const dt=1/64;
function place(p,x,z){Object.assign(p,{x,z,y:heightAt(x,z),yaw:0,pitch:0});}
function fixture(x,z,seat=8) {
  const game=createGame({mode:'private',seed:4361});
  Object.assign(game,{time:60,phase:'live',combatPulse:2});
  const actor=game.players[seat];place(actor,x,z);
  function step(input) {
    const fromX=actor.x,fromZ=actor.z;
    assert(setInput(game,actor.id,{seq:game.tick+1,yaw:0,...input}));
    game.tick++;game.time+=dt;tickCombat(game,dt);
    const event=game.events.find(e=>e.tick===game.tick&&e.type==='step'&&e.actor===actor.id);
    return {event,travel:Math.hypot(actor.x-fromX,actor.z-fromZ)};
  }
  return {game,actor,step};
}

test('running into a solid plank produces no steps and keeps the next real step available while backing away',()=>{
  const {game,actor,step}=fixture(-12.1,4.600001);
  for(let tick=0;tick<128;tick++){
    const {travel,event}=step({mz:1});assert.equal(travel,0);assert.equal(event,undefined);
  }
  assert.equal(actor.speed,4.8,'the combat speed used by moving accuracy survives the wall');
  assert.equal(actor.vz,-4.8);
  for(let tick=0;tick<64;tick++){
    const {travel,event}=step({mz:-1});
    if(travel>2.3*dt){
      assert(event);assert.equal(event.tick,game.tick);assert.equal(event.z,actor.z);
      return;
    }
    assert.equal(event,undefined);
  }
  assert.fail('never backed away from the panel');
});

test('a shallow wall slide stays quiet while a faster slide produces the ordinary scoped step',()=>{
  for(const [mx,expected] of [[.2,0],[1,2]]){
    const {game,actor,step}=fixture(-13.25,4.600001);
    place(game.players[1],-13.25,6.2);place(game.players[0],-13.25,2.75);
    let count=0,distance=0,fastest=0;
    for(let tick=0;tick<36;tick++){
      const {travel,event}=step({mz:1,mx});distance+=travel;fastest=Math.max(fastest,travel/dt);
      if(!event)continue;
      count++;assert(travel>2.3*dt);
      if(count===1){
        const projected=id=>snapshot(game,id).events.find(e=>e.id===event.id);
        assert.equal(projected(actor.id).actor,actor.id);
        assert.equal(projected('p1').actor,actor.id);
        const behind=projected('p0');assert(behind.occluded);assert.equal(behind.actor,undefined);
        assert.notDeepEqual([behind.x,behind.z],[event.x,event.z]);
        assert.equal(Math.hypot(behind.x-game.players[0].x,behind.z-game.players[0].z),3);
        assert.equal(projected('p3'),undefined);
      }
    }
    assert(distance>0);assert.equal(fastest>2.3,expected>0);assert.equal(count,expected);
    assert.equal(actor.speed,4.8);
  }
});

test('clear ground retains the existing running cadence, slow gait and landing rules',()=>{
  const run=fixture(0,0),ticks=[];
  for(let i=0;i<120;i++){const {event}=run.step({mz:1});if(event)ticks.push(event.tick);}
  assert.deepEqual(ticks,[6,33,60,87,114]);
  for(const gait of [{walk:true},{crouch:true}]){
    const f=fixture(0,0);let travel=0;
    for(let i=0;i<50;i++){const row=f.step({mz:1,...gait});travel+=row.travel;assert.equal(row.event,undefined);}
    assert(travel>0);
  }
  const jump=fixture(0,0);let airTicks=0,groundSteps=0;
  for(let i=0;i<90;i++){
    const {event}=jump.step({mz:1,jump:i===0});
    if(jump.actor.grounded){if(event)groundSteps++;}
    else {airTicks++;assert.equal(event,undefined);}
  }
  assert(airTicks>0&&groundSteps>0);
  assert.equal(jump.game.events.filter(e=>e.type==='land'&&e.actor===jump.actor.id).length,1);
});

test('braking to nominal threshold cannot add a footstep when subtracting world coordinates rounds travel up',()=>{
  // Finch's actual D14B07 position and velocity immediately before tick 1679.
  const {game,actor,step}=fixture(-81.89853694140692,74.25720771613244,0);
  Object.assign(game,{tick:1678,time:1.21875,combatPulse:0});
  Object.assign(actor,{vx:2.16436157339383,vz:-1.9675273770944535});
  const {travel,event}=step({yaw:.833,pitch:.016});
  assert.equal(actor.speed,2.2999999999999994);
  assert(travel/dt>2.3,'the same accepted motion rounds just above the cutoff in position space');
  assert.equal(event,undefined);
});
