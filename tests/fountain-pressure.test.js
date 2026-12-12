import test from 'node:test'
import assert from 'node:assert/strict'
import { FOUNTAINS } from '../game/map.js'
import { createFountainPressure } from '../client/fountain-pressure.js'
import { openReturnLanes } from '../client/reinforcement.js'

function tower(lane, hp, team = 1, changes = {}) {
  return {id: `tower-${team}-${lane}-1`, kind: 'structure', type: 'tower',
    tier: 1, team, lane, hp, maxHp: 1200, shieldOpen: true, ...changes}
}

const recipient = {id: 'p7', team: 1, bot: false, connected: true, hp: 100, ...FOUNTAINS[1]}
const teammate = {id: 'p5', team: 1, bot: true, hp: 100}
const rival = {id: 'p0', team: 0, bot: true, hp: 100}
const bottom = {tower: 'tower-1-bottom-1', lane: 'bottom', text: 'Your Bottom T1 was hit'}
const bottomEs = {...bottom, text: 'Impacto en tu T1 inferior'}

function picture(tick, structures, owner = recipient, changes = {}) {
  return {matchId: 'round-a', room: 'F010C8', mode: 'practice', variant: 'regular',
    phase: 'live', tick, time: tick / 64, observerId: owner.id,
    players: [owner, teammate, rival], structures, ...changes}
}

function receive(tracker, state, at = state.tick * 1000 / 64) {
  const me = state.players[0]
  tracker.observe(state, me, at)
  return tracker.read(state, me, 'en', at)
}

function hit() {
  const tracker = createFountainPressure()
  assert.equal(receive(tracker, picture(100, [tower('bottom', 900)])), null)
  const state = picture(103, [tower('bottom', 892)])
  assert.deepEqual(receive(tracker, state), bottom)
  return {tracker, state}
}

test('a cold, open or shielded tower stays quiet until the participant receives an actual allied outer HP loss', () => {
  const tracker = createFountainPressure()
  const ignored = [
    tower('bottom', 100, 0),
    tower('bottom', 100, 1, {tier: 2, id: 'tower-1-bottom-2'}),
    tower('mid', 100, 1, {id: 'tower-0-mid-1'}),
    tower('top', 100, 1, {type: 'barracks'}),
  ]
  const rows = (hp, open) => [tower('bottom', hp, 1, {shieldOpen: open}), ...ignored]
  assert.equal(receive(tracker, picture(100, rows(900, false))), null)
  assert.equal(receive(tracker, picture(103, rows(884, false))), null)
  assert.equal(receive(tracker, picture(106, rows(884, true).map((row, i) => i ? {...row, hp: 50} : row))), null)
  const recent = picture(109, rows(875, true))
  assert.deepEqual(receive(tracker, recent), bottom)
  assert.deepEqual(tracker.read(recent, recipient, 'es', 109 * 1000 / 64), bottomEs)
  assert.equal(receive(tracker, picture(112, rows(875, false))), null)
  assert.equal(receive(tracker, picture(115, rows(875, true))), null)
  assert.equal(receive(tracker, picture(118, rows(0, true))), null)
})

test('a dead participant may receive the public chip while following an ally; only the returned owner at their own fountain sees it', () => {
  const tracker = createFountainPressure()
  const dead = {...recipient, hp: 0}
  const follow = {observerId: teammate.id}
  assert.equal(receive(tracker, picture(100, [tower('bottom', 900)], dead, follow)), null)
  assert.equal(receive(tracker, picture(103, [tower('bottom', 892)], dead, follow)), null)
  assert.deepEqual(receive(tracker, picture(106, [tower('bottom', 892)])), bottom)
  assert.equal(receive(tracker, picture(109, [tower('bottom', 884)], recipient, follow)), null)
  assert.equal(receive(tracker, picture(112, [tower('bottom', 884)])), null)
  assert.equal(receive(tracker, picture(115, [tower('bottom', 870)], dead, {observerId: rival.id})), null)
  assert.equal(receive(tracker, picture(118, [tower('bottom', 870)])), null)
})

