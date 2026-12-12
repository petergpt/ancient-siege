import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot,stepGame} from '../game/core.js'
import {heightAt} from '../game/map.js'
import {createRecoveryNavigation,dryRecoveryAction,resupplyChoice} from '../client/recovery-choice.js'

const key=k=>({recall:'J',interact:'U',primary:'1',sidearm:'2',map:'M'}[k]||k)
function fixture(team){
  const g=createGame({mode:'private',seed:70150})
  Object.assign(g,{time:10,phase:'live',nextWave:Infinity})
  for(const p of g.players)p.bot=false
  stepGame(g)
  const owner=g.players[team*5],site=g.field.find(e=>e.id==='site-bounty-'+(team?'top':'bottom'))
  const state=structuredClone(snapshot(g,owner.id)),me=state.players.find(p=>p.id===owner.id)
  Object.assign(me,{x:site.x+.88,y:heightAt(site.x+.88,site.z),z:site.z,sidearm:{id:'pistol',mag:0,reserve:0}})
  const visible=state.field.find(f=>f.id===site.id);visible.charge=0
  const pinned=createRecoveryNavigation(),detour=createRecoveryNavigation(),selected='supply:'+site.id
  function choose(inCamera=true,language){
    const optics={inCamera:()=>inCamera,language}
    const pin=resupplyChoice(state,me,key,pinned,selected,optics)
    return {pin,action:dryRecoveryAction(state,me,key,detour,selected,pin,optics)}
  }
  return {state,me,visible,choose}
}

for(const team of [0,1]){
 test('known spent supply retains its map pin and presents a bound recovery action for team '+team,()=>{
   const {me,visible,choose}=fixture(team)
   for(const meters of [7,.88]){
     me.x=visible.x+meters
     const {pin,action}=choose()
     assert.equal(pin.route.id,visible.id);assert.equal(pin.route.stock,'Empty')
     assert.equal(action.route.id,'fountain-'+team)
     assert.equal(action.text,'Stand still and hold J for 6 s to Recall')
   }
   me.recallUntil=100
   const {pin,action}=choose()
   assert.equal(pin.route.id,visible.id)
   assert.match(action.text,/Walk to .* fountain · \d+ m \w+ · Recall ready in 90 s/)
   assert(!action.text.includes('hold J'))
 })
 test('unknown stock yields identical choices with either hidden charge for team '+team,()=>{
   const {me,visible,choose}=fixture(team)
   for(const meters of [.88,7]){
     me.x=visible.x+meters
     const results=[]
     for(const charge of [0,1]){
       visible.charge=charge
       const {pin,action}=choose(false)
       assert.equal(pin.route.stock,'Stock unknown');assert(!action.text.includes('Empty'))
       results.push([action.kind,action.text,action.route.id])
     }
     assert.deepEqual(results[0],results[1])
     assert.equal(results[0][0],meters<1?'fountain':'pickup')
   }
 })
}
test('loaded alternate and compatible local ammunition take priority over home',()=>{
 const {state,me,visible,choose}=fixture(0)
 me.primary={id:'rifle',mag:4,reserve:0}
 assert.equal(choose().action.text,'1 · Equip Service rifle')
 me.primary=null
 state.field.push({id:'nearby-crate',kind:'pickup',type:'ammo',x:me.x,y:me.y,z:me.z,charge:1,expires:state.time+10})
 const local=choose()
 assert.equal(local.pin.route.id,visible.id);assert.equal(local.action.kind,'pickup')
 assert.match(local.action.text,/Hold U for 0.75 s · 15 Service pistol reserve rounds/)
 state.field.pop()
 me.equipmentInteraction={id:'satchel',kind:'satchel',status:'no-primary'}
 assert.equal(choose().action.kind,'fountain')
})
test('a stocked collection clears the temporary dry guidance and spectator has no owner action',()=>{
 const {state,me,visible,choose}=fixture(1)
 visible.charge=1;assert.equal(choose().action.route.stock,'Ammo available')
 visible.charge=0;me.sidearm.reserve=15
 const granted=choose();assert.equal(granted.action,granted.pin);assert.equal(granted.action.mapOnly,true)
 state.observerId='p0'
 assert.deepEqual(choose(),{pin:null,action:null})
})

test('Spanish field recovery describes the current public pin and the bound action separately',()=>{
  for(const team of [0,1]){
    const {choose,visible,me,state}=fixture(team)
    const {pin,action}=choose(true,'es')
    assert.equal(pin.route.stock,'Empty')
    assert.match(pin.text,/Runa de suministros (norte|sur).*Agotada/)
    assert.match(action.text,/mantén J durante 6 s para volver/)
    me.recallUntil=state.time+10
    assert.match(choose(true,'es').action.text,/Camina hacia la Fuente .*Retorno disponible en 10 s/)
    for(const charge of [0,1]){
      visible.charge=charge
      assert.match(choose(false,'es').pin.text,/Disponibilidad desconocida/)
    }
  }
})
