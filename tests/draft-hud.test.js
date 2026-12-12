import test from 'node:test'
import assert from 'node:assert/strict'
import {squadCall} from '../client/squad-hud.js'
import {personalBounty} from '../client/bounty.js'
import {initialSelection} from '../client/menu-selection.js'

test('new solo draft starts in Tower Race, explicit modes and historic room-only invites retain their rules',()=>{
  assert.equal(initialSelection('').choice,'tower-race')
  assert.equal(initialSelection('?mode=ancient-assault').choice,'ancient-assault')
  assert.equal(initialSelection('?mode=regular').choice,'regular')
  assert.equal(initialSelection('?room=F00BA4').choice,'regular')
})

test('only personal finishes and camp clears enter the burst, never nearby money',()=>{
  const group=(kind,role,delta,count=1)=>({kind,role,delta,count,unit:'ranged'})
  const adjacent=group('creep','share',35)
  assert.equal(personalBounty([adjacent,group('operator','assist',60)]),null)
  assert.deepEqual(personalBounty([group('creep','finish',68),adjacent]),{value:68,label:'Caster'})
  assert.deepEqual(personalBounty([group('operator','kill',120),group('camp','clear',90),adjacent]),{value:210,label:'Bounties ×2'})
  assert.deepEqual(personalBounty([group('camp','clear',90)],true),{value:90,label:'Campamento'})
})

test('only accepted living allies show on an active order, bearing uses camera axes',()=>{
  const me={id:'p0',team:0,x:0,z:0,hp:100,yaw:Math.PI/2}
  const ally={id:'p1',team:0,alive:true}
  const state={time:1,phase:'live',observerId:'p0',players:[me,ally,{id:'p9',team:1,alive:true}],
    squadOrder:{kind:'contact',members:['p1','p9'],until:5,x:15,z:0}}
  assert.deepEqual(squadCall(state,me,false,false),{title:'Contact',members:[ally],angle:0,kind:'contact'})
  assert.equal(squadCall(state,me,true,true).angle,Math.PI/2)
  for(const delta of [{paused:true},{time:5},{observerId:'p1'},{players:[me]}])assert.equal(squadCall({...state,...delta},me,true,false),null)
})

import {towerSegments} from '../client/squad-hud.js'
test('tower history preserves team, lane, tier, lost and exposed state independently of network ordering',()=>{
  const structures=[
    {type:'tower',team:0,lane:'bottom',tier:3,hp:20,maxHp:100},
    {type:'tower',team:1,lane:'mid',tier:1,hp:50,maxHp:100},
    {type:'tower',team:0,lane:'mid',tier:1,hp:0,maxHp:100,shieldOpen:true},
    {type:'tower',team:0,lane:'top',tier:1,hp:20,maxHp:100,shieldOpen:true},
    {type:'tower',team:0,lane:'mid',tier:4,hp:100,maxHp:100}
  ]
  assert.deepEqual(towerSegments({structures},0),[-1,0,0,0,0,0,0,0,2,10])
  assert.equal(towerSegments({structures},1)[3],5)
})
