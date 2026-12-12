import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, snapshot, snapshotFrame } from '../game/core.js'
import { tickCombat } from '../game/combat.js'
import { tickField } from '../game/field.js'
import { heightAt } from '../game/map.js'
import { createWireEncoder, encodeState, applyStateDelta } from '../game/wire.js'
import { seatPlayer } from '../server/protocol.js'
import { nearbyObjectiveHint } from '../client/ui.js'

function fixture(team = 0, hostile = false) {
  const game = createGame({mode:'private',seed:4321})
  const operator = game.players[team * 5]
  Object.assign(game, {phase:'live', time:60})
  for (const p of game.players) Object.assign(p, {bot:false, input:{}})
  const watcher = game.field.find(e => e.type === 'watcher')
  if (hostile) Object.assign(watcher, {owner:1-team,activeUntil:120})
  function place(x, z) {
    Object.assign(operator, {x,z,y:heightAt(x,z),vx:0,vz:0})
  }
  place(0, 0)
  function tick(count = 1) {
    for (let i=0; i<count; i++) {
      game.tick++
      game.time += 1/64
      tickCombat(game, 1/64)
      tickField(game, 1/64)
    }
  }
  function pickup() {
    game.effects.push({id:'paid-rifle',team:-1,kind:'drop',weapon:'rifle',gun:{id:'rifle',mag:22,reserve:92,groundTime:20},
      x:0,z:0,y:operator.y+.15,ends:game.time+20})
    operator.input.interact = true
    tick()
    assert.equal(operator.primary.id, 'rifle')
    assert.equal(game.events.filter(e=>e.type==='pickup').length, 1)
  }
  const owned = s => s.players.find(p => p.id === operator.id)
  const ownView = () => snapshot(game, operator.id)
  function hint(key, held) {
    const view = ownView()
    return nearbyObjectiveHint(view, owned(view), null, key, held)
  }
  return {game,operator,watcher,tick,place,owned,ownView,hint,pickup}
}

for (const team of [0,1]) for (const hostile of [false,true]) {
  const key = hostile ? 'J' : 'E'
  const action = hostile ? 'Disable Watcher' : 'Claim Watcher'
  const hintAction = hostile ? 'Disable Watcher' : 'Claim Watcher (2 s) · Alerts your team to nearby enemies'
  test('team '+team+' recovers a rifle, then uses a fresh '+key+' press to '+action, () => {
    const {operator,watcher,game,pickup,tick,place,owned,ownView,hint} = fixture(team,hostile)
    pickup()
    assert.equal(hint(key,[key]), '')
    place(watcher.x+1.44, watcher.z)
    tick(165)
    assert.equal(operator.fieldChannel, null)
    assert.equal(watcher.owner, hostile ? 1-team : -1)
    assert.equal(hint(key,[key]), 'Release '+key+', then hold '+key+' · '+hintAction)
    assert.equal(hint(key,[]), 'Hold '+key+' · '+hintAction)
    const frame = snapshotFrame(game)
    for (const other of [game.players[team*5+1], game.players[(1-team)*5]]) {
      assert.equal(Object.hasOwn(owned(snapshot(game,other.id,frame)), 'equipmentInteractHeld'),false)
    }
    const encoder = createWireEncoder()
    const old = encodeState(encoder, ownView()).state
    assert.equal(owned(old).equipmentInteractHeld, true)
    operator.input.interact = false
    tick()
    const released = applyStateDelta(old, encodeState(encoder,ownView()).delta)
    assert.equal(Object.hasOwn(owned(released),'equipmentInteractHeld'),false)
    assert.equal(hint(key,[]), 'Hold '+key+' · '+hintAction)
    operator.input.interact = true
    tick()
    assert.equal(operator.fieldChannel.label, action)
    assert.equal(operator.fieldChannel.end - operator.fieldChannel.start, 2)
    tick(127)
    assert.equal(operator.fieldChannel.label, action)
    tick()
    assert.equal(operator.fieldChannel, null)
    assert.equal(watcher.owner, hostile ? -1 : team)
    assert.equal(hint(key,[key]), '')
  })
}

test('holding an unused alternate while approaching starts the Watcher without releasing', () => {
  const {operator,watcher,tick,place,hint} = fixture()
  operator.input.interact = true
  tick()
  place(watcher.x+1.44,watcher.z)
  assert.equal(hint('E',['MMB']), 'Hold E · Claim Watcher (2 s) · Alerts your team to nearby enemies')
  tick()
  assert.equal(operator.fieldChannel.label, 'Claim Watcher')
  tick(128)
  assert.equal(watcher.owner,operator.team)
})

test('a consumed secondary binding names the held control, and clears on immediate transport return', () => {
  const {game,operator,watcher,pickup,place,tick,hint,ownView,owned} = fixture()
  pickup()
  place(watcher.x+1.44, watcher.z)
  assert.equal(hint('E',['MMB']), 'Release MMB, then hold MMB · Claim Watcher (2 s) · Alerts your team to nearby enemies')
  assert.equal(hint('E',['E','MMB']), 'Release E + MMB, then hold E · Claim Watcher (2 s) · Alerts your team to nearby enemies')
  const slot = {playerId:operator.id,ack:3}
  seatPlayer(game,slot,false)
  assert.equal(owned(ownView()).equipmentInteractHeld,undefined)
  seatPlayer(game,slot,true)
  assert.equal(hint('E',[]),'Hold E · Claim Watcher (2 s) · Alerts your team to nearby enemies')
  operator.input.interact = true
  tick()
  assert.equal(operator.fieldChannel.action, 'watcher')
  assert.equal(owned(ownView()).equipmentInteractHeld,undefined)
})

test('rejoining between ticks also discards personal progress on an interrupted satchel', () => {
  const {game,operator,tick,ownView,owned} = fixture()
  operator.primary = {id:'rifle',mag:22,reserve:60,groundTime:20}
  game.effects.push({id:'bag',kind:'satchel',team:operator.team,x:0,z:0,y:operator.y,starts:60,ends:72,
    owner:operator.id,_used:[],_visits:{}})
  operator.input.interact = true
  tick(30)
  assert.equal(owned(ownView()).equipmentInteraction.status,'holding')
  const slot = {playerId:operator.id,ack:4}
  seatPlayer(game,slot,false)
  seatPlayer(game,slot,true)
  assert.equal(owned(ownView()).equipmentInteraction.status,'ready')
  operator.input.interact = true
  tick()
  assert.equal(owned(ownView()).equipmentInteraction.start,game.time)
})
