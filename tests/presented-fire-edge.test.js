import assert from 'node:assert/strict'
import test from 'node:test'
import {createPresentedFireEdge} from '../client/fire-trigger.js'

const state = {matchId:'A', phase:'live', time:30, tick:1920, ack:4}
const owner = {id:'p3', deaths:1, hp:100, weapon:'rifle', slot:'primary', primary:{id:'rifle', mag:24}}
function prepared() {
  const feedback=createPresentedFireEdge()
  feedback.submitted(state, owner, 'rifle')
  return feedback
}
test('a tap survives release between submissions once and never becomes a held input',()=>{
  const feedback=prepared()
  feedback.press(state,owner,5,1000)
  const edge=feedback.forFrame(state,owner,1016)
  assert.equal(edge.seq,5)
  assert.equal(edge.weapon,'rifle')
  assert.equal(edge.tick,1920)
  assert.equal(edge.owner,'p3')
  assert.equal(edge.life,1)
  assert.equal(feedback.forFrame(state,owner,1033),edge,'retained across a skipped graphics pass')
  feedback.drawn()
  assert.equal(feedback.forFrame(state,owner,1050),null)
})
test('a press during known cooldown cannot become a shot when a later frame crosses the deadline',()=>{
  const feedback=prepared()
  feedback.submitted(state,owner,'rifle',1125)
  feedback.press(state,owner,5,1120)
  assert.equal(feedback.forFrame(state,owner,1150),null)
  feedback.press(state,owner,6,1125)
  assert.equal(feedback.forFrame(state,owner,1150).seq,6)
})
test('the first accepted wire snapshot owns feedback if it arrives before the next render',()=>{
  const feedback=prepared()
  feedback.press(state,owner,5,1000)
  assert.equal(feedback.forFrame({...state,ack:5},owner,1016),null)
  feedback.press(state,owner,7,2000)
  assert.equal(feedback.forFrame(state,owner,2280),null)
})
test('a cold or returning seat, other camera or new life needs a new submitted firearm frame',()=>{
  const invalidOwners=[{hp:0},{connected:false},{deaths:2},{id:'p4'},{weapon:'knife',slot:'knife'},
    {primary:{id:'rifle',mag:0}},{drawUntil:31},{reloadUntil:31},{rearmUntil:31},
    {fieldChannel:'gate'},{siegeChannel:'plant'},{toolChannel:{kind:'medic'}}]
  for(const change of invalidOwners){
    const feedback=prepared()
    feedback.press(state,owner,5,1000)
    assert.equal(feedback.forFrame(state,{...owner,...change},1016),null,JSON.stringify(change))
  }
  for(const change of [{matchId:'B'},{phase:'assembly'},{phase:'ended'},{paused:true}]){
    const feedback=prepared()
    feedback.press(state,owner,5,1000)
    assert.equal(feedback.forFrame({...state,...change},owner,1016),null)
  }
  for(const reset of ['clear','welcome']){
    const feedback=prepared()
    feedback.press(state,owner,5,1000)
    feedback[reset]()
    feedback.press(state,owner,6,1001)
    assert.equal(feedback.forFrame(state,owner,1016),null)
    feedback.submitted(state,owner,'rifle')
    feedback.press(state,owner,7,1020)
    assert.equal(feedback.forFrame(state,owner,1030).seq,7)
  }
})
test('equipment inputs invalidate old edges until their receipt and a new drawn gun',()=>{
  const feedback=prepared()
  feedback.press(state,owner,5,1000)
  feedback.equipment(6)
  feedback.submitted(state,owner,'rifle')
  feedback.press(state,owner,7,1002)
  assert.equal(feedback.forFrame(state,owner,1008),null)
  const receipt={...state,ack:6}
  feedback.submitted(receipt,owner,null)
  feedback.press(receipt,owner,8,1009)
  assert.equal(feedback.forFrame(receipt,owner,1016),null)
  feedback.submitted(receipt,owner,'rifle')
  feedback.press(receipt,owner,9,1020)
  assert.equal(feedback.forFrame(receipt,owner,1032).seq,9)
})
