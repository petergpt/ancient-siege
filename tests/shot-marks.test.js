import test from 'node:test'
import assert from 'node:assert/strict'
import {createShotMarks} from '../client/shot-marks.js'

const tower={id:'t1',type:'tower',tier:1,lane:'mid',team:0,hp:700,shieldOpen:false}
const row=(type,tick,id,fields={})=>({type,id,tick,t:tick/64,actor:'p7',...fields})
const hit=(tick,id,fields={})=>row('hit',tick,id,{target:'p2',amount:25,...fields})
const shot=(tick,id,weapon='smg')=>row('shot',tick,id,{weapon})
const block=(tick,id)=>row('shield_hit',tick,id,{target:'t1',amount:0})
const state=(tick,events=[],other={})=>({matchId:'match',phase:'live',time:tick/64,tick,observerId:'p7',
  structures:[tower],teamNames:['Radiant','Dire'],events,...other})
const owner=(fired,other={})=>({id:'p7',hp:100,connected:true,deaths:0,lastFired:fired/64,...other})

function harness(t) {
  t.mock.timers.enable({apis:['setTimeout']})
  const properties=new Map()
  const crosshair={classList:new Set(),dataset:{},style:{
    setProperty:(name,value)=>properties.set(name,value),
    removeProperty:name=>properties.delete(name)
  }}
  crosshair.classList.toggle=(token,on)=>on?crosshair.classList.add(token):crosshair.classList.delete(token)
  const shield={dataset:{},setAttribute(k,v){this[k]=v}}
  const label={}
  const marks=createShotMarks(crosshair,shield,label)
  const paint=(s,p=owner(-1),anchor)=>marks.present(s,p,'es',1000,anchor)
  const visible=()=>[crosshair.classList.has('hit'),!shield.hidden]
  const expect=(cross,badge)=>assert.deepEqual(visible(),[cross,badge])
  paint(state(1))
  return {marks,paint,expect,label,shield,crosshair,properties}
}

test('a tower behind the duel rival cannot cover the crosshair, even on a penetrating hit',t=>{
  const {paint,expect}=harness(t)
  paint(state(20,[block(20,1),shot(20,2)],{duel:{round:1}}),owner(20))
  expect(false,false)
  paint(state(30,[hit(30,3),block(30,4),shot(30,5)],{duel:{round:1}}),owner(30))
  expect(true,false)
})

test('overhead marks use the original screen point of their accepted hit and shield',t=>{
  const {paint,expect,marks,crosshair,properties}=harness(t)
  const s=state(101,[hit(100,1),block(100,2),shot(100,3)])
  const p=owner(100), point={time:100/64,x:-.5,y:.5}
  const anchor=()=>[crosshair.dataset.arenaImpact,properties.get('--arena-impact-x'),properties.get('--arena-impact-y')]
  paint(s,p,{...point,time:99/64})
  expect(true,true)
  assert.deepEqual(anchor(),[undefined,undefined,undefined])
  paint(s,p,point)
  assert.deepEqual(anchor(),['','25%','25%'])
  paint(s,p,{...point,x:.75,y:-.75})
  assert.deepEqual(anchor(),['','25%','25%'])
  t.mock.timers.tick(110)
  expect(false,true)
  assert.deepEqual(anchor(),['','25%','25%'])
  t.mock.timers.tick(800)
  expect(false,false)
  assert.deepEqual(anchor(),[undefined,undefined,undefined])

  const next=state(110,[hit(110,4),shot(110,5)]), fresh={...point,time:110/64}
  paint(next,owner(110),{...fresh,y:NaN})
  assert.deepEqual(anchor(),[undefined,undefined,undefined])
  paint(next,owner(110),fresh)
  assert.deepEqual(anchor(),['','25%','25%'])
  marks.suspend(next)
  assert.deepEqual(anchor(),[undefined,undefined,undefined])
  paint(state(112,[shot(112,7)]),owner(112),{...point,time:112/64})
  expect(false,false)
  assert.deepEqual(anchor(),[undefined,undefined,undefined])
})

test('a later accepted miss immediately clears only this shooter’s older outcomes',t=>{
  const {paint,expect}=harness(t)
  const first=[hit(4425,15904,{amount:14}),shot(4425,15966)]
  paint(state(4427,first),owner(4425)); expect(true,false)
  t.mock.timers.tick(40)
  paint(state(4428,[...first,{...shot(4428,16000),actor:'p1'}]),owner(4425)); expect(true,false)
  paint(state(4430,[...first,shot(4430,16195)]),owner(4430)); expect(false,false)
  paint(state(4431,[hit(4425,16205),...first]),owner(4430)); expect(false,false)
  paint(state(4435,[hit(4435,16300),shot(4435,16310)]),owner(4435)); expect(true,false)
  // Scope may retain the owner's accepted weapon clock without a shot entity.
  paint(state(4440,first),owner(4440)); expect(false,false)
})

