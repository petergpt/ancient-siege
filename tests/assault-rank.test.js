import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot} from '../game/core.js'
import {earnMatchXp} from '../game/match-xp.js'
import {seatPlayer} from '../server/protocol.js'
import {rankReadout,showAssaultRank} from '../client/assault-rank.js'
import {delayedObserverView} from './observer-harness.js'

const state={time:10,phase:'live',variant:'ancient-assault',observerId:'p1'}
const rank={xp:130,base:125,target:225,bonus:10,level:3,promotedAt:9.8,last:{at:10,reason:'laneAssist',amount:5}}
const owner={id:'p1',role:'scout',hp:100,matchXp:rank}
const read=(time,es=false,xp=rank)=>rankReadout({...state,time},{...owner,matchXp:xp},es,'P')

test('gain sources describe the amount from the snapshot in both languages',()=>{
  for(const [reason,en,es] of [
    ['wave','Wave clash','Choque de oleadas'],['rally','Battle cry','Grito de guerra'],
    ['finish','Last hit','Remate'],['hero','Hero defeated','Baja de héroe'],
    ['assist','Hero assist','Asistencia'],['laneAssist','Lane assist','Apoyo de carril'],
    ['camp','Camp cleared','Campamento'],['escort','Tower escort','Escolta'],
    ['watcher','Watcher','Vigía'],['heal','Healing','Curación'],
  ]){
    const xp={...rank,last:{at:10,reason,amount:reason==='heal'?30:5}}
    assert.equal(read(10,false,xp).gain,'+'+xp.last.amount+' XP · '+en)
    assert.equal(read(10,true,xp).gain,'+'+xp.last.amount+' XP · '+es)
  }
  assert.equal(read(10,false,{...rank,last:{at:10,reason:'future',amount:7}}).gain,'+7 XP')
})

test('a partial wave gain can complete level three and mixed receipts report the full gain even below the usual wave payout',()=>{
  const xp={...rank,xp:125,last:{at:10,reason:'wave',amount:5}}
  assert.equal(read(10,false,xp).gain,'+5 XP · Wave clash')
  assert.equal(read(10,false,xp).detail,'Ability cooldown −10%')
  const mixed={...xp,last:{...xp.last,amount:10,mixed:true}}
  assert.equal(read(10,false,mixed).gain,'+10 XP · Wave + more')
  assert.equal(read(10,true,mixed).gain,'+10 XP · Oleada y más')
  const cry={...mixed,last:{...mixed.last,reason:'rally'}}
  assert.equal(read(10,false,cry).gain,'+10 XP · Cry + more')
  assert.equal(read(10,true,cry).gain,'+10 XP · Grito y más')
  const ordinary={...mixed,last:{...mixed.last,reason:'finish',amount:25}}
  assert.equal(read(10,false,ordinary).gain,'+25 XP · Multiple gains')
  assert.equal(read(10,true,ordinary).gain,'+25 XP · Varias acciones')
  assert.equal(read(12.61,true,mixed).gain,'')
  assert.equal(read(12.61,true,mixed).promoted,true)
})

test('gain and promotion use independent match times, including pauses and backward seeks',()=>{
  const current=read(10)
  assert.equal(current.detail,'Ability cooldown −10%')
  assert.equal(current.gain,'+5 XP · Lane assist')
  assert.equal(current.progress,'130/225 XP')
  assert.equal(current.fill,.05)
  assert.deepEqual(rankReadout({...state,paused:true},owner,false,'P'),current)
  assert.equal(read(12.61).gain,'')
  assert.equal(read(12.61).detail,current.detail)
  assert.equal(read(15.8).promoted,false)
  assert.equal(read(15.8).detail,'P · Talents')
  assert.equal(read(15.8).progress,current.progress)
  assert.equal(read(9.9).gain,'')
  assert.equal(read(9.9).promoted,true)
  assert.equal(read(9.7).promoted,false)
  assert.deepEqual(read(10),current)
  const late=read(16,false,{...rank,last:{at:16,reason:'heal',amount:15}})
  assert.equal(late.promoted,false)
  assert.equal(late.gain,'+15 XP · Healing')
})

test('the compact shortcut follows the binding and yields to distinct promotion rewards',()=>{
  const levelTwo={...rank,level:2,base:50,target:125,xp:55}
  assert.equal(read(10,true,levelTwo).choice,'P · Talentos')
  assert.equal(read(10,true,levelTwo).detail,'P · Talentos disponibles')
  assert.equal(read(10,false,{...levelTwo,talent:'I'}).choice,'')
  assert.equal(read(10).choice,'')
  assert.equal(read(16).choice,'P · Talents')
  assert.equal(read(10,true,{...rank,level:5}).choice,'')
})

test('each level four upgrade names the actual role benefit before returning to any pending choice',()=>{
  const xp={...rank,level:4,xp:230,base:225,target:350,bonus:15}
  for(const [role,en,es] of [
    ['scout',/map marks/,/marcas/],['warden',/Wave healing/,/oleada/],
    ['quartermaster',/ammo/,/Munición/],['medic',/Group healing/,/grupo/],
    ['trickster',/smoke/,/Humo/],
  ]){
    const p={...owner,role,matchXp:xp}
    assert.match(rankReadout(state,p).detail,en)
    assert.match(rankReadout(state,p,true).detail,es)
    assert.equal(rankReadout({...state,time:16},p,true,'K').detail,'K · Talentos')
  }
  assert.equal(read(16,false,{...xp,talent:'I'}).detail,'')
})

