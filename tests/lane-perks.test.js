import assert from 'node:assert/strict'
import test from 'node:test'
import {createGame,setInput,snapshot} from '../game/core.js'
import {tickSiege} from '../game/siege.js'
import {tickCombat} from '../game/combat.js'
import {heightAt} from '../game/map.js'
import {laneSigil} from '../game/lane-perks.js'
import {delayedObserverView} from './observer-harness.js'
import {equipmentUse,sigilCue} from '../client/weapon-purpose.js'
import {vanguardOffer,vanguardShortcut} from '../client/wave-rally.js'
import {rallyPoint} from '../game/wave-rally.js'
import {createWireEncoder,encodeState,applyStateDelta} from '../game/wire.js'

function place(c,x,z){
  return Object.assign(c,{x,z,y:heightAt(x,z),yaw:0,pitch:0})
}
function encounter(weapon,variant='ancient-assault',mode='private'){
  const g=createGame({mode,variant,seed:714})
  Object.assign(g,{time:60,tick:3840,phase:'live',nextWave:60,waveNumber:2,combatPulse:2})
  tickSiege(g,0)
  const p=place(g.players[0],0,6)
  for(const a of g.players)a.bot=false
  const take=team=>g.creeps.filter(c=>c.team===team&&c.lane==='mid')
  const friends=take(0),foes=take(1)
  foes.forEach((c,i)=>place(c,i===2?-1:i,0))
  friends.forEach((c,i)=>place(c,-3-i,3))
  g.creeps=[...friends,...foes]
  const slot=weapon==='heavy'?'sidearm':'primary'
  Object.assign(p,{weapon,slot,[slot]:{id:weapon,mag:5,reserve:10},drawUntil:0,hp:60,credits:0})
  return {g,p,friends,foes,view:()=>snapshot(g,p.id).players.find(a=>a.id===p.id)}
}

for(const variant of ['ancient-assault','tower-race'])test(variant+' applies actual visible lane bonuses once, including across wire changes',()=>{
  const {g,p,foes:[target],view}=encounter('smg',variant)
  const wire=createWireEncoder(),first=encodeState(wire,snapshot(g,p.id)).state
  g.damage(target,5,p,'smg')
  assert.equal(view().lanePerk,undefined)
  g.tick++
  g.damage(target,target.hp,p,'smg')
  assert.equal(p.hp,72)
  assert.deepEqual(view().lanePerk,{effect:'siphon',amount:12})
  const delta=encodeState(wire,snapshot(g,p.id)).delta
  const current=applyStateDelta(first,delta)
  assert.deepEqual(current.players[0].lanePerk,view().lanePerk)
  assert(!snapshot(g,g.players[1].id).players.some(a=>a.lanePerk))
  assert(!delayedObserverView(g).players.some(a=>a.lanePerk))
  g.damage(target,100,p,'smg')
  assert.equal(p.hp,72)
  p.flashUntil=61;assert.equal(view().lanePerk,undefined)
  p.flashUntil=0;p.weapon='pistol';assert.equal(view().lanePerk,undefined)
  p.weapon='smg';p.deaths++;assert.equal(view().lanePerk,undefined)
  p.deaths--;g.time+=1.2;g.tick+=77
  const expired=applyStateDelta(current,encodeState(wire,snapshot(g,p.id)).delta)
  assert.equal(expired.players[0].lanePerk,undefined)
})

test('a server-resolved input earns the same extra bounty shown in the shop, only its owner receives the bonus event',()=>{
  const {g,p,foes:[c],view}=encounter('heavy')
  c.hp=1
  const pitch=Math.atan2(c.y+.85-p.y-1.62,6)
  assert(setInput(g,p.id,{seq:1,yaw:0,pitch,fire:true,firePress:1,firePressTick:g.tick,viewTime:g.time}))
  tickCombat(g,1/64,false)
  assert.equal(c.hp,0)
  const bonus=e=>e.reason==='Bounty sigil'
  assert.equal(g.events.filter(bonus).length,1)
  assert.equal(g.events.find(bonus).delta,35)
  assert.match(equipmentUse(g.options,p.weapon,false),/35 CR/)
  assert.equal(sigilCue(view().lanePerk,false),'Bounty +35 CR')
  assert(!snapshot(g,g.players[1].id).events.some(bonus))
  assert(!delayedObserverView(g).events.some(bonus))
})