test('display uses the living owner’s own inclusive seven-metre fountain and supports each ordinary room mode', () => {
  for (const mode of ['practice', 'private', 'unranked']) for (const team of [0, 1]) {
    const tracker = createFountainPressure()
    const home = FOUNTAINS[team]
    const me = {...recipient, ...home, team, x: home.x + 7.01}
    const sample = (tick, hp, owner) => picture(tick, [tower('bottom', hp, team)], owner, {mode})
    assert.equal(receive(tracker, sample(100, 900, me)), null)
    assert.equal(receive(tracker, sample(103, 892, me)), null)
    assert.deepEqual(receive(tracker, sample(106, 892, {...me, x: home.x + 7})), {...bottom, tower: `tower-${team}-bottom-1`})
    assert.equal(receive(tracker, sample(109, 892, {...me, ...FOUNTAINS[1 - team]})), null)
  }
})

test('a switched owner, team, match, room or unsuitable scope cannot inherit the previous cue', () => {
  for (const [owner, changes] of [
    [{...recipient, id: 'p9'}, {}], [{...recipient, team: 0, ...FOUNTAINS[0]}, {}],
    [recipient, {matchId: 'round-b'}], [recipient, {room: 'OTHER1'}],
    [{...recipient, bot: true}, {}], [{...recipient, connected: false}, {}],
    [{...recipient, flashUntil: 50}, {}], [recipient, {observerId: teammate.id}],
    [recipient, {phase: 'assembly'}], [recipient, {phase: 'ended'}], [recipient, {result: {winner: 1}}],
    [recipient, {paused: true}], [recipient, {mode: 'training'}], [recipient, {variant: 'tower-race'}],
    [recipient, {variant: 'loadout'}], [recipient, {lesson: {active: true}}], [recipient, {range: {active: true}}],
  ]) {
    const {tracker} = hit()
    const next = picture(106, [tower('bottom', 880, owner.team)], owner, changes)
    assert.equal(receive(tracker, next), null, JSON.stringify([owner.id, changes]))
    assert.equal(receive(tracker, picture(109, [tower('bottom', 880)])), null)
  }
  const {tracker, state} = hit()
  tracker.reset()
  assert.equal(receive(tracker, state), null)
})

test('a duplicate or corrected tick cannot manufacture a loss; missing, destroyed and regrown rows start a new baseline', () => {
  const tracker = createFountainPressure()
  const start = picture(100, [tower('bottom', 900)])
  assert.equal(receive(tracker, start), null)
  assert.equal(receive(tracker, start), null)
  assert.equal(receive(tracker, picture(100, [tower('bottom', 850)])), null)
  assert.equal(receive(tracker, picture(103, [tower('bottom', 850)])), null)
  assert.deepEqual(receive(tracker, picture(106, [tower('bottom', 840)])), bottom)
  assert.equal(receive(tracker, picture(109, [])), null)
  assert.equal(receive(tracker, picture(112, [tower('bottom', 700)])), null)
  assert.equal(receive(tracker, picture(115, [tower('bottom', 0)])), null)
  assert.equal(receive(tracker, picture(118, [tower('bottom', 500)])), null)
  assert.deepEqual(receive(tracker, picture(121, [tower('bottom', 490)])), bottom)
  assert.equal(receive(tracker, picture(115, [tower('bottom', 200)]), 2000), null)
  assert.equal(receive(tracker, picture(118, [tower('bottom', 200)]), 2050), null)
})

test('simultaneous public losses resolve consistently across row order, and a newer lane supersedes the older hit', () => {
  for (const reverse of [false, true]) {
    const tracker = createFountainPressure()
    const sample = (tick, bottomHp, topHp) => {
      const rows = [tower('top', topHp), tower('bottom', bottomHp)]
      return picture(tick, reverse ? rows.reverse() : rows)
    }
    assert.equal(receive(tracker, sample(100, 900, 950)), null)
    assert.deepEqual(receive(tracker, sample(103, 890, 940)), bottom)
    const next = sample(106, 890, 930)
    assert.deepEqual(receive(tracker, next), {tower: 'tower-1-top-1', lane: 'top', text: 'Your Top T1 was hit'})
    assert.equal(tracker.read(next, recipient, 'es', 106 * 1000 / 64).text, 'Impacto en tu T1 superior')
  }
})

test('a half-second gap on either clock, a backwards clock or an unobserved state cannot establish a fresh hit', () => {
  const start = picture(64, [tower('bottom', 900)])
  for (const [deltaTick, elapsed] of [[3,500], [32,49], [3,-1]]) {
    const tracker = createFountainPressure()
    receive(tracker, start, 1000)
    assert.equal(receive(tracker, picture(64 + deltaTick, [tower('bottom', 890)]), 1000 + elapsed), null)
  }
  const tracker = createFountainPressure()
  receive(tracker, start, 1000)
  const next = picture(95, [tower('bottom', 890)])
  assert.deepEqual(receive(tracker, next, 1499), bottom)
  assert.equal(tracker.read(next, recipient, 'en', 1999), null)
  assert.equal(tracker.read(picture(98, next.structures), recipient, 'en', 1500), null)
})

