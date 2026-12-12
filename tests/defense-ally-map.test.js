import assert from 'node:assert/strict'
import test from 'node:test'
import {tacticalMap} from '../client/map-hud.js'

test('only the owner’s live Regular assignment pairs the allied wedge with the open tower on both maps', t => {
  const owner = {id:'p7', team:1, bot:false, hp:100, x:79, z:-71}
  const ally = {id:'p8', name:'Stitch', team:1, bot:true, connected:true, hp:100, x:65.6, z:-62.75}
  const tower = {id:'tower-1-inner-0', type:'tower', lane:'mid', tier:4, team:1, hp:488, shieldOpen:true, x:59.57, z:-57.54}
  const state = {observerId:owner.id, variant:'regular', mode:'practice', phase:'live', time:660.78,
    players:[owner,ally], structures:[tower], field:[], sockets:[],
    defenseAlly:{actor:ally.id,tower:tower.id}, events:[{type:'ping',team:1,t:660,x:40,z:-50}]}
  const fills = [], strokes = [], labels = []
  const ctx = new Proxy({
    fill() { fills.push(this.fillStyle) },
    stroke() { strokes.push(this.strokeStyle) },
    fillText(value) { labels.push(value) },
    measureText(text) { return {width:text.length*7} },
    createImageData(w,h) { return {data:new Uint8ClampedArray(w*h*4)} },
    canvas:{width:640},
  }, {get(obj,key) { return obj[key] ?? (()=>{}) }})
  function canvas() {
    const attrs = new Map()
    return {width:0,clientWidth:382,lang:'en',getContext:()=>ctx,
      getAttribute:key=>attrs.get(key)??null,setAttribute:(key,value)=>attrs.set(key,value)}
  }
  const original = globalThis.document
  globalThis.document = {createElement:canvas}
  t.after(()=>{if (original===undefined) delete globalThis.document; else globalThis.document=original})
  const node=canvas(), destination={x:60,z:-42}
  const waypoint={kind:'supply',label:'Supply',distance:24,bearing:'E',points:[destination],destination}
  function draw(s=state, me=owner, large=false, observer=false, lang='en') {
    fills.length=strokes.length=labels.length=0
    tacticalMap(node,s,me,large,observer,lang,waypoint)
    return node.getAttribute('aria-label')
  }
  for(const large of [false,true]) {
    assert.match(draw(state,owner,large), /Stitch defending Dire west inner tower T4/)
    assert.equal(fills.filter(color=>color==='#82f6df').length,2)
    assert.equal(labels.includes('Stitch · Defending T4'),large)
    assert(strokes.includes('#ffe7a1'),'the real team ping remains')
    assert(strokes.includes('#b0e7f2'),'the selected route remains')
    assert.match(draw(state,owner,large,false,'es'), /Stitch defiende Dire · torre interior oeste T4/)
    assert.equal(labels.includes('Stitch · Defiende T4'),large)
  }

  const sideTower = {...tower,id:'tower-1-bottom-3',lane:'bottom',tier:3}
  assert.match(draw({...state,structures:[sideTower],defenseAlly:{actor:ally.id,tower:sideTower.id}}),/Dire bottom T3/)

  const blocked = [
    {defenseAlly:undefined},{observerId:ally.id},{phase:'ended'},{paused:true},{lesson:{}},{range:{}},
    ...['tower-race','lane-camp','loadout'].map(variant=>({variant})),
    {mode:'training'},{result:{}},{players:[owner]},
    ...[{id:owner.id},{team:0},{hp:0},{connected:false},{bot:false},{z:NaN}].map(change=>({players:[owner,{...ally,...change}]})),
    {structures:[]}, ...[{shieldOpen:false},{team:0},{hp:0},{tier:1}].map(change=>({structures:[{...tower,...change}]})),
  ]
  for(const change of blocked) {
    assert.doesNotMatch(draw({...state,...change}),/Stitch/)
    assert(!fills.includes('#82f6df'))
  }
  for(const [me,observer] of [[owner,true],[{...owner,hp:0},false],[{...owner,bot:true},false]]) {
    assert.doesNotMatch(draw(state,me,false,observer),/Stitch/)
    assert(!fills.includes('#82f6df'))
  }
})
