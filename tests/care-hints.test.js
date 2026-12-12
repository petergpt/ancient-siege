import test from 'node:test'
import assert from 'node:assert/strict'
import {careArrow,careShortcut,carePress,careStamp} from '../client/care-hints.js'
import {showSignature,signatureLine} from '../client/hero-signatures.js'
import {medicalTarget} from '../client/support-feedback.js'
import {bindingDefaults} from '../client/weapon-controls.js'

function scene(){
  const a={id:'p0',name:'Patch',team:0,role:'medic',x:0,z:0,hp:100,yaw:Math.PI,deaths:0}
  const b={id:'p1',name:'Finch',team:0,role:'scout',x:4,z:0,hp:50,yaw:0,deaths:0}
  const state={variant:'ancient-assault',phase:'live',time:5,matchId:'one',observerId:a.id,players:[a,b]}
  const view={live:true,binds:bindingDefaults,tool:'Q',overhead:false}
  const choice={ally:b.id,range:4,reason:'range',xp:15}
  const invite={peer:b.id,sender:true,kind:'offer',action:'ask.p0.0.0.p1.0.0'}
  a.support={choice,care:invite}
  const line=(es=false)=>signatureLine(state,state.players.find(q=>q.id===state.observerId),es,view)
  return {a,b,state,view,choice,invite,line}
}

test('care uses a spare key, respecting both binding slots and reserved return shortcuts',()=>{
  assert.equal(careShortcut(bindingDefaults),'KeyN')
  assert.equal(careShortcut({...bindingDefaults,voice:['KeyV','KeyN']}),'KeyU')
  assert.equal(careShortcut({...bindingDefaults,voice:['KeyN','KeyU']}),'Digit7')
  assert.equal(careShortcut({...bindingDefaults,voice:['KeyN','KeyK','KeyL','KeyI']}),'Digit8')
  assert.equal(careShortcut({all:['KeyN','KeyU','KeyI','Digit7','Digit8','Digit9','Digit0','KeyP','KeyK','KeyL']}),undefined)
})

test('the cue points from the operator toward the ally in each displayed view',()=>{
  const {a,b,view,line}=scene()
  assert.equal(careArrow(a,b,view),'← ')
  view.yaw=Math.PI/2
  assert.equal(careArrow(a,b,view),'↑ ')
  view.overhead=true
  assert.equal(careArrow(a,b,view),'→ ')
  assert.match(line().text,/→ Finch 4 m.*within 3 m.*N Ask to wait/)
  assert.match(line(true).text,/Acércate a 3 m.*N Pedir que espere/)
  b.x=0
  assert.equal(careArrow(a,b,view),'')
})

test('a waiting invitation distinguishes approaching, facing, self treatment and a real cast',()=>{
  const {a,b,choice,invite,view,line}=scene()
  Object.assign(invite,{kind:'waiting',until:9.1,action:'end.p0.240'})
  Object.assign(choice,{target:a.id,range:3.1})
  view.tool='F'
  view.binds={...bindingDefaults,voice:'KeyN'}
  assert.match(line().text,/Agreed.*5 s.*F Heal yourself.*within 3 m.*U Cancel/)
  Object.assign(choice,{target:undefined,range:2.5,reason:'face'})
  assert.match(line(true).text,/2,5 m.*Mira al aliado/)
  choice.target=b.id
  assert.match(line().text,/F Heal.*15 XP on heal/)
  invite.kind='busy';delete invite.action
  assert.match(line().text,/Cannot wait/)
  assert.ok(!line().stamp)
})

test('the patient can accept, stop voluntarily and stay near the named Medic through treatment',()=>{
  const {state,a,b,line}=scene()
  state.observerId=b.id
  const care={kind:'pending',peer:a.id,sender:false,until:12,action:'yes.p0.240'}
  b.support={care}
  assert.match(line().text,/Patch 4 m.*Offers care.*N Agree to wait/)
  const scope={ownerId:b.id,povId:b.id,receivedAt:20}
  assert.equal(medicalTarget(state,b,scope,22),a.id)
  assert.equal(medicalTarget(state,b,scope,330),null)
  care.kind='waiting';care.action='end.p0.240'
  assert.match(line().text,/Stop if safe.*N Cancel/)
  care.kind='treating';delete care.action
  assert.match(line(true).text,/Mantente a 3 m/)
  assert.ok(!line().stamp)
  state.time=care.until
  assert.equal(line(),null)
  assert.equal(medicalTarget(state,b,scope,22),null)
})

test('only the exact offer on the current HUD becomes an action',()=>{
  const {state,a,b,invite,view}=scene()
  const node={dataset:{},toggleAttribute(){}}
  showSignature(node,state,a,false,view)
  const stamp=node.dataset.care
  assert.equal(stamp,careStamp(state,a,'KeyN'))
  const press=(extra={})=>carePress(state,a,view.binds,{isTrusted:true,code:'KeyN',...extra},stamp)
  assert.equal(press(),invite.action)
  for(const data of [{repeat:true},{isTrusted:false},{code:'KeyU'},{altKey:true},{ctrlKey:true},{isComposing:true}])assert.equal(press(data),undefined)
  for(const [object,key,value] of [[a,'deaths',1],[state,'paused',true],[a,'flashUntil',6],[state,'matchId','two'],[state,'observerId',b.id],[b,'team',1],[b,'hp',0],[b,'connected',false],[invite,'peer','p2'],[invite,'action','yes.p0.240']]){
    const old=object[key];object[key]=value
    assert.equal(press(),undefined,key)
    object[key]=old
  }
  view.live=false
  showSignature(node,state,a,false,view)
  assert.equal(node.dataset.care,undefined)
  assert.doesNotMatch(node.textContent,/Ask to wait|←/)
})
