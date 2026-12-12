import test from 'node:test'
import assert from 'node:assert/strict'
import {watcherGuidance, drawWatcherMarks} from '../client/watcher-guidance.js'

const site={id:'site-1',kind:'site',type:'watcher',x:4,z:7,owner:-1}
const me={id:'p5',team:1,hp:100,x:4,z:6}
const state={time:31,phase:'live',events:[],field:[site],observerId:'p5'}
const key=()=> 'J'
function text(s=state,p=me,f=site,route=null,hold=null){return watcherGuidance(s,p,f,key,route,hold)}
function markers(s=state,player=me){
  const arcs=[]
  // A translated eye is the persistent site marker. Only an owning-team signal
  // adds an arc in world-map coordinates for this active Dire site.
  const c={save(){},restore(){},beginPath(){},fill(){},stroke(){},moveTo(){},lineTo(){},
    fillRect(){},quadraticCurveTo(){},translate(x,y){arcs.push({x,y})},arc(x,y,r){arcs.push({x,y,r})}}
  drawWatcherMarks(c,v=>v*2,true,s,player)
  return arcs
}
test('neutral purpose, reachable direction, disabled and allied active readouts preserve scope and bindings',()=>{
  assert.equal(text(),'Hold J · Claim Watcher (2 s) · Alerts your team to nearby enemies')
  assert.equal(text(state,{...me,x:-15},site,{distance:23,bearing:'NW'}),'23 m NW · Watcher · Claim to alert your team to nearby enemies')
  assert.match(text(state,me,site,null,'Release J, then hold J'),/^Release J, then hold J/)
  assert.equal(text(state,me,{...site,owner:0,activeUntil:50}),'Hold J · Disable Watcher')
  assert.match(text(state,me,{...site,darkUntil:42}),/dark.*11 s/)
  assert.match(text(state,me,{...site,owner:1,activeUntil:60}),/Allied Watcher active.*29 s/)
  for(const s of [{...state,paused:true},{...state,result:{}},{...state,observerId:'p6'}])assert.equal(text(s),'')
  assert.equal(text(state,{...me,hp:0}),'')
})
test('both maps and readout use only a current, same-team, same-site signal; pulse anchored at the Watcher',()=>{
  const allied={...site,owner:1,activeUntil:70}
  const e={type:'watcher_signal',site:site.id,team:1,t:30,ends:32,x:77,z:-99}
  const s={...state,field:[allied],events:[e]}
  assert.match(text(s,me,allied),/Enemy movement near Watcher/)
  assert.equal(markers(s).length,2);assert.deepEqual(markers(s).map(({x,y})=>[x,y]),[[8,14],[8,14]])
  assert.ok(markers({...s,time:31.5})[1].r>markers(s)[1].r)
  for(const invalid of [{...e,type:'ping'},{...e,team:0},{...e,site:'other'},{...e,t:32},{...e,ends:31}]){
    assert.doesNotMatch(text({...s,events:[invalid]},me,allied),/Enemy movement/)
    assert.equal(markers({...s,events:[invalid]}).length,1)
  }
  assert.equal(markers(s,{...me,team:0}).length,1)
})
