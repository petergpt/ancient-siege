import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot,snapshotFrame,stepGame} from '../game/core.js'
import {createWireEncoder,encodeState,applyStateDelta} from '../game/wire.js'
import {heightAt} from '../game/map.js'
import {createOwnerHurtVignette} from '../client/owner-hurt-vignette.js'
import {createOwnerCombatFeedback} from '../client/owner-combat-feedback.js'

function place(p,x,z) {
  Object.assign(p,{x,y:heightAt(x,z),z,yaw:0,pitch:0,hp:100,grounded:true,protectionUntil:-1})
}
function cloud(g,a,b) {
  g.effects.push({kind:'smoke',type:'smoke',id:'cloud',x:(a.x+b.x)/2,
    y:(a.y+b.y)/2+1.4,z:(a.z+b.z)/2,radius:3,burst:true,ends:g.time+3})
}

function encounter(kind='clear'){
  const g=createGame({seed:714,mode:'practice'})
  g.phase='live';g.time=10
  for(const p of g.players)p.bot=false
  const [owner,,,,,foe]=g.players
  place(owner,0,0);place(foe,0,6)
  if(kind==='left')place(foe,-6,0)
  if(kind==='wood'){place(foe,-12.1,6.1);place(owner,-12.1,2.1)}
  if(kind==='far'){place(owner,-80,-76);place(foe,-41,-76)}
  if(kind==='blind')owner.flashUntil=20
  if(kind==='smoke')cloud(g,owner,foe)
  if(kind==='fatal')owner.hp=5
  const state=()=>snapshot(g,owner.id)
  const before=state()
  const yaw=Math.atan2(owner.x-foe.x,foe.z-owner.z)+(kind==='miss'?.12:0)
  const pitch=Math.atan2(owner.y+1.18-foe.y-1.62,Math.hypot(owner.x-foe.x,owner.z-foe.z))
  assert.ok(setInput(g,foe.id,{seq:1,fire:true,yaw,pitch}))
  stepGame(g)
  assert.ok(g.events.some(e=>e.type==='shot'&&e.actor===foe.id))
  return {g,owner,foe,before,state,read:()=>state().players.find(p=>p.id===owner.id).hurtSector}
}

test('a clear shot from behind carries only a frozen, owner-only sector through the wire',()=>{
  const {g,owner,foe,before,state,read}=encounter()
  assert.ok(owner.hp>0&&owner.hp<100)
  assert.equal(read(),8)
  const frame=snapshotFrame(g),wire=createWireEncoder()
  const initial=encodeState(wire,before).state
  const after=applyStateDelta(initial,encodeState(wire,state()).delta)
  const own=after.players.find(p=>p.id===owner.id)
  assert.equal(own.hurtSector,8)
  assert.deepEqual(after.marks,[])
  assert.deepEqual(Object.keys(own).filter(k=>/hurt|attacker|source/i.test(k)),['hurtSector'])
  g.players[1].hp=0;g.players[1].spectating=owner.id
  for(const seat of g.players.slice(1)){
    const view=snapshot(g,seat.id,frame)
    assert.ok(view.players.every(p=>!('hurtSector' in p)))
  }
  // The camera and rival can move. No aim point, live tracking or history.
  owner.yaw=Math.PI;place(foe,4,0)
  assert.equal(read(),8)
  g.time+=.46
  assert.equal(read(),undefined)
  const expired=applyStateDelta(after,encodeState(wire,state()).delta)
  assert.ok(!('hurtSector' in expired.players.find(p=>p.id===owner.id)))
})

test('the effective targeting eye and bullet path must both be clear, even on a confirmed loss',()=>{
  for(const kind of ['wood','smoke','blind','far','miss','fatal']){
    const {g,owner,read}=encounter(kind)
    if(kind==='miss')assert.equal(owner.hp,100)
    else assert.ok(owner.hp<100,'expected a real hit through '+kind)
    if(kind==='wood')assert.ok(g.events.some(e=>e.type==='impact'&&e.material==='wood'))
    if(kind==='fatal')assert.equal(owner.hp,0)
    assert.equal(read(),undefined,kind)
    g.effects.length=0;owner.flashUntil=0
    assert.equal(read(),undefined,'a previously obscured impact cannot appear later')
  }
})

