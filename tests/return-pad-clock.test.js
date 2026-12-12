import test from 'node:test'
import assert from 'node:assert/strict'
import { createReturnPadClock } from '../client/return-pad-clock.js'

function packet(time = 30, me = {}, state = {}) {
  const player = {
    id: 'p7', team: 1, deaths: 2, hp: 0, connected: true, respawnAt: 34.046875,
    deathRecap: {at: 25.046875}, padStatus: {top: false, mid: true, bottom: true},
    reinforcement: {status: 'selected', requested: 'fountain', destination: 'fountain', respawnAt: 34.046875},
    ...me,
  }
  return {matchId: 'match', room: 'room', time, tick: Math.round(64 * time),
    phase: 'live', observerId: 'p6', players: [player, {id: 'p6', team: 1, hp: 50}], ...state}
}
const me = s => s.players[0]
const receive = (c, s, t) => c.observe(s, me(s), t)
const read = (c, s, t) => c.read(s, me(s), t)
const choice = (status, destination = 'mid') => ({
  reinforcement: {status, requested: destination, destination, respawnAt: 34.046875},
})

test('the current receipt offers the reported lanes, including reselection of a forward destination', () => {
  for (const mode of ['private', 'practice', 'unranked', 'training', 'range']) {
    const c = createReturnPadClock()
    const s = packet(30, choice('selected', 'mid'), {mode})
    receive(c, s, 2000)
    assert.deepEqual(read(c, s, 2000), {forwardOpen: true, lanes: ['mid','bottom'], fountain: true, nextChangeAt: 2500})
  }
  const c = createReturnPadClock()
  const s = packet(30, {padStatus: {top: true, mid: 1, bottom: 'true'}}, {observerId: 'p7'})
  receive(c, s, 0)
  assert.deepEqual(read(c, s, 0).lanes, ['top'])
})

test('elapsed wall time alone cannot turn a last-life pad row into a current report', () => {
  const c = createReturnPadClock()
  const first = packet(25.53125)
  receive(c, first, 1000)
  assert.deepEqual(read(c, first, 1015.625).lanes, [])
  assert.deepEqual(read(c, first, 1499).lanes, [])
  const refreshed = packet(25.546875)
  receive(c, refreshed, 1016)
  assert.deepEqual(read(c, refreshed, 1016).lanes, ['mid','bottom'])
  for (const invalid of [{deathRecap: null}, {deathRecap: {}}, {deathRecap: {at: NaN}}, {padStatus: null}]) {
    const s = packet(26, invalid)
    receive(c, s, 1050)
    assert.deepEqual(read(c, s, 1050).lanes, [])
    assert.equal(read(c, s, 1050).fountain, true)
  }
})

test('a held-open panel crosses the exact warning in wall time and expires even without another packet', () => {
  const c = createReturnPadClock()
  const s = packet(32.53125) // 8EB076 cutoff 32.546875: one tick left
  receive(c, s, 5000)
  assert.equal(read(c, s, 5015.624).nextChangeAt, 5015.625)
  assert.deepEqual(read(c, s, 5015.625), {forwardOpen: false, lanes: [], fountain: true, nextChangeAt: 5500})
  assert.equal(read(c, s, 5499.999).fountain, true)
  assert.equal(read(c, s, 5500), null)
  const atCutoff = packet(32.546875)
  receive(c, atCutoff, 5550)
  assert.equal(read(c, atCutoff, 5550).forwardOpen, false)
})

test('jitter, prolonged gaps and duplicate simulation receipts neither reopen the deadline nor refresh a stalled tick', () => {
  const c = createReturnPadClock()
  const s = packet(32.25)
  receive(c, s, 2000) // wall cutoff 2296.875
  const late = packet(32.265625)
  receive(c, late, 2290)
  assert.equal(read(c, late, 2290).nextChangeAt, 2296.875)
  assert.equal(read(c, late, 2297).forwardOpen, false)
  const repeated = packet(32.265625)
  receive(c, repeated, 2700)
  assert.equal(read(c, repeated, 2790), null)
  assert.equal(read(c, late, 2700), null) // only the current player object is usable
  const resumed = packet(32.30)
  receive(c, resumed, 3200)
  assert.equal(read(c, resumed, 3200).forwardOpen, false)
  receive(c, s, 3210) // older incoming tick cannot rewrite a live deadline
  assert.equal(read(c, s, 3210), null)
})

