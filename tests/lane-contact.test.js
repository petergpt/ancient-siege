import test from 'node:test'
import assert from 'node:assert/strict'
import { heightAt } from '../game/map.js'
import { CREEP_RULES } from '../game/siege.js'
import { createLanePhaseClock, laneContact, renderLaneContact } from '../client/lane-contact.js'

function fixture(kind = 'creep', type = 'ranged') {
  const player = { id: 'self', team: 0, hp: 100, x: -46, z: -82, kind: 'player' }
  player.y = heightAt(player.x, player.z)
  const body = { id: 'target', kind, type, team: 1, hp: 55, x: player.x + 8, z: player.z + 6 }
  body.y = heightAt(body.x, body.z)
  player.yaw = Math.atan2(8, -6)
  player.pitch = Math.atan2(body.y + 1.1 - player.y - 1.62, 10)
  const state = { phase: 'live', time: 45, observerId: player.id, players: [player], structures: [], creeps: [], effects: [], field: [] }
  if (kind === 'creep') state.creeps.push(body)
  else if (kind === 'player') state.players.push(body)
  else state.field.push(body)
  return { state, player, body }
}

test('a held or repeated scoped packet cannot extend an observed ranged phase or predict release', () => {
  const { state, player, body } = fixture()
  const phaseClock = createLanePhaseClock()
  const contact = presentAt => laneContact(state, player, player, { phaseClock, presentAt }).state
  body.windupEnd = state.time + .375
  phaseClock.receive(state, 1000, false)
  assert.equal(contact(1374), 'aiming')
  phaseClock.receive(state, 1600, true)
  assert.equal(contact(1600), 'ranged')
  state.time += .125
  phaseClock.receive(state, 1700, true)
  assert.equal(contact(1700), 'ranged')
  delete body.windupEnd
  state.time += .25
  body.lastFired = state.time
  phaseClock.receive(state, 1950, true)
  assert.equal(contact(1950), 'recovering')
  phaseClock.receive(state, 2880, true)
  assert.equal(contact(2880), 'ranged')
  body.windupEnd = state.time + .5
  phaseClock.receive(state, 2900, true)
  assert.equal(contact(2900), 'aiming')
  assert.equal(laneContact(state,player,{...player, yaw:player.yaw+Math.PI},{phaseClock,presentAt:2900}),null)
  state.creeps = []
  phaseClock.receive(state, 2901, true)
  assert.equal(phaseClock.active(body.id,body.windupEnd,2902), false)
})

test('a reacquired caster only gets the time left on its originally observed phase', () => {
  const { state, body } = fixture()
  const clock = createLanePhaseClock()
  const end = body.windupEnd = state.time + .375
  clock.receive(state, 1000, false)
  const missing = { ...state, creeps: [] }
  clock.receive(missing, 1050, true)
  assert.equal(clock.active(body.id, end, 1050), false)
  clock.receive(state, 1100, true)
  assert.equal(clock.active(body.id, end, 1374), true)
  assert.equal(clock.active(body.id, end, 1375), false)
  clock.receive(missing, 1380, true)
  clock.receive(state, 1740, true)
  assert.equal(clock.active(body.id, end, 1740), false)
  state.time = end + .75
  body.windupEnd = state.time + .5
  clock.receive(state, 1750, true)
  assert.equal(clock.active(body.id, body.windupEnd, 1750), true)
})

