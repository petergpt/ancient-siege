import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, setInput, snapshot } from '../game/core.js'
import { tickCombat, WEAPONS } from '../game/combat.js'
import { FOUNTAINS, heightAt } from '../game/map.js'
import { seatPlayer } from '../server/protocol.js'
import { createRecoveryNavigation, createSatchelEquipHandoff, dryRecoveryAction, resupplyChoice } from '../client/recovery-choice.js'
import { equipmentFeedback } from '../client/equipment-hint.js'

const keys = action => ({
  tool: 'Mouse 5', interact: 'J', primary: 'X', sidearm: 'V', knife: 'C', recall: 'H', map: 'M',
})[action]

function fixture(slot = 'knife') {
  const game = createGame({ mode: 'private', seed: 4362 })
  Object.assign(game, { phase: 'live', time: 12, nextWave: Infinity })
  for (const p of game.players) p.bot = false
  const owner = game.players[7]
  Object.assign(owner, {
    role: 'quartermaster', connected: true, hp: 32, x: -2, z: -3.2,
    y: heightAt(-2, -3.2), yaw: 0, pitch: 0, vx: 0, vz: 0, slot,
    weapon: slot === 'knife' ? 'knife' : slot === 'sidearm' ? 'pistol' : 'carbine',
    primary: { id: 'carbine', mag: 0, reserve: 0 },
    sidearm: { id: 'pistol', mag: 0, reserve: 0 }, toolReadyAt: 0,
  })
  function advance(n = 1) {
    for (let i = 0; i < n; i++) {
      game.tick++
      game.time += 1 / 64
      tickCombat(game, 1 / 64)
    }
  }
  function press(input) {
    assert.ok(setInput(game, owner.id, { seq: owner.input.seq + 1, yaw: owner.yaw, pitch: owner.pitch, ...input }))
    advance()
  }
  function read() {
    const state = structuredClone(snapshot(game, owner.id))
    return { state, me: state.players.find(p => p.id === owner.id) }
  }
  return { game, owner, advance, press, read }
}

function choices({ state, me }, selected = 'auto', optics = {}) {
  const pin = resupplyChoice(state, me, keys, createRecoveryNavigation(), selected, optics)
  const act = dryRecoveryAction(state, me, keys, createRecoveryNavigation(), selected, pin, optics)
  return { pin, act }
}
function assertTool(row) {
  assert.ok(row, 'expected a local deployment action')
  assert.equal(row.key, keys('tool'))
  assert.match(row.text, /satchel/i)
}
function assertNoTool(row) {
  assert.notEqual(row?.key, keys('tool'))
}
function assertPrimary(row) {
  assert.ok(row, 'expected the bound primary draw action')
  assert.equal(row.key, keys('primary'))
  assert.match(row.text, /carbine/i)
}

for (const slot of ['knife', 'sidearm', 'primary']) {
  test('both guns dry with ' + slot + ' equipped offers the actual bound Quartermaster tool', () => {
    const f = fixture(slot)
    assert.equal(f.read().me.toolReadyAt, 0)
    assertTool(choices(f.read()).act)
    f.owner.toolReadyAt = f.game.time
    assertTool(choices(f.read()).act)
    f.owner.toolReadyAt = f.game.time + 1 / 64
    assertNoTool(choices(f.read()).act)
  })
}

test('deploy requires an owned primary with capacity, ready role and a usable owner view', () => {
  const f = fixture('sidearm'), { state, me } = f.read()
  for (const extra of [
    { primary: null }, { primary: { id: 'carbine', mag: 0, reserve: WEAPONS.carbine.reserve } },
    { role: 'scout' }, { rearmUntil: state.time + 1 }, { toolReadyAt: undefined },
    { siegeChannel: 'plant' }, { fieldChannel: { action: 'recall' } },
  ]) assertNoTool(choices({ state, me: { ...me, ...extra } }).act)
  for (const inactive of [
    { state, me: { ...me, hp: 0 } }, { state, me: { ...me, connected: false } },
    { state: { ...state, observerId: 'p6' }, me },
    { state: { ...state, paused: true }, me }, { state: { ...state, phase: 'ended' }, me },
  ]) assert.deepEqual(choices(inactive), { pin: null, act: null })
  f.owner.primary.mag = 2
  assertPrimary(choices(f.read()).act)
  f.owner.slot = 'knife'
  f.owner.weapon = 'knife'
  assertNoTool(choices(f.read()).act)
})

