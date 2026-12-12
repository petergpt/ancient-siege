import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,setInput,stepGame,snapshot} from '../game/core.js';
import {heightAt} from '../game/map.js';

const start={x:-41.55,z:36.78};
function place(p,x,z){Object.assign(p,{x,z,y:heightAt(x,z)});}
function squad({range=6,requester=0,toolReadyAt=0}={}){
  const game=createGame({mode:'practice',seed:70142});
  const caller=game.players[requester], carrier=game.players[2];
  for(const player of game.players)player.bot=player===carrier;
  game.time=30;game.tick=3520;game.phase='live';
  place(caller,start.x,start.z);
  place(carrier,start.x-range,start.z);
  carrier.toolReadyAt=toolReadyAt;
  caller.primary={id:'smg',mag:8,reserve:0};
  caller.slot='knife';
  return {game,caller,carrier};
}
function input(game,caller,fields){
  assert(setInput(game,caller.id,{seq:caller.input.seq+1,yaw:caller.yaw,pitch:caller.pitch,...fields}));
}
function request(game,caller){
  input(game,caller,{ping:'Need ammo'});stepGame(game);input(game,caller,{});
}
test('a team request brings a real satchel within reach, and the knife user holds to claim once',()=>{
  const {game,caller,carrier}=squad();
  const startX=carrier.x,startZ=carrier.z;
  request(game,caller);
  const ping=game.events.find(e=>e.type==='ping');
  assert(ping);assert.equal(ping.x,caller.x);assert.equal(ping.z,caller.z);
  assert(snapshot(game,carrier.id).events.some(e=>e.id===ping.id));
  assert(!snapshot(game,game.players[5].id).events.some(e=>e.id===ping.id));
  for(let i=0;i<440&&!game.effects.some(f=>f.kind==='satchel');i++)stepGame(game);
  const bag=game.effects.find(f=>f.kind==='satchel' && f.owner===carrier.id);
  assert(bag,'satchel at caller');
  assert(Math.hypot(carrier.x-startX,carrier.z-startZ)>3);
  const reach=Math.hypot(caller.x-bag.x,caller.z-bag.z);
  assert(reach<=1.6);
  assert.equal(caller.primary.reserve,0);
  input(game,caller,{interact:true});
  for(let i=0;i<65;i++)stepGame(game);
  const grants=game.events.filter(e=>e.type==='resupply' && e.actor===caller.id);
  assert.equal(grants.length,1);assert.equal(grants[0].supplier,carrier.id);assert.equal(grants[0].amount,28);
  assert.equal(caller.primary.reserve,28);assert.equal(caller.slot,'knife');
});
for(const [label,options] of Object.entries({distant:{range:28},cooldown:{toolReadyAt:80}})){
  test(label+' request never produces a satchel or remote ammo',()=>{
    const {game,caller,carrier}=squad(options);
    request(game,caller);
    for(let i=0;i<460;i++)stepGame(game);
    assert(!game.events.some(e=>e.type==='tool' && e.actor===carrier.id));
    assert.equal(caller.primary.reserve,0);
  });
}

test('the opposing bot makes identical decisions with and without the private request',()=>{
  const a=squad({requester:5}),b=squad({requester:5});
  request(a.game,a.caller);input(b.game,b.caller,{});stepGame(b.game);input(b.game,b.caller,{});
  assert(!snapshot(a.game,a.carrier.id).events.some(e=>e.type==='ping' && e.actor===a.caller.id));
  for(let i=0;i<460;i++){
    stepGame(a.game);stepGame(b.game);
    assert.deepEqual(a.carrier.input,b.carrier.input);
  }
});