test('melee and siege contact keep the same role and action in each language for both factions', () => {
  for (const team of [0, 1]) {
    for (const [kind, ally, stateName, en, es] of [
      ['melee', true, 'frontline', 'Allied melee creep · Front line', 'Súbdito cuerpo a cuerpo aliado · Primera línea'],
      ['melee', false, 'frontline', 'Enemy melee creep · Front line', 'Súbdito cuerpo a cuerpo enemigo · Primera línea'],
      ['siege', true, 'escort', 'Allied siege creep · Escort to the tower', 'Súbdito de asedio aliado · Escóltalo hasta la torre'],
      ['siege', false, 'intercept', 'Enemy siege creep · Stop its tower shots', 'Súbdito de asedio enemigo · Impide que dispare a la torre'],
    ]) {
      const { state, player, body } = fixture('creep', kind)
      player.team = team
      body.team = ally ? team : 1 - team
      const element = { hidden: true, dataset: {}, textContent: '' }
      for (const [language, text] of [['es', es], ['en', en]]) {
        renderLaneContact(element, state, player, player, true, { language })
        assert.deepEqual(element.dataset, { kind, state: stateName, side: ally ? 'ally' : 'enemy' })
        assert.equal(element.textContent, text)
        assert.equal(element.hidden, false)
      }
      state.creeps = []
      renderLaneContact(element, state, player, player, true, { language: 'es' })
      assert.equal(element.hidden, true)
      assert.deepEqual(element.dataset, {})
      assert.equal(element.textContent, '')
    }
  }
})

test('a visible ranged cast and release tell different actions without disclosing its target', () => {
  const { state, player, body } = fixture()
  assert.equal(laneContact(state, player).state, 'ranged')
  body.windupEnd = state.time + .25
  assert.deepEqual(laneContact(state, player), { kind: 'ranged', side: 'enemy', state: 'aiming', text: 'Enemy ranged creep · Drawing a bolt' })
  state.time = body.windupEnd
  body.lastFired = state.time
  assert.equal(laneContact(state, player).state, 'recovering')
  state.time += CREEP_RULES.ranged.interval - CREEP_RULES.ranged.windup
  assert.equal(laneContact(state, player).state, 'ranged')
})

test('both a combatant and a bystander beyond cast range read the same visible commitment', () => {
  const {state,player,body}=fixture()
  body.windupEnd=state.time+.5
  const watcher={...player,id:'watcher',x:body.x-16.2,z:body.z,yaw:Math.PI/2}
  watcher.y=heightAt(watcher.x,watcher.z)
  watcher.pitch=Math.atan2(body.y+1.1-watcher.y-1.62,16.2)
  state.players.push(watcher)
  assert.ok(Math.hypot(watcher.x-body.x,watcher.z-body.z)>CREEP_RULES.ranged.range)
  const label=laneContact(state,player)
  assert.equal(label.text,'Enemy ranged creep · Drawing a bolt')
  assert.deepEqual(laneContact({...state,observerId:watcher.id},watcher),label)
  const spanish = laneContact(state, player, player, { language: 'es' })
  assert.equal(spanish.text, 'Súbdito a distancia enemigo · Prepara el disparo')
  assert.deepEqual(laneContact({ ...state, observerId: watcher.id }, watcher, watcher, { language: 'es' }), spanish)
})

test('the same ranged body keeps its localized name from identification through release', () => {
  const { state, player, body } = fixture()
  Object.assign(player, { slot: 'sidearm', weapon: 'pistol', sidearm: { id: 'pistol', mag: 3, reserve: 0 } })
  const element = { hidden: true, dataset: {}, textContent: '' }
  for (const [team, side, en, es] of [
    [player.team, 'ally', 'Allied ranged creep', 'Súbdito a distancia aliado'],
    [1 - player.team, 'enemy', 'Enemy ranged creep', 'Súbdito a distancia enemigo'],
  ]) {
    body.team = team
    for (const [phase, tag, english, spanish] of [
      ['identify', 'ranged', en, es],
      ['windup', 'aiming', en + ' · Drawing a bolt', es + ' · Prepara el disparo'],
      ['release', 'recovering', en + ' · Bolt away', es + ' · Ya disparó'],
      ['reply', 'recovering', en + ' · Bolt away' + (side === 'enemy' ? ' · Return fire' : ''),
        es + ' · Ya disparó' + (side === 'enemy' ? ' · Contraataca' : '')],
    ]) {
      body.windupEnd = phase === 'windup' ? state.time + .5 : undefined
      body.lastFired = ['release', 'reply'].includes(phase) ? state.time : undefined
      for (const [language, expected] of [['en', english], ['es', spanish]]) {
        renderLaneContact(element, state, player, player, true, { language, firearmReady: phase === 'reply' })
        assert.equal(element.textContent, expected)
        assert.deepEqual(element.dataset, { kind: 'ranged', side, state: tag })
      }
    }
  }
})

