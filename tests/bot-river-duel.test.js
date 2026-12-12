import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,stepGame,setInput} from '../game/core.js';
import {seatPlayer} from '../server/protocol.js';
import {tickBots,BOT_DIFFICULTIES} from '../game/bots.js';
import {LANES,laneAt,heightAt} from '../game/map.js';

const dt=1/64;
function mirror(id,difficulty='regular'){
  const g=createGame({mode:'duel',variant:'regular',seed:1,difficulty});
  seatPlayer(g,{playerId:id,ack:0},true);
  const p=g.players.find(q=>q.id===id);
  assert(setInput(g,id,{seq:1,yaw:p.yaw,pitch:p.pitch,soloReady:true}));
  return {g,p,bot:()=>g.players.find(q=>q.bot)};
}

test('each side and skill gives a new opponent time to react on all five weapon starts',()=>{
  for(const id of ['p0','p5'])for(const [difficulty,skill] of Object.entries(BOT_DIFFICULTIES)){
    const {g,p,bot}=mirror(id,difficulty);
    for(let round=1;round<=5;round++){
      const b=bot(),start=b.shotSerial;
      assert.equal(g.duel.round,round);
      const ready=g.duel.readyAt;
      // Force the first four results to alternate after the first shot,
      // without risking an instant headshot before the fixture can do so.
      p.hp=p.maxHp=1000;
      while(g.time<ready+5&&b.shotSerial===start)stepGame(g,dt);
      assert(b.shotSerial>start,[id,difficulty,round,'never engaged'].join(' '));
      assert(g.time>=ready+skill.reaction);
      assert.equal(b.weapon,g.duel.weapon);
      assert.equal(b.credits,0);
      if(round===5)break;
      (round%2?p:b).hp=0;
      stepGame(g,dt);
      assert(g.duel.nextRoundAt>g.time);
      for(let i=0;i<64 && bot()===b;i++)stepGame(g,dt);
      assert.notEqual(bot(),b);
    }
  }
});

test('a lost contact leads to the last sighting then the river, independent of a hidden player’s route',()=>{
  function trace(side){
    const {g,p,bot}=mirror('p0');
    const b=bot();
    g.time=g.duel.readyAt;
    tickBots(g,dt);
    const contact={x:p.x,z:p.z};
    // Hold the observer in place. Move only the hidden player to opposite
    // banks under the same opaque cloud, and compare the resulting inputs.
    g.effects=[{kind:'smoke',x:b.x,y:b.y+1.5,z:b.z,radius:4,ends:g.time+10}];
    Object.assign(p,{x:side*25,z:-side*25,y:heightAt(side*25,-side*25)});
    b.toolReadyAt=g.time+10;
    const inputs=[];
    for(let i=0;i<64*3;i++){
      g.tick++;g.time+=dt;tickBots(g,dt);
      const {mx,mz,yaw,fire,buy,recall}=b.input;
      assert(!fire&&!buy&&!recall);
      inputs.push([mx,mz,yaw]);
    }
    const direction=([mx,mz,yaw])=>Math.atan2(mx,mz)+yaw;
    const faces=(input,to)=>Math.cos(direction(input)-Math.atan2(to.x-b.x,b.z-to.z))>.99;
    assert(faces(inputs[32],contact));
    assert(faces(inputs.at(-1),laneAt(LANES.mid,92)));
    return inputs;
  }
  assert.deepEqual(trace(1),trace(-1));
});

test('with every cartridge spent, a mirror bot advances and swings within real knife range',()=>{
  const {g,p,bot}=mirror('p0','recruit');
  const b=bot();
  b.primary.mag=b.primary.reserve=b.sidearm.mag=b.sidearm.reserve=0;
  const oldHp=p.hp;
  while(g.time<g.duel.readyAt+10 && p.hp===oldHp)stepGame(g,dt);
  assert.equal(b.slot,'knife');
  assert(p.hp<oldHp);
  assert(Math.hypot(p.x-b.x,p.z-b.z)<2.1);
  assert(!b.shotSerial);
});
