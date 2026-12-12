import assert from 'node:assert/strict'
import test from 'node:test'
import {createSmgExhaustionTracker,isDrySmg} from '../client/smg-exhaustion.js'
import {createGame,snapshot as project,setInput} from '../game/core.js'
import {tickCombat} from '../game/combat.js'
import {heightAt} from '../game/map.js'

const seat='p7'
const matchId='30fda3f7626744d2766c5a90'
const seconds=tick=>tick/64-25
const shot=(tick,overrides={})=>({
  type:'shot',actor:seat,weapon:'smg',id:34316+tick-5043,serial:140+tick-5043,tick,t:seconds(tick),...overrides
})
function snapshot(tick,mag=0,reserve=0,{owner={},state={},at=5043,events=[shot(at)]}={}){
  const player={id:seat,role:'quartermaster',team:1,hp:11,deaths:0,connected:true,weapon:'smg',slot:'primary',
    primary:{id:'smg',mag,reserve},sidearm:{id:'pistol',mag:15,reserve:60},drawUntil:0,reloadUntil:0,lastFired:seconds(at),...owner}
  return {matchId,observerId:seat,time:seconds(tick),tick,phase:'live',paused:false,players:[player],events,...state}
}
const loaded=()=>snapshot(5039,1,0,{at:5038,events:[shot(5038)]})
test('firing once and exchanging a partly loaded SMG for a dry one does not sound exhaustion',()=>{
  const game=createGame({mode:'practice',seed:8}), p=game.players[0]
  game.phase='live';game.tick=256;game.time=4
  Object.assign(p,{connected:true,x:0,z:3,y:heightAt(0,3),yaw:0,pitch:0,slot:'primary',weapon:'smg',
    primary:{id:'smg',mag:6,reserve:0,groundTime:20}})
  game.effects.push({kind:'drop',id:'dry-drop',x:p.x,y:p.y,z:p.z,starts:4,ends:12,
    gun:{id:'smg',mag:0,reserve:0,groundTime:20}})
  const frame=()=>structuredClone({...project(game,p.id),matchId})
  const track=createSmgExhaustionTracker()
  assert.equal(track(frame(),p.id),false)
  assert(setInput(game,p.id,{seq:p.input.seq+1,yaw:0,pitch:0,fire:true,interact:true}))
  game.tick++;game.time+=1/64;tickCombat(game,1/64)
  assert.equal(game.events.filter(e=>e.actor===p.id&&e.type==='shot').length,1)
  assert(game.events.some(e=>e.actor===p.id&&e.type==='pickup'&&e.item==='smg'))
  assert(isDrySmg(p))
  assert.equal(track(frame(),p.id),false)
})
const dry=()=>snapshot(5043)
function through(last,frame,owner=seat){
  const track=createSmgExhaustionTracker()
  assert.equal(track(last,owner),false)
  return track(frame,owner)
}

test('9683C9 last paid round marks actual equipped SMG 0/0 once, including a batched arrival',()=>{
  assert.equal(isDrySmg(dry().players[0]),true)
  for(const before of [loaded(),snapshot(5035,2,0,{at:5033})]){
    const track=createSmgExhaustionTracker()
    assert.equal(track(before,seat),false)
    const later=snapshot(5046,0,0,{events:[shot(5038),shot(5043)]})
    assert.equal(track(later,seat),true)
    assert.equal(track(later,seat),false)
    assert.equal(track({...later},seat),false)
    assert.equal(track(snapshot(5049),seat),false)
  }
})

