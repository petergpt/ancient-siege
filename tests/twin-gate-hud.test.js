import test from 'node:test'
import assert from 'node:assert/strict'
import { nearbyTwinGate } from '../client/twin-gate.js'

const sites = [{type:'gate',x:0,z:0}, {type:'gate',x:100,z:-100}]
const live = {phase:'live',time:40,field:sites}
const seat = {hp:100,x:0,z:2.8}

test('each rim uses the personal deadline and remapped key, including the exact ready tick', () => {
  for (const site of sites) {
    const player = {...seat,x:site.x,z:site.z,gateUntil:52}
    assert.match(nearbyTwinGate(live,player,'J').hint, /12s remaining/)
    const justBefore = nearbyTwinGate({...live,time:52 - 1/64},player,'J').hint
    assert.match(justBefore, /1s remaining/)
    assert.doesNotMatch(justBefore, /hold|ready/i)
    assert.equal(nearbyTwinGate({...live,time:52},player,'J').hint, 'Twin Gate ready · Hold J to cross')
    assert.match(nearbyTwinGate(live,{...player,gateUntil:undefined},'Mouse 4').hint, /Hold Mouse 4 to cross/)
  }
  assert.ok(nearbyTwinGate(live,seat,'E'))
  assert.equal(nearbyTwinGate(live,{...seat,z:2.801},'E'),null)
})

test('a blocked receipt remains readable during another channel and on a fresh snapshot', () => {
  const retrying = {...seat,fieldChannel:{action:'gate'},gateReceipt:{status:'blocked',at:40}}
  const restored = structuredClone(retrying)
  assert.equal(nearbyTwinGate({...live,time:42},restored,'J').notice, 'Crossing cancelled · Retry available')
  assert.equal(nearbyTwinGate({...live,time:45},retrying,'J').notice, '')
  assert.equal(nearbyTwinGate({...live,time:39},retrying,'J').notice, '')
  assert.equal(nearbyTwinGate(live,{...retrying,gateReceipt:null},'J').notice, '')
})

test('personal cues stay at a playable gate, with lesson and spectator guidance intact', () => {
  const player = {...seat,gateReceipt:{status:'blocked',at:40}}
  for (const state of [{...live,paused:true},{...live,phase:'assembly'},{...live,phase:'ended'},{...live,lesson:{title:'Cross the mid ramp'}}]) {
    assert.equal(nearbyTwinGate(state,player,'J'),null)
  }
  for (const p of [{...player,hp:0},{...player,connected:false},{...player,rearmUntil:41},{...player,x:50,z:-50}]) {
    assert.equal(nearbyTwinGate(live,p,'J'),null)
  }
  const other = {hp:100,x:0,z:0}
  assert.equal(nearbyTwinGate({...live,players:[player,other]},other,'E').notice,'')
})
