import test from 'node:test'
import assert from 'node:assert/strict'
import { counterView, draftCost, equipmentUse, featuredGuns, fountainShop } from '../client/fountain-shop.js'
import { WEAPONS, UTILITIES } from '../game/combat.js'
import { FOUNTAINS } from '../game/map.js'

test('the living catalog follows location, keeps its view during pause and yields to the return planner on death',()=>{
  const home=FOUNTAINS[1],owner={...home,team:1,hp:100}
  const state={phase:'live',mode:'practice'}
  assert.equal(counterView(state,owner),'fountain')
  assert.equal(counterView({...state,paused:true},owner),'fountain')
  assert.equal(counterView({...state,phase:'assembly'},owner),'fountain')
  assert.equal(counterView(state,{...owner,x:home.x+8}),'field')
  assert.equal(counterView({...state,mode:'range'},owner),'range')
  assert.equal(counterView(state,{...owner,hp:0}),'')
})

test('field plans and the range share the full catalog with one set of controls and a distinct payment path',()=>{
  for(const view of ['fountain','field','range']){
    const html=fountainShop('es',null,'ancient-assault',view)
    const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])
    assert.equal(new Set(ids).size,ids.length)
    assert.equal(ids.includes('savings-target'),view!=='range')
    assert.equal(ids.includes('field-budget'),view==='field')
    assert.equal(ids.includes('fountain-shop'),view==='fountain')
    assert(ids.includes('order-lines')&&ids.includes('loan-election-status'))
    const stock=[...html.matchAll(/data-item="([^"]+)"/g)].map(m=>m[1])
    assert.equal(new Set(stock).size,10)
    assert(stock.slice(0,6).every(k=>WEAPONS[k]?.slot==='primary'))
    assert.equal(stock[6],'heavy')
    assert.equal((html.match(/class="cost">Gratis</g)||[]).length,view==='range'?10:0)
  }
})

test('the counter opens on every legal item and offers one checkout', () => {
  const regular = fountainShop('en', null, 'regular')
  const loot = fountainShop('es', null, 'loadout')
  for (const [catalog, total] of [[regular, 10], [loot, 12]]) {
    assert.equal((catalog.match(/data-item=/g) || []).length, total)
    assert.match(catalog, /data-fountain-catalog aria-expanded="true"/)
    assert.equal((catalog.match(/data-press="buy"/g) || []).length, 1)
    assert.match(catalog, /data-save-item hidden/)
    assert.match(catalog, /data-clear-draft hidden/)
  }
  assert.doesNotMatch(regular, /data-item="(?:medpack|armor)"/)
  assert.match(loot, /data-item="medpack"/)
  assert.match(loot, /data-item="armor"/)
  assert.match(loot, /3\.950 CR/)
})

test('changing a slot prices a replacement while retaining sidearm and supplies', () => {
  const other = WEAPONS.heavy.price + UTILITIES.medpack.price + UTILITIES.armor.price
  const draft = ['medpack','armor','smg','heavy']
  assert.equal(draftCost(draft,'rifle'), other + WEAPONS.rifle.price)
  assert.equal(draftCost(draft,'smg'), other + WEAPONS.smg.price)
  assert.equal(draftCost(draft,'heavy'), other + WEAPONS.smg.price)
  assert.equal(draftCost(draft,'armor'), other + WEAPONS.smg.price)
  assert.deepEqual(draft,['medpack','armor','smg','heavy'])
})

test('mode-specific item descriptions follow the selected match and language', () => {
  const assault = { mode:'practice', variant:'ancient-assault' }
  const regular = { mode:'practice', variant:'regular' }
  assert.match(equipmentUse(assault,'support',false),/open towers/)
  assert.match(equipmentUse(assault,'support',true),/torres sin escudo/)
  assert.doesNotMatch(equipmentUse(regular,'support',false),/tower/)
  assert.doesNotMatch(equipmentUse(regular,'orb',false),/tower/)
  assert.match(equipmentUse({...regular,variant:'loadout'},'orb',true),/42 PV/)
  for (const id of [...Object.keys(WEAPONS), ...Object.keys(UTILITIES)]) {
    assert(equipmentUse(regular,id,true))
    assert(equipmentUse(regular,id,false))
  }
})

test('a savings target enters the shortlist only when funded and unequipped', () => {
  const owner={credits:3949, primary:{id:'smg'}}
  assert(!featuredGuns(owner,'marksman',[]).includes('marksman'))
  owner.credits++
  const offers=featuredGuns(owner,'marksman',[])
  assert.equal(offers[0],'marksman')
  assert(!offers.includes('smg'))
  assert.equal(offers.length,3)
})