test('zero reserve, equipped SMG, and a newly scoped local SMG shot are all required',()=>{
  for(const p of [
    {primary:{id:'smg',mag:0,reserve:1}},{primary:{id:'smg',mag:1,reserve:0}},
    {slot:'knife',weapon:'knife'},{slot:'sidearm',weapon:'pistol'},
    {weapon:'rifle',primary:{id:'rifle',mag:0,reserve:0}}, {primary:null}
  ])assert.equal(isDrySmg({...dry().players[0],...p}),false)
  for(const last of [snapshot(5039,1,1,{at:5038}),snapshot(5039,0,0,{at:5038}),
    snapshot(5039,1,0,{at:5038,owner:{slot:'knife',weapon:'knife'}})])assert.equal(through(last,dry()),false)
  for(const fields of [
    {events:[]},{events:[shot(5043,{actor:'p2'})]}, {events:[shot(5043,{weapon:'pistol'})]},
    {events:[shot(5043,{type:'reload'})]},{at:5038,events:[shot(5038)]},
    {owner:{slot:'sidearm',weapon:'pistol'}},{owner:{slot:'knife',weapon:'knife'}}
  ])assert.equal(through(loaded(),snapshot(5043,0,0,fields)),false)
  assert.equal(through(loaded(),snapshot(5043,0,112)),false)
})

test('join dry, switch back dry, deploy, refill, reload and the next positive-mag shot add no exhaustion',()=>{
  const track=createSmgExhaustionTracker()
  for(const s of [dry(),snapshot(5068,0,0,{owner:{slot:'knife',weapon:'knife',drawUntil:54.40625}}),
    snapshot(5075),snapshot(5090),snapshot(5155,0,28,{owner:{reloadUntil:57.515625},events:[]}),
    snapshot(5283,28,0,{events:[]}),snapshot(5286,27,0,{at:5285})])assert.equal(track(s,seat),false)
})

test('stale or corrected frames cannot repeat an already accepted exhaustion; later fresh exhaustion can',()=>{
  const track=createSmgExhaustionTracker()
  assert.equal(track(loaded(),seat),false)
  assert.equal(track(dry(),seat),true)
  assert.equal(track(loaded(),seat),false)
  assert.equal(track(dry(),seat),false)
  assert.equal(track(snapshot(6420,1,0,{at:6416}),seat),false)
  assert.equal(track(snapshot(6422,0,0,{at:6421}),seat),true)
})

test('owner changes, watching, privacy redaction, interruptions and gaps consume an empty baseline',()=>{
  for(const gap of [null,snapshot(5040,1,0,{state:{phase:'ended'}}),snapshot(5040,1,0,{state:{paused:true}}),
    snapshot(5040,1,0,{owner:{hp:0}}),snapshot(5040,1,0,{owner:{connected:false}}),
    snapshot(5040,1,0,{state:{observerId:'p8'}}),snapshot(5040,1,0,{owner:{primary:undefined}})]){
    const track=createSmgExhaustionTracker()
    track(loaded(),seat)
    assert.equal(track(gap,seat),false)
    assert.equal(track(dry(),seat),false)
  }
  assert.equal(through(loaded(),snapshot(5043,0,0,{owner:{deaths:1}})),false)
  assert.equal(through(loaded(),snapshot(5043,0,0,{state:{matchId:'other'}})),false)
  assert.equal(through(loaded(),snapshot(5200,0,0,{at:5199})),false)
  for(const id of ['p8',null])assert.equal(through(loaded(),dry(),id),false)
})

test('a corrected same tick replaces the baseline without sounding and redacted or invalid data stays quiet',()=>{
  for(const magazine of [undefined,null,NaN,.5]){
    const absent=snapshot(5039,1,0,{at:5038,owner:{primary:{id:'smg',mag:magazine,reserve:0}}})
    assert.equal(through(absent,dry()),false)
  }
  for(const invalid of [{state:{time:NaN}},{state:{tick:null}},{owner:{lastFired:undefined}}])
    assert.equal(through(loaded(),snapshot(5043,0,0,invalid)),false)
  const track=createSmgExhaustionTracker()
  assert.equal(track(loaded(),seat),false)
  assert.equal(track(snapshot(5039,0,0,{at:5038}),seat),false)
  assert.equal(track(dry(),seat),false)
})
