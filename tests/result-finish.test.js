import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot,snapshotFrame} from '../game/core.js'
import {tickSiege} from '../game/siege.js'
import {CORE_CENTERS} from '../game/map.js'
import {seatPlayer} from '../server/protocol.js'
import {delayedObserverView} from './observer-harness.js'
import {assaultEnding,resultBeat} from '../client/result-beat.js'
import {resultOverview} from '../client/result-presentation.js'
import {playWindow} from '../client/replay-player.js'

function battle(){
  const g=createGame({mode:'private',variant:'ancient-assault',seed:287})
  const slot={playerId:g.players[0].id,ack:0}
  seatPlayer(g,slot,true)
  Object.assign(g,{phase:'live',time:10,tick:640})
  tickSiege(g,0)
  const timeline=[]
  function breach(team){
    const site=g.sockets[team],actor=g.players.find(p=>p.team!==team)
    const escort=g.creeps.find(c=>c.team!==team&&c.lane==='mid'&&c.type==='melee')
    const targets=g.structures.filter(b=>b.team===team&&(b.tier===4||b.type==='barracks'&&b.lane==='mid'))
    targets.sort((a,b)=>a.tier-b.tier)
    for(const b of targets){
      b.hp=0
      timeline.push({type:'structure_destroyed',id:timeline.length+1,tick:timeline.length+1,
        t:timeline.length+1,entity:b.id,team:actor.team,lane:b.lane,tier:b.tier})
    }
    Object.assign(escort,{x:site.x,z:site.z,wave:1})
    Object.assign(actor,{x:CORE_CENTERS[team].x+5,z:CORE_CENTERS[team].z})
    const hit=()=>assert.equal(g.hitAncient('core-'+team,actor,2000).amount,165)
    hit()
    escort.wave++
    return hit
  }
  function finish(...hits){
    g.time=18;g.tick=1152
    hits.forEach(hit=>hit())
    tickSiege(g,0)
  }
  const read=()=>({...snapshot(g,slot.playerId),matchId:'example',variant:'ancient-assault',timeline,ancientPlays:g._ancientPlays})
  return {g,slot,breach,finish,read}
}

test('both sides can review the verified base losses, fracture and terminal strike in sequence',()=>{
  for(const defender of [0,1]){
    const {g,breach,finish,read}=battle()
    const hit=breach(defender)
    assert.deepEqual(assaultEnding(read(),g.players[0]),[])
    assert.equal(snapshot(g,g.players[0].id).ancientPlays,undefined)
    finish(hit)
    const state=read(),me=state.players[0],steps=assaultEnding(state,me)
    assert.deepEqual(steps.map(s=>s.title),['Mid barracks fell','Last inner tower fell','Ancient fractured','Final hit'])
    assert.deepEqual(steps.map(s=>s.at),[2,4,10,18])
    const last=steps.at(-1),actor=g.players.find(p=>p.id===last.camera)
    assert.equal(actor.team,1-defender)
    assert.equal(last.by,defender?'You':'Dire Scout · bot')
    assert.equal(assaultEnding(state,me,true).at(-1).by,defender?'Tú':'Explorador de Dire · bot')
    assert(!JSON.stringify(delayedObserverView(g,snapshotFrame(g))).includes('ancientPlays'))
    const manifest={matchId:state.matchId,roster:state.players,step:1/64,finalTick:g.tick}
    const moment={...last,owner:me.id,matchId:state.matchId}
    assert.deepEqual(playWindow(manifest,moment),{start:832,stop:1152})
    assert.equal(playWindow(manifest,{...moment,team:defender}),null)
    assert.equal(playWindow(manifest,{...moment,camera:'absent'}),null)
  }
})

test('a seat change cannot transfer credit, and the replay keeps the original role',()=>{
  const {g,slot,breach,finish,read}=battle()
  const hit=breach(1)
  seatPlayer(g,{...slot,vacated:true},false)
  seatPlayer(g,{...slot,name:'Other'},true)
  finish(hit)
  const state=read(),me=state.players[0]
  me.role='medic'
  const plays=assaultEnding(state,me)
  assert.equal(plays.at(-2).by,'Radiant Scout')
  assert.equal(plays.at(-1).by,'You')
  assert.equal(plays.at(-2).text.includes(me.name),false)
})

test('missing, contradictory or duplicated evidence does not receive attribution',()=>{
  const {breach,finish,read}=battle()
  finish(breach(1))
  const state=read(),me=state.players[0]
  state.timeline.reverse()
  assert.equal(assaultEnding(state,me)[0].at,2)
  state.timeline.push(state.timeline[0])
  state.timeline[1].team=1
  state.timeline[3].lane='bottom'
  state.ancientPlays.push(state.ancientPlays[0])
  state.ancientPlays[1].at--
  assert.deepEqual(assaultEnding(state,me),[])
  assert.equal(resultBeat(state,me,[],'en').title,'Victory')
  assert.deepEqual(assaultEnding({...read(),variant:'regular'},me),[])
})

test('a simultaneous end presents both perspectives, while a clock draw reports surviving health',()=>{
  const {breach,finish,read}=battle()
  finish(breach(0),breach(1))
  const state=read()
  assert.equal(state.ancientPlays.length,4)
  assert.equal(state.result.reason,'Both Ancients destroyed')
  const plays=assaultEnding(state,state.players[0],true)
  assert.deepEqual(plays.map(p=>p.team),[0,1])
  assert(plays.every(p=>p.title==='Golpe final'))
  const other=battle()
  other.breach(1)
  other.g.time=2400;other.g.nextWave=2400;tickSiege(other.g,0)
  const clock=other.read()
  assert.deepEqual(assaultEnding(clock,clock.players[0],true).map(p=>p.by),['Tú','330 / 330 PV al final','165 / 330 PV al final'])
})

test('the contribution includes only successfully joined reinforcements and has localized controls',()=>{
  const {breach,finish,read}=battle()
  finish(breach(1))
  const state=read(),me=state.players[0]
  const html=es=>resultOverview(state,me,resultBeat(state,me,[],es?'es':'en'),es,{esc:String,clock:String,icon:String})
  me.matchXp.reinforcement={joined:0}
  assert.doesNotMatch(html(false),/reinforcements/)
  me.matchXp.reinforcement.joined=2
  assert.match(html(false),/reinforcements<\/dt><dd>2/)
  assert.match(html(true),/refuerzos<\/dt><dd>2/)
  assert.match(html(false),/Watch final hit/)
  assert.match(html(true),/Ver golpe final/)
  assert.match(html(false),/class="result-plays"/)
  assert.match(html(false),/Landed the final hit/)
  assert(!html(false).includes('data-play-tick="1152"'),'the same ending should have just one replay action')
})
