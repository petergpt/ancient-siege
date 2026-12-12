import test from 'node:test'
import assert from 'node:assert/strict'
import {guardBoard,firstWaveHint,battleCryReadout,cryMark,showBattleCry} from '../client/battle-cry-hud.js'

const state={variant:'ancient-assault',phase:'live',observerId:1,time:30}
const hero={id:1,hp:100,cryReadyAt:0,cryCount:3}
const controls={cry:'C',crouch:'Ctrl',guard:'MMB',down:false,toggle:false}
const read=(owner={},keys={},es=false,view={})=>battleCryReadout({...state,...view},{...hero,...owner},es,{...controls,...keys})

test('only the living Assault owner has a cry strip, including on older recordings',()=>{
  for(const patch of [{variant:'loadout'},{phase:'ended'},{result:{winner:1}},{observerId:2}]){
    assert.equal(read({},{},false,patch),null)
  }
  assert.equal(read({hp:0}),null)
  assert.equal(read({cryReadyAt:undefined}),null)
  assert.equal(read().mode,'ready')
  assert.notEqual(cryMark('rush'),cryMark('guard'))
})

test('both choices follow stance, held and toggle remaps, direct Guard and missing keys',()=>{
  const first=read()
  assert.equal(first.rushKey,'C')
  assert.equal(first.guardKey,'Ctrl+C')
  assert.equal(first.current,'rush')
  assert.match(first.hint,/Direct Guard, MMB/)
  const low=read({},{down:true})
  assert.equal(low.rushKey,'Stand')
  assert.equal(low.guardKey,'C')
  assert.equal(low.current,'guard')
  const remap={cry:'P',crouch:'N',toggle:true,guard:''}
  assert.equal(read({},remap,true).guardKey,'N→P')
  assert.equal(read({},{...remap,down:true},true).rushKey,'N→P')
  assert.equal(read({},{crouch:''}).guardKey,'MMB')
  assert.equal(read({},{cry:''}).current,'guard')
  assert.equal(read({},{cry:'',guard:''}).current,'')
  const long=read({},{cry:'BracketRight',crouch:'R Shift'})
  assert.equal(long.guardKey,'R⇧+]')
  assert.match(long.hint,/R Shift\+BracketRight/)
  assert.equal(read({},{...remap,crouch:'ArrowRight'}).guardKey,'→ › P')
})

test('the ready count is additional troops and an absent preview never invents a solo cast',()=>{
  assert.equal(read().count,3)
  assert.match(read().hint,/You and 3 troops/)
  assert.match(read({cryCount:1},{},true).hint,/Tú y 1 súbdito/)
  assert.match(read({cryCount:0}).hint,/Just you/)
  assert.doesNotMatch(read({cryCount:undefined},{},false,{paused:true}).hint,/Just you/)
})

test('Rush counts followers, Guard counts all protected, and one cooldown replaces both choices',()=>{
  const after=(kind,count,es=false)=>read({cryReadyAt:47.02,lastCry:{kind,at:29.02,count,blocked:0}},{},es)
  assert.equal(after('rush',0).outcome,'Just you')
  assert.equal(after('rush',1,true).outcome,'Se une 1')
  assert.equal(after('rush',3).outcome,'3 joined')
  assert.equal(after('guard',0,true).outcome,'1 protegido')
  assert.equal(after('guard',3).outcome,'4 protected')
  assert.equal(after('guard',3).time,'18 s')
  const cooling={cryReadyAt:39,lastCry:{kind:'rush',at:21,count:3}}
  assert.equal(read(cooling).mode,'wait')
  assert.equal(read(cooling).time,'9 s')
  assert.equal(read(cooling).announcement,'')
  assert.equal(read(cooling,{},false,{time:39}).mode,'ready')
})