test('a ranged release offers return fire only with a usable held gun in this owner view', () => {
  const { state, player, body } = fixture()
  body.lastFired = state.time
  Object.assign(player, { slot: 'primary', weapon: 'rifle', primary: { id: 'rifle', mag: 0, reserve: 24 },
    sidearm: { id: 'pistol', mag: 15, reserve: 60 }, reloadUntil: state.time + .3 })
  const neutral = 'Enemy ranged creep · Bolt away'
  const label = (options) => laneContact(state, player, player, options)?.text
  assert.equal(label(), neutral)
  // The other slot is loaded. A clock boundary alone cannot refill the held rifle.
  state.time = player.reloadUntil
  assert.equal(label(), neutral)
  player.primary.mag = 24
  player.primary.reserve = 0
  assert.equal(label(), neutral + ' · Return fire')
  assert.equal(label({ firearmReady: false }), neutral)
  for (const busy of [
    { reloadUntil: state.time + .1 }, { drawUntil: state.time + .1 }, { rearmUntil: state.time + .1 },
    { toolChannel: { kind: 'medic' } }, { fieldChannel: 'claim' }, { siegeChannel: 'plant' },
    { slot: 'knife', weapon: 'knife' }, { weapon: 'carbine' }, { primary: null }, { connected: false },
  ]) {
    assert.equal(laneContact(state, { ...player, ...busy }).text, neutral)
  }
  player.slot = 'sidearm'
  player.weapon = 'pistol'
  assert.equal(label({ language: 'es' }), 'Súbdito a distancia enemigo · Ya disparó · Contraataca')
  player.sidearm.mag = 0
  assert.equal(label({ language: 'es' }), 'Súbdito a distancia enemigo · Ya disparó')
  player.sidearm.mag = 15
  body.team = player.team
  assert.equal(label({ language: 'es' }), 'Súbdito a distancia aliado · Ya disparó')
})

test('a ready gun cannot reveal a recovering creep through smoke, a missing pose or a transferred view', () => {
  const { state, player, body } = fixture()
  Object.assign(player, { slot: 'sidearm', weapon: 'pistol', sidearm: { id: 'pistol', mag: 3, reserve: 0 } })
  body.lastFired = state.time
  const element = { hidden: true, dataset: {}, textContent: '' }
  const render = () => renderLaneContact(element, state, player, player, true, { language: 'es' })
  render()
  assert.equal(element.dataset.state, 'recovering')
  state.effects.push({ id: 'fog', kind: 'smoke', burst: true, ends: 90, radius: 2, x: player.x + 4, y: player.y + 1.4, z: player.z + 3 })
  render()
  assert.equal(element.textContent, '')
  state.effects = []
  state.observerId = 'ally'
  render()
  assert.equal(element.hidden, true)
  state.observerId = player.id
  state.creeps = []
  state.marks = [body]
  render()
  assert.equal(element.hidden, true)
  assert.deepEqual(element.dataset, {})
})

test('an operator and its illusion present the same contact for each team and language', () => {
  for (const kind of ['player', 'decoy']) {
    const { state, player, body } = fixture(kind)
    for (const ally of [false, true]) {
      body.team = ally ? player.team : 1 - player.team
      const label = language => laneContact(state, player, player, { language })
      const english = label('en')
      assert.equal(english.text, ally ? 'Allied operator' : 'Enemy operator')
      assert.deepEqual(label('es'), { ...english, text: ally ? 'Operador aliado' : 'Operador enemigo' })
    }
  }
})

