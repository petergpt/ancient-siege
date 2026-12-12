import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot,snapshotFrame} from '../game/core.js'
import {tickCombat,ROLE_TOOLS,WEAPONS} from '../game/combat.js'
import {castProfile,earnMatchXp,matchXpView,selectTalent} from '../game/match-xp.js'
import {satchelInteraction} from '../game/equipment-interaction.js'
import {seatPlayer,readInput} from '../server/protocol.js'
import {delayedObserverView} from './observer-harness.js'
import {talentChoices} from '../client/hero-talents.js'
import {rankReadout} from '../client/assault-rank.js'

function scene(role='scout',xp=50){
  const g=createGame({mode:'private',variant:'ancient-assault',seed:70})
  const p=g.players.find(q=>q.role===role)
  seatPlayer(g,{playerId:p.id,ack:0},true)
  Object.assign(g,{time:10,tick:640,phase:'live'})
  for(let i=0;i<xp/25;i++)earnMatchXp(g,p,'assist')
  const send=(seq,input)=>setInput(g,p.id,readInput({seq,yaw:p.yaw,...input},g.options.variant))
  const tick=(seconds=1/64)=>{g.time+=seconds;g.tick++;tickCombat(g,1/64,false)}
  const use=talent=>{
    if(p.role==='medic')Object.assign(p,{hp:45,_nextRegen:Infinity})
    assert(send(1,{tool:true,...(talent?{talent}:{})}))
    tick()
    return g.effects.find(e=>e.owner===p.id)
  }
  return {g,p,tick,send,use}
}

test('talents require a living, connected level-two owner in a live Assault',()=>{
  const {g,p,send}=scene('scout',25)
  assert(send(1,{talent:'I'}))
  assert.equal(matchXpView(p,g).talent,undefined)
  earnMatchXp(g,p,'assist')
  for(const talent of [null,{},[],1,'i','III','constructor']){
    assert.equal(readInput({seq:2,talent},g.options.variant),null)
    assert.equal(setInput(g,p.id,{seq:2,talent}),false)
  }
  assert.deepEqual(readInput({seq:2,talent:'I'},'loadout'),readInput({seq:2},'loadout'))
  for(const [obj,key,value] of [[p,'hp',0],[p,'connected',false],[p,'bot',true],[g,'paused',true],
    [g,'phase','assembly'],[g,'result',{}],[g.options,'mode','range'],[g.options,'variant','loadout']]){
    const prior=obj[key];obj[key]=value
    assert.equal(selectTalent(g,p,'I'),false)
    obj[key]=prior
  }
  const before=p.credits
  assert(send(2,{talent:'II'}))
  assert.equal(send(2,{talent:'I'}),false)
  assert.equal(matchXpView(p,g).talent,'II')
  assert(send(3,{talent:'base'}))
  assert.equal(castProfile(g,p),null)
  assert.equal(p.credits,before)
  assert.equal(matchXpView(p,g).xp,50)
})

test('only the owner sees the preference, and it survives death and reconnect but not seat replacement',()=>{
  const {g,p,use}=scene()
  use('I')
  const frame=snapshotFrame(g)
  const view=who=>snapshot(g,who.id,frame)
  assert.equal(view(p).players.find(q=>q.id===p.id).matchXp.talent,'I')
  for(const other of [g.players[1],g.players[5]]){
    assert.equal(view(other).players.find(q=>q.id===p.id)?.matchXp,undefined)
    assert.doesNotMatch(JSON.stringify(view(other)),/"_profile"|"talent"/)
  }
  assert.doesNotMatch(JSON.stringify(delayedObserverView(g,frame)),/"_profile"|"talent"/)
  const slot={playerId:p.id,ack:1}
  seatPlayer(g,slot,false);seatPlayer(g,slot,true)
  assert.equal(matchXpView(p,g).talent,'I')
  g.damage(p,200,g.players[5],'pistol')
  assert.equal(matchXpView(p,g).talent,'I')
  seatPlayer(g,{...slot,vacated:true},false);seatPlayer(g,slot,true)
  assert.equal(matchXpView(p,g).talent,undefined)
})

test('each bot pair uses opposite specializations at level two without advancing the game RNG',()=>{
  const {g}=scene()
  const same=scene().g
  const bots=g.players.filter(p=>p.bot)
  for(const bot of bots){
    earnMatchXp(g,bot,'assist')
    assert.equal(castProfile(g,bot),null)
    earnMatchXp(g,bot,'assist')
    assert.ok(castProfile(g,bot))
    assert.equal(bot._matchXp.talent,undefined)
  }
  assert.notEqual(matchXpView(g.players[1],g).talent,matchXpView(g.players[6],g).talent)
  assert.equal(g.rng(),same.rng())
  const bot=g.players[2]
  bot.input={seq:1,tool:true,yaw:bot.yaw}
  tickCombat(g,1/64,false)
  assert.equal(g.effects.find(e=>e.owner===bot.id).ends,g.time+castProfile(g,bot).duration)
})

