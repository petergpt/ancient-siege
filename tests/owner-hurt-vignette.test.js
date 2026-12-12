import test from 'node:test'
import assert from 'node:assert/strict'
import {createOwnerHurtVignette} from '../client/owner-hurt-vignette.js'
import {createOwnerCombatFeedback} from '../client/owner-combat-feedback.js'

function setup(t) {
  t.mock.timers.enable({apis:['setTimeout']})
  // The named CSS gives the element zero opacity and its normal transition.
  const style={opacity:'0',transition:'',visibility:''}
  return {style,vignette:createOwnerHurtVignette({style})}
}

test('confirmed living losses use the chosen level and existing 210 ms hold and fade',t=>{
  const {style,vignette}=setup(t)
  vignette.present('self',null,.65)
  assert.equal(style.opacity,'0')
  vignette.present('self',{kind:'hurt'},.65)
  assert.equal(style.opacity,'0.65')
  t.mock.timers.tick(160)
  vignette.present('self',null,.65)
  vignette.present('self',{kind:'hurt'},.65)
  t.mock.timers.tick(209)
  assert.deepEqual(style,{opacity:'0.65',transition:'',visibility:''})
  t.mock.timers.tick(1)
  assert.deepEqual(style,{opacity:'0',transition:'',visibility:''})
})

test('a discontinuity cuts both an active hold and the CSS fade immediately',t=>{
  const {style,vignette}=setup(t)
  for(const elapsed of [13,211]){
    for(const phase of ['ally','fallback','waiting']){
      vignette.present('self',{kind:'hurt'},.8)
      t.mock.timers.tick(elapsed)
      vignette.present(phase,null,.8)
      assert.deepEqual(style,{opacity:'0',transition:'none',visibility:'hidden'})
    }
    vignette.present('self',{kind:'hurt'},.8)
    t.mock.timers.tick(elapsed)
    vignette.clear() // same hard cut on suspension, WELCOME, graphics loss or resync
    assert.deepEqual(style,{opacity:'0',transition:'none',visibility:'hidden'})
  }
})

test('a fresh fatal cue tints only the retained victim picture; allied or neutral eyes remain clear',t=>{
  const {style,vignette}=setup(t)
  for(const phase of ['self','ally','fallback','waiting']){
    vignette.present(phase,{kind:'death'},.8)
    assert.equal(style.opacity,'0')
  }
  vignette.present('self',{kind:'hurt'},.8)
  vignette.present('fall',null,.8)
  assert.equal(style.opacity,'0')
  vignette.present('fall',{kind:'death'},.8)
  assert.deepEqual(style,{opacity:'0.8',transition:'',visibility:''})
  vignette.present('ally',null,.8)
  assert.deepEqual(style,{opacity:'0',transition:'none',visibility:'hidden'})
  vignette.present('self',null,.8)
  assert.equal(style.opacity,'0')
})

test('zero effective strength silences living and fatal decoration and cuts a current pulse',t=>{
  const {style,vignette}=setup(t)
  vignette.present('self',{kind:'hurt'},0)
  vignette.present('fall',{kind:'death'},0)
  assert.equal(style.opacity,'0')
  vignette.present('self',{kind:'hurt'},.8)
  vignette.present('self',null,0)
  assert.deepEqual(style,{opacity:'0',transition:'none',visibility:'hidden'})
})

test('a queued old HP reduction cannot trigger a vignette on repaint; a fresh loss still can',t=>{
  const {style,vignette}=setup(t), fx=createOwnerCombatFeedback()
  function receive(tick,hp,damageAt,receivedAt){
    fx.receive({phase:'live',observerId:'p0',matchId:'D14B07',tick,time:tick/64},
      {id:'p0',connected:true,deaths:0,hp,lastDamaged:damageAt},1,receivedAt)
  }
  receive(4000,100,-1,0)
  receive(4036,72,4036/64,400)
  receive(4039,72,4036/64,1118)
  vignette.present('self',fx.present(1120),.8)
  assert.equal(style.opacity,'0')
  receive(4116,44,4116/64,1813)
  vignette.present('self',fx.present(1815),.8)
  assert.equal(style.opacity,'0.8')
})
