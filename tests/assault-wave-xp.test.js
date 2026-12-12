import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,stepGame,snapshot,setInput} from '../game/core.js'
import {abilityCooldown,earnMatchXp,matchXpView,selectTalent,castProfile} from '../game/match-xp.js'
import {assaultRewards,assaultThresholds,waveXpRules} from '../game/hero-talents.js'
import {heightAt} from '../game/map.js'
import {tickSiege} from '../game/siege.js'
import {castCry,guardImpact} from '../game/battle-cry.js'
import {trackWavePlay} from '../game/wave-xp.js'
import {seatPlayer} from '../server/protocol.js'
import {delayedObserverView} from './observer-harness.js'

const point=(x,z)=>({x,z,y:heightAt(x,z)})
function scene(team=0,variant='ancient-assault',mode='private'){
  const g=createGame({mode,variant,seed:4425})
  Object.assign(g,{time:10,tick:640,phase:'live'})
  tickSiege(g,0)
  const [p,bot,idle]=g.players.slice(team*5),rival=g.players[5*(1-team)]
  const slot={playerId:p.id,ack:0}
  seatPlayer(g,slot,true)
  for(const q of [p,bot,idle,rival])Object.assign(q,point(0,5),{yaw:Math.PI,flashUntil:-1})
  const find=side=>g.creeps.find(c=>c.team===side&&c.lane==='mid'&&c.type==='melee')
  const a=Object.assign(find(team),point(0,1)),b=Object.assign(find(1-team),point(0,0))
  const hit=(n=1,source=a,target=b)=>g.damage(target,n,source)
  const xp=(who=p)=>matchXpView(who,g)
  const mark=who=>{who.lastFired=g.time;trackWavePlay(g)}
  return {g,p,bot,idle,rival,slot,a,b,hit,xp,mark}
}
for(const team of [0,1])test('either side can earn a clash alongside a bot without a last hit, side '+team,()=>{
  const {g,p,bot,idle,rival,a,b,hit,xp,mark}=scene(team)
  const credits=p.credits
  mark(p);mark(bot);mark(rival)
  assert.equal(hit(),1)
  assert.deepEqual(xp().last,{reason:'wave',amount:assaultRewards.wave,at:g.time})
  assert.equal(xp(bot).xp,xp().xp)
  assert.equal(xp(idle).xp,0)
  assert.equal(xp(rival).xp,assaultRewards.wave)
  assert.equal(p.credits,credits)
  hit(1,b,a)
  assert.equal(xp(rival).xp,assaultRewards.wave)
})
test('active escort travel counts even when facing away, but blocked, tiny and displaced movement does not',()=>{
  for(const [dx,input,expected] of [[1,1,true],[0,1,false],[.9,1,false],[4,1,false],[1,0,false]]){
    const {g,p,hit,xp}=scene()
    trackWavePlay(g)
    g.time+=.125;p.x+=dx;p.input.mx=input
    trackWavePlay(g);hit()
    assert.equal(xp().xp,expected?assaultRewards.wave:0,JSON.stringify({dx,input}))
  }
})
test('actual movement through the live game loop activates the first clash',()=>{
  const {g,p,a,b,xp}=scene()
  for(const q of g.players)q.bot=false
  g.creeps=[];g.nextWave=Infinity
  assert(setInput(g,p.id,{seq:1,mx:1,yaw:Math.PI}))
  for(let j=0;j<32;j++)stepGame(g)
  assert.equal(xp().xp,0)
  assert(Math.abs(p.x)>1)
  g.creeps=[a,b]
  Object.assign(a,{targetId:b.id,nextShot:0});Object.assign(b,{nextShot:Infinity})
  for(let j=0;j<16&&!xp().xp;j++)stepGame(g)
  assert.equal(xp().last?.reason,'wave')
})
test('a role action or call helping troops counts, a solo call and a failed request do not',()=>{
  for(const reason of ['role','crew','solo','request']){
    const {g,p,a,hit,xp}=scene()
    if(reason==='role')p.toolUsedAt=g.time
    if(reason==='request')p.input.tool=true
    if(reason==='solo'||reason==='crew'){
      if(reason==='solo')p.z=30
      assert(castCry(g,p,'guard'))
      assert.equal(p.lastCry.count>0,reason==='crew')
      p.z=5
    }
    trackWavePlay(g)
    const first=reason==='crew'?assaultRewards.rally:0
    assert.equal(xp().xp,first)
    hit()
    assert.equal(xp().xp,first+(['role','crew'].includes(reason)?assaultRewards.wave:0),reason)
  }
})
for(const [team,kind] of [[0,'rush'],[1,'guard']])test(kind+' with one troop and a clash can earn level two on the first wave',()=>{
  const {g,p,a,bot,hit,xp}=scene(team)
  const credits=p.credits
  assert(castCry(g,p,kind))
  assert.equal(p.lastCry.count,1)
  assert.deepEqual(xp().last,{reason:'rally',amount:25,at:g.time})
  assert.equal(xp().rallyEarned,true)
  assert.equal(p.credits,credits)
  // This troop is already committed. Calling over it cannot claim credit.
  assert(castCry(g,bot,kind))
  assert.equal(bot.lastCry.count,0)
  assert.equal(xp(bot).xp,0)
  trackWavePlay(g);hit()
  assert.deepEqual(xp().last,{reason:'wave',amount:50,at:g.time,mixed:true})
  assert.equal(xp().level,2)
  g.time+=19
  assert(castCry(g,bot,kind))
  assert.equal(xp(bot).xp,25)
  assert.equal(xp(bot).rallyEarned,true)
  assert.equal(xp().xp,50)
  assert.equal(a.hp,a.maxHp)
})
test('a first Guard pays on the real cast, with no extra reward on the block or follow-up Rush',()=>{
  const {g,p,a,xp}=scene()
  const source=g.structures.find(c=>c.team!==p.team&&c.type==='tower')
  assert(castCry(g,p,'guard'))
  const receipt=xp().last
  g.time+=.25
  assert(guardImpact(g,{source,target:a,damage:40}))
  g.time+=.25
  assert(castCry(g,p,'rush'))
  assert.equal(p.lastCry.followup,true)
  assert.equal(p.lastCry.count,1)
  assert.equal(xp().xp,25)
  assert.deepEqual(xp().last,receipt)
})
test('the first call belongs to the seat, stays private and cannot bypass the early XP limit',()=>{
  const {g,p,xp}=scene()
  for(let i=0;i<22;i++)earnMatchXp(g,p,'finish')
  g.time++
  assert(castCry(g,p,'guard'))
  assert.deepEqual(xp().last,{reason:'rally',amount:5,at:g.time})
  assert.equal(xp().xp,225)
  assert.equal(xp().rallyEarned,undefined)
  const f=scene()
  assert(castCry(f.g,f.p,'rush'))
  const own=snapshot(f.g,f.p.id).players.find(q=>q.id===f.p.id)
  assert.equal(own.matchXp.rallyEarned,true)
  assert(!JSON.stringify(snapshot(f.g,f.rival.id)).includes('rallyEarned'))
  seatPlayer(f.g,{...f.slot,vacated:true},false)
  f.p.deaths++
  f.g.time+=19
  assert(castCry(f.g,f.p,'guard'))
  assert.equal(f.p.lastCry.count,1)
  assert.equal(f.xp().xp,25)
})
test('a mixed-age clash keeps each side on its own horn',()=>{
  const {p,rival,a,b,hit,xp,mark}=scene()
  mark(p);mark(rival)
  b.wave=2;hit()
  hit(1,b,a)
  assert.equal(xp().xp,25);assert.equal(xp(rival).xp,25)
  a.wave=2;hit(1,b,a)
  assert.equal(xp().xp,50);assert.equal(xp(rival).xp,25)
})
test('one numbered horn pays once across lanes, extra troops, death, reconnect and a new controller',()=>{
  const {g,p,a,b,slot,hit,xp,mark}=scene()
  mark(p);hit();hit()
  const extra={...a,id:'c:0:top:1:r0',lane:'top'}
  g.creeps.push(extra);b.lane='top'
  hit(1,extra)
  p.deaths++;mark(p);hit(1,extra)
  seatPlayer(g,slot,false);seatPlayer(g,{...slot,rejoining:true},true);mark(p);hit(1,extra)
  seatPlayer(g,{...slot,vacated:true},false);mark(p);hit(1,extra)
  assert.equal(xp().xp,assaultRewards.wave)
  extra.wave++
  hit(1,extra)
  assert.equal(xp().level,2)
  assert.equal(abilityCooldown(g,p,40),38)
})
test('the activity window closes, death and seat replacement cancel it, and unavailable seats earn nothing',()=>{
  for(const [why,change] of Object.entries({
    elapsed:({g})=>g.time+=waveXpRules.activeSeconds+.001,
    dead:({p})=>p.hp=0,revived:({p})=>p.deaths++,
    disconnected:({p})=>p.connected=false,paused:({g})=>g.paused=true,
    changed:({g,slot})=>{seatPlayer(g,{...slot,vacated:true},false);seatPlayer(g,slot,true)}
  })){
    const f=scene();f.mark(f.p);change(f);f.hit();assert.equal(f.xp().xp,0,why)
  }
  const f=scene();f.mark(f.p);f.g.time+=waveXpRules.activeSeconds;f.hit()
  assert.equal(f.xp().xp,assaultRewards.wave)
})
test('require both troops nearby in direct sight, with no remote, hidden or late projectile receipt',()=>{
  for(const [why,change] of Object.entries({
    foeFar:({b})=>b.z=-16,allyFar:({a})=>a.z=-16,
    blind:({p})=>p.flashUntil=20,
    smoke:({g})=>g.effects.push({kind:'smoke',burst:true,radius:2,ends:15,...point(0,2),y:heightAt(0,2)+1}),
    allyCovered:({p,a,b})=>{Object.assign(p,point(-46,-82));Object.assign(a,point(-56,-82));Object.assign(b,point(-36,-82))},
    foeCovered:({p,a,b})=>{Object.assign(p,point(-46,-82));Object.assign(b,point(-56,-82));Object.assign(a,point(-36,-82))},
    ridge:({p,a,b})=>{Object.assign(p,point(-60,-18));Object.assign(a,point(-60,-17));Object.assign(b,point(-50,-18))},
    narrowCrest:({p,a,b})=>{Object.assign(p,point(-62,-21));Object.assign(a,point(-62,-20));Object.assign(b,point(-50,-21))},
    stale:({a})=>a.hp=0,removed:({g,a})=>g.creeps.splice(g.creeps.indexOf(a),1),
    invalidHorn:({a})=>delete a.wave,otherLane:({a})=>a.lane='top'
  })){
    const f=scene();f.mark(f.p);change(f);f.hit();assert.equal(f.xp().xp,0,why)
  }
})
test('a lethal clash preserves lane credit, the wallet and a single truthful total',()=>{
  const {g,p,b,hit,xp,mark}=scene()
  p.yaw=0
  g.damage(b,10,p,'pistol');mark(p)
  const before=p.credits
  hit(200)
  assert.deepEqual(xp().last,{reason:'wave',amount:assaultRewards.wave+assaultRewards.laneAssist,at:g.time,mixed:true})
  assert(p.credits>before)
  assert.equal(hit(200),0)
})
test('a clash counts all same-tick earnings even when several ordinary gains settled first',()=>{
  const {g,p,hit,xp,mark}=scene()
  mark(p)
  earnMatchXp(g,p,'heal','p2')
  earnMatchXp(g,p,'finish')
  assert.deepEqual(xp().last,{reason:'finish',amount:25,at:g.time,mixed:true})
  hit()
  assert.deepEqual(xp().last,{reason:'wave',amount:50,at:g.time,mixed:true})
  g.time+=1/64
  earnMatchXp(g,p,'finish')
  assert.deepEqual(xp().last,{reason:'finish',amount:10,at:g.time})
})
test('a wave can unlock the level four signature but cannot carry a seat to the beacon',()=>{
  const {g,p,a,hit,xp,mark}=scene()
  for(let i=0;i<22;i++)earnMatchXp(g,p,'finish')
  g.time+=1;mark(p);hit()
  assert.equal(xp().xp,assaultThresholds[3])
  assert.equal(xp().last.amount,5)
  assert.equal(xp().level,4)
  a.wave++;hit()
  assert.equal(xp().xp,225)
  earnMatchXp(g,p,'finish')
  assert.equal(xp().xp,235)
})
test('owner-only feedback carries no troop, position, opponent or participation history',()=>{
  const {g,p,rival,bot,hit,mark}=scene()
  mark(p);hit()
  const own=snapshot(g,p.id).players.find(q=>q.id===p.id)
  assert.deepEqual(own.matchXp.last,{reason:'wave',amount:assaultRewards.wave,at:g.time})
  for(const viewer of [rival,bot]){
    const view=snapshot(g,viewer.id)
    assert.equal(view.players.find(q=>q.id===p.id)?.matchXp,undefined)
    assert(!JSON.stringify(view).includes('wave:1'))
  }
  assert(!JSON.stringify(delayedObserverView(g)).includes('matchXp'))
})
test('other variants retain their progression rules',()=>{
  for(const variant of ['loadout','lane-camp','tower-race','regular']){
    const {p,mark,hit}=scene(0,variant)
    mark(p);hit();assert.equal(p._matchXp,undefined,variant)
  }
})

for(const team of [0,1])test('a first cry and a witnessed clash unlock a real choice in either order, side '+team,()=>{
  const {g,p,xp,hit,mark}=scene(team)
  const clash=()=>{mark(p);hit()}
  const cry=()=>assert(castCry(g,p,'guard'))
  const [first,last]=team?[clash,cry]:[cry,clash]
  first()
  assert.equal(xp().xp,25)
  assert.equal(selectTalent(g,p,'II'),false)
  last()
  assert.equal(xp().xp,50)
  assert.equal(xp().level,2)
  assert.equal(selectTalent(g,p,'II'),true)
  assert.equal(castProfile(g,p).reach,24)
})
