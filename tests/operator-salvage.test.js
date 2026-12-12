import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame, setInput, snapshot} from '../game/core.js';
import {nearbyObjectiveHint} from '../client/ui.js';
import {tickCombat} from '../game/combat.js';
import {tickField} from '../game/field.js';
import {heightAt} from '../game/map.js';
import {readInput, seatPlayer} from '../server/protocol.js';

const dt = 1 / 64;
const drops = game => game.field.filter(e => e.id.startsWith('gear-drop-'));
const claims = game => game.events.filter(e => e.type === 'gear_claimed');

function put(p, x, z) {
  Object.assign(p, {x, y: heightAt(x, z), z, vx: 0, vz: 0});
}

function setup(victimBelt = ['medpack'], ownerBelt = []) {
  const game = createGame({seed: 8713, variant: 'loadout', mode: 'practice', difficulty: 'regular'});
  Object.assign(game, {phase: 'live', time: 4});
  game.players.forEach(p => { p.bot = false; });
  const [owner, other] = game.players;
  const victim = game.players[5];
  function send(p, input) {
    const command = readInput({seq: p.input.seq + 1, ...input});
    assert(setInput(game, p.id, command));
    return command.seq;
  }
  function advance(count = 1) {
    for (let i = 0; i < count; i++) {
      game.tick++;
      game.time += dt;
      tickCombat(game, dt, false);
      tickField(game, dt);
    }
  }
  if (victimBelt.length) send(victim, {buy: victimBelt});
  if (ownerBelt.length) send(owner, {buy: ownerBelt});
  advance();
  assert.deepEqual(victim.utility, victimBelt);
  assert.deepEqual(owner.utility, ownerBelt);
  put(owner, 1.8, 6);
  put(victim, -6, 6);
  function down(source = owner, attack = 'rifle', region = 'head') {
    return game.damage(victim, 1000, source, attack, region);
  }
  function drop() {
    down();
    assert.equal(victim.hp, 0);
    assert.equal(drops(game).length, 1);
    return drops(game)[0];
  }
  function hold(p, item, dx = 1) {
    put(p, item.x + dx, item.z);
    send(p, {interact: true});
  }
  return {game, owner, other, victim, send, advance, down, drop, hold};
}

test('an ordinary hostile pistol round drops one unused paid health pack at the defeated operator', () => {
  const {game, owner, victim, send, advance} = setup();
  victim.hp = 4;
  const yaw = Math.atan2(victim.x - owner.x, owner.z - victim.z);
  const pitch = Math.atan2(victim.y + 1.1 - owner.y - 1.62, Math.hypot(victim.x - owner.x, victim.z - owner.z));
  const seq = owner.input.seq + 1;
  send(owner, {yaw, pitch, fire: true, firePress: seq, firePressTick: game.tick});
  advance();
  assert.equal(victim.hp, 0);
  assert(game.events.some(e => e.type === 'shot' && e.actor === owner.id && e.weapon === 'pistol'));
  assert(game.events.some(e => e.type === 'hit' && e.actor === owner.id && e.target === victim.id && e.amount === 4));
  const [item] = drops(game);
  assert.equal(drops(game).length, 1);
  assert.equal(item.kind, 'pickup');
  assert.equal(item.type, 'medpack');
  assert.equal(item.charge, 1);
  assert.equal(item.expires - game.time, 20);
  assert(Math.hypot(item.x - victim.x, item.z - victim.z) <= 2);
  assert.deepEqual(victim.utility, []);
  assert.equal(game.damage(victim, 40, owner, 'rifle', 'torso'), 0);
  assert.equal(drops(game).length, 1);
});

test('armor takes precedence and transfers the actual remainder after the lethal torso impact', () => {
  const {game, owner, victim, hold, advance} = setup(['medpack', 'armor']);
  assert.equal(game.damage(victim, 12, owner, 'rifle', 'torso'), 6);
  assert.equal(victim._armorRemaining, 14);
  victim.hp = 4;
  assert.equal(game.damage(victim, 10, owner, 'pistol', 'torso'), 4);
  assert.equal(drops(game).length, 1);
  const [armor] = drops(game);
  assert.equal(armor.type, 'armor');
  assert.equal(armor.charge, 1);
  assert.deepEqual(victim.utility, []);
  hold(owner, armor);
  advance(48);
  assert.equal(owner.fieldChannel.end - owner.fieldChannel.start, .75);
  assert.deepEqual(owner.utility, []);
  advance();
  assert.deepEqual(owner.utility, ['armor']);
  assert.equal(owner._armorRemaining, 9);
  assert.equal(drops(game).length, 0);
  assert.deepEqual(claims(game).map(e => [e.actor, e.item]), [[owner.id, 'armor']]);
  assert.equal(game.damage(owner, 30, game.players[6], 'rifle', 'torso'), 21);
  assert.deepEqual(owner.utility, []);
  advance(55);
  assert.equal(claims(game).length, 1);
});

