import test from 'node:test';
import assert from 'node:assert/strict';
import {createSoloHost} from '../sites/solo-host.js';
import {PROTOCOL, applyStateDelta} from '../game/wire.js';
import {createGame, setInput, snapshot, stepGame} from '../game/core.js';
import {STEP, localModes, readInput, seatPlayer} from '../server/protocol.js';

const build = 'the-test-release';
const tick = STEP * 1000;

// Exercise the ordinary page protocol, including postMessage's structured copy.
// Advance a fake monotonic clock, never the engine internals.
function client(options = {}, receipts = true) {
  let now = 0, seq = 0, state, seat;
  const messages = [];
  const host = createSoloHost({build, clock:() => now, seed:() => 20261210, send(packet) {
    const msg = structuredClone(packet);
    messages.push(msg);
    if (msg.type === 'welcome') seat = msg;
    if (msg.type === 'state' || msg.type === 'delta') {
      state = msg.type === 'state' ? msg.state : applyStateDelta(state, msg.delta);
      assert.ok(state, 'no missing or misordered baseline');
      if (receipts && state.wireSeq) host.receive({type:'receipt', seq:state.wireSeq});
    }
  }});
  const send = msg => host.receive(structuredClone(msg));
  const join = overrides => send({type:'join', mode:'practice', variant:'ancient-assault',
    delta:true, soloOpening:true, protocol:PROTOCOL, build, ...overrides});
  join(options);
  const me = () => state.players.find(p => p.id === seat.playerId);
  return {
    get now() {return now;}, get state() {return state;}, get seat() {return seat;},
    get owner() {return me();}, get wake() {return host.deadline();},
    send, join, messages,
    input(actions = {}, flags = {}) {
      const p = me();
      send({type:'input', matchId:seat.matchId, seenWire:state.wireSeq, repairing:false,
        input:{yaw:p.yaw, pitch:p.pitch, seq:++seq, ...actions}, ...flags});
      return seq;
    },
    advance(ms) {
      const end = now + ms;
      while (host.deadline() <= end) {
        const next = host.deadline();
        assert.ok(next > now, 'scheduler advanced without a busy loop');
        now = next;
        host.pump();
      }
      now = end;
    },
    stall(ms) {now += ms; host.pump();},
    start() {
      for (let i = 0; i < 6; i++) {
        this.input(i ? {} : {soloReady:true});
        this.advance(6 * tick);
      }
      assert.equal(state.phase, 'live');
      assert.equal(state.time, 0);
    },
  };
}

test('a browser match uses a real team seat, opening basket, ready gate and immediate shot receipt', () => {
  const c = client({role:'medic', team:1, name:'Ash <test>', difficulty:'veteran'});
  assert.equal(c.seat.playerId, 'p8');
  assert.equal(c.seat.isHost, true);
  assert.equal(c.owner.name, 'Ash test');
  assert.equal(c.owner.bot, false);
  assert.equal(c.state.players.filter(p => p.bot).length, 9);
  assert.ok(c.state.players.filter(p => p.team === 0).every(p => p.x === undefined && p.credits === undefined));
  const pos = [c.owner.x, c.owner.z];
  const order = c.input({buy:['rifle'], fire:true, mz:1});
  c.advance(tick);
  assert.equal(c.owner.armoryReceipt.inputSeq, order);
  assert.equal(c.owner.weapon, 'rifle');
  assert.equal(c.owner.primary.mag, 24);
  assert.equal(c.owner.credits, 600);
  c.advance(1000);
  assert.equal(c.state.time, -36 / 64);
  assert.ok(c.state.soloOpeningPending);
  assert.deepEqual([c.owner.x, c.owner.z], pos);
  c.start();
  assert.equal(c.state.events.filter(e => e.type === 'horn').length, 1);
  const shot = c.input({fire:true, firePress:8, firePressTick:c.state.tick});
  c.advance(tick);
  assert.equal(c.state.ack, shot);
  assert.equal(c.owner.primary.mag, 23);
  assert.ok(c.state.events.some(e => e.type === 'shot' && e.actor === c.seat.playerId));
  c.send({type:'echo', sent:91});
  assert.equal(c.messages.at(-1).sent, 91);
});

