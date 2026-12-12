import test from 'node:test';
import assert from 'node:assert/strict';
import {createOwnerCombatFeedback} from '../client/owner-combat-feedback.js';

function recipient() {
  const feedback = createOwnerCombatFeedback();
  function receive(tick, hp, damageTick, options = {}) {
    const {seat = 'p2', match = 'match', epoch = 1, deaths = 0, observer = seat, wall} = options;
    feedback.receive(
      {matchId:match, phase:'live', observerId:observer, tick, time:tick/64},
      {id:seat, hp, deaths, lastDamaged:damageTick/64},
      epoch, wall
    );
  }
  function hurt(hp, lostHp, recentLostHp) {
    const cue = feedback.present();
    assert.equal(cue?.kind, 'hurt');
    assert.equal(cue.hp, hp);
    assert.equal(cue.lostHp, lostHp, 'individual paint/audio loss');
    assert.equal(cue.recentLostHp, recentLostHp, 'recent confirmed personal HP loss');
    assert.equal(feedback.present(), null);
  }
  return {feedback, receive, hurt};
}

test('7F04DA equal SMG debits after the tower form one living personal HP run', () => {
  const {receive, hurt, feedback} = recipient();
  receive(58827,100,-1);
  receive(58829,72,58828); hurt(72,28,28);
  receive(58836,52,58836); hurt(52,20,48);
  receive(58842,32,58841); hurt(32,20,68);
  receive(58848,12,58846); hurt(12,20,88);
  receive(58852,0,58851,{deaths:1,observer:'p0'});
  assert.deepEqual(feedback.present(),{kind:'death',at:58851/64,id:'match/p2/1/'+58851/64});
  assert.equal(feedback.present(),null);
});

test('6060F1 spaced sources produce distinct debits on mixed mid and loaded-pistol top', () => {
  const mid=recipient();
  mid.receive(10632,35,-1);
  mid.receive(10689,27,10688); mid.hurt(27,8,8);
  mid.receive(10744,13,10744); mid.hurt(13,14,14);
  mid.receive(10792,5,10791); mid.hurt(5,8,8);
  const top=recipient();
  top.receive(55795,46,-1);
  top.receive(55814,40,55814); top.hurt(40,6,6);
  top.receive(55852,32,55852); top.hurt(32,8,8);
});

test('successive damage timestamps define a strictly sub-500ms run across paints', () => {
  const {receive,hurt}=recipient();
  receive(0,100,-1);
  receive(1,93,1); hurt(93,7,7);
  receive(32,85,32); hurt(85,8,15); // 31/64 s after last debit
  receive(63,80,63); hurt(80,5,20); // first debit is already over 0.5 s old
  receive(95,73,95); hurt(73,7,7); // exactly 0.5 s after last debit
  receive(128,65,128); hurt(65,8,8);
});

test('when a single paint spans separate hits, the tracker reports the full unpainted drop and the latest sub-500ms run', () => {
  const {receive,hurt}=recipient();
  receive(0,100,-1);
  receive(1,90,1);
  receive(34,85,34);
  hurt(85,15,5);
  receive(35,80,35);
  receive(36,75,36);
  hurt(75,10,15);
});

test('unchanged duplicate deliveries neither count twice nor break the current run', () => {
  const {receive,hurt,feedback}=recipient();
  receive(0,100,-1);
  receive(1,80,1);
  receive(1,80,1);
  hurt(80,20,20);
  receive(1,80,1); assert.equal(feedback.present(),null);
  receive(2,80,1);
  receive(3,68,3); hurt(68,12,32);
});

test('a heal, or an unattributable HP revision, clears the run even when the next damage timestamp is nearby', () => {
  for (const revised of [90,70]) {
    const {receive,hurt,feedback}=recipient();
    receive(0,100,-1);
    receive(1,80,1); hurt(80,20,20);
    receive(2,revised,1); assert.equal(feedback.present(),null);
    receive(3,revised-7,3); hurt(revised-7,7,7);
  }
});

