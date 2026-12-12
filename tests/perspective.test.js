import test from 'node:test'
import assert from 'node:assert/strict'
import { viewedOperator } from '../client/perspective.js'

test('reinforcement camera and combat readout follow only the living allied observer', () => {
  const owner = { id: 'p0', team: 0, hp: 0, credits: 600 },
    ally = { id: 'p1', team: 0, hp: 53, x: 0, y: 1, z: 10, credits: 2500 }
  const resolve = (row, id = 'p1') => viewedOperator({ players: [owner, row], observerId: id }, owner)
  assert.equal(resolve(ally), ally)
  for (const row of [{ ...ally, team: 1 }, { ...ally, hp: 0 }, { ...ally, x: undefined }])
    assert.equal(resolve(row), owner)
  assert.equal(resolve(ally, 'missing'), owner)
  owner.hp = 100
  assert.equal(resolve(ally), owner)
})