test('all solo variants, both rosters and each drill accept ordinary browser inputs', () => {
  for (const variant of ['regular','tower-race','lane-camp','loadout','ancient-assault']) {
    const roster = variant === 'loadout' ? '6v6' : '5v5';
    const c = client({variant, roster, rolePreferences:['warden']});
    c.start();
    assert.equal(c.seat.variant, variant);
    assert.equal(c.state.roster, roster);
    assert.equal(c.state.players.length, roster === '6v6' ? 12 : 10);
    assert.equal(c.owner.role, 'warden');
    if (variant === 'tower-race') assert.equal(c.state.towerRace.endsAt, 300);
    c.send({type:'leave'});
    assert.equal(c.wake, Infinity);
  }
  for (const mode of localModes) if (!['practice','private'].includes(mode)) {
    const c = client({mode, variant:'regular'});
    c.advance(tick);
    assert.equal(c.state.mode, mode);
    assert.equal(c.state.phase, 'live', mode);
    if (mode === 'range') {
      assert.equal(c.owner.weapon, 'rifle');
      c.input({buy:'marksman'});
      c.advance(tick);
      assert.equal(c.owner.primary.id, 'marksman');
    }
    if (mode === 'training' || mode === 'tour') assert.equal(c.state.lesson.step, 1);
  }
});

test('the first resolving tick reports scope, stance and fire even between regular pictures', () => {
  const c = client({mode:'range', variant:'regular'});
  c.advance(tick);
  const initial = c.state.tick;
  c.input({scope:true});
  c.advance(tick);
  assert.equal(c.state.tick, initial + 1);
  assert.ok(c.owner.scoped);
  c.input({scope:true, crouch:true});
  c.advance(tick);
  assert.equal(c.state.tick, initial + 2);
  assert.ok(c.owner.crouched);
  c.input({scope:true, crouch:true, fire:true, firePress:3, firePressTick:c.state.tick});
  c.advance(tick);
  assert.equal(c.state.tick, initial + 3);
  assert.equal(c.owner.primary.mag, 23);
  c.input();
  c.advance(tick);
  assert.equal(c.state.tick, initial + 4);
  assert.equal(c.owner.scoped, false);
  assert.equal(c.owner.crouched, false);
});

test('River Duel waits for its owner, changes weapons between rounds and restarts with a fresh score', () => {
  const c = client({mode:'duel', variant:'regular', role:'medic', team:1, difficulty:'veteran'});
  assert.equal(c.state.players.length, 2);
  assert.equal(c.owner.id, 'p8');
  assert.equal(c.state.duel.weapon, 'rifle');
  assert.equal(c.state.duel.target, 3);
  c.advance(500);
  assert.equal(c.state.time, 0);
  assert.equal(c.state.soloOpeningPending, true);
  c.input({soloReady:true, fire:true, mz:1});
  c.advance(250);
  assert.equal(c.state.soloOpeningPending, false);
  assert.equal(c.owner.primary.mag, 24);
  const rounds = new Set();
  for (let i = 0; i < 91 * 8 && c.state.phase !== 'ended'; i++) {
    rounds.add(c.state.duel.weapon);
    c.input();
    c.advance(125);
  }
  assert.equal(c.state.result?.reason, 'river duel');
  assert.deepEqual(c.state.duel.scores, c.state.result.duel.scores);
  assert.ok(rounds.size >= 2, 'a stationary opponent is challenged by the bot');
  assert.equal(c.wake, Infinity);
  c.send({type:'reset'});
  assert.deepEqual(c.state.duel.scores, [0,0]);
  assert.equal(c.state.soloOpeningPending, true);
  assert.equal(c.state.time, 0);
});

