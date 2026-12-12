import test from 'node:test'
import assert from 'node:assert/strict'
import {replacementChoice, resupplyChoice} from '../client/recovery-choice.js'

const state={time:30,phase:'live',observerId:'p0'}
const down=(credits,extra={})=>({id:'p0',team:0,hp:0,deaths:1,respawnAt:35,credits,lostPrimary:{id:'rifle',death:1},...extra})

test('owner can replace the paid rifle exactly at cost, or select one affordable primary or loan',()=>{
  for(const [wallet,kind,id] of [[2400,'replace','rifle'],[2399,'alternative','carbine'],[1250,'alternative','smg'],[1249,'loan','smg']]){
    const choice=replacementChoice(state,down(wallet))
    assert.equal(choice.kind,kind);assert.equal(choice.weapon,id)
  }
})
for(const language of ['en','es'])test('retained smoke changes funding and removing it restores rifle eligibility in '+language,()=>{
  const me=down(2400,{queuedBuy:['smoke']})
  const choice=replacementChoice(state,me,language)
  assert.equal(choice.kind,'alternative');assert.deepEqual(choice.items,['carbine','smoke'])
  if(language==='en'){
    assert.match(choice.terms,/2,100 CR for the weapon · 300 CR queued · 2,400 CR total · 300 CR short/)
  }else{
    assert.match(choice.terms,/2\.?100 CR para el arma · 300 CR en cola · 2\.?400 CR en total · faltan 300 CR/)
  }
  me.queuedBuy=[]
  const replaced=replacementChoice(state,me,language)
  assert.equal(replaced.kind,'replace');assert.deepEqual(replaced.items,['rifle']);assert.doesNotMatch(replaced.terms,/short|faltan|queued|en cola/)
})
test('queued primary and pending loan stay settled until the next lifecycle transition',()=>{
  const queued=replacementChoice(state,down(2400,{queuedBuy:['rifle','smoke']}))
  assert(queued.queued);assert(!queued.kind);assert.match(queued.status,/Queued Service rifle/)
  const loan=replacementChoice(state,down(400,{loanElection:{death:1,status:'pending'}}))
  assert(!loan.kind);assert.match(loan.status,/requested/)
})
test('only this ordinary paid loss receives a replacement decision',()=>{
  for(const extra of [{lostPrimary:null},{lostPrimary:{id:'pistol',death:1}},{lostPrimary:{id:'rifle',death:0}},{reviveAt:31},{hp:100},{respawnAt:0}])assert.equal(replacementChoice(state,down(2400,extra)),null)
  for(const extra of [{paused:true},{result:{winner:0}},{phase:'ended'}])assert.equal(replacementChoice({...state,...extra},down(2400)),null)
})
test('a dry primary selects its loaded sidearm on its owner only',()=>{
  const me={...down(0),hp:100,slot:'primary',primary:{id:'rifle',mag:0,reserve:0},sidearm:{id:'pistol',mag:9,reserve:4}}
  assert.deepEqual(resupplyChoice(state,me,()=> '2'),{kind:'swap',key:'2',text:'2 · Equip Service pistol'})
  assert.equal(resupplyChoice({...state,observerId:'p1'},me,()=> '2'),null)
})
