import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame, setInput, snapshot} from '../game/core.js';
import {BOT_DIFFICULTIES, tickBots} from '../game/bots.js';
import {eyeHeight, tickCombat} from '../game/combat.js';
import {canStand, heightAt} from '../game/map.js';

const dt = 1 / 64;
const yawTo = (from, to) => Math.atan2(to.x - from.x, from.z - to.z);
const yawDifference = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

function stand(game, player, x, z) {
  assert.ok(canStand(x, z, .38, game.structures, player.team));
  Object.assign(player, {x, z, y:heightAt(x, z), hp:100, protectionUntil:0, grounded:true});
}

function tick(scene) {
  const {game} = scene;
  game.tick++;
  game.time += dt;
  tickBots(game, dt);
  tickCombat(game, dt, false);
}

function arena(angle = .17, warm = true) {
  const game = createGame({mode:'practice', difficulty:'regular', seed:130374314});
  Object.assign(game, {phase:'live', time:34, tick:3776});
  for (const player of game.players) Object.assign(player, {hp:0, bot:false, respawnAt:1000});
  const bot = game.players[7], defender = game.players[2];
  const tower = game.structures.find(s => s.id === 'tower-0-mid-1');
  // Keep the existing siege window open and isolate the bot and combat clocks.
  // These are registered ground positions at the 8EB076 Mid T1 approach.
  Object.assign(tower, {shieldOpen:true, graceEnd:game.time + 4});
  stand(game, bot, -.89, -1.705);
  const heading = yawTo(bot, tower) + angle;
  stand(game, defender, bot.x + Math.sin(heading) * 45, bot.z - Math.cos(heading) * 45);
  Object.assign(bot, {bot:true, yaw:yawTo(bot, tower), slot:'primary', weapon:'support',
    primary:{id:'support', mag:48, reserve:144}});
  const scene = {game, bot, defender, tower};
  if (!warm) return scene;
  const before = tower.hp;
  for (let i = 0; i < 120 && before === tower.hp; i++) tick(scene);
  assert.ok(tower.hp < before, 'the bot must first land an ordinary tower shot');
  return scene;
}

function enemyRound(scene, hit) {
  const {game, bot, defender} = scene;
  const yaw = yawTo(defender, bot);
  const pitch = hit ? Math.atan2(bot.y + (bot.crouched ? .8 : 1.1) - defender.y - eyeHeight(defender),
    Math.hypot(bot.x - defender.x, bot.z - defender.z)) : .85;
  const seq = defender.input.seq + 1;
  assert.ok(setInput(game, defender.id, {seq, yaw, pitch, fire:true}));
  const hp = bot.hp, mag = defender.sidearm.mag;
  tick(scene);
  assert.equal(defender.sidearm.mag, mag - 1, 'the defender fired exactly once');
  assert.equal(bot.hp < hp, hit, 'the intended incoming round hit or missed');
  assert.ok(setInput(game, defender.id, {seq:seq + 1, yaw, pitch}));
}

function visibleToBot({game, bot, defender}) {
  return Number.isFinite(snapshot(game, bot.id).players.find(row => row.id === defender.id)?.x);
}

function smokeDefender({game, defender}) {
  game.effects.push({kind:'smoke', burst:true, resting:true, radius:4, x:defender.x, y:defender.y + 1, z:defender.z,
    burstAt:game.time - 1, ends:game.time + 8});
}

function returnShots(scene, ticks, previousPosition = null) {
  const {game, bot, defender} = scene;
  const first = game.tick;
  for (let i = 0; i < ticks; i++) tick(scene);
  return game.events.filter(e => {
    if (e.tick <= first || e.actor !== bot.id || e.type !== 'shot') return false;
    const shotYaw = Math.atan2(e.toX - e.x, e.z - e.toZ);
    return yawDifference(shotYaw, yawTo(e, defender)) < .09 ||
      (previousPosition && yawDifference(shotYaw, yawTo(e, previousPosition)) < .09);
  });
}

for (const difficulty of Object.keys(BOT_DIFFICULTIES)) {
  test(difficulty + ' returns fire on the 45 m shooter after its usual reaction', () => {
    const scene = arena();
    const {game, defender, tower} = scene;
    game.options.difficulty = difficulty;
    assert.ok(visibleToBot(scene));
    enemyRound(scene, true);
    const wound = game.time;
    const shots = returnShots(scene, 128);
    assert.ok(shots.length > 0, 'expected an actual shot toward the 45 m defender');
    assert.ok(shots[0].t - wound >= BOT_DIFFICULTIES[difficulty].reaction);
    assert.ok(defender.hp > 0 && visibleToBot(scene), 'the defender remains alive and visible at expiry');
    const before = tower.hp;
    assert.deepEqual(returnShots(scene, 65), [], 'a single wound cannot renew itself');
    assert.ok(tower.hp < before, 'bot resumed its tower attack');
  });
}

