import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot} from '../game/core.js'
import {tickBell,bellView} from '../game/river-bell.js'
import {bellRoad,canDirectBell,directBell,prizeLane} from '../game/bell-orders.js'
import {tickSiege} from '../game/siege.js'
import {readInput} from '../server/protocol.js'
import {setMapPace,waitForMapBeat} from '../server/map-pace.js'
import {bellRecap,bellShortcut} from '../client/river-bell.js'
import {createLaneTravel} from '../client/lane-travel.js'
import {personalOrder,roadCard} from '../client/personal-lane.js'

const dt=1/64
function win(team=0){
  const g=createGame({mode:'practice',variant:'ancient-assault',seed:740})
  const p=g.players[5*team]
  Object.assign(g,{phase:'live',time:120,tick:7680,matchId:'one',variant:'ancient-assault',observerId:p.id})
  tickBell(g,dt)
  const b=g.riverBell
  Object.assign(p,{x:b.x,z:b.z,bot:false})
  for(let i=0;i<256;i++){g.tick++;g.time+=dt;tickBell(g,dt)}
  assert.equal(b.winner,team)
  return {g,p,b}
}
function launch(g){
  g.time=g.nextWave=150;g.waveNumber=5;g.tick=g.time*64
  tickSiege(g,0)
  return g.creeps.filter(c=>c._riverBell===120)
}
for(const team of [0,1])test('one public Bell lane, unchanged bank and one actual prize on team '+team,()=>{
  const {g,p,b}=win(team),rival=g.players[(1-team)*5]
  assert.equal(prizeLane(b),'top')
  assert.match(bellShortcut(g,p,false),/Send engine/)
  const input=readInput({seq:1,bellOrder:{opens:120,lane:'mid',team:1-team,actor:'another'}},g.variant)
  assert.deepEqual(input.bellOrder,{opens:120,lane:'mid'})
  assert(setInput(g,p.id,input))
  assert.equal(b.lane,'top')
  assert.equal(b.orderedAt,124)
  assert.equal(snapshot(g,rival.id).riverBell.destination,'mid')
  assert.equal(snapshot(g,p.id).riverBell.destination,'mid')
  assert.match(bellShortcut(g,p,true),/Central/)
  assert(!directBell(g,p,{opens:120,lane:'bottom'}))
  const engines=launch(g)
  assert.deepEqual(engines.map(c=>[c.team,c.lane]),[[team,'mid']])
  assert.equal(g.creeps.length,25)
  assert(!('bellHistory' in bellView(g)))
  g.phase='ended'
  assert.match(bellRecap(bellView(g).bellHistory,p,false),/North → Mid/)
})
test('reject malformed, stale, late, lost, disconnected and wrong-mode orders',()=>{
  for(const order of [null,true,{opens:'120',lane:'mid'},{opens:120,lane:'north'},{opens:-1,lane:'top'}])
    assert.equal(readInput({seq:1,bellOrder:order},'ancient-assault'),null)
  for(const edit of [g=>g.time=150,g=>g.time=119,g=>g.result={},g=>g.phase='ended',g=>g.paused=true,
    g=>g.options.variant='regular',(_,p)=>p.hp=0,(_,p)=>p.connected=false,(_,p)=>p.team=1]){
    const {g,p,b}=win()
    assert(!directBell(g,p,{opens:240,lane:'mid'}))
    edit(g,p)
    assert(!directBell(g,p,{opens:120,lane:'mid'}))
    assert.equal(b.destination,undefined)
  }
})
test('first choice can confirm the default and capacity is rechecked at launch',()=>{
  const {g,p,b}=win()
  assert(directBell(g,p,{opens:120,lane:'top'}))
  assert(!canDirectBell(g,p))
  assert(!bellRoad(g,0,'top').full)
  for(let i=0;i<20;i++)g.creeps.push({id:'old'+i,team:0,lane:'top',hp:1,x:-64,z:76,type:'melee',nextShot:999,progress:1,offset:0,kind:'creep'})
  assert(bellRoad(g,0,'top').full)
  assert.deepEqual(launch(g),[])
  assert.equal(b.launched,false)
  assert.equal(g.creeps.filter(c=>c.team===0&&c.lane==='top').length,24)
})
test('a bot-only winner can exploit a damaged post and leaves a human team the choice',()=>{
  for(const human of [false,true]){
    const {g,p,b}=win()
    for(const q of g.players)q.bot=true
    p.bot=!human
    g.siegeLanes[1].bottom.towers[0].hp=1
    g.time=141;tickBell(g,dt)
    assert.equal(prizeLane(b),human?'top':'bottom')
  }
})
test('meeting the exact allied engine respects danger, loss, life and the previous pin',()=>{
  const {g,p}=win()
  const c=launch(g)[0]
  c.bellEngine=true
  const trip=createLaneTravel()
  assert(trip.pin(g,p,'bottom'))
  for(const other of [false,true]){
    c.team=+other
    assert.equal(trip.meetEngine(g,p,p,c.id),!other)
  }
  c.team=p.team
  assert(trip.meetEngine(g,p,p,c.id))
  assert.equal(trip.engine,c.id)
  assert.match(roadCard(g,p,trip,true,false,'M').title,/Engine/)
  assert.equal(trip.steer(g,p,{x:c.x+4,z:c.z}),null)
  assert.equal(trip.notice.reason,'alongside')
  assert.equal(trip.pinned(g,p),'bottom')
  assert(trip.meetEngine(g,p,p,c.id))
  c.hp=0
  assert.equal(trip.steer(g,p),null)
  assert.equal(trip.notice.reason,'engineLost')
  c.hp=180
  assert(trip.meetEngine(g,p,p,c.id))
  p.deaths++
  assert.equal(trip.steer(g,p),null)
  Object.assign(g.players[5],{x:p.x+4,z:p.z})
  assert(!trip.meetEngine(g,p,p,c.id))
  assert.equal(trip.notice.reason,'danger')
})
for(const team of [0,1])for(const lane of ['top','mid','bottom'])test('a pinned '+lane+' route on side '+team+' follows both barracks, shared inner posts and the second wave',()=>{
  const {g,p}=win(team)
  const enemy=1-team,row=g.siegeLanes[enemy][lane],trip=createLaneTravel()
  trip.pin(g,p,lane)
  const call=()=>personalOrder(g,p,lane),hint=()=>roadCard(g,p,trip,true,false,'M').hint
  assert.equal(call().tower,row.towers[0])
  for(const t of row.towers)t.hp=0
  assert.match(hint(),/Barracks · 2/)
  row.racks[1].shieldOpen=true
  assert.equal(call().base.point,row.racks[1])
  row.racks[1].hp=0
  assert.match(hint(),/Barracks · 1/)
  row.racks[0].hp=0
  assert.match(hint(),/Inner towers · 2/)
  for(const b of g.structures)if(b.team===enemy&&b.tier===4)b.hp=0
  assert.equal(call().base.point,g.sockets[enemy])
  assert.match(hint(),/Ancient 100%/)
  g.sockets[enemy].ancientAwaitingWave=true
  assert.match(hint(),/newer wave/)
  assert.match(roadCard(g,p,trip,true,true,'M').hint,/otra oleada/)
})
test('map planning is opt-in solo Assault, divides fixed steps by four and never stores catch-up ticks',()=>{
  for(const mode of ['practice','private','unranked'])for(const variant of ['ancient-assault','tower-race']){
    const room={mode,variant,game:{phase:'live'}},slot={delta:true}
    const count=n=>Array.from({length:n},()=>!waitForMapBeat(slot)).filter(Boolean).length
    assert.equal(count(8),8)
    setMapPace(room,slot,true)
    assert.equal(count(64),mode==='practice'&&variant==='ancient-assault'?16:64)
    setMapPace(room,slot,false)
    assert.equal(count(8),8)
    room.paused=true;setMapPace(room,slot,true)
    assert.equal(count(8),8)
  }
})
test('a runner can leave either bank for any allied prize, including the south pocket',()=>{
  for(const opens of [120,240])for(const team of [0,1])for(const lane of ['top','mid','bottom']){
    const {g,p}=win(team)
    g.time=opens;g.riverBell=null;tickBell(g,dt)
    const b=g.riverBell
    Object.assign(p,{x:b.x,z:b.z})
    for(let i=0;i<256;i++){g.time+=dt;g.tick++;tickBell(g,dt)}
    assert(directBell(g,p,{opens,lane}))
    g.nextWave=g.time=b.launch;g.waveNumber=opens/30+1;tickSiege(g,0)
    const s={...snapshot(g,p.id),variant:g.variant,matchId:g.matchId}
    const c=s.creeps.find(u=>u.bellOpens===opens)
    assert.equal(c.lane,lane)
    const trip=createLaneTravel(),owner=s.players.find(u=>u.id===p.id)
    assert(trip.meetEngine(s,owner,owner,c.id),[opens,team,lane].join('/'))
    const m=trip.steer(s,owner)
    assert(Number.isFinite(m.mx)&&Number.isFinite(m.mz)&&Math.hypot(m.mx,m.mz)>.2)
    owner.lastDamaged=g.time
    assert.equal(trip.steer(s,owner),null)
    assert.equal(trip.notice.reason,'danger')
  }
})
