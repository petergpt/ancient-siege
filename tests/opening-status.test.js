import test from 'node:test'
import assert from 'node:assert/strict'
import {openingTracker} from '../client/opening-status.js'
import {createGame, snapshot, stepGame} from '../game/core.js'
import {seatPlayer, STEP} from '../server/protocol.js'

const seat = {id:'p0', hp:100, deaths:0, connected:true, bot:false}
const assembly = (s={}) => ({mode:'private',matchId:'match',time:-25,phase:'assembly',players:[seat],events:[],...s})
const horn = (s={}) => assembly({time:0,phase:'live',events:[{type:'horn',t:0}],...s})
function sample(t, s, now=0, key='B', lang='en', p=seat) {return t.sample(s,p,now,key,lang)}

test('matches the actual authoritative tick and public opening horn for either squad',()=>{
  const sim=createGame({mode:'private',seed:7})
  for(const id of ['p0','p5']) seatPlayer(sim,{playerId:id,name:id,ack:-1},true)
  const trackers=[openingTracker(),openingTracker()]
  let n=0
  for(let tick=0;tick<=1664;tick++){
    if([0,640,1536,1599,1600,1664].includes(tick)){
      const want=[25,15,1,1,'GO','GO'][n++]
      for(let i=0;i<2;i++){
        const id=i?'p5':'p0',state=Object.assign(snapshot(sim,id),{mode:'private',matchId:'match'})
        const p=state.players.find(p=>p.id===id)
        const result=sample(trackers[i],state,tick*1000/64,'B','en',p)
        assert.equal(result.clock,String(want))
      }
    }
    if(tick<1664)stepGame(sim,STEP)
  }
})

test('waiting uses connected human seats, countdown uses only the snapshot, private pause can freeze half a second',()=>{
  const t=openingTracker(), roster=[seat,{connected:true,bot:true},{connected:false,bot:false}]
  const waiting=assembly({mode:'unranked',waitingFor:9,players:roster})
  assert.deepEqual([sample(t,waiting).phase,sample(t,waiting).clock],['waiting','1/10'])
  assert.equal(sample(t,waiting,60000).clock,'1/10')
  const run=assembly({time:-10.25})
  assert.equal(sample(t,run,60015).clock,'11')
  const paused=assembly({time:-.5,paused:true})
  assert.equal(sample(t,paused,60030).label,'Match paused')
  assert.equal(sample(t,paused,90030).clock,'1')
  assert.equal(sample(t,paused,91000).announcement,'')
  assert.equal(sample(t,assembly({time:-.5}),92000,'J','es').detail,'Movimiento bloqueado · J Armería')
})

test('polite announcements cover phase changes and last five once without a noisy second-by-second clock',()=>{
 const t=openingTracker()
 const messages=[-25,-24.2,-20,-10,-5,-4,-3,-2,-1,-.01].map(time=>sample(t,assembly({time}),0,'P'))
 assert.deepEqual(messages.filter(s=>s.announcement).map(s=>s.clock),['25','5'])
 assert.ok(messages[0].detail.includes('P Armory'))
 const go=sample(t,horn(),30000)
 assert.equal(go.clock,'GO')
 assert.equal(sample(t,horn(),30999).announcement,'')
 assert.equal(sample(t,horn(),31200),null)
})

test('unranked scoped counts stay current with a quiet, nonnumeric waiting status through a full lobby and a reset',()=>{
  const t=openingTracker()
  const view=(missing,time=-25,matchId='round')=>sample(t,assembly({mode:'unranked',matchId,waitingFor:missing,time,players:[seat]}))
  for(const [left,ready] of [[9,1],[7,3],[1,9]]){
    const row=view(left)
    assert.equal(row.clock,ready+'/10')
    assert.equal(row.announcement,ready===1?'Waiting for players':'')
  }
  const full=view(0)
  assert.equal(full.clock,'25')
  assert.match(full.detail,/10\/10 ready/)
  assert.equal(full.announcement,'Opening countdown started.')
  assert.equal(view(0,-14.1).announcement,'')
  assert.equal(view(1,-25,'next').clock,'9/10')
})

test('GO describes deliberate menu recovery, then direct control, without a second horn announcement',()=>{
  for(const es of [false,true]){
    const t=openingTracker(),lang=es?'es':'en'
    t.sample(assembly({time:-.01}),seat,0,'J',lang,'pause')
    const start=t.sample(horn(),seat,16,'J',lang,'pause')
    assert.equal(start.clock,es?'¡YA!':'GO')
    assert.equal(start.detail,es?'Reanuda para moverte':'Resume to move')
    assert.equal(start.announcement,es?'Partida en curso':'Match live')
    const live=t.sample(horn({time:.1}),seat,116,'J',lang,'')
    assert.equal(live.detail,es?'Movimiento habilitado':'Movement unlocked')
    assert.equal(live.announcement,'')
    assert.equal(t.sample(horn({time:1.5}),seat,1516,'J',lang,'pause'),null)
  }
})

test('a horn row alone cannot start or replay GO after live reconnect, other life, other match, result or training',()=>{
 const t=openingTracker()
 assert.equal(sample(t,horn()),null)
 const first=assembly()
 sample(t,first);t.reset(first);assert.equal(sample(t,first),null);assert.equal(sample(t,horn()),null)
 for(const state of [horn({matchId:'other'}),horn({time:40}),horn({events:[]}),horn({result:{winner:0}}),horn({paused:true})]){
   sample(t,assembly())
   assert.equal(sample(t,state),null)
 }
 sample(t,assembly());assert.equal(sample(t,horn(),0,'B','en',{...seat,deaths:1}),null)
 for(const mode of ['range','tour','training']){
   const drill=openingTracker()
   assert.equal(sample(drill,assembly({mode})),null)
   assert.equal(sample(drill,horn({mode})),null)
 }
})