test('the local worker and the network rules project the same seeded opening, fight and reload', () => {
  const c = client({difficulty:'veteran'});
  const game = createGame({mode:'practice', variant:'ancient-assault', difficulty:'veteran',
    factions:['CT','T'], seed:20261210, soloOpening:true});
  const playerId = c.seat.playerId;
  seatPlayer(game, {playerId, name:c.owner.name, ack:-1}, true);
  // The server's transport omits undefined fields. Compare its JSON shape
  // to a client that has actually applied the worker's incrementals.
  const network = row => JSON.parse(JSON.stringify(row));
  let pictures = 0;
  for (let step = 0; step < 144; step++) {
    if (step % 2 === 0) {
      const command = {yaw:c.owner.yaw, pitch:c.owner.pitch};
      if (step === 0) command.buy = ['rifle'];
      if (step === 2) Object.assign(command, {soloReady:true, ping:'lane-mid'});
      if (step > 40 && step < 60) command.mz = 1;
      if (step >= 66 && step < 94) command.fire = true;
      if (step === 96) command.reload = true;
      const seq = c.input(command);
      assert.ok(setInput(game, playerId, readInput({...command,seq}, game.options.variant)));
    }
    c.advance(tick);
    stepGame(game, STEP);
    if (c.state.tick !== game.tick) continue;
    const direct = snapshot(game, playerId);
    for (const field of ['phase','time','creeps','players','structures','events','squadOrder']) {
      assert.deepEqual(network(c.state[field]), network(direct[field]), field + ' at ' + step);
    }
    pictures++;
  }
  assert.ok(pictures >= 40);
  assert.ok(c.owner.primary.mag < 24 && c.owner.reloadUntil > c.state.time);
});

test('network seats, mixed builds, malformed mode choices and invalid combinations cannot start a local game', () => {
  for (const options of [{mode:'private'},{mode:'unranked'},{mode:'observe'},{mode:'training'},
    {protocol:-1},{build:'old'},{room:'FFFFFF'},{token:'test'},{roster:'6v6'},{variant:'unknown'}]) {
    const c = client(options);
    assert.equal(c.messages.length, 1);
    assert.equal(c.messages[0].type, 'error');
    assert.equal(c.wake, Infinity);
  }
});

test('no paused action, prior match input or stale trigger carries into a resumed game', () => {
  const c = client();
  c.start();
  const tickAtPause = c.state.tick;
  const old = c.state.wireSeq;
  const held = c.input({fire:true, firePress:7});
  c.send({type:'pause', paused:true});
  c.input({buy:'rifle'});
  assert.equal(c.messages.at(-1).reason, 'paused');
  c.advance(3500);
  assert.equal(c.state.tick, tickAtPause);
  c.send({type:'pause', paused:false});
  c.input({fire:true, firePress:held}, {seenWire:old});
  c.input({fire:true, firePress:held});
  c.advance(4*tick);
  assert.equal(c.owner.sidearm.mag, 15);
  c.input();
  c.advance(tick);
  c.input({fire:true, firePress:12, firePressTick:c.state.tick});
  c.advance(tick);
  assert.equal(c.owner.sidearm.mag, 14);
  const previous = c.seat;
  c.send({type:'reset'});
  assert.equal(c.seat.playerId, previous.playerId);
  assert.equal(c.seat.room, previous.room);
  assert.notEqual(c.seat.matchId, previous.matchId);
  assert.equal(c.state.wireSeq, 1);
  c.input({buy:'rifle', soloReady:true}, {matchId:previous.matchId});
  c.advance(250);
  assert.equal(c.state.ack, -1);
  assert.equal(c.state.soloOpeningPending, true);
  assert.equal(c.owner.weapon, 'pistol');
});

test('a solo map runs at one quarter speed and a missing input lease cannot bank movement or time', () => {
  const c = client();
  c.start();
  const start = c.state.tick;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) c.input({}, {planOnMap:true});
    c.advance(125);
  }
  assert.equal(c.state.planning, true);
  assert.equal(c.state.tick - start, 8);
  c.input();
  c.advance(125);
  c.send({type:'resync', repair:7});
  assert.equal(c.state.planning, false);
  assert.equal(c.state.tick - start, 16);
  c.input({mz:1});
  c.advance(125);
  c.input({}, {repairing:true});
  c.advance(500);
  const held = c.state.tick;
  c.advance(5000);
  assert.equal(c.state.tick, held);
  c.input();
  c.advance(2*tick);
  c.send({type:'resync', repair:8});
  assert.equal(c.state.tick, held + 2);
  c.advance(1000);
  const expired = c.state.tick;
  c.advance(1500);
  assert.equal(c.state.tick, expired);
  assert.ok(expired - held <= 21);
});

