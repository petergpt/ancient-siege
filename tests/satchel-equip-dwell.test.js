import assert from 'node:assert/strict'
import test from 'node:test'
import { createGame, setInput, snapshot } from '../game/core.js'
import { tickCombat } from '../game/combat.js'
import { heightAt } from '../game/map.js'
import { createRecoveryNavigation, createSatchelEquipHandoff, resupplyChoice } from '../client/recovery-choice.js'

// Recipient-visible scalars from the 4363 6060F1 tick-57124 alternative.
// The original ordinary 4334 participant chose Recall.
const grantTick = 57124
const grantTime = 867.5625
const supply = { id: 786300, tick: grantTick, t: grantTime, type: 'resupply', actor: 'p7', supplier: 'p7', weapon: 'carbine', amount: 25 }
const carbine = { id: 'carbine', mag: 0, reserve: 25, groundTime: 20 }
const hold = { id: 'fx125', kind: 'satchel', status: 'holding', amount: 25, start: grantTime - .75, end: grantTime }
const used = { id: 'fx125', kind: 'satchel', status: 'used' }
const before = { primary: { ...carbine, reserve: 0 }, equipmentInteraction: hold }
function packet(tick, ownerChanges = {}, events = [supply], stateChanges = {}) {
  const owner = {
    id: 'p7', team: 1, hp: 32, connected: true, deaths: 10, role: 'quartermaster',
    x: -41.551896533748064, y: 1.5421686746987953, z: 36.77993850902053,
    yaw: -2.312, pitch: .1, slot: 'knife', weapon: 'knife', credits: 1780,
    primary: { ...carbine }, sidearm: { id: 'pistol', mag: 0, reserve: 0 }, toolReadyAt: 911.796875,
    ...ownerChanges,
  }
  const state = {
    matchId: '6060F1-fork', phase: 'live', observerId: owner.id, tick,
    time: grantTime + (tick - grantTick) / 64, players: [owner], events,
    field: [], effects: [], structures: [], sockets: [], ...stateChanges,
  }
  return { state, owner }
}
function observe(handoff, frame) {
  handoff.receive(frame.state, frame.owner)
  return handoff.ready(frame.state, frame.owner)
}
function choice(handoff, { state, owner }, { selected = 'auto', primary = 'Mouse 4', language = 'en' } = {}) {
  const bind = key => key === 'primary' ? primary : key === 'recall' ? 'H' : key
  return resupplyChoice(state, owner, bind, createRecoveryNavigation(), selected, { language, satchelEquipReady: handoff.ready })
}
function baseline(handoff) {
  assert.equal(observe(handoff, packet(grantTick - 1, before, [])), false)
}
function armed() {
  const h = createSatchelEquipHandoff()
  baseline(h)
  assert.equal(observe(h, packet(grantTick, { equipmentInteraction: used })), true)
  return h
}

test('a newly received own grant follows the knife outside reach with no bag, aim or fresh world sighting', () => {
  const h = armed()
  for (const [tick, x, z, atCase] of [
    [57149, -40.972955251544775, 36.249563803105076, true],
    [57150, -40.94760856854284, 36.22634341797047, false],
    [57214, -40.91477309283579, 36.196262464500634, false],
  ]) {
    const frame = packet(tick, { x, z, yaw: .829, ...(atCase ? { equipmentInteraction: used } : {}) })
    assert.equal(observe(h, frame), true, String(tick))
    const entry = choice(h, frame)
    assert.equal(entry.kind, 'swap')
    assert.equal(entry.key, 'Mouse 4')
    assert.match(entry.text, /carbine/i)
  }
  const retained = packet(57214, { x: -40.91477309283579, z: 36.196262464500634 }, [])
  assert.equal(observe(h, retained), true, 'the personally observed grant survives aging out of the event list before the dwell ends')
})

test('the final eligible simulation tick is +127, re-reading the same event does not renew +128', () => {
  const h = armed()
  const last = packet(grantTick + 127)
  assert.equal(observe(h, last), true)
  assert.equal(h.ready(last.state, last.owner), true)
  const end = packet(grantTick + 128)
  assert.equal(observe(h, end), false)
  assert.equal(choice(h, end), null)
  assert.equal(observe(h, packet(grantTick + 129)), false)
})

test('live weapon switch, ammo use, replacement and removal end the episode and cannot revive from the retained event', () => {
  for (const changes of [
    { weapon: 'carbine', slot: 'primary' }, { weapon: 'pistol', slot: 'sidearm' },
    { primary: { ...carbine, reserve: 0 } }, { primary: { ...carbine, mag: 1, reserve: 24 } },
    { primary: null }, { primary: { id: 'rifle', mag: 0, reserve: 25 } },
  ]) {
    const h = armed()
    assert.equal(observe(h, packet(grantTick + 1, changes)), false, JSON.stringify(changes))
    assert.equal(observe(h, packet(grantTick + 2)), false, 'an old event cannot re-arm the hint when the blade returns')
  }
})