test('the frontmost operator, melee screen or siege has a different tactical reading', () => {
  for (const [kind, type, tag] of [['player', '', 'operator'], ['decoy', 'illusion', 'operator'], ['creep', 'melee', 'frontline'], ['creep', 'siege', 'intercept']]) {
    const { state, player, body } = fixture(kind, type)
    assert.equal(laneContact(state, player).state, tag)
    body.team = player.team
    const contact = laneContact(state, player)
    assert.equal(contact.side, 'ally')
    if (type === 'siege') assert.equal(contact.state, 'escort')
  }
  const { state, player, body } = fixture('player')
  const closer = { ...body, id: 'front', kind: 'creep', type: 'siege', x: player.x + 4, z: player.z + 3 }
  closer.y = heightAt(closer.x, closer.z)
  state.creeps = [closer]
  assert.equal(laneContact(state, player).kind, 'siege')
})

test('flash, smoke, solid cover, stripped poses and team sightings supply no contact', () => {
  const { state, player, body } = fixture()
  const label = () => laneContact(state, player)
  player.flashUntil = state.time + .01
  assert.equal(label(), null)
  delete player.flashUntil
  state.effects.push({ id:'smoke', kind:'smoke', burst:true, ends:90, radius:2, x:player.x+4, y:player.y+1.4, z:player.z+3 })
  assert.equal(label(), null)
  body.team = player.team
  assert.equal(label(), null)
  state.effects = []
  state.marks = [body]
  state.waveFronts = [body]
  state.creeps = []
  state.players.push({ id:'public', kind:'player', alive:true, name:'Hidden operator', team:1 })
  assert.equal(label(), null)
  // The thin wooden panel used by the authoritative contact regression.
  Object.assign(player, { x:-12.9, z:6.1, y:heightAt(-12.9,6.1), yaw:0 })
  Object.assign(body, { x:-12.9, z:3.05, y:heightAt(-12.9,3.05) })
  player.pitch = Math.atan2(body.y+1.16-player.y-1.62,3.05)
  state.creeps = [body]
  assert.equal(label(), null)
})

test('the tower action card takes priority over generic operator labels only', () => {
  const element = { hidden: true, dataset: {}, textContent: '' }
  for (const kind of ['player','decoy','creep']) {
    const { state, player } = fixture(kind)
    renderLaneContact(element, state, player, player)
    assert.equal(element.hidden, false)
    renderLaneContact(element, state, player, player, true, {towerFocus:true})
    assert.equal(element.hidden,kind!=='creep')
    renderLaneContact(element, state, player, player, true, {towerFocus:false})
    assert.equal(element.hidden, false)
  }
})

test('changing pose, spectator, overlay and death clear the previous readout', () => {
  const { state, player } = fixture()
  const element = { hidden: true, dataset: {}, textContent: '' }
  renderLaneContact(element, state, player, player)
  assert.equal(element.hidden, false)
  renderLaneContact(element, state, player, { ...player, yaw: player.yaw + Math.PI })
  assert.equal(element.hidden, true)
  assert.deepEqual(element.dataset, {})
  renderLaneContact(element, state, player, player, false)
  assert.equal(element.textContent, '')
  state.observerId = 'other'
  assert.equal(laneContact(state, player), null)
  state.observerId = player.id
  player.hp = 0
  assert.equal(laneContact(state, player), null)
})

test('successive rendered views update a changed contact once and leave a steady label alone', () => {
  const { state, player, body } = fixture()
  const writes = []
  const track = (target, name) => new Proxy(target, {
    set(object, key, value) { writes.push(name + key); return Reflect.set(object, key, value) },
    deleteProperty(object, key) { writes.push(name + key); return Reflect.deleteProperty(object, key) }
  })
  const element = track({ hidden: true, textContent: '', dataset: track({}, 'data-') }, '')
  body.windupEnd = state.time + .25
  const draw = (pose = player) => renderLaneContact(element, state, player, pose)
  draw()
  assert.equal(element.dataset.state, 'aiming')
  writes.length = 0
  draw()
  assert.deepEqual(writes, [])
  state.time = body.windupEnd
  body.lastFired = state.time
  draw()
  assert.equal(element.dataset.state, 'recovering')
  draw({ ...player, yaw: player.yaw + Math.PI })
  assert.equal(element.hidden, true)
  assert.equal(element.textContent, '')
  writes.length = 0
  draw({ ...player, yaw: player.yaw + Math.PI })
  assert.deepEqual(writes, [])
})
