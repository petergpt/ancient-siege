import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,stepGame} from '../game/core.js';
import {readInput,seatPlayer} from '../server/protocol.js';

function setup(){
  const g=createGame({mode:'private',seed:1151414350});
  const p=g.players[2];
  g.phase='live';g.time=40;g.tick=2400;g.nextWave=1e5;
  for(const teammate of g.players)teammate.bot=teammate===p;
  p._firstFireTick=2280;p._lastSeq=2399;p._lastFirePress=2310;
  p._blockedFirePress=2280;p._fireHeld=true;p._waitForFireRelease=true;
  p.input=g.inputs[p.id]={seq:2399,fire:true,yaw:0,pitch:0};
  p.protectionUntil=44;p.nextFire=39;p.credits=2340;
  const slot={playerId:p.id,name:'New guest',ack:-1};
  const send=(seq,data)=>{const normalized=readInput({seq,...data});assert(normalized);assert(setInput(g,p.id,normalized));slot.ack=seq;};
  const ticks=(n=1)=>{for(let i=0;i<n;i++)stepGame(g,1/64);};
  return {g,p,slot,send,ticks};
}
test('new guest owns a fresh input stream and the reinforced bot stops firing on transfer',()=>{
  const {g,p,slot,send,ticks}=setup();
  const gun=p.sidearm,protection=p.protectionUntil,money=p.credits,remaining=p.nextFire;
  seatPlayer(g,slot,true);
  assert.equal(p.bot,false);assert.equal(p.input,g.inputs[p.id]);assert.equal(p.input.seq,-1);assert(!p.input.fire);
  assert.equal(p.sidearm,gun);assert.equal(p.protectionUntil,protection);
  assert.equal(p.nextFire,remaining);assert.equal(p.credits,money);assert.equal(p._firstFireTick,2280);
  ticks(10);assert.equal(p.shotSerial,0);assert.equal(p.sidearm.mag,15);
  // First packet itself may contain a genuine physical press.
  send(0,{fire:true,firePress:0,firePressTick:g.tick});ticks(24);
  assert.equal(p.shotSerial,1);assert.equal(p.sidearm.mag,14);
  // Same human reconnects twice: a stale serial cannot become a second shot.
  seatPlayer(g,slot,false);seatPlayer(g,slot,true);
  send(1,{fire:true,firePress:0,firePressTick:g.tick});ticks(24);
  assert.equal(p.shotSerial,1);send(2,{fire:true,firePress:2,firePressTick:g.tick});ticks();
  assert.equal(p.shotSerial,2);
});
test('new guest keeps the current life tick and the bot’s existing gun cooldown',()=>{
  const {g,p,slot,send,ticks}=setup();
  p.nextFire=g.time+.5;
  seatPlayer(g,slot,true);
  send(1,{fire:true,firePress:1,firePressTick:2279});ticks(2);
  assert.equal(p.shotSerial,0);
  send(2,{fire:true,firePress:2,firePressTick:g.tick});ticks(2);
  assert.equal(p.shotSerial,0);ticks(40);assert.equal(p.shotSerial,0);
  send(3,{fire:true,firePress:3,firePressTick:g.tick});ticks();
  assert.equal(p.shotSerial,1);
});
test('guest who takes control of a dead bot stays protected across their own spectator press and lease',()=>{
  const {g,p,slot,send,ticks}=setup();
  p.protectionUntil=0;g.damage(p,100,g.players[5]);assert.equal(p.hp,0);
  seatPlayer(g,slot,true);
  send(1,{fire:true,firePress:1,firePressTick:g.tick});ticks(2);
  p.respawnAt=g.time+1/64;ticks();assert.equal(p.hp,100);
  const spawnShield=p.protectionUntil;
  seatPlayer(g,slot,true);ticks();send(2,{fire:true,firePress:1,firePressTick:g.tick-2});ticks(10);
  assert.equal(p.shotSerial,0);assert.equal(p.sidearm.mag,15);assert.equal(p.protectionUntil,spawnShield);
  send(3,{fire:true,firePress:3,firePressTick:g.tick});ticks();
  assert.equal(p.shotSerial,1);
});