test('late blocks survive the original receipt and expire on match time through pauses and seeks',()=>{
  const p={cryReadyAt:44,lastCry:{kind:'guard',at:26,count:3,blocked:2,blockedAt:28.9}}
  const now=read(p)
  assert.equal(now.outcome,'2 blocked')
  assert.equal(now.label,'Guard ×4')
  assert.match(now.announcement,/4 protected/)
  assert.equal(read(p,{},true).outcome,'2 bloqueos')
  assert.deepEqual(read(p,{},false,{paused:true}),now)
  assert.equal(read(p,{},false,{time:32}).mode,'wait')
  assert.equal(read(p,{},false,{time:27}).outcome,'4 protected')
  assert.deepEqual(read(p),now)
})

test('the live region changes once per result, stays quiet on countdown ticks and clears on spectator handoff',()=>{
  const node=(...children)=>({children,firstElementChild:children[0],lastElementChild:children.at(-1),
    dataset:{},hidden:true,value:'',writes:0,toggleAttribute(){},
    get textContent(){return this.value},set textContent(text){this.writes++;this.value=text}})
  const choice=()=>node(node(),node())
  const status=node(),el=node(node(choice(),choice(),choice(),choice(),node(),choice()),node(),status)
  const show=(s,p)=>showBattleCry(el,s,p,false,controls)
  show(state,hero)
  show(state,{...hero,cryCount:2})
  assert.equal(status.writes,1)
  const p={...hero,cryReadyAt:47,lastCry:{kind:'guard',at:29,count:1,blocked:1,blockedAt:29.8}}
  show(state,p)
  show({...state,time:31},p)
  assert.equal(status.writes,2)
  assert.match(status.textContent,/1 blocked/)
  show({...state,observerId:2},p)
  assert(el.hidden)
  assert.equal(status.textContent,'')
  show(state,p)
  assert(!el.hidden)
  assert.match(status.textContent,/1 blocked/)
})

test('first walk explains the choice even on the way to a wave before any call or scored last hit',()=>{
  const hint=(p={},s={},es=false)=>firstWaveHint({...state,time:4,...s},{...hero,openingPush:{count:0},...p},es)
  assert.match(hint(),/Rush.*Guard.*per unit/)
  assert.match(hint({},{time:13.9},true),/Carga.*Guardia.*unidad/)
  assert.match(hint({cryCount:0}),/Near your wave/)
  for(const p of [{cryCount:undefined},{hp:0},{lastCry:{kind:'rush'}},{openingPush:{count:1}}])assert.equal(hint(p),'')
  for(const s of [{time:3.9},{time:14},{observerId:2},{phase:'assembly'},{variant:'regular'}])assert.equal(hint({},s),'')
})

const earned={cryReadyAt:47,lastCry:{kind:'guard',at:29,count:3,blocked:1,blockedAt:30,followUntil:36}}
test('a troop block offers Rush with its own countdown, live formation and remapped action',()=>{
  const open=read(earned,{cry:'P'})
  assert.equal(open.mode,'follow')
  assert.equal(open.time,'6 s')
  assert.equal(open.rushKey,'P')
  assert.equal(open.outcome,'1 blocked · +3')
  assert.match(open.hint,/troop blocked.*Bonus Rush.*P.*ends Guard.*You and 3 troops.*17 s/)
  const protectedOwner=read({...earned,guardUntil:32},{cry:'P'})
  assert.equal(protectedOwner.outcome,'Lose shield · +3')
  assert.equal(protectedOwner.announcement,open.announcement)
  assert.match(read({...earned,guardUntil:32},{},true).outcome,/Pierdes escudo/)
  const late=read({...earned,cryCount:0},{cry:'P'},false,{time:35.98})
  assert.equal(late.time,'1 s')
  assert.match(late.outcome,/Solo/)
  assert.equal(late.announcement,open.announcement)
  assert.equal(read(earned,{},false,{time:36}).mode,'wait')
  assert.equal(read(earned,{},false,{time:29.9}).mode,'guard','seeking back before the first block')
  assert.equal(read(earned,{},false,{time:32,paused:true}).time,'4 s')
})

