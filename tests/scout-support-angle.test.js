import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame, setInput} from '../game/core.js';
import {BOT_DIFFICULTIES, tickBots} from '../game/bots.js';
import {tickCombat, visibleEntity, sightClear} from '../game/combat.js';
import {walkable} from '../game/bot-routes.js';
import {LANES, canStand, heightAt} from '../game/map.js';

const dt = 1 / 64;
const origin = LANES.bottom[8];
const next = LANES.bottom[9];
const length = Math.hypot(next.x - origin.x, next.z - origin.z);
const forward = {x: (next.x-origin.x)/length, z: (next.z-origin.z)/length};
const side = {x:-forward.z, z:forward.x};

function place(p, along, across, anchor=origin) {
  p.x = anchor.x + along*forward.x + across*side.x;
  p.z = anchor.z + along*forward.z + across*side.z;
  p.y = heightAt(p.x,p.z);
}
function face(p, other) {
  return {yaw:Math.atan2(other.x-p.x,p.z-other.z),
    pitch:Math.atan2(other.y+1.23-p.y-1.62,Math.hypot(other.x-p.x,other.z-p.z))};
}
function setup(fired=true, partnerSide=1, anchor=origin) {
  const g = createGame({mode:'practice',difficulty:'regular',seed:70142});
  Object.assign(g, {time:25,tick:3200,phase:'live'});
  const [scout,partner] = g.players, rival = g.players[5];
  for (const p of g.players) {p.bot=false;p.hp=0;}
  for (const p of [scout,partner,rival]) p.hp=100;
  place(scout,0,0,anchor);place(partner,2,2.1*partnerSide,anchor);place(rival,16,0,anchor);
  const ownAim=face(scout,rival), allyAim=face(partner,rival);
  Object.assign(scout,ownAim);Object.assign(partner,allyAim);
  assert(setInput(g,scout.id,{seq:1,...ownAim}));
  assert(setInput(g,partner.id,{seq:1,...allyAim,fire:fired,firePress:fired?1:0,firePressTick:g.tick}));
  g.time+=dt;g.tick++;tickCombat(g,dt,false);
  assert.equal(g.events.filter(e=>e.type==='shot'&&e.actor===partner.id).length, Number(fired));
  assert(visibleEntity(g,scout,rival));assert(visibleEntity(g,scout,partner));
  assert(setInput(g,partner.id,{seq:2,...allyAim,fire:false,firePress:fired?1:0,firePressTick:g.tick-1}));
  scout.bot=true;
  return {g,scout,partner,rival};
}
function decide({g,scout}) {
  tickBots(g,dt);
  return {...scout.input};
}
function move(s) {
  s.g.tick++;s.g.time+=dt;
  const input=decide(s);
  tickCombat(s.g,dt,false);
  return input;
}
function across(point) {
  return (point.x-origin.x)*side.x+(point.z-origin.z)*side.z;
}
function locomotion(input) {
  return [input.mx,input.mz,!!input.walk,!!input.crouch];
}
function fight(input) {
  return [input.yaw,input.pitch,!!input.fire,!!input.scope,!!input.reload,input.slot,input.throw,!!input.tool];
}

test('a Scout opens the opposite side of a shooting partner on a registered walkable lane',()=>{
  for(const flank of [-1,1]){
    const run=setup(true,flank);
    const idle=setup(false,flank);
    for(let i=0;i<89;i++){
      move(run);move(idle);
      assert(canStand(run.scout.x,run.scout.z,.37,run.g.structures,run.scout.team));
      assert(visibleEntity(run.g,run.scout,run.rival));
    }
    assert(walkable(origin,run.scout,run.g.structures,run.scout.team));
    assert(-flank*across(run.scout)>2.6,'travel opposite the firing partner');
    assert(Math.hypot(run.scout.x-idle.scout.x,run.scout.z-idle.scout.z)>2,'the ordinary idle-partner response remains distinct');
  }
});

test('with the same eyes and poses, a supporting angle does not improve aim or fire before the ordinary reaction',()=>{
  const candidate=setup(true), idle=setup(false), fire=[];
  let movementChanged=false;
  // Hold geometry fixed here to isolate aim/filter clocks from accepted travel.
  for(let i=0;i<64;i++) {
    const prepared=decide(candidate), reference=decide(idle);
    assert.deepEqual(fight(prepared),fight(reference), 'fight input at tick '+i);
    if(prepared.fire)fire.push(i);
    if(JSON.stringify(locomotion(prepared))!==JSON.stringify(locomotion(reference)))movementChanged=true;
    for(const [s,input] of [[candidate,prepared],[idle,reference]]){
      s.scout.yaw=input.yaw;s.scout.pitch=input.pitch;
      s.g.tick++;s.g.time+=dt;
    }
  }
  assert(movementChanged);
  assert(fire.length>0);
  assert(fire[0]*dt>=BOT_DIFFICULTIES.regular.reaction);
});