test('a chosen map pin survives local dry guidance and a same-seat reconnection', () => {
  const f = fixture()
  const before = choices(f.read(), 'fountain')
  assert.equal(before.pin.route.id, 'fountain-1')
  assert.deepEqual(before.act, before.pin)
  const seat = { playerId: f.owner.id, ack: f.owner.input.seq }
  seatPlayer(f.game, seat, false)
  assert.deepEqual(choices(f.read(), 'fountain'), { pin: null, act: null })
  seatPlayer(f.game, seat, true)
  const after = choices(f.read(), 'fountain')
  assert.equal(after.pin.route.id, before.pin.route.id)
  assert.deepEqual(after.act, after.pin)
})

test('a personally seen empty supply keeps its map pin, while its HUD detour names the ready tool', () => {
  const f = fixture('sidearm')
  const plinth = f.game.field.find(a => a.id === 'site-bounty-top')
  Object.assign(f.owner, { x: plinth.x + .88, z: plinth.z, y: heightAt(plinth.x + .88, plinth.z) })
  plinth.charge = 0
  const view = f.read(), selected = 'supply:' + plinth.id
  const { pin, act } = choices(view, selected, { inCamera: () => true })
  assert.equal(pin.route.id, plinth.id)
  assert.equal(pin.route.stock, 'Empty')
  assertTool(act)
})

test('a true in-range camp cache is used ahead of deploying a new tool', () => {
  const f = fixture()
  f.game.field.push({
    id: 'camp-ammo-test', kind: 'pickup', type: 'ammo', charge: 1,
    x: f.owner.x + .25, y: f.owner.y, z: f.owner.z, expires: f.game.time + 10,
  })
  const optics = { inCamera: () => true }
  const { me, state } = f.read()
  for (const slot of ['knife', 'primary', 'sidearm']) {
    const hint = choices({ state, me: { ...me, slot } }, 'auto', optics).act
    assert.equal(hint.key, keys('interact'))
    assert.deepEqual(hint.campAmmo, {id:'camp-ammo-test', weapon:'carbine', rounds:WEAPONS.carbine.mag, duration:.75})
  }
  const withSidearm = {...me, slot:'primary', sidearm:{...me.sidearm, mag:8}}
  assert.equal(choices({state,me:withSidearm},'auto',optics).act.key,keys('interact'))
  withSidearm.equipmentInteractHeld=true
  const release=choices({state,me:withSidearm},'auto',{...optics,heldKeys:['K','J']}).act
  assert.match(release.text,/^Release K \+ J, then hold K for 0.75 s · 25 Carbine reserve rounds$/)
})

test('in the actual allied fountain the next free refill wins over spending a ready tool', () => {
  const f = fixture('primary'), fountain = FOUNTAINS[f.owner.team]
  Object.assign(f.owner, { x: fountain.x, y: heightAt(fountain.x, fountain.z), z: fountain.z, _nextRegen: f.game.time + .125 })
  assert.equal(choices(f.read()).act.kind, 'fountain')
  assert.equal(f.owner.primary.reserve, 0)
  f.advance(7)
  assert.equal(f.owner.primary.reserve, 0)
  f.advance()
  assert.equal(f.owner.primary.reserve, WEAPONS.carbine.mag)
  assert.equal(f.owner.sidearm.reserve, WEAPONS.pistol.mag)
  assert.equal(f.owner.toolReadyAt, 0)
  assertNoTool(choices(f.read()).act)
})

test('a visible world-effect row alone cannot invent a selected friendly pickup or progress', () => {
  const f = fixture('sidearm'), { me, state } = f.read()
  me.toolReadyAt = state.time + 40
  state.effects = [{ id: 'seen-only', kind: 'satchel', team: me.team, owner: 'p6', x: me.x, y: me.y, z: me.z, ends: state.time + 6 }]
  assert.equal(me.equipmentInteraction, undefined)
  assert.equal(equipmentFeedback(state, me, keys('interact')), null)
  const action = choices({ state, me }).act
  assert.notEqual(action?.key, keys('interact'))
  assertNoTool(action)
})

