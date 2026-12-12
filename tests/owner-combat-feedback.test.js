import test from 'node:test';
import assert from 'node:assert/strict';
import {createOwnerCombatFeedback} from '../client/owner-combat-feedback.js';

function harness(){
  const fx=createOwnerCombatFeedback();
  function receive(tick,hp,at=-999,deaths=0,observerId='p2',epoch=1,other={}){
    const own={id:'p2',hp,deaths,lastDamaged:at,deathCause:'stale prior attacker'};
    const opponent={id:'p7',hp:1,lastDamaged:tick/64};
    fx.receive({matchId:'room',phase:'live',tick,time:tick/64,observerId,players:[own,opponent],...other},own,epoch);
  }
  return {fx,receive};
}
test('the living owner gets net loss once on a paint with no attacker or bullet detail',()=>{
  const {fx,receive}=harness();
  receive(100,100);receive(102,72,102/64);receive(104,52,104/64);
  receive(104,52,104/64);
  assert.deepEqual(fx.present(),{kind:'hurt',id:'room/p2/0/1.625',at:104/64,lostHp:48,hp:52,recentLostHp:48});
  assert.equal(fx.present(),null);
});
test('death wins over an unpainted loss even if the same packet switches to an ally',()=>{
  const {fx,receive}=harness();
  receive(100,100);receive(101,20,101/64);receive(104,0,104/64,1,'p0');receive(107,0,104/64,1,'p0');
  assert.deepEqual(fx.present(),{kind:'death',id:'room/p2/1/1.625',at:104/64});
  receive(108,0,104/64,1,'p0');assert.equal(fx.present(),null);
  receive(500,100,104/64,1);assert.equal(fx.present(),null);
  receive(505,72,505/64,1);assert.equal(fx.present().kind,'hurt');
});
test('entry, ineligible views, projection correction, rewind and rejoin are quiet',()=>{
  const {fx,receive}=harness();
  receive(100,24,99/64);assert.equal(fx.present(),null);
  receive(101,18,99/64);assert.equal(fx.present(),null);
  receive(102,12,102/64,0,'p7');assert.equal(fx.present(),null);
  receive(103,10,103/64);assert.equal(fx.present(),null);
  receive(104,4,104/64);assert.equal(fx.present().lostHp,6);
  receive(101,18,99/64);receive(104,4,104/64);assert.equal(fx.present(),null);
  receive(105,1,105/64,0,'p2',2);assert.equal(fx.present(),null);
  fx.reset();receive(106,0,106/64,1,'p0',3);assert.equal(fx.present(),null);
});
test('old damage clocks, non-live play and a healed pending loss give no personal cue',()=>{
  const {fx,receive}=harness();
  receive(100,100);receive(146,80,102/64);assert.equal(fx.present(),null);
  receive(148,70,148/64);receive(150,100,148/64);assert.equal(fx.present(),null);
  receive(152,75,152/64,0,'p2',1,{phase:'ended'});assert.equal(fx.present(),null);
  receive(155,60,155/64);receive(189,60,155/64);assert.equal(fx.present(),null);
});

test('a reconnect that repeats an older prefix is silent through the last received tick',()=>{
  const {fx,receive}=harness();
  receive(60,100);receive(64,72,1);
  assert.equal(fx.present().lostHp,28);
  fx.reset();
  receive(60,100,-999,0,'p2',2);receive(62,100,-999,0,'p2',2);receive(64,72,1,0,'p2',2);
  assert.equal(fx.present(),null);
  receive(66,52,66/64,0,'p2',2);assert.equal(fx.present().lostHp,20);
  receive(1,100,-999,0,'p2',3,{matchId:'new'});receive(2,90,2/64,0,'p2',3,{matchId:'new'});
  assert.equal(fx.present().lostHp,10);
});

test('two fresh hits delivered with intervening snapshots in a single paint show the full visible drop',()=>{
  const {fx,receive}=harness();
  receive(4033,100);
  receive(4036,72,4036/64);
  for(let tick=4039;tick<4116;tick+=3) receive(tick,72,4036/64);
  receive(4116,44,4116/64);
  assert.deepEqual(fx.present(),{kind:'hurt',id:'room/p2/0/64.3125',at:4116/64,lostHp:56,hp:44,recentLostHp:28});
  receive(4196,16,4196/64);receive(4230,16,4196/64);
  assert.equal(fx.present(),null);
});

test('a delayed obsolete hit alone is silent, a subsequent current hit reports the full unpainted loss',()=>{
  const fx=createOwnerCombatFeedback();
  function row(tick,hp,at,wall){
    fx.receive({matchId:'M',phase:'live',tick,time:tick/64,observerId:'p'},
      {id:'p',hp,deaths:0,lastDamaged:at},1,wall);
  }
  row(0,100,-999,0);
  row(1,72,1/64,1276);
  assert.equal(fx.present(),null);
  fx.reset(); row(100,100,-999,2000);
  row(101,72,101/64,3276);
  for(let t=104;t<180;t+=3) row(t,72,101/64,3276);
  row(180,44,180/64,3276);
  assert.equal(fx.present().lostHp,56);
});

test('a submitted living baseline admits the subsequent death once and consumes no pending damage',()=>{
  const fx=createOwnerCombatFeedback();
  const state={matchId:'M',phase:'live',tick:100,time:100/64,observerId:'p2'};
  const own={id:'p2',deaths:0,hp:12,lastDamaged:99/64};
  fx.baselineLivingFrame(state,own,1,10);
  assert.equal(fx.present(20),null);
  const lethal={...state,observerId:'p0',tick:105,time:105/64};
  const down={...own,deaths:1,hp:0,lastDamaged:105/64};
  fx.receive(lethal,down,1,88);
  fx.baselineLivingFrame(lethal,down,1,88);
  assert.equal(fx.present(98).kind,'death');
  assert.equal(fx.present(112),null);
  fx.reset();
  fx.baselineLivingFrame(lethal,down,2,200);
  fx.receive(lethal,down,2,210);
  assert.equal(fx.present(220),null);
});

test('an unchanged publication cannot renew old damage before paint; a new hit can sound',()=>{
  const fx=createOwnerCombatFeedback();
  function receive(tick,hp,lastDamaged,receivedAt) {
    fx.receive({matchId:'M',phase:'live',tick,time:tick/64,observerId:'p'},
      {id:'p',hp,deaths:0,lastDamaged},1,receivedAt);
  }
  receive(0,100,-999,0);
  receive(1,72,1/64,16);
  receive(3,72,1/64,736);
  assert.equal(fx.present(740),null);
  receive(50,52,50/64,800);
  assert.equal(fx.present(818).lostHp,20);
  assert.equal(fx.present(834),null);
});
