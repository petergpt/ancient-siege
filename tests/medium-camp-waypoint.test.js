import test from 'node:test'
import assert from 'node:assert/strict'
import { LANDMARKS } from '../game/map.js'
import { createRecoveryNavigation, dryRecoveryAction, mediumCampOption, resupplyChoice } from '../client/recovery-choice.js'

const north = LANDMARKS.find(site => site.id === 'camp-medium-3-top')
const south = LANDMARKS.find(site => site.id === 'camp-medium-3-bottom')
const state = {phase:'live', time:30, observerId:'p7', structures:[], field:[], creeps:[]}
const key = action => ({sidearm:'P', interact:'J', map:'M', recall:'T'})[action]
const seat = (site, inventory = {}) => ({
  id:'p7', team:1, hp:77, x:site.x, z:site.z, slot:'sidearm',
  sidearm:{id:'pistol',mag:14,reserve:60}, ...inventory,
})
const choose = (s, player, selected, language='en') =>
  resupplyChoice(s, player, key, createRecoveryNavigation(), selected, {language})

test('each side offers its nearest registered medium camp; opening the map again retains the chosen ID', () => {
  for (const [at, other] of [[north,south], [south,north]]) {
    const player = seat(at)
    assert.equal(mediumCampOption(state, player, 'fountain').id, at.id)
    assert.equal(mediumCampOption(state, seat(other), at.id).id, at.id)
    assert.equal(mediumCampOption(state, seat(other), 'auto').id, other.id)
    const camp = choose(state, player, at.id)
    assert.equal(camp.route.id, at.id)
    assert.equal(camp.route.distance, 0)
    assert.equal(camp.mapOnly, true)
    assert.match(camp.text, /Service pistol \+0 · Reserve full 60\/60/)
    assert.equal(dryRecoveryAction(state, player, key, null, at.id, camp), null)
    assert.equal(choose(state, player, 'camp-medium-retired'), choose(state, player, 'auto'))
  }
})

test('the public reward is unchanged by remote stock or actors; fitted reserves describe only the owner', () => {
  const player = seat(north)
  const population = { ...state, field:[
    {kind:'site', type:'camp', id:'site-'+north.id, charge:12},
    {x:north.x, z:north.z, kind:'pickup', type:'ammo', id:'unseen-case', charge:2},
    {kind:'neutral', hp:310, id:'unseen-prowler'},
  ] }
  const original = choose(state, player, north.id, 'es')
  assert.deepEqual(choose(population, player, north.id, 'es'), original)
  assert.equal(original.route.label, 'Campamento mediano norte 3')
  assert.match(original.text, /Si hay botín al despejar.*Pistola de servicio \+0 · Reserva llena 60\/60/)
  const knife = seat(north, {slot:'knife', primary:{id:'carbine', mag:0, reserve:25}})
  assert.match(choose(state, knife, north.id, 'es').text, /Carabina \+25 cartuchos por uso \(25\/100\)/)
  assert.match(choose(state, {...knife,slot:'sidearm'}, north.id, 'es').text, /Carabina \+25 cartuchos por uso \(25\/100\)/)
  const other = seat(north, {slot:'primary', primary:{id:'rifle',mag:0,reserve:0}})
  const pin = choose(state, other, north.id)
  assert.deepEqual(dryRecoveryAction(state, other, key, null, north.id, pin), {kind:'swap',key:'P',text:'P · Equip Service pistol'})
})

test('a missing walkable path retains the public purpose without a fabricated bearing', () => {
  const player = seat(north)
  const map = resupplyChoice(state, player, key, {route:() => null}, north.id)
  assert.equal(map.route, null)
  assert.match(map.text, /If found after clearing.*Walking route unavailable/)
  assert.doesNotMatch(map.text, /\d m/)
})

test('only a living ordinary player inspecting their own POV can select a personal camp route', () => {
  const player = seat(north)
  for (const [s, p] of [
    [{...state,observerId:'p1'}, player], [state,{...player,hp:0}], [state,{...player,connected:false}],
    [{...state,paused:true},player], [{...state,result:{winner:1}},player], [{...state,range:{}},player],
    [{...state,lesson:{}},player], [{...state,phase:'assembly'},player],
  ]) {
    assert.equal(mediumCampOption(s,p,north.id), null)
    assert.equal(choose(s,p,north.id), null)
  }
})