test('already-selected friendly equipment reports the capped primary reserve amount and actual hold progress', () => {
  const f = fixture('sidearm')
  f.owner.primary.reserve = WEAPONS.carbine.reserve - 3
  f.press({ tool: true })
  const before = f.read()
  assert.equal(before.me.equipmentInteraction.amount, 3)
  assert.match(equipmentFeedback(before.state, before.me, keys('interact')).hint, /J.*3 reserve/)
  f.press({ interact: true })
  const { me, state } = f.read()
  const { channel } = equipmentFeedback(state, me, keys('interact'))
  assert.match(channel.label, /J.*3 reserve/)
  assert.equal(channel.start, me.equipmentInteraction.start)
  assert.equal(channel.end, me.equipmentInteraction.end)
})

test('actual placement, interrupted hold/rejoin and receipt lead from the knife to the resupplied carbine', () => {
  const f = fixture(), wallet = f.owner.credits
  f.press({ tool: true })
  const bag = f.game.effects.find(e => e.kind === 'satchel' && e.owner === f.owner.id)
  assert.ok(bag)
  function seen() {
    const frame = f.read()
    return { ...frame, cue: equipmentFeedback(frame.state, frame.me, keys('interact')) }
  }
  const ready = seen()
  assert.equal(ready.me.equipmentInteraction.id, bag.id)
  assert.equal(ready.me.equipmentInteraction.status, 'ready')
  assert.equal(ready.me.equipmentInteraction.amount, WEAPONS.carbine.mag)
  assert.equal(choices(ready).act.key, keys('interact'))
  assert.match(ready.cue.hint, /J.*25.*0[.,]75/)
  assert.equal(ready.cue.channel, undefined)
  f.press({ interact: true })
  const holding = seen()
  assert.equal(holding.me.equipmentInteraction.status, 'holding')
  assert.match(holding.cue.channel.label, /J.*25/)
  assert.equal(holding.cue.channel.end - holding.cue.channel.start, .75)
  assert.equal(choices(holding).act.key, keys('interact'))
  f.advance(15)
  const seat = { playerId: f.owner.id, ack: f.owner.input.seq }
  seatPlayer(f.game, seat, false)
  seatPlayer(f.game, seat, true)
  assert.equal(seen().me.equipmentInteraction.status, 'ready')
  assert.equal(seen().cue.channel, undefined)
  f.press({ interact: true })
  f.advance(47)
  assert.equal(f.owner.primary.reserve, 0)
  const beforeGrant = seen()
  function afterGrant(frame) {
    const handoff = createSatchelEquipHandoff()
    handoff.receive(beforeGrant.state, beforeGrant.me)
    handoff.receive(frame.state, frame.me)
    return choices(frame, 'auto', { satchelEquipReady: handoff.ready }).act
  }
  f.advance()
  const granted = seen()
  const receipts = granted.state.events.filter(e => e.type === 'resupply' && e.actor === f.owner.id)
  assert.equal(receipts.length, 1)
  assert.equal(receipts[0].amount, 25)
  assert.equal(granted.me.primary.reserve, 25)
  assert.equal(granted.me.sidearm.reserve, 0)
  assert.equal(granted.me.credits, wallet)
  assert.equal(granted.me.slot, 'knife')
  assertPrimary(afterGrant(granted))
  const withoutBag = { ...granted.me }
  delete withoutBag.equipmentInteraction
  assertPrimary(afterGrant({ state: granted.state, me: withoutBag }))
  for (const events of [
    [], [{ ...receipts[0], actor: 'p6', supplier: granted.me.id }],
    [{ ...receipts[0], t: granted.state.time - 10 }],
  ]) {
    const changed = { ...granted.state, events }
    assert.notEqual(afterGrant({ state: changed, me: granted.me })?.key, keys('primary'))
  }
  f.press({ slot: 'primary' })
  assert.equal(f.read().me.slot, 'primary')
  assert.notEqual(choices(f.read()).act?.key, keys('primary'))
})

test('Spanish follows actual bound deployment, capped collection and the authority hold clock', () => {
  const f = fixture(), locale = { language: 'es' }
  assert.match(choices(f.read(), 'auto', locale).act.text, /Mouse 5.*bolsa de munición.*Carabina/)
  f.press({ tool: true })
  const ready = f.read()
  assert.match(equipmentFeedback(ready.state, ready.me, keys('interact'), 'es').hint, /Mantén J.*25 cartuchos.*0,75 s/)
  f.press({ interact: true })
  const holding = f.read()
  const { channel } = equipmentFeedback(holding.state, holding.me, keys('interact'), 'es')
  assert.match(channel.label, /Mantén J.*Recogiendo 25 cartuchos/)
  assert.equal(channel.end - channel.start, .75)
})