test('the cap preserves the actual final award and routes the player through Talents',()=>{
  const xp={level:5,xp:350,target:null,base:350,bonus:20,talent:'II',promotedAt:10,last:{at:10,reason:'heal',amount:5}}
  const r=read(10,true,xp)
  assert.equal(r.progress,'350 XP · MÁX')
  assert.equal(r.gain,'+5 XP · Curación')
  assert.equal(r.fill,1)
  assert.equal(r.detail,'P · Talentos · Baliza')
  assert.equal(read(17,false,xp).detail,'P · Talents · Beacon')
  assert.equal(read(17,false,{...xp,reinforcement:{armed:true}}).detail,'')
  const old={...xp,promotedAt:undefined}
  assert(read(10,false,old).promoted)
  assert(!read(17,false,old).promoted)
})

test('owner-only snapshots retain a rapid promotion across reconnect and clear it for a new controller',()=>{
  const g=createGame({mode:'private',variant:'ancient-assault',seed:81})
  const p=g.players[0],slot={playerId:p.id,ack:0}
  seatPlayer(g,slot,true)
  Object.assign(g,{time:10,tick:640,phase:'live'})
  const view=()=>{const s=snapshot(g,p.id);return rankReadout({...s,variant:g.options.variant},s.players[0])}
  earnMatchXp(g,p,'camp');earnMatchXp(g,p,'hero')
  g.time+=.2
  earnMatchXp(g,p,'laneAssist')
  const before=view()
  assert.equal(before.gain,'+5 XP · Lane assist')
  assert.equal(before.detail,'B · Talents unlocked')
  assert.equal(before.available,true)
  assert.equal(before.bonus,'Ability cooldown −5%')
  assert.equal(before.progress,'55/125 XP')
  assert(!JSON.stringify(delayedObserverView(g)).includes('promotedAt'))
  assert.equal(snapshot(g,g.players[1].id).players[0].matchXp,undefined)
  seatPlayer(g,slot,false)
  seatPlayer(g,{...slot,rejoining:true},true)
  assert.deepEqual(view(),before)
  seatPlayer(g,{...slot,vacated:true},false)
  seatPlayer(g,slot,true)
  assert.equal(view().progress,before.progress)
  assert.equal(view().gain,'')
  assert.equal(view().promoted,false)
})

test('the owner meter stays off dead, allied, post-match and non-Assault views',()=>{
  for(const [s,p] of [
    [state,{...owner,hp:0}],[{...state,observerId:'p2'},owner],
    [{...state,phase:'ended'},owner],[{...state,result:{}},owner],
    [{...state,variant:'loadout'},owner],[state,{...owner,matchXp:null}],
  ])assert.equal(rankReadout(s,p),null)
})

test('rapid receipts update the gain region without repeating an unchanged promotion',()=>{
  const node=()=>({hidden:true,dataset:{},writes:0,attrs:{},value:'',
    set textContent(v){this.value=v;this.writes++},get textContent(){return this.value},
    getAttribute(k){return this.attrs[k]},setAttribute(k,v){this.attrs[k]=v},toggleAttribute(k,v){this.attrs[k]=v}})
  const award=node(),unlock=node(),meter=node(),notes={...node(),children:[award,unlock]}
  const root={...node(),children:[node(),meter,node()],parentElement:{querySelector:()=>notes},style:{setProperty(){}}}
  showAssaultRank(root,state,owner,true,'P')
  assert.equal(meter.attrs['aria-valuenow'],'5')
  assert.equal(meter.attrs['aria-valuetext'],'130/225 XP · Recarga de habilidad −10%')
  assert.equal(unlock.attrs['aria-label'],'Nivel 3 · Recarga de habilidad −10%')
  showAssaultRank(root,state,owner,true,'P')
  assert.equal(award.writes,1)
  const again={...owner,matchXp:{...rank,xp:135,last:{...rank.last,at:10.1}}}
  showAssaultRank(root,{...state,time:10.1},again,true,'P')
  assert.equal(award.writes,2)
  assert.equal(unlock.writes,1)
  showAssaultRank(root,{...state,observerId:'p2'},again,true,'P')
  assert(root.hidden&&notes.hidden)
  showAssaultRank(root,{...state,time:20},again,true,'P')
  assert(!root.hidden&&!notes.hidden)
  assert.equal(award.textContent,'')
  assert.equal(unlock.textContent,'P · Talentos')
})

test('a promotion shows the actual XP and fitted credits before returning to its own level and then resting',()=>{
  const data={...rank,levelCredits:18}
  const r=read(10,false,data)
  assert.equal(r.receipt,'+5 XP · +18 CR')
  assert.equal(r.gain,'+5 XP · Lane assist')
  assert.equal(r.detail,'Ability cooldown −10%')
  assert.equal(read(12.61,false,data).receipt,'Level 3 · +18 CR')
  assert.equal(read(12.61,true,data).receipt,'Nivel 3 · +18 CR')
  assert.equal(read(15.81,true,data).receipt,'')
  assert.equal(read(15.81,true,data).credits,'')
  const noCredit=read(10,false,{...data,levelCredits:undefined})
  assert.equal(noCredit.receipt,'+5 XP · Lane assist')
  assert.doesNotMatch(noCredit.receipt,/CR/)
})
