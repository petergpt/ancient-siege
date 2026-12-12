import test from 'node:test'
import assert from 'node:assert/strict'
import {campCaseZone,createCampAmmoHandoff} from '../client/camp-ammo-handoff.js'
import {createRecoveryNavigation,resupplyChoice} from '../client/recovery-choice.js'
import {nearbyObjectiveHint} from '../client/ui.js'
import {heightAt} from '../game/map.js'

const x=14.74698795,z=-50.31325301,y=heightAt(x,z)
const keys=k=>({sidearm:'P',interact:'J',recall:'T',primary:'1'}[k]??k)
function fixture() {
  const site={kind:'pickup',type:'ammo',id:'camp-case',x,y,z,expires:100,charge:2}
  const p={id:'p7',team:1,deaths:2,connected:true,hp:100,yaw:0,pitch:-.6,x,y,z:z+2.35,slot:'knife',primary:null,sidearm:{id:'pistol',mag:0,reserve:0}}
  const state={matchId:'camp-test',observerId:p.id,field:[site],sockets:[],structures:[],effects:[],time:10,tick:1,phase:'live'}
  const t=createCampAmmoHandoff(),nav=createRecoveryNavigation()
  function sample(zone,advance=.05){
    state.time+=advance;state.tick++;t.present(state,p,state.time*1000,()=>zone)
    return t.ready(state,p)
  }
  function action(lang='en'){
    return resupplyChoice(state,p,keys,nav,'auto',{inCamera:()=>false,campAmmoAtFeet:t.ready,language:lang})
  }
  sample('visible');p.z=z+1.5
  return {p,site,state,t,action,sample}
}
test('the seen approach can move below the screen without rotating; the handoff offers the bound hold for its actual recipient',()=>{
  const {p,site,t,state,sample,action}=fixture()
  sample('outside');site.charge=1
  for(let i=0;i<78;i++)assert.equal(sample('below'),true)
  const campAmmo={id:site.id,weapon:'pistol',rounds:15,duration:.75}
  assert.deepEqual(action(),{kind:'pickup',key:'J',campAmmo,text:'Hold J for 0.75 s · 15 Service pistol reserve rounds'})
  assert.deepEqual(action('es'),{kind:'pickup',key:'J',campAmmo,text:'Mantén J durante 0,75 s · 15 cartuchos de reserva · Pistola de servicio'})
  assert(!t.ready(state,p,'other-case'))
  p.slot='sidearm';sample('below');assert.equal(t.ready(state,p),false)
  const camp=action('es').campAmmo
  assert.equal(nearbyObjectiveHint(state,p,null,'J',[],'',camp,'es'),'Mantén J durante 0,75 s · 15 cartuchos de reserva · Pistola de servicio')
  p.equipmentInteractHeld=true
  assert.equal(nearbyObjectiveHint(state,p,null,'J',['J'],'',camp,'es'),'Suelta J, luego mantén J durante 0,75 s · 15 cartuchos de reserva · Pistola de servicio')
})
test('an actual turn away does not restore the instruction on returning below until a fresh on-screen sight',()=>{
  const {p,sample}=fixture();assert(sample('below'))
  p.yaw=Math.PI;assert(!sample('outside'))
  p.yaw=0;assert(!sample('below'))
  sample('visible');assert(sample('below'))
})

test('a previously seen case can pass below a lower corner on either original 254458 camera',()=>{
  for(const [width,height,nx] of [[720,450,1.023],[1280,720,.921]]){
    const {state,p,t,sample}=fixture(), aspect=width/height
    const at=(x,y,z=.98,below=true)=>campCaseZone({x,y,z},aspect,below)
    const zone=at(nx,-1.769)
    assert.equal(zone,'below')
    assert(sample(zone))
    t.reset()
    assert(!sample(zone),'cold lower corner does not seed a handoff')
    assert.equal(at(1.02,-.99),'outside','horizontally offscreen cannot seed a handoff')
    assert.equal(at(.1,1.1),'outside')
    assert.equal(at(nx,-1.769,1.02),'outside','behind the eye or outside the depth range')
    assert.equal(at(nx,-1.769,.98,false),'outside')
    assert.equal(at(2.2,-1.2),'outside','predominantly sideways')
    assert.equal(at(-nx,-1.769),zone)
    assert.equal(at(.467,-.979),'visible','the real near approach enters the aperture')
    assert(!t.ready(state,p))
  }
})

test('stepping with the camera while turning away forgets an already seen lower-corner case',()=>{
  const {p,t,state,sample}=fixture()
  const lower=campCaseZone({x:1.023,y:-1.769,z:.98},720/450,true)
  assert(sample(lower))
  for(let i=1;i<=12;i++){
    p.yaw=-i*.08
    p.x+=Math.sin(p.yaw)*.025
    p.z-=Math.cos(p.yaw)*.025
    sample(lower)
  }
  assert(!t.ready(state,p))
  p.yaw=0
  assert(!sample(lower),'returning to the old aim requires a fresh sighting')
  sample('visible')
  assert(sample(lower))
})
test('an absent, relocated, depleted or malformed scoped pickup between painted frames invalidates the earlier witness',()=>{
  for(const invalid of [null,{id:'different'},{x:x+.02},{z:NaN},{y:undefined},{charge:null},{charge:'1'},{charge:0},{charge:.5},{charge:Infinity},{taken:true},{expires:0}]){
    const {state,site,p,t,sample}=fixture()
    assert(sample('below'))
    state.field=invalid===null?[]:[{...site,...invalid}]
    t.receive(state,p);state.field=[site]
    assert(!sample('below'),JSON.stringify(invalid))
  }
})
test('scope, correction, lost view, expiry, long packet gap and loaded reserve cancel the handoff',()=>{
  for(const change of [
    ({state})=>state.observerId='p6',({state})=>state.paused=true,({p})=>p.team=0,({p})=>p.deaths++,
    ({p})=>p.hp=0,({p})=>p.connected=false,({p})=>p.flashUntil=20,({p})=>p.sidearm.reserve=2,
    ({p})=>p.slot='sidearm',({p})=>p.x+=2,({state})=>state.time+=1,({state})=>state.time-=1,
    ({t})=>t.reset(),({sample})=>sample('blocked')
  ]){
    const f=fixture();assert(f.sample('below'));change(f)
    assert(!f.sample('below'))
  }
  const f=fixture();let ready
  for(let i=0;i<125;i++)ready=f.sample('below')
  assert.equal(ready,false)
})

test('the observation can approach from three metres; after first contact even a one-centimetre exit requires a new sighting',()=>{
  for(const receiveOnly of [true,false]){
    const {state,p,t,sample}=fixture()
    p.z=z+2.45;assert(!sample('outside'))
    p.z=z+2
    if(receiveOnly)t.receive(state,p)
    else assert(sample('below'))
    p.z=z+2.01
    if(receiveOnly)t.receive(state,p)
    else assert(!sample('outside'))
    p.z=z+1.95
    assert(!sample('below'))
    sample('visible');assert(sample('below'))
  }
})
test('an inactive, dead, or waiting camp case cannot seed or continue an underfoot ammo offer',()=>{
  for(const flag of [{active:false},{hp:0},{state:'dead'},{state:'dormant'},{state:'waiting'}]){
    const {state,p,site,t,sample}=fixture()
    assert(sample('below'))
    const hidden={...site,...flag}
    state.field=[hidden];t.receive(state,p)
    assert(!sample('visible'))
    state.field=[site];assert(!sample('below'))
    sample('visible');assert(sample('below'))
  }
})
