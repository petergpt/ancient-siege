import assert from 'node:assert/strict'
import test from 'node:test'
import { createFireTrigger } from '../client/fire-trigger.js'

const owner = (hp, deaths = 0, id = 'p5') => ({ id, hp, deaths })

test('dead mouse or remapped key cannot arm the returned owner or their spectator camera', () => {
  for (const code of ['Mouse0','KeyJ']) {
    const trigger = createFireTrigger()
    trigger.observe(owner(100))
    trigger.present(owner(100))
    trigger.press(code)
    assert.ok(trigger.held)
    trigger.observe(owner(0,1))
    assert.equal(trigger.held,false)
    trigger.release(code)
    trigger.press(code)
    trigger.observe(owner(0,1))
    trigger.observe(owner(100,1))
    trigger.observe(owner(100,1))
    assert.equal(trigger.held,false)
    trigger.present(owner(100,1))
    trigger.release(code)
    trigger.press(code)
    assert.ok(trigger.held)
    trigger.release(code)
    assert.equal(trigger.held,false)
  }
})

test('ordinary automatic fire persists through living snapshots and ends with each bound source', () => {
  const trigger = createFireTrigger()
  trigger.observe(owner(100))
  trigger.present(owner(100))
  trigger.press('KeyJ')
  for (const hp of [98,85,90,100]) {
    trigger.observe(owner(hp))
    assert.ok(trigger.held)
  }
  trigger.press('Mouse0')
  trigger.release('KeyJ')
  assert.ok(trigger.held)
  trigger.release('Mouse0')
  assert.equal(trigger.held,false)
})

test('a skipped death, different seat or input neutralization discards all inherited triggers', () => {
  const trigger = createFireTrigger()
  trigger.observe(owner(100))
  trigger.present(owner(100))
  trigger.press('Mouse0')
  trigger.observe(owner(50,1))
  assert.equal(trigger.held,false)
  trigger.press('KeyJ')
  trigger.observe(owner(100,1,'p6'))
  assert.equal(trigger.held,false)
  trigger.press('Mouse0')
  trigger.clear()
  trigger.observe(owner(100,1,'p6'))
  assert.equal(trigger.held,false)
})

test('a new alternate can fire while a dead press stays held, then releases independently', () => {
  const trigger = createFireTrigger()
  trigger.observe(owner(0,1))
  trigger.press('Mouse0')
  trigger.observe(owner(50,1))
  trigger.present(owner(50,1))
  trigger.press('KeyJ')
  assert.ok(trigger.held)
  trigger.release('KeyJ')
  assert.equal(trigger.held,false)
  trigger.release('Mouse0')
  trigger.press('Mouse0')
  assert.ok(trigger.held)
})

test('a click from the old camera is discarded and the first presented owner frame accepts a fresh click', () => {
  const trigger = createFireTrigger()
  trigger.observe(owner(0,1))
  trigger.observe(owner(100,1))
  assert.equal(trigger.present(owner(100,1,'p6')),false)
  trigger.press('KeyJ')
  assert.equal(trigger.held,false)
  assert.equal(trigger.present(owner(100,1)),true)
  assert.equal(trigger.held,false)
  trigger.press('Mouse0')
  assert.ok(trigger.held)
  assert.equal(trigger.present(owner(100,1)),false)
  trigger.release('Mouse0')
  assert.equal(trigger.held,false)
})
