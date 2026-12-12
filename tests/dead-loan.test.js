import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,snapshot,stepGame} from '../game/core.js';
import {readInput,seatPlayer} from '../server/protocol.js';

const dt=1/64;
function fixture(credits=600,team=0){
  const g=createGame({mode:'private',seed:8754});
  g.phase='live';g.time=64;g.combatPulse=2;g.nextWave=Infinity;
  const p=g.players[team*5],ally=g.players[team*5+1],enemy=g.players[(1-team)*5];
  for(const op of g.players){op.bot=false;if(op.team!==team){op.hp=0;op.respawnAt=Infinity;}}
  p.credits=credits;let seq=0;
  function command(fields){const input=readInput({seq:++seq,...fields});assert.ok(input);assert.ok(setInput(g,p.id,input));stepGame(g,dt);return input;}
  function choose(request,death=p.deaths){return command({loanChoice:{death,request}});}
  function advance(until){while(g.time<until)stepGame(g,dt);}
  function kill(){p.protectionUntil=-999;g.damage(p,1000);assert.equal(p.hp,0);return p.respawnAt;}
  const grants=()=>g.events.filter(e=>e.type==='loan'&&e.actor===p.id);
  return {g,p,ally,enemy,command,choose,advance,kill,grants};
}
for(const team of [0,1])for(const lane of ['fountain','top']){
  test('explicit post-basket loan at '+lane+' for side '+team,()=>{
    const f=fixture(1549,team),at=f.kill();const scope=f.p.deaths;
    const order=f.command({buy:['smoke'],deploy:lane,loanChoice:{death:scope,request:true}});
    assert.deepEqual(f.p.loanElection,{death:scope,requested:true,status:'pending',inputSeq:order.seq});
    assert.equal(Object.hasOwn(snapshot(f.g,f.ally.id).players.find(p=>p.id===f.p.id),'loanElection'),false);
    assert.equal(setInput(f.g,f.p.id,order),false);const repeated=f.choose(true);
    f.advance(at);
    assert.equal(f.p.reinforcement.destination,lane);assert.equal(f.p.credits,1249);assert.deepEqual(f.p.utility,['smoke']);
    assert.deepEqual([f.p.weapon,f.p.primary.loan,f.p.primary.mag,f.p.primary.reserve],['smg',true,28,28]);
    assert.deepEqual(f.p.loanElection,{death:scope,requested:true,status:'granted',balance:1249,inputSeq:repeated.seq});
    const events=f.g.events.filter(e=>e.actor===f.p.id);
    assert.deepEqual(events.filter(e=>e.type==='credits').map(e=>e.delta),[-300]);
    assert.equal(f.grants().length,1);assert.ok(events.find(e=>e.type==='purchase').id<f.grants()[0].id);
    assert.ok(f.grants()[0].id<events.find(e=>e.type==='respawn').id);
    for(const viewer of [f.ally,f.enemy])assert.ok(!snapshot(f.g,viewer.id).events.some(e=>e.type==='loan'));
    f.choose(true);f.command({loan:true});assert.equal(f.grants().length,1);
    f.command({refund:true});assert.match(f.p.armoryReceipt.message,/exchanging equipment/);
    if(lane==='top'){f.command({buy:'pistol'});assert.match(f.p.armoryReceipt.message,/Return to your fountain/);}
  });
}
test('after settlement the occupied primary and exact wallet threshold each deny a free grant',()=>{
  for(const [credits,buy,balance,reason] of [[1250,[],1250,'credits'],[2500,['rifle'],100,'primary']]){
    const f=fixture(credits),at=f.kill();f.choose(true);if(buy.length)f.command({buy});f.advance(at);
    assert.equal(f.p.credits,balance);assert.equal(f.p.loanElection.status,'ineligible');assert.equal(f.p.loanElection.reason,reason);
    assert.equal(f.grants().length,0);assert.ok(!f.p.primary?.loan);
  }
  const f=fixture(1249),at=f.kill();f.choose(true);f.advance(at);assert.equal(f.p.primary.reserve,28);
});
test('a queued unaffordable primary leaves the post-basket empty slot eligible',()=>{
  const f=fixture();const at=f.kill();f.command({buy:['rifle']});f.choose(true);f.advance(at);
  assert.match(f.p.armoryReceipt.message,/Insufficient credits/);
  assert.equal(f.p.primary.loan,true);assert.equal(f.p.credits,600);assert.equal(f.p.loanElection.status,'granted');
});
test('unselected, explicitly declined and late-cancelled ballots never opt in automatically',()=>{
  for(const changes of [[],[false],[true,false],[false,true,false]]){
    const f=fixture(),at=f.kill();for(const x of changes)f.choose(x);
    f.advance(at);assert.equal(f.p.primary,null);assert.equal(f.grants().length,0);
    assert.equal(f.p.loanElection?.status,changes.length?'declined':undefined);
    assert.equal(f.p.loanEligible,true);f.command({loan:true});
    assert.equal(f.p.primary.loan,true);assert.equal(f.grants().length,1);
  }
  const f=fixture(),at=f.kill();f.choose(false);f.advance(at-dt);f.choose(true);
  assert.equal(f.p.loanElection.status,'granted');assert.equal(f.grants().length,1);
});
test('a scoped election follows its reserved seat across reconnect and cannot spend another death',()=>{
  const f=fixture(),at=f.kill(),input=f.choose(true),slot={playerId:f.p.id,ack:input.seq};
  seatPlayer(f.g,slot,false);f.advance(at-1);seatPlayer(f.g,slot,true);
  assert.equal(snapshot(f.g,f.p.id).players.find(p=>p.id===f.p.id).loanElection.status,'pending');
  assert.equal(setInput(f.g,f.p.id,input),false);f.advance(at);
  seatPlayer(f.g,slot,false);seatPlayer(f.g,slot,true);
  assert.equal(snapshot(f.g,f.p.id).players.find(p=>p.id===f.p.id).loanElection.status,'granted');
  const later=f.kill();assert.equal(f.p.loanElection,null);f.choose(true,input.loanChoice.death);f.advance(later);
  assert.equal(f.p.primary,null);assert.equal(f.grants().length,1);
});
test('a blocked forward destination still grants the elected kit at the actual fountain',()=>{
  const f=fixture(),at=f.kill();f.command({deploy:'mid',loanChoice:{death:f.p.deaths,request:true}});
  f.advance(at-dt);const cue=f.g.events.find(e=>e.type==='arrival');assert.ok(cue);
  Object.assign(f.ally,{x:cue.x,y:cue.y,z:cue.z});f.advance(at);
  assert.equal(f.p.reinforcement.destination,'fountain');assert.equal(f.p.reinforcement.reason,'blocked');
  assert.equal(f.p.primary.loan,true);assert.equal(f.grants().length,1);
});
for(const team of [0,1])test('Aegis reform refuses equipment privately and next ordinary death accepts a fresh order, side '+team,()=>{
  const f=fixture(600,team);f.p.aegisUntil=f.g.time+60;f.kill();assert.equal(f.p.reforming,true);
  const first=f.p.deaths,reviveAt=f.p.reviveAt;
  f.command({buy:['smoke'],loanChoice:{death:first,request:true}});
  const receipt=f.p.armoryReceipt;
  assert.equal(receipt.type,'notice');assert.match(receipt.message,/Aegis reform/);
  assert.deepEqual(snapshot(f.g,f.p.id).players.find(row=>row.id===f.p.id).armoryReceipt,receipt);
  for(const peer of [f.ally,f.enemy]){
    const view=snapshot(f.g,peer.id);assert.equal(view.players.find(row=>row.id===f.p.id).armoryReceipt,undefined);
    assert.ok(!view.events.some(e=>e.message===receipt.message));
  }
  assert.deepEqual(f.p.queuedBuy,[]);assert.equal(f.p.loanElection,null);
  f.advance(reviveAt);assert.equal(f.p.hp,50);assert.equal(f.p.primary,null);
  assert.equal(f.p.credits,600);assert.deepEqual(f.p.utility,[]);assert.equal(f.grants().length,0);
  const at=f.kill();assert.deepEqual(f.p.queuedBuy,[]);f.choose(true,first);
  f.command({buy:['flare']});assert.deepEqual(f.p.queuedBuy,['flare']);assert.equal(f.p.credits,600);
  f.advance(at);assert.equal(f.p.primary,null);assert.equal(f.grants().length,0);
  assert.deepEqual(f.p.utility,['flare']);assert.equal(f.p.credits,400);assert.deepEqual(f.p.queuedBuy,[]);
});
test('bound replacement and its refund cannot recreate a discarded loan; a loan never drops on death',()=>{
  const f=fixture(),at=f.kill();f.choose(true);f.advance(at);f.command({drop:true});assert.equal(f.p.primary.loan,true);
  assert.ok(!f.g.effects.some(e=>e.kind==='drop'&&e.gun?.loan));
  f.p.credits=3000;f.command({buy:['rifle']});assert.equal(f.p.primary.id,'rifle');
  f.command({refund:true});assert.equal(f.p.primary,null);assert.equal(f.p.slot,'sidearm');assert.equal(f.p.credits,3000);
  f.p.credits=600;const next=f.kill();f.choose(true);f.advance(next);f.kill();assert.equal(f.p.primary,null);
  assert.ok(!f.g.effects.some(e=>e.kind==='drop'&&e.gun?.loan));
});
test('strict typed loan choices protect death scope and ignore additional untrusted price or weapon fields',()=>{
  for(const choice of [null,{},'yes',{death:0,request:true},{death:1.5,request:false},{death:1,request:1}]){
    assert.equal(readInput({seq:1,loanChoice:choice}),null);
    const f=fixture();assert.equal(setInput(f.g,f.p.id,{seq:7,loanChoice:choice}),false);
  }
  const choice={death:1,request:false,price:-500,item:'rifle'};
  assert.deepEqual(readInput({seq:1,loanChoice:choice}).loanChoice,{death:1,request:false});
});

test('a living Fountain claim supersedes a declined election in the recovered owner snapshot',()=>{
  const f=fixture(),at=f.kill();f.choose(false);f.advance(at);
  assert.equal(f.p.loanElection.status,'declined');assert.equal(f.p.primary,null);
  f.advance(at+.5);const claim=f.command({loan:true}),when=f.g.time;
  assert.equal(f.p.primary.loan,true);assert.equal(f.grants().length,1);
  const slot={playerId:f.p.id,ack:claim.seq};
  seatPlayer(f.g,slot,false);f.advance(when+6);seatPlayer(f.g,slot,true);
  const owner=snapshot(f.g,f.p.id).players.find(p=>p.id===f.p.id);
  assert.deepEqual(owner.loanElection,{death:f.p.deaths,requested:true,status:'granted',balance:600,source:'fountain',at:when});
  assert.ok(owner.primary.loan);assert.equal(setInput(f.g,f.p.id,claim),false);assert.equal(f.grants().length,1);
});