test('Fountain stays legal after selection, warning, refusal or cancellation before the actual return', () => {
  for (const status of ['warned','late','unavailable']) {
    const c = createReturnPadClock()
    const s = packet(32.53, choice(status))
    receive(c, s, 1000)
    assert.deepEqual(read(c, s, 1000), {forwardOpen: false, lanes: [], fountain: true, nextChangeAt: 1500})
    const cancelled = packet(32.54, choice('selected','fountain'))
    receive(c, cancelled, 1005)
    assert.equal(read(c, cancelled, 1005).forwardOpen, false)
  }
  const c = createReturnPadClock()
  const before = packet(34.03125, choice('warned'))
  receive(c, before, 50)
  assert.equal(read(c, before, 50).fountain, true)
  const after = packet(34.046875, {hp: 100, ...choice('arrived')})
  receive(c, after, 66)
  assert.equal(read(c, after, 66), null)
  assert.equal(read(c, before, 66), null)
})

test('the genuine owner and exact latest row, tick, and current permitted eye are required', () => {
  const c = createReturnPadClock()
  const s = packet()
  receive(c, s, 200)
  for (const [other, p] of [[s, {...me(s)}], [s, s.players[1]], [{...s,tick:s.tick+1}, me(s)],
    [{...s,time:s.time+.01}, me(s)], [{...s,room:'elsewhere'}, me(s)], [{...s,matchId:'other'}, me(s)],
    [{...s,observerId:'p8'}, me(s)], [{...s,players:[{...me(s)},s.players[1]]}, me(s)]]) {
    assert.equal(c.read(other, p, 220), null)
  }
  assert.equal(read(c, s, 199), null)
  assert.equal(read(c, s, NaN), null)
})

test('non-participant, paused, ended, living and Aegis rows invalidate the prior pending choice', () => {
  for (const args of [
    [30,{}, {phase:'assembly'}], [30,{}, {phase:'ended'}], [30,{}, {result:{team:1}}], [30,{}, {paused:true}],
    [30,{}, {delayed:true}], [30,{}, {observerId:'unknown'}], [30,{hp:10}], [30,{bot:true}],
    [30,{connected:false}], [30,{reviveAt:33}], [30,{reforming:true}], [30,{reinforcement:null}],
    [30,choice('arrived')], [30,choice('fallback')], [30,choice('unknown')], [30,{respawnAt:33}],
  ]) {
    const c = createReturnPadClock(), before = packet(), s = packet(...args)
    receive(c, before, 50)
    receive(c, s, 51)
    assert.equal(read(c, s, 51), null)
    assert.equal(read(c, before, 51), null)
  }
  for (const change of [{team:0}, {hp:0}]) {
    const c = createReturnPadClock(), s = packet()
    Object.assign(s.players[1], change)
    receive(c, s, 0)
    assert.equal(read(c, s, 0), null)
  }
})

test('explicit resync, observed pause, match, room, owner or new life establish a new wall-clock baseline', () => {
  const first = packet(32.53125)
  for (const interruption of ['reset','pause','match','room','owner','death']) {
    const c = createReturnPadClock()
    receive(c, first, 500)
    assert.equal(read(c, first, 516).forwardOpen, false)
    if (interruption === 'reset') c.reset()
    if (interruption === 'pause') receive(c, packet(32.53125,{}, {paused:true}), 520)
    const s = packet(32.53125)
    if (interruption === 'match') s.matchId='next'
    if (interruption === 'room') s.room='next'
    if (interruption === 'owner') me(s).id='p5'
    if (interruption === 'death') me(s).deaths++
    receive(c, s, 1200)
    assert.equal(read(c, s, 1200).nextChangeAt, 1215.625, interruption)
  }
})
