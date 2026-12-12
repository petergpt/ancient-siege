import {test} from 'node:test'
import assert from 'node:assert/strict'
import {healingLotus} from '../client/healing-lotus.js'
import {fieldAction} from '../game/equipment-interaction.js'

const state={phase:'live',time:200,observerId:'p0'}
const carrier={id:'p0',lotus:true,hp:58,input:{useItem:true}}
test('a wounded carrier gets the bound stationary use and the amount this life can receive',()=>{
  assert.equal(fieldAction(state,carrier,{},false).duration,2)
  assert.equal(healingLotus(state,carrier,'H','en'),'Lotus +30 HP · Stop and hold H 2s')
  assert.equal(healingLotus(state,{...carrier,hp:95},'J','es'),'Loto +5 PS · Detente y mantén J 2\u00a0s')
  assert.ok(healingLotus(state,{...carrier,hp:99.5},'H','en').includes('+<1 HP'))
})
test('reserved or unavailable use has no active healing instruction',()=>{
  assert.equal(fieldAction(state,{...carrier,hornUntil:205},{},false).action,'horn')
  for(const change of [{hp:100},{hornUntil:205},{fieldChannel:{action:'lotus'}},{rearmUntil:201},{connected:false}]){
    assert.equal(healingLotus(state,{...carrier,...change},'J','es'),'Loto curativo')
  }
  for(const change of [{paused:true},{result:{}},{phase:'assembly'}]){
    assert.equal(healingLotus({...state,...change},carrier,'H','en'),'Healing Lotus')
  }
})
test('the carried item never supplies another view or a dead or empty owner with an instruction',()=>{
  assert.equal(healingLotus({...state,observerId:'p1'},carrier,'H','en'),'')
  assert.equal(healingLotus(state,{...carrier,lotus:false},'J','es'),'')
  assert.equal(healingLotus(state,{...carrier,hp:0},'H','en'),'')
})
