import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot,stepGame} from '../game/core.js'
import {abilityCooldown,earnMatchXp,matchXpView} from '../game/match-xp.js'
import {rankReadout} from '../client/assault-rank.js'
import {campBounty} from '../game/combat.js'
import {seatPlayer} from '../server/protocol.js'
import {delayedObserverView} from './observer-harness.js'

function scene(){
  const g=createGame({mode:'private',variant:'ancient-assault',seed:1041})
  const p=g.players[0]
  seatPlayer(g,{playerId:p.id,ack:0},true)
  Object.assign(g,{time:30,tick:1920,phase:'live'})
  return {g,p,personal:()=>snapshot(g,p.id).players[0].matchXp}
}
test('Assault rewards a camp and a hero elimination with a real ability upgrade',()=>{
  const {g,p,personal}=scene()
  assert.equal(personal().level,1)
  campBounty(g,{x:p.x,z:p.z,tier:'small',_contributors:new Map([[p.id,{life:p.deaths,bot:p.bot,at:g.time}]])},p.team)
  assert.equal(personal().xp,30)
  g.damage(g.players[5],200,p,'pistol')
  const r=personal()
  assert.deepEqual([r.level,r.xp,r.bonus,r.target],[2,50,5,125])
  assert.equal(abilityCooldown(g,p,40),38)
  const {promoted,detail,bonus}=rankReadout({...snapshot(g,p.id),variant:g.options.variant},snapshot(g,p.id).players[0])
  assert.ok(promoted)
  assert.match(detail,/Talents unlocked/)
  assert.match(bonus,/5%/)
  assert.equal(snapshot(g,g.players[1].id).players[0].matchXp,undefined)
  assert(!JSON.stringify(delayedObserverView(g)).includes('matchXp'))
  const old=p.sidearm.reserve=0
  assert(setInput(g,p.id,{seq:1,xpChoice:'sidearm',xpGrant:1,tool:true,yaw:p.yaw}))
  assert.equal(p.sidearm.reserve,old)
  stepGame(g)
  assert.equal(p.toolReadyAt-p.toolUsedAt,42.75)
})
test('Assault awards each Watcher once, caps bonuses and keeps progress through death',()=>{
  const {g,p,personal}=scene()
  for(let i=0;i<5;i++)earnMatchXp(g,p,'watcher','west')
  assert.equal(personal().xp,25)
  for(let i=0;i<50;i++)earnMatchXp(g,p,'finish')
  assert.deepEqual([personal().level,personal().target,personal().xp],[5,null,350])
  assert.equal(abilityCooldown(g,p,45),36)
  g.damage(p,200,g.players[5],'pistol')
  assert.equal(p.hp,0)
  assert.equal(personal().xp,350)
  const view=snapshot(g,p.id)
  assert.equal(rankReadout({...view,variant:g.options.variant},view.players[0]),null)
  assert.equal(scene().personal().xp,0)
})
test('bonus is shared by bots under Assault rules, and existing resupply rules stay independent',()=>{
  const {g}=scene(),bot=g.players[3]
  assert.ok(bot.bot)
  earnMatchXp(g,bot,'escort','tower-a')
  earnMatchXp(g,bot,'escort','tower-a')
  earnMatchXp(g,bot,'assist')
  assert.equal(matchXpView(bot,g).xp,60)
  assert.equal(abilityCooldown(g,bot,50),47.5)
  g.options.variant='loadout'
  assert.equal(abilityCooldown(g,bot,50),50)
})

test('active escorts unlock two wallet payouts, a signature and a separate beacon goal',()=>{
  const {g,p,personal}=scene()
  const begin=p.credits=900
  const grants=()=>g.events.filter(e=>e.type==='credits'&&e.reason==='Level bonus')
  for(let i=1;i<=9;i++){
    g.time+=30
    earnMatchXp(g,p,'wave','wave:'+i)
    assert.equal(personal().xp,i*25)
    assert.equal(p.credits,begin+(i>=5?250:0)+(i>=9?400:0))
    if(i===5)assert.equal(personal().levelCredits,250)
    if(i===9)assert.equal(personal().levelCredits,400)
  }
  const receipt=personal()
  earnMatchXp(g,p,'wave','wave:10')
  earnMatchXp(g,p,'rally','rally')
  assert.deepEqual(personal(),receipt)
  assert.deepEqual(grants().map(e=>[e.delta,e.balance]),[[250,1150],[400,1550]])
  assert.equal(snapshot(g,g.players[1].id).players[0].matchXp,undefined)
  for(const viewer of [p,g.players[1],g.players[5]]){
    const events=snapshot(g,viewer.id).events
    assert.equal(events.some(e=>e.reason==='Level bonus'),viewer===p)
  }
  assert(!JSON.stringify(delayedObserverView(g)).includes('Level bonus'))
  assert(!JSON.stringify(delayedObserverView(g)).includes('levelCredits'))
  for(let i=0;i<5;i++)earnMatchXp(g,p,'assist')
  assert.equal(personal().xp,350)
  assert.equal(personal().level,5)
  assert.equal(personal().levelCredits,undefined)
  assert.equal(grants().length,2)
})

test('promotion credits reflect wallet headroom, stay private on handoff and cannot be reclaimed',()=>{
  const {g,p,personal}=scene()
  const slot={playerId:p.id,ack:0}
  p.credits=5981
  for(let i=0;i<5;i++)earnMatchXp(g,p,'assist')
  assert.equal(p.credits,6000)
  assert.equal(personal().levelCredits,19)
  const promoted=personal().promotedAt
  g.time+=.25
  earnMatchXp(g,p,'laneAssist')
  assert.equal(personal().promotedAt,promoted)
  assert.equal(personal().levelCredits,19)
  seatPlayer(g,slot,false)
  seatPlayer(g,{...slot,rejoining:true},true)
  assert.equal(personal().levelCredits,19)
  seatPlayer(g,{...slot,vacated:true},false)
  seatPlayer(g,slot,true)
  assert.equal(personal().levelCredits,undefined)
  assert.equal(personal().level,3)
  assert.equal(p.credits,6000)
  for(let i=0;i<4;i++)earnMatchXp(g,p,'assist')
  assert.equal(personal().level,4)
  assert.equal(personal().levelCredits,undefined)
  assert.equal(g.events.filter(e=>e.reason==='Level bonus').length,1)
  p.credits=100
  earnMatchXp(g,p,'assist')
  assert.equal(p.credits,100)
})

test('the same levels and credit rules apply to bot seats and never pay outside Assault',()=>{
  const {g,p}=scene(),bot=g.players[5]
  for(const seat of [p,bot]){
    seat.credits=500
    for(let i=0;i<9;i++)earnMatchXp(g,seat,'assist')
    assert.equal(seat.credits,1150)
  }
  const other=scene()
  other.g.options.variant='loadout'
  other.p.credits=1000
  for(let i=0;i<9;i++)earnMatchXp(other.g,other.p,'assist')
  assert.equal(other.p.credits,1000)
  assert.equal(other.personal().levelCredits,undefined)
})
