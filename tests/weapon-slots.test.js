import test from 'node:test'
import assert from 'node:assert/strict'
import {loadBindings} from '../client/weapon-controls.js'
import {weaponSlotRow,weaponSlotsOwner,fallbackAmmoSlot} from '../client/weapon-slots.js'

const person={id:'p7',hp:50,connected:true,weapon:'smg',slot:'primary',primary:{id:'smg',mag:0,reserve:0},
  sidearm:{id:'pistol',mag:15,reserve:60}}
const state={matchId:'my-match',phase:'live',observerId:person.id}
const picture={matchId:'my-match',phase:'self',ownerId:person.id,viewedId:person.id}
const keycap=code=>code.replace(/^Digit|^Key/,'')
test('empty or reloading firearms expose the other owned gun and its confirmed ammunition',()=>{
  const loadedPrimary={...person,primary:{id:'smg',mag:9,reserve:84},reloadUntil:12}
  assert.equal(fallbackAmmoSlot(person,10),'sidearm')
  assert.equal(fallbackAmmoSlot(loadedPrimary,11),'sidearm')
  assert.equal(fallbackAmmoSlot(loadedPrimary,12),null)
  const drySecondary={...person,sidearm:{id:'pistol',mag:0,reserve:0}}
  assert.equal(fallbackAmmoSlot(drySecondary,10),'sidearm')
  assert.equal(fallbackAmmoSlot({...drySecondary,slot:'sidearm',weapon:'pistol'},10),'primary')
  for(const altered of [{slot:'knife',weapon:'knife'},{weapon:'rifle'},
    {sidearm:null},{sidearm:{id:'rifle',mag:10,reserve:20}},{sidearm:{id:'pistol'}},
    {sidearm:{id:'pistol',mag:-1,reserve:0}},{sidearm:{id:'pistol',mag:0,reserve:null}}])
    assert.equal(fallbackAmmoSlot({...person,...altered},10),null)
})
test('owner inventory requires an actual matching living first-person picture',()=>{
  assert(weaponSlotsOwner(state,person,picture))
  for(const altered of [null,{...picture,phase:'fall'},{...picture,phase:'ally'},
    {...picture,viewedId:'p2'},{...picture,ownerId:'p5'},{...picture,matchId:'prior'}])
    assert(!weaponSlotsOwner(state,person,altered))
  for(const altered of [{paused:true},{result:{}},{phase:'ended'},{observerId:'p6'}])
    assert(!weaponSlotsOwner({...state,...altered},person,picture))
  for(const altered of [{hp:0},{connected:false}])assert(!weaponSlotsOwner(state,{...person,...altered},picture))
})
test('real equipment and selected slot survive empty ammo, carry changes, and permanent knife',()=>{
  const row=(slot,owner)=>weaponSlotRow(slot,owner,loadBindings(),'en',keycap)
  assert.deepEqual(row('primary',person),{id:'smg',itemName:'Compact SMG',binding:'1',selected:true,loan:false,label:'Primary weapon'})
  assert.equal(row('sidearm',person).itemName,'Service pistol')
  assert.equal(row('knife',person).binding,'3')
  const drawn={...person,slot:'knife',weapon:'knife'}
  assert(row('knife',drawn).selected)
  assert(!row('primary',drawn).selected)
  assert.equal(row('primary',{...person,primary:null}).itemName,'Empty')
  assert.equal(row('sidearm',{...person,sidearm:{id:'heavy'}}).itemName,'Heavy pistol')
  assert.equal(row('primary',{...person,primary:{id:'smg',loan:true}}).loan,true)
})
test('binding changes use resolved keys, both alternates, Spanish descriptions and intentional empty',()=>{
 const bindings=loadBindings({primary:['Mouse4','WheelUp'],sidearm:[],knife:['KeyJ','KeyN']})
 const row=(slot,owner=person)=>weaponSlotRow(slot,owner,bindings,'es',keycap)
 assert.equal(row('primary').binding,'Botón 5 del ratón / Rueda hacia arriba')
 assert.equal(row('sidearm').binding,'Sin asignar')
 assert.equal(row('primary').itemName,'Subfusil compacto')
 assert.equal(row('primary',{...person,primary:{id:'rifle',loan:true}}).itemName,'Fusil de servicio · Préstamo')
 assert.equal(row('knife').itemName,'Cuchillo')
 assert.equal(row('knife').binding,'J / N')
})
