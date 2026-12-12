import assert from 'node:assert/strict'
import test from 'node:test'
import { formatMatchEvent } from '../client/ui.js'
import { BUILDINGS } from '../game/map.js'
const describe = (row) => formatMatchEvent(row, BUILDINGS, (id) => (id === 'p6' ? 'Latch' : id))
test('each tower, Ancient shield, destruction and match outcome has an identifiable timeline subject', () => {
  const inner = BUILDINGS.find((b) => b.team === 0 && b.tier === 4)
  const outer = BUILDINGS.find((b) => b.team === 1 && b.tier === 1 && b.lane === 'mid')
  assert.match(
    describe({ type: 'shield', entity: inner.id, open: true }),
    /^Radiant inner tower [12] shield opened$/,
  )
  assert.equal(describe({ type: 'structure_destroyed', entity: outer.id }), 'Dire mid tier 1 tower destroyed')
  assert.equal(describe({ type: 'shield', entity: 'socket0', open: false }), 'Radiant Ancient shield closed')
  assert.equal(
    describe({ type: 'planted', player: 'p6', socket: 'socket0', team: 1 }),
    'Latch armed the Radiant Ancient',
  )
  assert.equal(describe({ type: 'planted', socket: 'socket0', team: 1 }), 'Dire armed the Radiant Ancient')
  assert.equal(
    describe({ type: 'detonation', socket: 'socket0', team: 1 }),
    'Device detonated at the Radiant Ancient',
  )
  assert.equal(describe({ type: 'result', reason: 'detonation', winner: 1 }), 'Dire won by detonation')
})