test('shot row order and a later-delivered lower ID preserve same-round body plus shield',t=>{
  const {paint,expect,label}=harness(t)
  const body=hit(2867,598),shield=block(2867,631),fire=shot(2867,694,'rifle')
  paint(state(2869,[shield,fire]),owner(2867)); expect(false,true)
  assert.match(label.textContent,/Bloqueado/)
  paint(state(2870,[fire,body,shield]),owner(2867)); expect(true,true)
  t.mock.timers.tick(90)
  paint(state(2871,[body,shield,fire]),owner(2867)); expect(true,true)
  t.mock.timers.tick(20); expect(false,true)
  paint(state(2876,[body,hit(2867,701),shield,fire,shot(2876,716)]),owner(2876)); expect(false,false)
})

test('a newer accepted action clears before older same-packet hits, regardless of row order',t=>{
  const {paint,expect}=harness(t)
  paint(state(100,[hit(97,2),block(97,3),shot(100,9,'pistol'),shot(97,4,'rifle')]),owner(100)); expect(false,false)
  paint(state(110,[hit(110,12),hit(110,13),shot(110,20,'scatter')]),owner(110)); expect(true,false)
  paint(state(150,[row('knife_swing',150,35,{hit:false})]),owner(150)); expect(false,false)
})

test('first retained rows after WELCOME stay silent even if the pre-WELCOME world repaints',t=>{
  const {marks,paint,expect}=harness(t)
  let frame=state(100,[hit(100,12),shot(100,15)])
  paint(frame,owner(100)); expect(true,false)
  for (const sameSeat of [true,false]) {
    marks.start(sameSeat,frame); expect(false,false)
    paint(frame,owner(frame.tick)); expect(false,false)
    const nextSeat=sameSeat?'p7':'p1', tick=frame.tick+12
    const retained=state(tick,[{...hit(tick-1,2*tick),actor:nextSeat}],{observerId:nextSeat})
    paint(retained,owner(tick-1,{id:nextSeat})); expect(false,false)
    frame=state(tick+2,[{...hit(tick+2,2*tick+1),actor:nextSeat}],{observerId:nextSeat})
    paint(frame,owner(frame.tick,{id:nextSeat})); expect(true,false)
  }
})

test('a modal, switched POV or death consumes the hidden attack; a new living attack still works',t=>{
  const {marks,paint,expect}=harness(t)
  const first=state(10,[hit(10,1),shot(10,2)]); paint(first,owner(10)); expect(true,false)
  marks.suspend(first);expect(false,false)
  const menu=state(14,[block(14,4),shot(14,5)]);marks.suspend(menu)
  paint(menu,owner(14));expect(false,false)
  paint(state(16,[hit(16,8)]),owner(16));expect(true,false)
  paint(state(17,[hit(17,9)],{observerId:'p1'}),owner(17,{hp:0,deaths:1}));expect(false,false)
  paint(state(18,[hit(17,9)]),owner(17,{deaths:1}));expect(false,false)
  paint(state(20,[hit(20,11)]),owner(20,{deaths:1}));expect(true,false)
})

test('current shield state and receipt age gate the existing figure and its timer',t=>{
  const {paint,expect}=harness(t)
  paint(state(160,[hit(100,1),block(100,2)]),owner(100));expect(false,false)
  paint(state(167,[block(167,3),hit(167,4,{amount:0})]),owner(167));expect(false,true)
  paint(state(168,[block(167,3)],{structures:[{...tower,shieldOpen:true}]}),owner(167));expect(false,false)
  paint(state(170,[hit(170,7,{target:'t1',amount:11})],{structures:[{...tower,shieldOpen:true}]}),owner(170));expect(true,false)
  paint(state(171,[]),owner(170));expect(false,false)
})

test('a warded lane hit keeps its physical hit confirmation and explains the range in overhead view',t=>{
  const {paint,expect,label,crosshair}=harness(t)
  const contact=hit(100,2,{target:'c:1:mid:1:1',ward:true,amount:9})
  paint(state(100,[contact,shot(100,3)]),owner(100),{time:100/64,x:.4,y:.1})
  expect(true,true)
  assert.match(label.textContent,/12 m/)
  assert.equal(crosshair.dataset.arenaImpact,'')
  t.mock.timers.tick(111)
  expect(false,true)
  paint(state(112,[contact,hit(112,4),shot(112,5)]),owner(112))
  expect(true,false)
})