test('when a lethal impact consumes the whole plate, only an unused pack can fall', () => {
  for (const belt of [['armor', 'medpack'], ['armor']]) {
    const {game, owner, victim} = setup(belt);
    game.damage(victim, 1000, owner, 'rifle', 'torso');
    assert.equal(victim.hp, 0);
    assert.deepEqual(drops(game).map(e => e.type), belt.length === 2 ? ['medpack'] : []);
  }
});

test('friendly or self damage, tower final damage, reform, spent kit and other utility do not produce gear', () => {
  for (const source of ['ally', 'self', 'detached operator', 'tower', 'credited tower', 'aegis', 'used', 'other']) {
    const {game, owner, victim, down, send, advance} = setup(source === 'other' ? ['smoke'] : ['medpack']);
    const tower = game.structures.find(e => e.team !== victim.team && e.type === 'tower');
    if (source === 'used') {
      victim.hp = 20;
      send(victim, {throw: 'medpack'});
      advance();
      assert.deepEqual(victim.utility, []);
    }
    if (source === 'credited tower') {
      assert.equal(game.damage(victim, 7, owner, 'pistol', 'limb'), 7);
    }
    if (source === 'aegis') victim.aegisUntil = game.time + 60;
    if (source === 'tower' || source === 'credited tower') assert(tower);
    const lethal = source.includes('tower') ? tower : source === 'ally' ? game.players[6] : source === 'self' ? victim : owner;
    // A detached record has the same identity and team, but is outside the active roster.
    down(source === 'detached operator' ? {...owner} : lethal, source.includes('tower') ? 'tower' : 'pistol', 'head');
    assert.equal(victim.hp > 0, source === 'ally', source);
    if (source === 'credited tower') assert.equal(owner.kills, 1);
    if (source === 'aegis') assert(victim.reforming);
    assert.equal(drops(game).length, 0, source);
  }
});

test('full belts and duplicate kit cannot start a claim or consume the single charge', () => {
  for (const [gear, belt] of [['medpack', ['flare','smoke']], ['medpack', ['medpack']], ['armor', ['armor']]]) {
    const {game, owner, other, advance, drop, hold} = setup([gear], belt);
    const item = drop();
    hold(owner, item);
    advance();
    assert.equal(owner.fieldChannel, null);
    advance(51);
    assert.deepEqual(owner.utility, belt);
    assert.equal(owner.fieldChannel, null);
    assert.equal(drops(game)[0].charge, 1);
    hold(other, item, 2);
    advance(49);
    assert.deepEqual(other.utility, [gear]);
    assert.equal(claims(game).length, 1);
  }
});

test('the same last charge cannot pay both seats or pay the winner again on rejoin', () => {
  const {game, owner, other, advance, drop, hold} = setup();
  const item = drop();
  hold(other, item, -.8);
  hold(owner, item, .8);
  advance(48);
  assert.equal(owner.fieldChannel.end, other.fieldChannel.end);
  assert.deepEqual(owner.utility, []);
  assert.deepEqual(other.utility, []);
  advance();
  assert.deepEqual(owner.utility, ['medpack']);
  assert.deepEqual(other.utility, []);
  assert.equal(drops(game).length, 0);
  seatPlayer(game, {playerId: owner.id, ack: owner.input.seq}, false);
  seatPlayer(game, {playerId: owner.id, ack: owner.input.seq}, true);
  hold(owner, item);
  advance(65);
  assert.deepEqual(owner.utility, ['medpack']);
  assert.deepEqual(other.utility, []);
  assert.deepEqual(claims(game).map(e => e.actor), [owner.id]);
});