test('Scout trades detection angle for reach without changing the active eye',()=>{
  for(const [choice,reach,cosine] of [['I',12,0],['II',24,.8]]){
    const {g,p,use,send,tick}=scene()
    const e=use(choice)
    assert.equal(e.kind,'eye')
    assert.deepEqual(e._profile,{reach,cosine})
    const ready=p.toolReadyAt
    send(2,{talent:'base'})
    assert.deepEqual(e._profile,{reach,cosine})
    assert.equal(p.toolReadyAt,ready)
    assert.equal(castProfile(g,p),null)
    // One target 70° off axis. The wide eye must still see this flank
    // after the owning Scout returns to the default specialization.
    const target=g.players[5]
    for(const enemy of g.players.slice(6))enemy.hp=0
    Object.assign(e,{x:target.x,y:target.y+1.34,z:target.z+2,yaw:70*Math.PI/180})
    tick(.2)
    assert.equal(g.events.some(e=>e.type==='ping'&&e.label==='Scout eye'),choice==='I')
  }
})

test('Warden changes time on watch and the next cooldown, retaining level discounts',()=>{
  for(const [choice,duration,cooldown] of [[null,25,50],['I',15,36],['II',40,64]]){
    const {p,use,send}=scene('warden')
    const e=use(choice)
    assert.equal(e.kind,'chime')
    assert.equal(e.ends-e.starts,duration)
    const ready=p.toolReadyAt
    assert.equal(ready,e.starts+cooldown*95/100)
    send(2,{talent:'base'})
    assert.equal(p.toolReadyAt,ready)
  }
})

test('Quartermaster trades satchel lifetime against actual teammate refill time',()=>{
  for(const [choice,duration,hold] of [[null,12,.75],['I',7,.35],['II',22,1.25]]){
    const {g,use,send}=scene('quartermaster')
    const e=use(choice)
    send(2,{talent:'base'})
    assert.equal(e.kind,'satchel')
    assert.equal(e.ends-e.starts,duration)
    const friend=g.players[0]
    friend.primary={id:'smg',reserve:0}
    assert.equal(satchelInteraction(e,friend,WEAPONS).hold??.75,hold)
    e._visits[friend.id]=g.time
    assert.equal(satchelInteraction(e,friend,WEAPONS).end,g.time+hold)
  }
})

test('Medic snapshots healing and duration on cast, including a switch during treatment',()=>{
  for(const [choice,duration,heal] of [[null,2,30],['I',1,20],['II',3,40]]){
    const {g,p,use,send,tick}=scene('medic')
    use(choice)
    assert.equal(p.toolChannel.until,g.time+duration)
    send(2,{talent:'base'})
    tick(duration)
    assert.equal(g.events.find(e=>e.type==='dressing').amount,heal)
    assert.equal(p.toolChannel,null)
  }
})

test('Trickster trades initial delay against the duration of the false trail',()=>{
  for(const [choice,delay,trail] of [[null,1,3],['I',.25,2],['II',2,5]]){
    const {g,use,tick}=scene('trickster')
    const e=use(choice)
    assert.equal(e.ends-e.starts,delay+trail)
    tick(delay-1/64)
    assert.equal(g.events.filter(e=>e.type==='step').length,0)
    tick()
    assert.equal(g.events.filter(e=>e.type==='step').length,1)
  }
})

test('all five bilingual cards compare against standard, show current cooldown and respect rebound keys',()=>{
  for(const role of Object.keys(ROLE_TOOLS))for(const es of [false,true]){
    const {choices}=talentChoices(role,10,es)
    assert.equal(choices.length,3)
    assert.equal(new Set(choices.map(c=>c.name)).size,3)
    assert.ok(choices.every(c=>c.values.every(v=>v&&!v.includes('NaN'))))
    if(role==='warden')assert.equal(choices[0].values[1],'45 s')
  }
  const {g,p}=scene()
  const read=()=>rankReadout({...g,variant:g.options.variant,observerId:p.id},{...p,matchXp:matchXpView(p,g)},true,'K')
  assert.equal(read().detail,'K · Talentos disponibles')
  assert.equal(read().progress,'50/125 XP')
  g.time+=6
  assert.equal(read().detail,'K · Talentos')
  selectTalent(g,p,'II')
  assert.match(read().label,/II/)
  selectTalent(g,p,'base')
  assert.equal(read().available,false)
})

test('the final five XP open the choice without changing a current cooldown or skipping later gates',()=>{
  const {g,p,use}=scene('warden',25)
  const chime=use()
  const ready=p.toolReadyAt
  earnMatchXp(g,p,'hero')
  assert.equal(p._matchXp.xp,45)
  assert.equal(selectTalent(g,p,'I'),false)
  earnMatchXp(g,p,'laneAssist')
  assert.equal(selectTalent(g,p,'I'),true)
  assert.equal(castProfile(g,p).cooldown,36)
  assert.equal(selectTalent(g,p,'beacon'),false)
  assert.equal(chime.ends-chime.starts,25)
  for(let i=0;i<3;i++)earnMatchXp(g,p,'assist')
  assert.equal(matchXpView(p,g).level,3)
  assert.equal(matchXpView(p,g).bonus,10)
  assert.equal(matchXpView(p,g).talent,'I')
  assert.equal(p.toolReadyAt,ready)
})