test('the 60 m acoustic limit is inclusive for a turn toward a distant visible shooter', () => {
  for (const distance of [60, 60.01]) {
    const scene = arena();
    const {game, bot, defender, tower} = scene;
    const heading = yawTo(bot, tower) + .17;
    stand(game, defender, bot.x + Math.sin(heading) * distance, bot.z - Math.cos(heading) * distance);
    assert.equal(Math.hypot(bot.x - defender.x, bot.z - defender.z), distance);
    assert.ok(visibleToBot(scene));
    enemyRound(scene, true);
    for (let i = 0; i < 14; i++) tick(scene);
    assert.equal(yawDifference(bot.yaw, yawTo(bot, defender)) < .07, distance === 60);
  }
});

test('a tower attacker still acquires a nearby visible rival without taking damage', () => {
  const scene = arena();
  const {game, bot, defender, tower} = scene;
  const heading = yawTo(bot, tower) + .17;
  stand(game, defender, bot.x + Math.sin(heading) * 37, bot.z - Math.cos(heading) * 37);
  assert.ok(visibleToBot(scene));
  assert.ok(returnShots(scene, 120).length);
  assert.equal(bot.hp, 100);
});

test('a visible rival, missed shot, tower damage and enemy orb do not identify a distant gunner', () => {
  for (const trigger of ['none', 'miss', 'tower', 'orb']) {
    const scene = arena();
    const {game, bot, defender, tower} = scene;
    assert.ok(visibleToBot(scene));
    if (trigger !== 'none') enemyRound(scene, false);
    if (trigger === 'tower') assert.ok(game.damage(bot, 8, tower, 'tower') > 0);
    if (trigger === 'orb') assert.ok(game.damage(bot, 8, defender, 'orb') > 0);
    const before = tower.hp;
    assert.deepEqual(returnShots(scene, 100), [], trigger);
    assert.ok(tower.hp < before, trigger + ' should leave the open tower under fire');
  }
});

test('a wound before the bot has fired at the tower does not prime a later retaliation', () => {
  const scene = arena(.17, false);
  const {tower, bot} = scene;
  tick(scene);
  assert.equal(bot.shotSerial, 0);
  const before = tower.hp;
  enemyRound(scene, true);
  assert.deepEqual(returnShots(scene, 100), []);
  assert.ok(tower.hp < before);
});

test('a real bullet from smoke or from behind cannot identify a distant retaliation target', () => {
  for (const condition of ['smoke', 'rear']) {
    const scene = arena(condition === 'rear' ? 2.4 : .17);
    if (condition === 'smoke') smokeDefender(scene);
    assert.equal(visibleToBot(scene), condition === 'rear');
    if (condition === 'rear')
      assert.ok(yawDifference(scene.bot.yaw, yawTo(scene.bot, scene.defender)) > Math.PI / 2);
    enemyRound(scene, true);
    assert.deepEqual(returnShots(scene, 100), [], condition);
  }
});

test('two visible opponents in the same sound band do not identify a distant shooter', () => {
  const scene = arena();
  const {game, bot, tower, defender} = scene;
  const second = game.players[1];
  const heading = yawTo(bot, tower) + .45;
  stand(game, second, bot.x + Math.sin(heading) * 45, bot.z - Math.cos(heading) * 45);
  assert.ok(visibleToBot(scene) && visibleToBot({...scene, defender:second}));
  enemyRound(scene, true);
  const report = snapshot(game, bot.id).events.findLast(e => e.type === 'shot' && e.weapon === 'pistol');
  assert.ok(report && !report.actor);
  for (const rival of [defender, second]) {
    assert.ok(yawDifference(yawTo(bot, report), yawTo(bot, rival)) <= Math.PI / 8);
    assert.equal(Math.round(Math.hypot(rival.x - bot.x, rival.z - bot.z) / 5), 9);
  }
  const before = tower.hp;
  assert.deepEqual(returnShots(scene, 100), []);
  assert.ok(tower.hp < before);
});

for (const cover of ['smoke', 'terrain']) {
  test('a distant retaliation target that enters ' + cover + ' ends aimed fire', () => {
    const scene = arena();
    const {game, bot, defender, tower} = scene;
    enemyRound(scene, true);
    let engaged = false;
    for (let i = 0; i < 120 && !engaged; i++) engaged = returnShots(scene, 1).length > 0;
    assert.ok(engaged);
    const previousPosition = {x:defender.x, z:defender.z};
    if (cover === 'smoke') smokeDefender(scene);
    else {
      // Step sideways across the registered sightline beside the Mid approach.
      const heading = yawTo(bot, tower) + .5;
      stand(game, defender, bot.x + Math.sin(heading) * 45, bot.z - Math.cos(heading) * 45);
    }
    assert.equal(visibleToBot(scene), false);
    const before = tower.hp;
    assert.deepEqual(returnShots(scene, 80, previousPosition), []);
    assert.ok(tower.hp < before, 'the bot resumed damaging the exposed Mid T1');
  });
}
