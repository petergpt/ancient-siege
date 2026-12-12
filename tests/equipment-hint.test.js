import test from 'node:test'
import assert from 'node:assert/strict'
import { equipmentFeedback } from '../client/equipment-hint.js'

const live = { phase: 'live', time: 40 }
const operator = { hp: 100, connected: true, primary: { id: 'smg' }, slot: 'sidearm' }
const rifle = { id: 'fx1', kind: 'drop', status: 'ready', weapon: 'rifle', mag: 22, reserve: 92 }
const bag = { id: 'fx2', kind: 'satchel', status: 'ready', amount: 24 }
const cue = (target, seat = operator, key = 'J', state = live) =>
  equipmentFeedback(state, { ...seat, equipmentInteraction: target }, key)

test('either faction sees the selected gun and its retained ammo, including while holding a sidearm', () => {
  for (const team of [0, 1]) {
    const equipped = { ...operator, team }
    assert.equal(cue({ ...rifle, swap: true }, equipped).hint, 'J · Swap Compact SMG for Service rifle · 22/92')
    assert.equal(cue({ ...rifle, swap: false }, { ...equipped, primary: null }, 'Mouse 4').hint,
      'Mouse 4 · Recover Service rifle · 22/92')
    assert.equal(cue({ ...rifle, swap: true }, { ...equipped, primary: { id: 'smg', loan: true } }).hint,
      'J · Replace bound Compact SMG with Service rifle · 22/92')
  }
})

test('the actionable satchel advertises the binding, hold time and personal capped benefit', () => {
  assert.equal(cue(bag).hint, 'Hold J · Refill 24 reserve rounds from satchel · 0.75s · Compact SMG')
  assert.equal(cue({ ...bag, amount: 1 }, operator, 'MMB').hint,
    'Hold MMB · Refill 1 reserve round from satchel · 0.75s · Compact SMG')
})

test('only the server-confirmed continuous hold supplies channel progress', () => {
  const holding = { ...bag, status: 'holding', start: 39.5, end: 40.25 }
  assert.deepEqual(cue(holding), { channel: { label: 'Hold J · Refilling 24 reserve rounds · Compact SMG', start: 39.5, end: 40.25 } })
  const es = equipmentFeedback(live, { ...operator, slot:'knife', equipmentInteraction:holding }, 'J', 'es')
  assert.equal(es.channel.label, 'Mantén J · Recogiendo 24 cartuchos de reserva · Subfusil compacto')
  assert.ok(!cue(bag).channel)
  assert.ok(!cue({ ...bag, status: 'used' }).channel)
  assert.equal(cue({ ...holding, start: undefined }), null)
  assert.equal(cue(undefined), null)
})

test('a refused refill explains the personal reason without offering an interaction', () => {
  for (const [status, reason] of Object.entries({
    used: 'Ammo satchel · Already used', full: 'Ammo satchel · Reserve full',
    'no-primary': 'Ammo satchel · Primary required', enemy: 'Enemy satchel · Shoot to destroy',
  })) {
    assert.deepEqual(cue({ id: bag.id, kind: bag.kind, status }), { hint: reason })
  }
})

test('overlap uses only the authorized target, and stale or observed equipment cannot create a local prompt', () => {
  const surrounded = { ...live, effects: [rifle, bag, { ...rifle, id: 'expired' }] }
  assert.equal(cue(undefined, operator, 'E', surrounded), null)
  assert.match(cue(bag, operator, 'E', surrounded).hint, /Hold E · Refill/)
  assert.match(cue(rifle, operator, 'E', surrounded).hint, /E · Recover Service rifle/)
  for (const seat of [{ ...operator, hp: 0 }, { ...operator, connected: false }]) {
    assert.equal(cue(rifle, seat), null)
  }
  for (const state of [{ ...live, phase: 'assembly' }, { ...live, phase: 'ended' },
    { ...live, paused: true }, { ...live, lesson: { title: 'Escort the wave' } }]) {
    assert.equal(cue(bag, operator, 'E', state), null)
  }
})