test('loss expires at 2.5 seconds on either clock even while unchanged HP continues to arrive', () => {
  for (const wallStep of [0.5, 2]) {
    const tracker = createFountainPressure()
    receive(tracker, picture(64, [tower('bottom', 900)]), 1000)
    assert.deepEqual(receive(tracker, picture(68, [tower('bottom', 890)]), 1100), bottom)
    // One stream expires on simulation time first; the other expires on wall time first.
    const limit = Math.min(160, 160 / wallStep)
    for (let delta=4; delta<=limit; delta+=4) {
      const now=1100 + delta * 1000 / 64 * wallStep
      const got=receive(tracker, picture(68 + delta, [tower('bottom', 890)]), now)
      assert.deepEqual(got, delta < limit ? bottom : null)
    }
  }
})

test('dead owners at either eye can find the most recent hit among their available pads, away from home', () => {
  for (const team of [0, 1]) for (const following of [false, true]) {
    const tracker = createFountainPressure()
    const me = {...recipient, team, hp: 0, x: 0, z: 0, respawnAt: 20, deathRecap: {at: 0},
      padStatus: {top: false, mid: true, bottom: true}, reinforcement: {status: 'selected', destination: 'fountain'}}
    const ally = {...teammate, team}
    const state = (tick, top, mid, bottom) => picture(tick,
      [tower('top', top, team), tower('mid', mid, team), tower('bottom', bottom, team)], me,
      {observerId: following ? ally.id : me.id, players: [me, ally]})
    const ingest = s => {
      const now = s.tick * 1000 / 64
      assert.equal(receive(tracker, s, now), null)
      return tracker.readForPads(s, me, openReturnLanes(me, s.time), 'es', now)
    }
    assert.equal(ingest(state(100, 900, 900, 900)), null)
    const expected = {...bottomEs, tower: `tower-${team}-bottom-1`}
    assert.deepEqual(ingest(state(103, 900, 890, 890)), expected)
    const topHit = state(106, 880, 890, 890)
    assert.deepEqual(ingest(topHit), expected)
    const at = 106 * 1000 / 64
    assert.deepEqual(tracker.readForPads(topHit, me, ['mid'], 'en', at),
      {lane: 'mid', tower: `tower-${team}-mid-1`, text: 'Your Mid T1 was hit'})
    for (const lanes of [[], ['fountain'], undefined]) assert.equal(tracker.readForPads(topHit, me, lanes, 'en', at), null)
    const midHit = state(109, 880, 880, 890)
    assert.equal(ingest(midHit).lane, 'mid')
  }
})

test('dead-pad reads require a fresh observed owner packet; a room, eye or life change cannot reuse it', () => {
  const dead = {...recipient, hp: 0}
  const tracker = createFountainPressure()
  const read = (s, owner, now) => tracker.readForPads(s, owner, ['bottom'], 'en', now)
  const baseline = picture(64, [tower('bottom', 900)], dead)
  const hit = picture(68, [tower('bottom', 892)], dead, {observerId: teammate.id})
  receive(tracker, baseline, 1000)
  receive(tracker, hit, 1060)
  assert.deepEqual(read(hit, dead, 1060), bottom)
  assert.deepEqual(read(hit, dead, 1559), bottom)
  for (const now of [1059, 1560, NaN]) assert.equal(read(hit, dead, now), null)
  assert.equal(read({...hit}, dead, 1060), null)
  assert.equal(read(hit, teammate, 1060), null)
  for (const changes of [{observerId: rival.id}, {observerId: 'missing'}, {variant: 'tower-race'},
    {matchId: 'other'}, {room: 'other'}, {players: [teammate]}]) {
    tracker.reset()
    receive(tracker, baseline, 1000)
    const next = {...hit, ...changes}
    tracker.observe(next, dead, 1060)
    assert.equal(read(next, dead, 1060), null)
  }
  tracker.reset()
  receive(tracker, baseline, 1000)
  const returned = picture(68, hit.structures)
  assert.deepEqual(receive(tracker, returned, 1060), bottom)
  assert.equal(read(returned, recipient, 1060), null)
  assert.equal(read(returned, dead, 1060), null)
  tracker.reset()
  assert.equal(read(hit, dead, 1060), null)
})