test('a manual destination remains pinned; changing the primary binding or language updates the active draw instruction', () => {
  const h = armed(), frame = packet(grantTick + 25)
  assert.equal(observe(h, frame), true)
  const pinned = choice(h, frame, { selected: 'fountain' })
  assert.equal(pinned.route.id, 'fountain-1')
  assert.equal(choice(h, frame, { primary: 'K' }).key, 'K')
  assert.equal(choice(h, frame, { primary: '' }), null)
  const spanish = choice(h, frame, { language: 'es', primary: 'U' })
  assert.equal(spanish.key, 'U')
  assert.match(spanish.text, /[Ee]quipa.*[Cc]arabina/)
})

test('arming requires an actual current recipient/weapon, positive amount and fresh simulation timestamp', () => {
  for (const changes of [
    { actor: 'p8', supplier: 'p7' }, { weapon: 'smg' }, { amount: 0 }, { type: 'tool' },
    { t: grantTime + 1 / 64 }, { t: grantTime - 2 },
  ]) {
    const h = createSatchelEquipHandoff()
    baseline(h)
    const frame = packet(grantTick, { equipmentInteraction: used }, [{ ...supply, ...changes }])
    assert.equal(observe(h, frame), false, JSON.stringify(changes))
    assert.equal(choice(h, frame), null)
  }
  const without = createSatchelEquipHandoff()
  baseline(without)
  assert.equal(observe(without, packet(grantTick, { equipmentInteraction: used }, [])), false)
})

test('a grant in the initial or post-reconnect baseline cannot replay into the new session', () => {
  const first = packet(grantTick, { equipmentInteraction: used })
  for (const h of [createSatchelEquipHandoff(), armed()]) {
    h.reset()
    assert.equal(observe(h, first), false)
    assert.equal(choice(h, first), null)
    assert.equal(observe(h, packet(grantTick + 1)), false)
  }
})

test('death, new life, POV change, disconnection and match replacement invalidate the same retained receipt', () => {
  for (const [ownerChanges, stateChanges] of [
    [{ hp: 0 }, { observerId: 'p8' }], [{ deaths: 11 }, {}], [{}, { observerId: 'p8' }],
    [{ connected: false }, {}], [{}, { matchId: 'next-private-match' }],
    [{ id: 'p6' }, { observerId: 'p6' }], [{}, { phase: 'ended' }],
  ]) {
    const h = armed()
    assert.equal(observe(h, packet(grantTick + 1, ownerChanges, [supply], stateChanges)), false)
    assert.equal(observe(h, packet(grantTick + 3)), false)
  }
})


test('a real primary draw and return to knife between two received snapshots consumes the instruction', () => {
  const game = createGame({mode: 'private', seed: 4363})
  Object.assign(game, {phase: 'live', time: 12})
  for (const p of game.players) p.bot = false
  const p = game.players[7]
  Object.assign(p, {hp: 32, connected: true, x: -2, z: -3.2, y: heightAt(-2,-3.2), yaw: 0, pitch: 0,
    role: 'quartermaster', slot: 'knife', weapon: 'knife', primary: {...carbine, reserve: 0},
    sidearm: {id: 'pistol',mag: 0,reserve: 0}, toolReadyAt: 0})
  const h = createSatchelEquipHandoff()
  function step() { game.time+=1/64; game.tick++; tickCombat(game,1/64) }
  function press(action) { assert(setInput(game,p.id,{...action,seq:p.input.seq+1,yaw:0,pitch:0})); step() }
  function take() {
    const state=structuredClone(snapshot(game,p.id))
    return {state,owner:state.players.find(row=>row.id===p.id)}
  }
  assert.equal(observe(h,take()),false)
  press({tool:true}); press({interact:true})
  for(let n=0;n<48;n++)step()
  const granted=take()
  assert.equal(granted.owner.primary.reserve,25)
  assert.equal(observe(h,granted),true)
  press({slot:'primary'})
  assert.equal(p.weapon,'carbine')
  press({slot:'knife'})
  const after=take()
  assert.equal(after.owner.slot,'knife')
  assert.equal(after.owner.primary.reserve,25)
  const history=after.state.events.filter(e=>e.actor===p.id && e.tick>granted.state.tick && e.type==='equip')
  assert.deepEqual(history.map(e=>e.weapon),['carbine','knife'])
  assert.equal(observe(h,after),false,'the accepted draw consumed the cue even though both delivered slots are knife')
  assert.equal(choice(h,after),null)
})

test('a later real recipient grant can start another episode after a reset and first-packet baseline', () => {
  const h=armed()
  h.reset()
  assert.equal(observe(h,packet(grantTick+1)),false)
  assert.equal(observe(h,packet(grantTick+2,{...before})),false)
  const another={...supply,id:supply.id+20,tick:grantTick+3,t:grantTime+3/64}
  assert.equal(observe(h,packet(grantTick+3,{},[supply,another])),true)
})
