import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,stepGame} from '../game/core.js';
import {readInput,seatPlayer} from '../server/protocol.js';

function fixture(){
  const g=createGame({mode:'private',seed:2342}),p=g.players[0];
  g.time=40;g.phase='live';g.nextWave=1e5;
  for(const n of g.players)n.bot=false;
  for(const b of g.structures)b.nextShot=1e5;
  p.credits=9000;p.protectionUntil=0;
  let seq=0;
  function send(data){const input=readInput({seq:++seq,...data});assert(input);assert(setInput(g,p.id,input));return seq;}
  function tick(n=1){for(let i=0;i<n;i++)stepGame(g,1/64);}
  const shots=()=>p.shotSerial;
  function die(){g.damage(p,100,g.players[5]);assert.equal(p.hp,0);}
  function returnNext(){p.respawnAt=g.time+1/64;tick();assert.equal(p.hp,100);}
  return {g,p,send,tick,shots,die,returnNext,seq:()=>seq};
}

for(const item of ['pistol','rifle','marksman']){
  test(item+' keeps dead held press out of grant, weapon draw and input-lease renewal',()=>{
    const f=fixture(),{g,p,send,tick,shots,die,returnNext}=f;
    die();
    const seq=send({fire:true,firePress:1,firePressTick:g.tick,...(item==='pistol'?{}:{buy:item})});
    tick();const cash=p.credits;
    send({fire:false,firePress:seq,firePressTick:0});tick();
    // A separate new press in spectator view, held across return.
    const pressed=f.seq()+1,oldView=g.tick;
    send({fire:true,firePress:pressed,firePressTick:oldView});tick();returnNext();
    assert.equal(p.weapon,item);assert.equal(p._firstFireTick,g.tick);
    const gun=item==='pistol'?p.sidearm:p.primary,mag=gun.mag,protection=p.protectionUntil,wallet=p.credits;
    assert(item==='pistol'?cash===wallet:wallet<cash);assert.deepEqual(p.queuedBuy,[]);assert(protection>g.time);
    tick(40);assert.equal(shots(),0);assert.equal(p.protectionUntil,protection);
    seatPlayer(g,{playerId:p.id,ack:f.seq()},true);tick();
    send({fire:true,firePress:pressed,firePressTick:oldView});tick(40);
    assert.equal(shots(),0);assert.equal(gun.mag,mag);assert.equal(p.protectionUntil,protection);assert.equal(p.credits,wallet);
    // Rejoin with the retained ack and send a genuine live press.
    seatPlayer(g,{playerId:p.id,ack:f.seq()},true);tick();
    const fresh=f.seq()+1;send({fire:true,firePress:fresh,firePressTick:g.tick});tick(22);
    assert.equal(shots(),item==='rifle'?3:1);assert.equal(gun.mag,mag-shots());assert(p.protectionUntil<g.time);
  });
}

test('a fresh pistol press seen on the very first returned snapshot fires once, without a release packet',()=>{
  const f=fixture(),{g,p,send,tick,die,returnNext,shots}=f;
  die();send({fire:true,firePress:1,firePressTick:0});tick();returnNext();
  const tickOfReturnedView=g.tick;send({fire:true,firePress:2,firePressTick:tickOfReturnedView});tick(15);
  assert.equal(shots(),1);assert.equal(p.sidearm.mag,14);
});

test('delayed previously unseen dead press and forged continuation with its serial cannot shoot; fresh next serial shoots',()=>{
  const f=fixture(),{g,p,send,tick,die,returnNext,shots}=f;
  die();send({});tick();const deadView=g.tick;returnNext();
  send({fire:true,firePress:2,firePressTick:deadView});tick();
  send({fire:true,firePress:2,firePressTick:g.tick});tick(30);
  assert.equal(shots(),0);assert.equal(p.sidearm.mag,15);
  send({fire:true,firePress:4,firePressTick:g.tick});tick();assert.equal(shots(),1);
});
test('old stamped clients and legacy controls must begin another physical trigger after return',()=>{
  for(const stamped of [false,true]){
    const f=fixture(),{g,p,send,tick,die,returnNext,shots}=f;
    die();const held=stamped?{firePress:1}:{};
    send({fire:true,...held,buy:'rifle'});tick();returnNext();tick(35);
    send({fire:true,...held});tick(22);assert.equal(shots(),0);
    send({fire:false,...held});tick();send({fire:true,...(stamped?{firePress:4}:{})});tick(22);
    assert(shots()>=2);assert(p.primary.mag<24);
  }
});
test('Aegis reformation rejects the old trigger without changing the 50 HP return or first fresh shot',()=>{
  const f=fixture(),{g,p,send,tick,die,shots}=f;
  Object.assign(p,{x:0,z:0,y:0});p.aegisUntil=g.time+100;die();assert(p.reforming);
  send({fire:true,firePress:1,firePressTick:g.tick});tick(193);
  assert.equal(p.hp,50);assert.equal(p.sidearm.mag,15);assert.equal(shots(),0);
  send({fire:true,firePress:2,firePressTick:g.tick});tick();assert.equal(shots(),1);
});
test('assembly triggers stay neutral across the horn until the first fresh live press',()=>{
  for(const weapon of ['pistol','rifle']){
    for(const stamped of [false,true]){
      const {g,p,send,tick,shots,seq}=fixture();
      g.phase='assembly';g.time=-2;
      if(weapon==='rifle'){send({buy:'rifle'});tick(40);}
      g.time=-2/64;
      send({fire:true,...(stamped?{firePress:seq()+1,firePressTick:g.tick}:{})});
      tick();assert.equal(shots(),0);
      tick(24);assert.equal(g.phase,'live');
      assert.equal(shots(),0);
      send({fire:false});tick();
      send({fire:true,...(stamped?{firePress:seq()+1,firePressTick:g.tick}:{})});
      tick();assert.equal(shots(),1);
      tick(24);
      if(weapon==='pistol')assert.equal(shots(),1);
      else assert(shots()>=2);
    }
  }
});
test('readInput and setInput reject invalid snapshot ticks without advancing the existing input stream',()=>{
  const {g,p,send,tick}=fixture();
  for(const bad of [-1,1.3,'1',Infinity])assert.equal(readInput({seq:1,firePress:1,firePressTick:bad}),null);
  assert.equal(setInput(g,p.id,{seq:1,fire:true,firePress:1,firePressTick:g.tick+1}),false);
  send({fire:true,firePress:1,firePressTick:g.tick});tick();assert.equal(p.sidearm.mag,14);
});
