import assert from 'node:assert/strict'
import test from 'node:test'
import {rangeReadout} from '../client/range-readout.js'
import {acceptsWheel,createWeaponSelection,createWheelSteps,loadBindings,wheelBinding} from '../client/weapon-controls.js'
const freshOwner=()=>({id:'p0',deaths:0,hp:100,slot:'sidearm',sidearm:{id:'pistol'},primary:{id:'rifle'}})

test('fresh controls distinguish aim, crouch, three weapons, last gun, utilities, recovery and tool',()=>{
  const b=loadBindings()
  for(const [action,code] of Object.entries({scope:'Mouse2',crouch:'ControlLeft',primary:'Digit1',sidearm:'Digit2',
    knife:'Digit3',lastGun:'KeyF',recover:'KeyY',
    utility1:'Digit4',utility2:'Digit5',tool:'KeyQ',interact:'KeyE',throw:'KeyG',drop:'KeyX'}))assert.equal(b[action][0],code)
  assert.deepEqual([b.nextWeapon,b.previousWeapon],[[],[]])
  assert.deepEqual(b.knife,['Digit3'])
  assert.deepEqual(b.cry,['KeyC'])
  assert.deepEqual(b.guard,['Mouse1'])
  assert.equal(new Set(Object.values(b).flat()).size,Object.values(b).flat().length)
})

test('retire the former factory alternate once, preserving explicit keys and occupied mouse buttons',()=>{
  const {cry,guard,...old}=loadBindings()
  old.knife=['Digit3','KeyC']
  assert.deepEqual(loadBindings(old,2),loadBindings())
  assert.deepEqual(old.knife,['Digit3','KeyC'])
  const custom=loadBindings({...old,knife:['KeyC'],tool:['Mouse1']},2)
  assert.deepEqual(custom.knife,['KeyC'])
  assert.deepEqual(custom.tool,['Mouse1'])
  assert.deepEqual(custom.guard,[])
  assert.equal(custom.cry.length,1)
  assert.deepEqual(loadBindings(custom,2),custom)
  const restored={...old,cry:['KeyI'],guard:[]}
  assert.deepEqual(loadBindings(restored,2),restored)
})

test('saved 3/4 utility keys and customized F, Y and C outrank newly added defaults',()=>{
  const b=loadBindings({utility1:'Digit3',utility2:['Digit4'],fire:['KeyF','Mouse0'],ping:['KeyY'],crouch:'KeyC'})
  assert.deepEqual([b.utility1,b.utility2,b.fire,b.ping,b.crouch],[['Digit3'],['Digit4'],['KeyF','Mouse0'],['KeyY'],['KeyC']])
  assert.deepEqual([b.knife,b.lastGun,b.recover],[['KeyN'],['KeyL'],['KeyU']])
  assert.equal(new Set(Object.values(b).flat()).size,Object.values(b).flat().length)
  assert.deepEqual(loadBindings(b),b)
})

test('rebinding a wheel action to a keyboard key persists, custom aim and intentional empty bindings stay intact',()=>{
  const b=loadBindings({nextWeapon:['KeyJ'],knife:['WheelDown','KeyC'],scope:['KeyK'],recover:[]})
  assert.deepEqual([b.nextWeapon,b.knife,b.scope,b.recover],[['KeyJ'],['WheelDown','KeyC'],['KeyK'],[]])
  assert(!acceptsWheel('scope'));assert(!acceptsWheel('fire'));assert(acceptsWheel('lastGun'))
})

test('old generated wheel defaults retire while explicit wheel and keyboard assignments survive reload',()=>{
  const old={...loadBindings(),nextWeapon:['WheelDown'],previousWeapon:['WheelUp'],interact:['KeyP']}
  const migrated=loadBindings(old)
  assert.deepEqual([migrated.nextWeapon,migrated.previousWeapon,migrated.interact],[[],[],['KeyP']])
  assert.deepEqual(loadBindings(old,2),old)
  assert.deepEqual(loadBindings({...old,previousWeapon:['BracketLeft']}).nextWeapon,['WheelDown'])
  assert.deepEqual(loadBindings({nextWeapon:['WheelDown'],previousWeapon:['WheelUp']}).previousWeapon,['WheelUp'])
})

