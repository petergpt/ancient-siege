import test from 'node:test'
import assert from 'node:assert/strict'
import { returnPadHint, returnPadChoice } from '../client/reinforcement.js'

test('forward pad prompt uses current personal availability and the actual buy binding',()=>{
  const player = {hp:0,respawnAt:39,deathRecap:{at:30},reinforcement:{status:'selected',destination:'fountain'},
    padStatus:{top:false,mid:true,bottom:true}}
  assert.equal(returnPadHint(player,30.49,'F8'),'Fountain selected.')
  assert.equal(returnPadHint(player,31,'F8'),'Fountain selected. F8 · Forward pads open: Mid, Bottom')
  assert.equal(returnPadHint(player,37.5,'F8'),'Fountain selected.')
  assert.equal(returnPadHint({...player,reviveAt:35},31,'F8'),'Fountain selected.')
})


test('the paid-order pad choice names only currently selectable destinations and the bound planner key',()=>{
  const player={hp:0,respawnAt:58.046875,deaths:1,deathRecap:{at:49.046875},
    reinforcement:{status:'selected',destination:'fountain'},padStatus:{top:true,mid:false,bottom:true},queuedBuy:['smg']}
  assert.equal(returnPadChoice(player,50,'J','en'),'Fountain · J · Choose pad · Top, Bottom')
  assert.equal(returnPadChoice(player,50,'F8','es'),'Fuente · F8 · Elegir puesto · Superior, Inferior')
  for(const extra of [{hp:100},{reviveAt:52},{padStatus:{}},{padStatus:undefined},
    {reinforcement:{status:'selected',destination:'mid'}},{reinforcement:{status:'warned',destination:'top'}}]){
    assert.equal(returnPadChoice({...player,...extra},51,'B','en'),'')
  }
  assert.equal(returnPadChoice(player,49.53125,'B','en'),'')
  assert.ok(returnPadChoice(player,56.53125,'B','en'))
  assert.equal(returnPadChoice(player,56.546875,'B','en'),'')
})