test('same-tick correction establishes the revised HP; a rewind retains high-water HP without joining either run', () => {
  const same=recipient();
  same.receive(0,100,-1); same.receive(2,80,2); same.hurt(80,20,20);
  same.receive(2,91,2); assert.equal(same.feedback.present(),null);
  same.receive(3,81,3); same.hurt(81,10,10);

  const rewind=recipient();
  rewind.receive(0,100,-1); rewind.receive(2,80,2); rewind.hurt(80,20,20);
  rewind.receive(1,98,1); // old full packet must not replace 80 HP as confirmed baseline
  rewind.receive(2,80,2); assert.equal(rewind.feedback.present(),null);
  rewind.receive(3,75,3); rewind.hurt(75,5,5);
});

test('a separately expired unpainted drop cannot resurface in a later visual total', () => {
  const {receive,hurt,feedback}=recipient();
  receive(0,100,-1);
  receive(1,70,1);
  receive(33,70,1); assert.equal(feedback.present(),null);
  receive(34,62,34); hurt(62,8,8);
});

test('an obsolete delivered loss cannot seed a later timely run when simulation catches up', () => {
  const {receive,hurt,feedback}=recipient();
  receive(0,100,-1,{wall:0});
  receive(1,84,1,{wall:516}); // applied 500.375ms ago, too old for live feedback
  assert.equal(feedback.present(),null);
  receive(27,78,27,{wall:520}); // <0.5s since obsolete damage in simulation, fresh on delivery
  hurt(78,6,6);
});

test('same-seat reconnection, another match, another seat and changed living POV all establish a new visual baseline', () => {
  for (const start of [{epoch:2}, {match:'other'}, {seat:'p7'}]) {
    const {receive,hurt,feedback}=recipient();
    receive(1,100,-1); receive(2,76,2); hurt(76,24,24);
    if (start.epoch) {
      feedback.reset();
      receive(1,100,-1,start); // retained prefix is replayed only by the same seat
    }
    receive(2,76,2,start); assert.equal(feedback.present(),null);
    receive(3,70,3,start); hurt(70,6,6);
  }
  const {receive,hurt,feedback}=recipient();
  receive(0,100,-1); receive(1,72,1); hurt(72,28,28);
  receive(2,65,2,{observer:'p7'}); assert.equal(feedback.present(),null);
  receive(3,60,3); assert.equal(feedback.present(),null);
  receive(4,55,4); hurt(55,5,5);
});

test('death supersedes an unpainted burst and the returned owner starts from fresh HP', () => {
  const {receive,hurt,feedback}=recipient();
  receive(0,100,-1);
  receive(1,80,1); receive(2,64,2);
  receive(3,0,3,{deaths:1,observer:'p0'});
  assert.deepEqual(feedback.present(),{kind:'death',at:3/64,id:'match/p2/1/'+3/64});
  receive(4,100,3,{deaths:1}); assert.equal(feedback.present(),null);
  receive(5,93,5,{deaths:1}); hurt(93,7,7);
});

test('a timely hit after exactly 500ms of no packet starts a new visual run', () => {
  const {receive,hurt}=recipient();
  receive(0,100,-1,{wall:0});
  receive(1,80,1,{wall:16}); hurt(80,20,20);
  receive(32,70,32,{wall:516}); hurt(70,10,10);
  receive(33,62,33,{wall:532}); hurt(62,8,18);
});

test('incremental transport delay resets visual accumulation while preserving the stock per-paint sound', () => {
  const {receive,hurt}=recipient();
  receive(0,100,-1,{wall:0});
  receive(8,80,8,{wall:425}); hurt(80,20,20);
  // Neither wall interval reaches 500 ms. Tick 16 is nevertheless 600 ms
  // behind the preceding live clock, so its accepted sound has no earlier loss added.
  receive(16,60,16,{wall:850}); hurt(60,20,20);
  // This damage is only 17 simulation ticks and 30 wall ms after the stale
  // debit. A fresh receipt starts over, then the next timely one can accumulate.
  receive(33,55,33,{wall:880}); hurt(55,5,5);
  receive(34,50,34,{wall:896}); hurt(50,5,10);
});