test('wheel direction, precision repeats, horizontal pan, pinch and held Ctrl crouch',()=>{
  const scroll=createWheelSteps()
  assert.equal(scroll.step({deltaY:35},10),'WheelDown')
  assert.equal(scroll.step({deltaY:21},65),null)
  assert.equal(scroll.step({deltaY:-40},66),'WheelUp')
  assert.equal(scroll.step({deltaY:-40},170),'WheelUp')
  assert.equal(wheelBinding({deltaY:4,deltaX:20}),null)
  assert.equal(wheelBinding({deltaY:10,ctrlKey:true}),null)
  assert.equal(wheelBinding({deltaY:10,ctrlKey:true},true),'WheelDown')
  scroll.clear()
  assert.equal(scroll.step({deltaY:-1},171),'WheelUp')
})

test('a living operator cycles both ways through owned slots and draw prediction never grants equipment',()=>{
  const p=freshOwner(),s=createWeaponSelection()
  s.observe(p,'battle',5)
  assert.equal(s.select('nextWeapon',p,6),'knife')
  assert.equal(s.select('nextWeapon',p,7),'primary')
  assert.equal(s.select('previousWeapon',p,8),'knife')
  assert.equal(p.slot,'sidearm')
  // The server refused the draw. On its ack the next wheel uses the real slot.
  s.observe(p,'battle',8)
  assert.equal(s.select('previousWeapon',p,9),'primary')
  delete p.primary;s.clearPending()
  assert.equal(s.select('primary',p,10),null)
  assert.equal(s.select('previousWeapon',p,11),'knife')
  assert.equal(s.select('previousWeapon',p,12),'sidearm')
})

test('last gun restores a confirmed sidearm from knife, swaps two guns and forgets a prior life',()=>{
  const p=freshOwner(),s=createWeaponSelection()
  s.observe(p,'battle',0)
  p.slot='primary';s.observe(p,'battle',1)
  p.slot='sidearm';s.observe(p,'battle',2)
  p.slot='knife';s.observe(p,'battle',3)
  assert.equal(s.select('lastGun',p,4),'sidearm')
  p.slot='sidearm';s.observe(p,'battle',4)
  assert.equal(s.select('lastGun',p,5),'primary')
  p.hp=0;s.observe(p,'battle',6);assert.equal(s.select('knife',p,7),null)
  p.deaths++;p.hp=100;p.slot='knife';s.observe(p,'battle',7)
  assert.equal(s.select('lastGun',p,8),'primary')
})

test('a refreshed tab restores only its own confirmed gun history for this round and life',()=>{
  const values=new Map(),storage=()=>({getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)})
  const p=freshOwner()
  createWeaponSelection(storage).observe(p,'mine',4)
  p.slot='knife'
  for(const [read,match,expected] of [[storage,'mine','sidearm'],[storage,'other','primary'],[()=>{throw Error('denied')},'mine','primary']]){
    const control=createWeaponSelection(read);control.observe(p,match,9)
    assert.equal(control.select('lastGun',p,10),expected)
  }
  p.deaths++
  const next=createWeaponSelection(storage);next.observe(p,'mine',12)
  assert.equal(next.select('lastGun',p,13),'primary')
})

test('the ordinary range can display a selected knife while its firearm row is absent',()=>{
  const owner={slot:'knife',weapon:'knife',drawUntil:2,nextFire:3}
  assert.match(rangeReadout(owner,undefined,{},1),/Knife · 2 m reach · 35 damage\nDrawing/)
  assert.match(rangeReadout(owner,undefined,{},2.5),/Recovering/)
  assert.match(rangeReadout(owner,undefined,{},4),/Ready/)
  assert.equal(rangeReadout({...owner,slot:'primary',weapon:'unknown'},undefined,{},4),'Weapon data unavailable')
})
