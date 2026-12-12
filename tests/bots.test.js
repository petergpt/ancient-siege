import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,stepGame,setInput} from '../game/core.js';
import {tickBots} from '../game/bots.js';
import {initCombat,sightClear} from '../game/combat.js';
import {initSiege} from '../game/siege.js';
import {heightAt,FOUNTAINS,LANDMARKS,BUILDINGS,LANES,canStand} from '../game/map.js';
import {roadRoute,walkable} from '../game/bot-routes.js';

function scene() {
  const g={time:25,phase:'live',players:[],field:[],effects:[],events:[],inputs:{},options:{}};
  for (let i=0;i<10;i++) {
    g.players.push({kind:'player',id:'p'+i,team:+(i>=5),bot:true,yaw:0,pitch:0,input:{seq:0}});
  }
  initCombat(g);
  initSiege(g);
  return g;
}

test('assembly bots issue affordable baskets while human seats keep their input',()=>{
  const g=scene();
  g.phase='assembly';
  g.players[1].bot=false;
  g.players[1].input={seq:17,mx:1};
  tickBots(g,1/64);
  assert.deepEqual(g.players[1].input,{seq:17,mx:1});
  for (const p of g.players.filter(p=>p.bot)) {
    assert(p.input.buy);
    assert.equal(p.credits,3000);
    assert.equal(p.input.mz,0);
  }
});

test('bots commit an exposed escort plant and continue its channel after the escort leaves',()=>{
  const g=scene(),p=g.players[0],socket=g.sockets[1];
  for(const other of g.players.slice(1)){other.bot=false;other.hp=0;}
  Object.assign(p,{x:socket.x,y:heightAt(socket.x,socket.z),z:socket.z});
  socket.exposed=socket.shieldOpen=true;
  tickBots(g,1/64);
  assert.equal(p.input.interact,true);
  socket.channel={playerId:p.id};
  socket.shieldOpen=false;
  g.time+=.5;
  tickBots(g,1/64);
  assert.equal(p.input.interact,true);
  assert.equal(p.input.fire,false);
});

test('opaque smoke conceals an operator from a defending bot',()=>{
  const g=scene(),p=g.players[0],foe=g.players[5];
  g.time=65;
  for(const other of g.players){other.bot=false;}
  Object.assign(p,{bot:true,x:0,y:heightAt(0,0),z:0,yaw:Math.PI/4});
  Object.assign(foe,{x:7,z:-7,y:heightAt(7,-7)});
  g.effects.push({kind:'smoke',x:3,y:1,z:-3,burstAt:60,ends:75});
  for(let i=0;i<64;i++) {
    g.time+=1/64;
    tickBots(g,1/64);
    assert.equal(p.input.fire,false);
  }
  g.effects=[];
  let fired=false;
  for(let i=0;i<120;i++) {
    g.time+=1/64;
    tickBots(g,1/64);
    p.yaw=p.input.yaw;p.pitch=p.input.pitch;
    fired ||= p.input.fire;
  }
  assert.equal(fired,true,'the same target can be engaged after smoke clears');
});


test('each fountain has a walkable raid route to both Roshan pits and both chasms',()=>{
  const sites=LANDMARKS.filter(site=>site.kind==='pit'||site.kind==='chasm');
  assert.equal(sites.length,4);
  for(const from of FOUNTAINS){
    for(const site of sites){
      const route=roadRoute(from,site,BUILDINGS);
      let previous=from;
      for(const waypoint of route){
        assert.ok(walkable(previous,waypoint,BUILDINGS),site.id+' crosses blocked ground');
        previous=waypoint;
      }
      assert.deepEqual(previous,site);
    }
  }
});

test('a nearby plant sound turns a defender toward the socket without revealing a hidden planter',()=>{
  const g=scene(),p=g.players[0],home=g.sockets.find(s=>s.team===p.team);
  g.time=600;
  for(const q of g.players)q.bot=false;
  // Face away from the socket. The out-of-sight attacker can only be inferred
  // from the mechanical channel start. No player ID or channel is supplied.
  Object.assign(p,{bot:true,x:home.x,y:heightAt(home.x,home.z+7),z:home.z+7,yaw:Math.PI});
  home.exposed=true;
  const planter=g.players[5];
  Object.assign(planter,{x:home.x,y:heightAt(home.x,home.z),z:home.z,hp:100});
  g.effects.push({kind:'smoke',x:home.x,y:p.y+1,z:home.z+3.5,burstAt:g.time-2,ends:g.time+10});
  g.events.push({type:'plant_start',id:1,t:g.time,socket:home.id,team:1});
  let fired=false;
  for(let i=0;i<50;i++){
    g.time+=1/64;tickBots(g,1/64);
    p.yaw=p.input.yaw;p.pitch=p.input.pitch;fired ||= p.input.fire;
  }
  assert(Math.cos(p.yaw)>.7,'defender looked back toward the plant');
  assert.equal(fired,false,'a sound alone never authorizes a shot');
});