test('old pictures release held commands, require a current view and never spend credits', () => {
  const c = client();
  const seenWire = c.state.wireSeq;
  c.start();
  for (let i = 0; i < 8; i++) {
    c.input();
    c.advance(125);
  }
  c.input({buy:['rifle']}, {seenWire});
  assert.equal(c.messages.at(-2).reason, 'expired');
  assert.equal(c.messages.at(-1).type, 'inputExpired');
  c.send({type:'resync',repair:1});
  assert.equal(c.messages.at(-1).repair, 1);
  c.input();
  assert.equal(c.messages.at(-1).type, 'inputCurrent');
  assert.equal(c.owner.weapon, 'pistol');
  c.send({type:'resync',repair:2});
  c.send({type:'resync',repair:3});
  c.advance(400);
  assert.deepEqual(c.messages.filter(m => m.repair).map(m => m.repair), [1,3]);
});

test('regular snapshots average 20 Hz, a stalled worker limits debt, and unacknowledged views are bounded', () => {
  const c = client({mode:'range', variant:'regular'});
  c.advance(1000);
  assert.equal(c.messages.filter(m => m.type === 'delta').length, 20);
  const tickBefore = c.state.tick;
  c.stall(10000);
  assert.ok(c.state.tick - tickBefore <= 11);
  c.advance(100);
  assert.ok(c.state.tick - tickBefore <= 17);
  const slow = client({}, false);
  slow.advance(10000);
  assert.equal(slow.state.wireSeq, 5);
  assert.equal(slow.wake, Infinity);
  const seen = slow.state.tick;
  slow.send({type:'resync',repair:17});
  assert.equal(slow.messages.at(-1).type, 'state');
  assert.equal(slow.messages.at(-1).repair, 17);
  assert.equal(slow.state.tick, seen);
  slow.send({type:'receipt',seq:6});
  slow.advance(125);
  assert.ok(slow.state.tick <= seen + 8);
});

test('a training outcome survives a full message queue, supports a repair and sleeps until rematch', () => {
  const c = client({mode:'training', variant:'regular'}, false);
  c.advance(250);
  assert.equal(c.wake, Infinity);
  c.send({type:'skipLesson'});
  c.send({type:'receipt', seq:5});
  assert.equal(c.state.phase, 'ended');
  assert.equal(c.state.result.reason, 'Training skipped');
  assert.ok(c.state.timeline.some(e => e.type === 'result'));
  assert.equal(c.wake, Infinity);
  c.send({type:'resync', repair:12});
  assert.equal(c.messages.at(-1).repair, 12);
  assert.equal(c.state.phase, 'ended');
  assert.equal(c.wake, Infinity);
  c.send({type:'reset'});
  assert.equal(c.state.tick, 0);
  assert.equal(c.state.result, null);
  assert.ok(Number.isFinite(c.wake));
});

test('Mid Rush is explicit, projected through the real tab host, and never implied by an unrelated variant',()=>{
  const game=client({variant:'tower-race',singleLane:true,team:1,role:'medic'})
  assert.equal(game.seat.singleLane,true)
  assert.equal(game.owner.role,'medic')
  assert.equal(game.state.players.length,10)
  game.start()
  assert.equal(game.state.singleLane,true)
  assert.equal(game.state.towerRace.endsAt,180)
  for(const options of [{variant:'tower-race'},{variant:'tower-race',singleLane:1},{variant:'regular',singleLane:true},{variant:'ancient-assault',singleLane:true}]){
    const normal=client(options)
    assert.ok(!normal.seat.singleLane&&!normal.state.singleLane)
    if(normal.state.towerRace)assert.equal(normal.state.towerRace.endsAt,300)
  }
})