test('Bonus Rush teaches the stance and distinguishes unassigned Rush from direct Guard',()=>{
  const es=read(earned,{cry:'P',down:true,toggle:true,crouch:'N'},true)
  assert.equal(es.rushName,'Carga extra')
  assert.equal(es.rushKey,'N→P')
  assert.match(es.outcome,/Ponte de pie/)
  assert.match(es.hint,/súbdito bloqueó.*N → P.*pierden su escudo.*17 s/)
  const hold=read(earned,{down:true})
  assert.match(hold.outcome,/Stand first/)
  assert.equal(hold.current,'')
  const missing=read(earned,{cry:''})
  assert.equal(missing.rushKey,'—')
  assert.equal(missing.current,'')
  assert.match(missing.outcome,/Bind Rush/)
  assert(!missing.hint.includes('MMB'))
})

test('a spent bonus returns to the original recharge and reports the fresh formation',()=>{
  const used={cryReadyAt:47,lastCry:{kind:'rush',followup:true,at:30,guardAt:29,count:1,blocked:2,blockedAt:30}}
  const row=read(used)
  assert.equal(row.mode,'rush')
  assert.equal(row.label,'Bonus Rush')
  assert.equal(row.time,'17 s')
  assert.equal(row.outcome,'1 joined')
  assert.equal(read(used,{},true).label,'Carga extra')
})

test('a zero is an actual outcome through recharge, distinct from protection and older recordings',()=>{
  const lastGuard={at:29,troops:3,blocks:0,self:false}
  const owner={cryReadyAt:47,lastGuard,lastCry:{kind:'guard',at:29,count:3,blocked:0}}
  assert.equal(read(owner).outcome,'4 protected')
  assert.match(guardBoard(state,{...hero,...owner},false),/0\/4 blocked so far/)
  const final=read(owner,{},false,{time:32})
  assert.equal(final.outcome,'0/4 blocked')
  assert.equal(final.time,'15 s')
  assert.equal(read(owner,{},true,{time:46}).outcome,'Bloqueos 0/4')
  assert.equal(read(owner,{},false,{time:46}).announcement,final.announcement)
  assert.equal(read(owner,{},false,{time:47}).mode,'ready')
  const shown=(p,s={})=>guardBoard({...state,time:55,...s},{...hero,...owner,...p},false)
  assert.match(shown({hp:0}),/Your last Guard · 0:29.*0\/4 blocked.*You 0\/1.*Troops 0\/3.*before/)
  assert.match(shown({lastGuard:{...lastGuard,troops:0}}),/0\/1 blocked.*Just you.*near your wave/)
  for(const lastGuard of [undefined,{at:29},{...owner.lastGuard,blocks:5},{...owner.lastGuard,self:true},{...owner.lastGuard,at:56}]){
    assert.equal(shown({lastGuard}),'')
  }
  for(const s of [{observerId:2},{variant:'regular'}])assert.equal(shown({},s),'')
})

test('the exact shield cost changes with formation, and the final tally waits for the bonus to expire or be spent',()=>{
  const lastGuard={at:29,troops:3,blocks:1,self:false}
  const open={...earned,lastGuard,rushShieldCost:2}
  assert.equal(read(open).outcome,'Lose 2 shields · +3')
  assert.equal(read({...open,rushShieldCost:1},{},true).outcome,'Pierdes 1 escudo · +3')
  assert.equal(read(open).remaining,1)
  assert.equal(read({...open,rushShieldCost:0},{},false,{time:33}).remaining,.5)
  assert.match(read({...open,rushShieldCost:0}).hint,/No shields lost/)
  assert.equal(read(open,{},false,{time:36}).outcome,'1/4 blocked')
  const used={...open,lastCry:{kind:'rush',at:30,count:1,followup:true,guardAt:29},lastGuard:{...lastGuard,joined:1,spent:2}}
  assert.equal(read(used).outcome,'1 joined')
  assert.equal(read(used,{},false,{time:34}).outcome,'1/4 blocked')
  assert.match(guardBoard({...state,time:34},{...hero,...used},true),/Bloqueos 1\/4.*Tú 0\/1 · Súbditos 1\/3.*Seguidores 1.*Escudos cedidos 2/)
  assert.equal(read({...used,lastCry:{kind:'rush',at:49,count:2},cryReadyAt:67},{},false,{time:56}).mode,'wait')
})