for(const [slot,mag,reserve] of [['primary',24,32],['sidearm',0,0]]){
 test('operator with '+slot+' active receives one allied magazine and returns to the rifle',()=>{
  const g=createGame({mode:'private',seed:70151});
  g.phase='live';g.time=97;g.nextWave=190;
  for(const p of g.players){p.bot=false;p.hp=0;p.respawnAt=1000;}
  const supplier=g.players.find(p=>p.team===0 && p.role==='quartermaster'),recipient=g.players[0];
  const site=LANES.mid[Math.floor(LANES.mid.length*.26)];
  for(const [p,offset] of [[supplier,0],[recipient,1]]){
    Object.assign(p,{hp:100,connected:true,x:site.x+offset,z:site.z,y:heightAt(site.x+offset,site.z),yaw:0,
      primary:{id:'rifle',mag:24,reserve:32},slot:'primary',weapon:'rifle',protectionUntil:0,rearmUntil:0});
  }
  Object.assign(recipient.primary,{mag,reserve});recipient.slot=slot;recipient.weapon=slot==='sidearm'?'pistol':'rifle';recipient.bot=true;
  setInput(g,supplier.id,{seq:1,yaw:0,pitch:0,tool:true});
  let heldTicks=0;
  for(let i=0;i<260;i++){
    stepGame(g,1/64);if(recipient.input.interact)heldTicks++;
  }
  const supplies=g.events.filter(e=>e.type==='resupply');
  assert.ok(heldTicks>=48);
  assert.deepEqual(supplies.map(e=>[e.actor,e.supplier,e.amount]),[[recipient.id,supplier.id,24]]);
  assert.equal(recipient.primary.reserve+recipient.primary.mag,mag+reserve+24);
  assert.equal(recipient.slot,'primary');
  assert.ok(!recipient.input.interact && Math.hypot(recipient.input.mx,recipient.input.mz)>.9);
});
}

test('the medic turns toward a wounded teammate and both complete a live dressing',()=>{
  const g=createGame({mode:'private',seed:77});g.phase='live';g.time=91;g.nextWave=190;
  for(const p of g.players){p.bot=false;p.hp=0;p.respawnAt=1000;}
  const medic=g.players.find(p=>p.team===0&&p.role==='medic'),patient=g.players[0];
  const site=LANES.mid.find(({x,z})=>Math.hypot(x-FOUNTAINS[0].x,z-FOUNTAINS[0].z)>14 &&
    canStand(x,z,.38,g.structures) && canStand(x+2,z,.38,g.structures) &&
    sightClear(g,{x,y:heightAt(x,z)+1.62,z},{x:x+2,y:heightAt(x+2,z)+1.23,z}));
  assert.ok(site);
  for(const [p,offset,hp] of [[medic,0,100],[patient,2,43]]){
    Object.assign(p,{hp,bot:true,connected:true,x:site.x+offset,y:heightAt(site.x+offset,site.z),z:site.z,yaw:-Math.PI/2,
      protectionUntil:0,lastDamaged:-10,primary:{id:'rifle',mag:24,reserve:96},slot:'primary',weapon:'rifle'});
  }
  // A human can hold for the bot medic, then release control to the normal
  // reserve operator during the accepted channel.
  patient.bot=false;let channelAt;
  for(let i=0;i<7*64;i++){
    stepGame(g,1/64);
    if(medic.toolChannel?.target===patient.id && !channelAt){channelAt=g.time;patient.bot=true;}
  }
  assert.ok(channelAt);
  const granted=g.events.find(e=>e.type==='dressing'&&e.actor===medic.id&&e.target===patient.id);
  assert.ok(granted && granted.amount===30,'medic completed a real two-second dressing on the teammate');
  assert.equal(patient.hp,73);assert.ok(medic.toolReadyAt>g.time);
});
