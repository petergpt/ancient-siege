import test from 'node:test'
import assert from 'node:assert/strict'
import {hireView,hireMarkup} from '../client/vanguard-hire.js'
import {bindOrderLink,syncOrderLink} from '../client/map-orders.js'

const player={id:'p0',hp:80,team:0,credits:1500}
const offer={at:300,regular:'top',price:1500,teams:[null,{lane:'mid'}]}
const state={phase:'live',variant:'ancient-assault',observerId:player.id,time:255,vanguardHire:offer}
const view=(h={},me={},s={},es=false)=>hireView({...state,vanguardHire:{...offer,...h},...s},{...player,...me},es)

test('the map only offers spending in a live, owned Assault window',()=>{
  for(const patch of [{phase:'assembly'},{variant:'tower-race'},{paused:true},{result:{}},{observerId:'p1'},
    {vanguardHire:null},{time:254.99},{time:315}])assert.equal(view({}, {},patch),null)
  assert.equal(view({},{hp:0}),null)
  assert.equal(view().timer,'45 s')
  assert.equal(view({}, {},{time:299.99}).timer,'1 s')
  assert.equal(view({}, {},{time:300}).open,false)
  assert.equal(view({}, {},{time:314.99}).affordable,false)
})

test('drafting can double the regular lane, with no spending button until a lane is chosen',()=>{
  for(const es of [false,true]){
    const v=view({}, {},{},es)
    assert(v.open&&v.affordable)
    assert.match(v.regular,es?/5:00.*Superior/:/5:00.*Top/)
    assert.match(v.cost,/1,?500 CR/)
    assert.match(v.rival,es?/Rival.*Central/:/Enemy.*Mid/)
    assert.deepEqual(v.lanes.map(x=>x.label),es?['Superior ×2','Central','Inferior']:['Top ×2','Mid','Bottom'])
    assert.equal((hireMarkup(es).match(/data-hire-lane=/g)??[]).length,3)
    assert(!hireMarkup(es).includes('data-hire-vanguard'))
  }
})

test('the cost respects reserved gear and exact cash, including a one-credit shortfall',()=>{
  assert(view({reserved:600},{credits:2100}).affordable)
  for(const es of [false,true]){
    const v=view({reserved:600},{credits:2099},{},es)
    assert(!v.affordable)
    assert.match(v.terms,/1 CR.*600 CR/)
    assert(!view({},{credits:0}).affordable)
  }
})

test('either team sees its own lock, enemy launch and refund in its language',()=>{
  const teams=[{lane:'top'},{lane:'bottom'}]
  for(const es of [false,true])for(const team of [0,1]){
    const locked=view({teams},{team},{},es)
    assert(!locked.open&&!locked.affordable)
    assert.match(locked.ours,es?/Confirmada/:/Locked/)
    const result=view({teams:teams.map((row,i)=>({...row,launched:i!==team}))},{team},{time:301},es)
    assert.match(result.ours,es?/Reembolso/:/Refunded/)
    assert.match(result.rival,es?/En marcha/:/Marching/)
  }
})

test('a purchase held while the link fails requires a fresh gesture after recovery',()=>{
  for(const kind of ['pointerdown','keydown']){
    let ready=true,blocked=0
    const note={textContent:''}
    const button={hasAttribute:()=>false,setAttribute(){},removeAttribute(){}}
    const controls={hidden:false,closest:()=>({querySelector:()=>note}),querySelectorAll:()=>[button],
      addEventListener(type,f,capture){assert(capture);this[type]=f}}
    const e={target:{closest:selector=>selector.includes('[data-hire-vanguard]')?button:null},
      code:'Space',preventDefault(){},stopPropagation(){blocked++}}
    bindOrderLink(controls,()=>ready,false)
    controls[kind](e)
    ready=false;syncOrderLink(controls)
    ready=true;syncOrderLink(controls)
    controls.click(e)
    assert.equal(blocked,1)
    assert.match(note.textContent,/again/)
    controls[kind](e);controls.click(e);syncOrderLink(controls)
    assert.equal(blocked,1)
    assert.equal(note.textContent,'')
  }
})