test('release, movement, firing, damage, distance and reconnect end a hold before payment', () => {
  for (const interruption of ['release','movement','firing','damage','walkout','rejoin']) {
    const {game, owner, advance, send, hold, drop} = setup();
    const item = drop();
    hold(owner, item);
    advance(32);
    assert.equal(owner.fieldChannel.id, item.id, interruption);
    if (interruption === 'release') send(owner, {interact: false});
    if (interruption === 'movement') send(owner, {interact: true, mx: 1});
    if (interruption === 'firing') send(owner, {interact: true, fire: true, firePress: owner.input.seq + 1, firePressTick: game.tick});
    if (interruption === 'damage') assert.equal(game.damage(owner, 1, game.players[6], 'pistol', 'limb'), 1);
    if (interruption === 'walkout') put(owner, item.x + 2.01, item.z);
    if (interruption === 'rejoin') {
      seatPlayer(game, {playerId: owner.id, ack: owner.input.seq}, false);
      seatPlayer(game, {playerId: owner.id, ack: owner.input.seq}, true);
    }
    advance();
    assert.equal(owner.fieldChannel, null, interruption);
    assert.equal(drops(game)[0].charge, 1, interruption);
    hold(owner, item);
    advance(48);
    assert.deepEqual(owner.utility, [], interruption);
    advance();
    assert.deepEqual(owner.utility, ['medpack'], interruption);
    assert.equal(claims(game).length, 1, interruption);
  }
});

test('a nearby claimant cannot finish a channel that straddles the twenty-second expiry', () => {
  const {game, owner, drop, advance, hold} = setup();
  const item = drop();
  game.time = item.expires - 32 * dt;
  hold(owner, item);
  advance();
  assert.equal(owner.fieldChannel.id, item.id);
  advance(49);
  assert.equal(drops(game).length, 0);
  assert.equal(owner.fieldChannel, null);
  assert.deepEqual(owner.utility, []);
  assert.equal(claims(game).length, 0);
});

test('the pack changes belts once without a purchase, refund or extra kill credit', () => {
  const {game, owner, victim, send, advance, down} = setup();
  const collector = game.players[6];
  send(collector, {buy: 'flare'});
  advance();
  assert.equal(victim.credits, 2750);
  assert.equal(collector.credits, 2800);
  assert(collector.lastRefund.before);
  put(victim, collector.x + .7, collector.z);
  down();
  assert.equal(owner.credits, 3120);
  assert.equal(drops(game)[0].type, 'medpack');
  const wallets = game.players.map(p => p.credits);
  const priorPayments = game.events.filter(e => ['credits','purchase','refund'].includes(e.type)).map(e=>e.id);
  send(collector, {interact: true});
  advance(49);
  assert.deepEqual(collector.utility, ['flare','medpack']);
  assert.deepEqual(victim.utility, []);
  send(collector, {refund: true});
  advance();
  assert.equal(collector.armoryReceipt.type, 'notice');
  assert.match(collector.armoryReceipt.message, /exchanging equipment/);
  assert.deepEqual(collector.utility, ['flare','medpack']);
  put(collector, -6, 6);
  collector.hp = 50;
  send(collector, {throw: 'medpack'});
  advance();
  assert.equal(collector.hp, 75);
  assert.deepEqual(collector.utility, ['flare']);
  assert.deepEqual(game.players.map(p => p.credits), wallets);
  assert.deepEqual(game.events.filter(e => ['credits','purchase','refund'].includes(e.type)).map(e=>e.id), priorPayments);
  assert.deepEqual(claims(game).map(e=>[e.actor,e.item]), [[collector.id,'medpack']]);
});


test('the scoped salvage prompt uses the active F7 bind in both languages and clears for hidden or already carried gear', () => {
  for (const [type, english, spanish] of [
    ['armor', 'Body armor', 'Blindaje corporal'],
    ['medpack', 'Health pack', 'Botiquín'],
  ]) {
    const {game, owner, other, drop, send, advance} = setup([type]);
    const item = drop();
    put(owner, item.x + 1, item.z);
    function readPrompt(player, language, visible) {
      const state = snapshot(game, player.id);
      const me = state.players.find(row => row.id === player.id);
      assert.equal(state.observerId, me.id);
      assert.equal(state.field.some(row => row.id === item.id), visible);
      return nearbyObjectiveHint(state, me, null, 'F7', [], '', null, language);
    }
    assert.equal(readPrompt(owner, 'en', true), 'Hold F7 · Collect ' + english + ' · 0.75s');
    assert.equal(readPrompt(owner, 'es', true), 'Mantén F7 · Recoger ' + spanish + ' · 0,75 s');
    owner.flashUntil = game.time + 1;
    assert.equal(readPrompt(owner, 'en', false), '');
    assert.equal(readPrompt(owner, 'es', false), '');
    // The second seat already has its own copy. The world object remains in reach.
    send(other, {buy: type});
    advance();
    assert.deepEqual(other.utility, [type]);
    put(other, item.x - 1, item.z);
    assert.equal(readPrompt(other, 'en', true), '');
    assert.equal(readPrompt(other, 'es', true), '');
  }
});