test('late cover, a new damage source, a handoff and a changed life withdraw the sector',()=>{
  for(const change of ['smoke','flash','source','life','handoff','death','bot']){
    const {g,owner,foe,read}=encounter('left')
    assert.equal(read(),12)
    if(change==='smoke')cloud(g,owner,foe)
    if(change==='flash')owner.flashUntil=g.time+1
    if(change==='source')g.damage(owner,1,{kind:'structure',team:1,id:'tower'})
    if(change==='life')foe.deaths++
    if(change==='handoff')delete owner._hurtFirst
    if(change==='death')owner.hp=0
    if(change==='bot')owner.bot=true
    assert.equal(read(),undefined,change)
  }
})

function display(t){
  t.mock.timers.enable({apis:['setTimeout']})
  const children=[]
  const node={style:{},append:n=>children.push(n),ownerDocument:{
    createElement:()=>({style:{},setAttribute(){}})
  }}
  const tint=createOwnerHurtVignette(node)
  const {owner,state,before}=encounter()
  const fx=createOwnerCombatFeedback()
  const after=state(),mine=s=>s.players.find(p=>p.id===owner.id)
  fx.receive(before,mine(before),1,0)
  fx.receive(after,mine(after),1,16)
  const row=mine(after)
  const camera={ownerId:row.id,deaths:row.deaths,overhead:false,yaw:0}
  const paint=(cue=null,strength=.8,eye='self',anchor)=>tint.present(eye,cue,strength,row,camera,anchor)
  return {tint,style:node.style,children,camera,row,paint,cue:fx.present(20)}
}

test('the short arc rotates around the first-person crosshair, then follows a panned overhead owner',t=>{
  const {children,paint,camera,cue,style}=display(t)
  paint();assert.equal(children.length,0)
  paint(cue);assert.equal(children.length,1)
  const [arc]=children
  assert.equal(arc.hidden,false)
  assert.equal(style.transition,'none','direct hurt is legible on the first available frame')
  assert.equal(style.opacity,'0.8')
  assert.deepEqual(arc.style,{left:'50%',top:'50%',transform:'rotate('+Math.PI+'rad)'})
  camera.yaw=Math.PI/2;paint()
  assert.equal(arc.style.transform,'rotate('+Math.PI/2+'rad)')
  camera.overhead=true
  paint(null,.8,'self',angle=>{
    assert.equal(angle,Math.PI)
    return {left:43.75,top:57,angle:3.1}
  })
  assert.deepEqual(arc.style,{left:'43.75%',top:'57%',transform:'rotate(3.1rad)'})
  t.mock.timers.tick(210)
  assert.equal(style.transition,'','keep the usual soft fade')
  assert.equal(style.opacity,'0')
  paint()
  assert.ok(arc.hidden,'no fallback to screen centre when the owner is offscreen')
  camera.overhead=false;paint()
  assert.ok(arc.hidden,'a retained row cannot restart the cue')
})

test('no directional decoration on missing permission, a cut, stale damage, zero strength or a fatal view',t=>{
  const {children,paint,camera,cue,row,tint}=display(t)
  paint(cue,0)
  paint({kind:'death',at:cue.at},.8,'fall')
  assert.equal(children.length,0)
  for(const sector of [undefined,null,-1,16,NaN,2.5]){
    row.hurtSector=sector
    paint(cue)
    assert.equal(children.length,0)
  }
  row.hurtSector=8
  paint({...cue,at:cue.at-.1})
  assert.equal(children.length,0)
  for(const change of [()=>paint(null,0),()=>paint(null,.8,'ally'),()=>tint.clear(),
      ()=>{row.hurtSector=undefined;paint()},()=>{camera.deaths++;paint()}]){
    paint(cue)
    assert.equal(children[0].hidden,false)
    change()
    assert.equal(children[0].hidden,true)
    row.hurtSector=8
    paint()
    assert.equal(children[0].hidden,true)
  }
})