test('arc picks two visible neighbors and never recurses, moves through cover or fires twice per second',()=>{
  const {g,p,foes:[a,b,c,d],friends:[ally],view}=encounter('scatter')
  place(d,0,-2)
  const hit=()=>g.damage(a,1,p,'scatter')
  hit()
  assert.deepEqual([a.hp,b.hp,c.hp,d.hp,ally.hp],[359,64,64,64,360])
  assert.deepEqual(view().lanePerk,{effect:'arc',amount:2})
  g.time+=.99;hit()
  assert.deepEqual([b.hp,c.hp],[64,64])
  g.time+=.01;place(b,20,0);place(c,0,10);place(d,0,-8);hit()
  assert.deepEqual([b.hp,c.hp,d.hp],[64,64,64])
  place(c,1,0);p.flashUntil=g.time+1;hit()
  assert.equal(c.hp,64)
  p.flashUntil=0;hit()
  assert.equal(c.hp,32)
})

test('mend chooses the lowest health fraction, never revives or exceeds a maximum, and respects its interval',()=>{
  const {g,p,foes:[target],friends:[a,b,c,d],view}=encounter('carbine')
  a.hp=180;b.hp=55;c.hp=0;d.hp=4;place(d,14,0)
  const hit=()=>g.damage(target,1,p,'carbine')
  hit();hit()
  assert.deepEqual([a.hp,b.hp,c.hp,d.hp],[188,55,0,4])
  assert.deepEqual(view().lanePerk,{effect:'mend',amount:8})
  a.hp=a.maxHp;b.hp=b.maxHp-1;g.time+=.31;hit()
  assert.equal(b.hp,b.maxHp)
  assert.equal(view().lanePerk.amount,1)
})

test('Giant doubles against elite objectives only, never against heroes, ordinary waves, bosses or in other playlists',()=>{
  const {g,p,foes:[a,b],view}=encounter('marksman')
  assert.equal(g.damage(a,7,p,p.weapon),14)
  assert.equal(view().lanePerk.effect,'giant')
  assert.equal(g.damage(b,7,p,p.weapon),7)
  for(const [kind,type,eligible] of [['creep','siege',true],['neutral','hard',true],['neutral','ancient',true],['neutral','small',false],['neutral','medium',false],['boss','roshan',false],['player','scout',false],['structure','tower',false]]){
    assert.equal(laneSigil(g,p,{kind,type,team:1},p.weapon),eligible?'giant':undefined)
  }
  for(const [mode,variant] of [['private','loadout'],['practice','regular'],['range','ancient-assault'],['lesson','tower-race']]){
    g.options={mode,variant}
    assert.equal(g.damage(a,7,p,p.weapon),7)
    assert.doesNotMatch(equipmentUse(g.options,'marksman',false),/Vanguard/)
  }
})

test('wrong slot, hidden finishes, full health and a sealed wallet yield no perk claim',()=>{
  for(const reason of ['wrong','full','unseen','cap']){
    const {g,p,foes:[c],view}=encounter(reason==='cap'?'heavy':'smg')
    if(reason==='unseen')p.yaw=Math.PI
    if(reason==='full')p.hp=p.maxHp
    if(reason==='cap')p.credits=6000
    const start=p.hp
    g.damage(c,c.hp,p,reason==='wrong'?'rifle':p.weapon)
    assert.equal(view().lanePerk,undefined)
    assert.equal(p.hp,start)
  }
})

test('the Vanguard map action follows the exact allied wave and makes room for existing calls',()=>{
  const {g,p,foes:[enemy],friends:[ally,b]}=encounter('carbine')
  const state={...g.options,...snapshot(g,p.id)}
  const offer=vanguardOffer(state,p)
  assert.deepEqual([offer.lane,offer.rally,offer.leader.id],['mid',3,ally.id])
  assert.equal(vanguardOffer(state,p,{call:4}),undefined)
  assert.equal(vanguardOffer(state,p,{actor:'p1'}),undefined)
  const race={...state,variant:'tower-race'},bots={actor:null,kind:'push',lane:'mid'}
  assert.equal(vanguardOffer(race,p,bots).rally,3)
  assert.equal(vanguardOffer({...race,creeps:[],time:55},p,bots).seconds,5)
  assert.equal(vanguardShortcut(race,p,false),'Escort · Vanguard Mid')
  assert.equal(vanguardShortcut({...race,time:75},p,false),'')
  assert.equal(vanguardShortcut({...race,creeps:[enemy]},p,false),'')
  assert.equal(rallyPoint([b,{type:'siege'},ally]),ally)
  assert.equal(vanguardOffer({...state,creeps:[enemy]},p),undefined)
  assert.deepEqual(vanguardOffer({...state,creeps:[],time:110},p),{lane:'top',seconds:10})
  assert.equal(vanguardOffer({...state,variant:'tower-race'},p).race,true)
  assert.equal(vanguardOffer({...state,variant:'regular'},p),undefined)
})
