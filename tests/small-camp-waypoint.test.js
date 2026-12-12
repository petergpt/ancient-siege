import assert from 'node:assert/strict'
import test from 'node:test'
import { LANDMARKS } from '../game/map.js'
import { walkable } from '../game/bot-routes.js'
import { campOption, createRecoveryNavigation, mediumCampOption, resupplyChoice } from '../client/recovery-choice.js'

// E6380C p7's first published map packet, tick 47202. Only the recipient's
// pose, inventory and public structure mask needed for these checks are used.
const fallen = [
  'tower-0-top-3', 'tower-0-bottom-1', 'tower-0-top-2', 'tower-0-top-1',
  'tower-1-inner-0', 'tower-1-mid-2', 'tower-1-mid-1', 'tower-1-bottom-2',
  'tower-1-bottom-3', 'tower-1-mid-3', 'tower-1-inner-1', 'tower-1-bottom-1',
  'barracks-0-top-melee', 'barracks-0-top-ranged', 'barracks-1-bottom-melee',
  'barracks-1-bottom-ranged', 'barracks-1-mid-ranged', 'barracks-1-mid-melee',
]
const state = {
  matchId:'b7284abef7a9b0504f0c5a09', observerId:'p7', phase:'live', time:712.53125,
  tick:47202, structures:fallen.map(id => ({id, hp:0})), field:[], creeps:[], events:[],
}
const owner = {
  id:'p7', team:1, deaths:5, hp:100, x:79.1763573140338, z:-69.74785273955938, slot:'primary',
  primary:{id:'smg', mag:28, reserve:112}, sidearm:{id:'pistol', mag:15, reserve:60},
}
const north = LANDMARKS.find(row => row.id === 'camp-small-top')
const south = LANDMARKS.find(row => row.id === 'camp-small-bottom')
const key = action => ({interact:'J', primary:'P', sidearm:'2', map:'M'})[action]
const pin = (s, me, id, language='en', nav=createRecoveryNavigation()) =>
  resupplyChoice(s, me, key, nav, id, {language})
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z)

test('the recorded Dire fountain offers its nearest small and medium camps separately, with a legal small-camp route', () => {
  const small = campOption(state, owner, 'small')
  const medium = campOption(state, owner, 'medium')
  assert.equal(small.id, north.id)
  assert.equal(small.label, 'Northern small camp 1')
  assert.equal(medium.id, 'camp-medium-6-top')
  assert.deepEqual(medium, mediumCampOption(state, owner))
  const chosen = pin(state, owner, small.id)
  assert.equal(chosen.kind, 'camp')
  assert.equal(chosen.mapOnly, true)
  assert.equal(chosen.route.id, north.id)
  assert.ok(chosen.route.points.length > 1)
  let prev = owner, length = 0
  for (const point of chosen.route.points) {
    assert.ok(walkable(prev, point, state.structures, owner.team), 'blocked leg to '+JSON.stringify(point))
    length += distance(prev, point)
    prev = point
  }
  assert.equal(chosen.route.distance, Math.ceil(length))
  assert.ok(distance(prev,north) <= small.radius)
  assert.match(chosen.text, /Reserve full 112\/112/i)
  assert.equal(pin(state, owner, 'auto'), null)
})

test('crossing the map preserves the selected site ID and does not change the independent tier option', () => {
  const across = {...owner, x:south.x, z:south.z}
  assert.equal(campOption(state, across, 'small').id, south.id)
  assert.equal(campOption(state, across, 'small', north.id).id, north.id)
  assert.equal(pin(state, across, north.id).route.id, north.id)
  assert.equal(campOption(state, owner, 'medium', north.id).id, 'camp-medium-6-top')
  assert.equal(campOption(state, owner, 'small', 'camp-medium-6-top').id, north.id)
})

test('a waypoint discloses a public reward and personal reserve, independent of distant stock, depletion or inhabitants', () => {
  const partial = {...owner, hp:62, slot:'knife', primary:{id:'smg', mag:17, reserve:84}}
  const remoteSite = {id:'site-'+north.id, kind:'site', type:'camp', tier:'small', x:north.x, z:north.z}
  const pack = {id:'hidden-member', siteId:remoteSite.id, kind:'neutral', type:'small', hp:30, x:north.x, z:north.z}
  const box = {id:'field-drop-59', kind:'pickup', type:'ammo', x:north.x, z:north.z}
  const empty = {...state, field:[{...remoteSite,charge:0},{...box,charge:0}]}
  const full = {...state, field:[{...remoteSite,charge:1},{...box,charge:1},pack]}
  // The real personal claim identifies the item, owner and team, without a camp/site ID.
  const spent = {...state, time:730, tick:48320, events:[
    {actor:'p7', item:'ammo', team:1, type:'ammo_claimed', id:673904, t:728.65625, tick:48234},
  ]}
  for (const language of ['en','es']) {
    const expected = pin(state, partial, north.id, language)
    assert.deepEqual(pin(empty, partial, north.id, language), expected)
    assert.deepEqual(pin(full, partial, north.id, language), expected)
    assert.deepEqual(pin(spent, partial, north.id, language), expected)
    assert.match(expected.text, /84\/112/)
    if (language==='es') {
      assert.equal(expected.route.label, 'Campamento pequeño norte 1')
      assert.match(expected.text, /Si hay botín al despejar/i)
      assert.match(expected.text, /Subfusil compacto \+28 cartuchos por uso \(84\/112\)/)
      assert.doesNotMatch(expected.text, /Clear the camp|Reserve full|Walking route/)
    } else {
      assert.equal(expected.route.label, 'Northern small camp 1')
      assert.match(expected.text, /If found after clearing/i)
      assert.match(expected.text, /Compact SMG \+28 rounds per claim \(84\/112\)/)
    }
  }
  const sidearm = {...partial, primary:null, slot:'sidearm', sidearm:{id:'pistol',mag:0,reserve:13}}
  assert.match(pin(state, sidearm, north.id).text, /Service pistol \+15 rounds per claim \(13\/60\)/i)
})

test('the personal small-camp pin requires the living owner’s POV and describes an unavailable path honestly', () => {
  for (const [s,p] of [[state,{...owner,hp:0}], [state,{...owner,connected:false}],
    [{...state,observerId:'p6'},owner], [{...state,paused:true},owner], [{...state,phase:'ended'},owner]]) {
    assert.equal(campOption(s,p,'small',north.id), null)
    assert.equal(pin(s,p,north.id), null)
  }
  const noPath={route:()=>null}
  for(const [language,notice] of [['en',/Walking route unavailable/i],['es',/Ruta a pie no disponible/i]]) {
    const s=pin(state, owner, north.id, language, noPath)
    assert.equal(s.route,null)
    assert.match(s.text,notice)
    assert.doesNotMatch(s.text,/\d+ m\b/)
  }
})
