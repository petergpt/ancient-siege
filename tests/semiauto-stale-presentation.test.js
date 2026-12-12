import assert from 'node:assert/strict'
import test from 'node:test'
import { createPresentedFireEdge, wantsFireFeedback } from '../client/fire-trigger.js'

const state={matchId:'semi',phase:'live',time:32,tick:2048,ack:9}
const seat=weapon=>({id:'p0',hp:100,deaths:0,connected:true,weapon,slot:'sidearm',sidearm:{id:weapon,mag:7}})

for(const weapon of ['pistol','heavy','scatter','marksman','rifle','smg','carbine']){
  test(weapon+' distinguishes an owner lease renewal from a fresh physical press',()=>{
    const p=seat(weapon),gate=createPresentedFireEdge()
    const automatic=['rifle','smg','carbine'].includes(weapon)
    gate.submitted(state,p,weapon)
    gate.press(state,p,10,1000)
    assert.equal(wantsFireFeedback(weapon,true,gate.forFrame(state,p,1010)),true)
    gate.drawn()
    for(const recovery of [1630,2270]){
      gate.clear()
      assert.equal(wantsFireFeedback(weapon,false,null),false)
      gate.submitted({...state,ack:10},p,weapon)
      const edge=gate.forFrame({...state,ack:10},p,recovery)
      assert.equal(edge,null)
      assert.equal(wantsFireFeedback(weapon,true,edge),automatic)
      gate.drawn()
    }
    assert.equal(wantsFireFeedback(weapon,false,null),false)
    gate.press({...state,ack:11},p,12,2756)
    const next=gate.forFrame({...state,ack:11},p,2766)
    assert.equal(next.seq,12)
    assert.equal(wantsFireFeedback(weapon,false,next),true)
    gate.drawn()
    assert.equal(wantsFireFeedback(weapon,false,gate.forFrame({...state,ack:12},p,2775)),false)
  })
}