test('ally metadata, a turned ally, death, smoke, flash and out-of-cone contact cannot select a special move',()=>{
  for(const circumstance of ['dead','disconnected','away','high aim','knife','unconfirmed','far','stale','smoke','hidden partner','flash','behind','other role']){
    const shooting=setup(true), idle=setup(false);
    for(const s of [shooting,idle]){
      switch(circumstance){
        case 'dead': s.partner.hp=0;break;
        case 'away': s.partner.yaw+=Math.PI;break;
        case 'high aim': s.partner.pitch+=.22;break;
        case 'disconnected': s.partner.connected=false;break;
        case 'knife': s.partner.slot='knife';s.partner.weapon='knife';break;
        case 'unconfirmed': s.g.events=s.g.events.filter(e=>e.type!=='shot'||e.actor!==s.partner.id);break;
        case 'hidden partner': {
          s.g.effects.push({id:'smoke',kind:'smoke',burst:true,burstAt:s.g.time-1,ends:s.g.time+8,
            x:s.partner.x,y:s.partner.y+1.35,z:s.partner.z,radius:.8});
          assert.equal(visibleEntity(s.g,s.scout,s.partner),false);
          assert.equal(visibleEntity(s.g,s.scout,s.rival),true);break;
        }
        case 'far': place(s.partner,0,21);break;
        case 'stale': s.g.time+=.515625;s.g.tick+=33;break;
        case 'smoke': {
          const x=(s.scout.x+s.rival.x)/2,z=(s.scout.z+s.rival.z)/2;
          s.g.effects.push({id:'smoke',kind:'smoke',burst:true,burstAt:s.g.time-1,ends:s.g.time+8,x,y:heightAt(x,z)+1.2,z,radius:3});
          assert.equal(visibleEntity(s.g,s.scout,s.rival),false);
          s.g.sightings[s.scout.team][s.rival.id]={id:s.rival.id,x:s.rival.x,z:s.rival.z,t:s.g.time,ends:s.g.time+1.5};
          break;
        }
        case 'flash': s.scout.flashUntil=s.g.time+1;break;
        case 'behind': s.scout.yaw+=Math.PI;break;
        case 'other role': s.scout.role='warden';break;
      }
    }
    for(let i=0;i<40;i++){
      const a=decide(shooting),b=decide(idle);
      assert.deepEqual(locomotion(a),locomotion(b),circumstance+' after '+i+' ticks');
      assert.deepEqual(fight(a),fight(b),circumstance);
      if(['smoke','flash','behind'].includes(circumstance))assert(!a.fire,circumstance);
      for(const s of [shooting,idle]){s.g.time+=dt;s.g.tick++;}
    }
  }
});


test('a committed Scout clears the supporting move on the next native input if the partner dies or loses contact',()=>{
  for(const lost of ['dead','disconnect','flash','rival smoke']){
    const active=setup(true), idle=setup(false);
    // Freeze the two eyes at the same pose so the fallback axes are directly comparable.
    let activeInput, idleInput;
    for(let i=0;i<22;i++){
      activeInput=decide(active);idleInput=decide(idle);
      for(const s of [active,idle]){s.g.time+=dt;s.g.tick++;}
    }
    assert.notDeepEqual(locomotion(activeInput),locomotion(idleInput),lost+' initial');
    for(const s of [active,idle]){
      if(lost==='dead')s.partner.hp=0;
      if(lost==='disconnect')s.partner.connected=false;
      if(lost==='flash')s.scout.flashUntil=s.g.time+1;
      if(lost==='rival smoke')s.g.effects.push({id:'obstruction',kind:'smoke',burst:true,
        x:(s.scout.x+s.rival.x)/2,y:s.scout.y+1.35,z:(s.scout.z+s.rival.z)/2,
        radius:3,burstAt:s.g.time-.1,ends:s.g.time+1});
    }
    assert.deepEqual(locomotion(decide(active)),locomotion(decide(idle)),lost+' next tick');
  }
});


test('legal current sight cannot select a blocked lateral path or a flank whose view is covered',()=>{
  // Surveyed at the south edge of the same road. Each start and all three bodies
  // are legal, but the farther side of the firing line fails a different gate.
  for(const [anchor,goal,failure] of [
    [{x:19.4247,z:78.8373},{x:19.32884659,z:82.03586407},'stand'],
    [{x:21.1747,z:79.0873},{x:21.07884659,z:82.28586407},'path'],
    [{x:16.6747,z:80.3373},{x:16.57884659,z:83.53586407},'sight'],
  ]){
    const shooting=setup(true,-1,anchor),idle=setup(false,-1,anchor);
    const {g,scout,rival}=shooting;
    assert(canStand(scout.x,scout.z,.38,g.structures,scout.team));
    assert.equal(canStand(goal.x,goal.z,.38,g.structures,scout.team),failure!=='stand');
    if(failure!=='stand')assert.equal(walkable(scout,goal,g.structures,scout.team),failure!=='path');
    if(failure==='sight')assert.equal(sightClear(g,{...goal,y:heightAt(goal.x,goal.z)+1.62},
      {x:rival.x,y:rival.y+1.23,z:rival.z}),false);
    for(let i=0;i<40;i++){
      assert.deepEqual(locomotion(decide(shooting)),locomotion(decide(idle)),failure+' at '+i);
      for(const s of [shooting,idle]){s.g.time+=dt;s.g.tick++;}
    }
  }
});
