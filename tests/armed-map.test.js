import assert from 'node:assert/strict'
import test from 'node:test'
import { armedMapSites, drawArmedMapSites, syncMapFuseTimers } from '../client/armed-map.js'
import { SOCKETS, LIMIT } from '../game/map.js'
import { homeDefense } from '../client/home-defense.js'

const frame = (time, sockets) => ({ phase:'live', time, sockets })
function socket(team, armedAt = null) {
  const { x, z } = SOCKETS[team]
  return { team, x, z, armedAt, fuseEnd:armedAt === null ? null : armedAt + 35, exposed:true }
}
function privateRead() { throw new Error('Private participant field read by a public site indicator') }
function timerRow(team) {
  const attributes = new Map()
  return { dataset:{ fuseTeam:String(team) }, firstElementChild:{textContent:''},
    lastElementChild:{textContent:'', getAttribute:name=>attributes.get(name) ?? null, setAttribute:(name,value)=>attributes.set(name,value)} }
}

test('armed clocks derive independently from the public deadline, including a late join with no events', () => {
  const radiant = socket(0, 0), dire = socket(1, 7.25)
  Object.defineProperties(radiant, { channel:{get:privateRead}, busy:{get:privateRead}, actor:{get:privateRead} })
  const live = frame(13.421875, [radiant, dire])
  Object.defineProperties(live, { events:{get:privateRead}, players:{get:privateRead}, operator:{get:privateRead} })
  const sites = armedMapSites(live)
  assert.deepEqual(sites.map(s => [s.team,s.seconds,s.readout]), [[0,22,'Radiant Ancient armed · 22 s'],[1,29,'Dire Ancient armed · 29 s']])
  assert.deepEqual(armedMapSites({...live, paused:true}), sites)
  assert.deepEqual(armedMapSites({...live, time:14.421875}).map(s => s.seconds), [21,28])
  assert.deepEqual(armedMapSites(live,'es').map(s => s.title), ['Ancestro de Radiant armado','Ancestro de Dire armado'])
  assert.equal(armedMapSites(frame(35,[radiant,dire])).length,1)
  assert.deepEqual(armedMapSites(frame(-1,[radiant,dire])), [])
})

test('a clear removes that site while exposed structures keep their ordinary defense presentation', () => {
  const clear = socket(0), dire = socket(1,8)
  const current = frame(20,[clear,dire])
  assert.deepEqual(armedMapSites(current).map(s=>s.team), [1])
  assert.equal(homeDefense(current,{team:0}).target,clear)
  assert.equal(homeDefense(current,{team:1}),null)
  Object.defineProperty(clear,'channel',{get:privateRead})
  assert.deepEqual(armedMapSites(frame(28,[clear,socket(1)])),[])
  for (const change of [{phase:'ended'}, {phase:'ended',result:{winner:null,reason:'double detonation'}}, {result:{winner:0}}]) {
    assert.deepEqual(armedMapSites({...frame(20,[socket(0,0),dire]),...change}),[])
  }
})

test('stable screen reader timers can be inspected during a hold, and clear individually without moving focus', () => {
  const rows = [timerRow(0),timerRow(1)], list = { hidden:true, children:rows }
  syncMapFuseTimers(list,armedMapSites(frame(12,[socket(0,0),socket(1,8)])))
  assert.equal(list.hidden,false)
  assert.deepEqual(rows.map(row=>[row.hidden,row.firstElementChild.textContent,row.lastElementChild.textContent]),[
    [false,'Radiant Ancient armed','23 s'], [false,'Dire Ancient armed','31 s']])
  const timer = rows[1].lastElementChild
  syncMapFuseTimers(list,armedMapSites(frame(13.75,[socket(0),socket(1,8)])))
  assert.equal(timer,rows[1].lastElementChild)
  assert.equal(timer.getAttribute('aria-label'),'Dire Ancient armed')
  assert.equal(timer.textContent,'30 s')
  assert.equal(rows[0].hidden,true)
  assert.equal(rows[0].lastElementChild.textContent,'')
  syncMapFuseTimers(list,[])
  assert.equal(list.hidden,true)
  assert.deepEqual(rows.map(row=>row.lastElementChild.textContent),['',''])
})

function measuredContext() {
  const rings=[], labels=[], boxes=[]
  return { rings,labels,boxes, c:{
    save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},stroke(){},fill(){},
    fillRect(x,y,w,h){boxes.push([x,y,w,h])},
    arc(x,y,r){ rings.push([x,y,r]) },measureText(name){return {width:name.length*7.5}},
    fillText(name,x,y){labels.push([name,x,y])},
  }}
}
for(const [name,large,size,width] of [['minimap',false,216,112], ['compact map',true,640,360], ['desktop map',true,640,560]]) {
  test(name+' anchors two distinct public markers without covering its socket center with a filled panel', () => {
    const {c,rings,labels,boxes}=measuredContext()
    const at=q=>size*(.035+.93*(q+LIMIT)/(2*LIMIT))
    const sites=armedMapSites(frame(12.25,[socket(0,0),socket(1,8)]))
    drawArmedMapSites(c,at,sites,large,size,width)
    assert.deepEqual(rings.map(([x,y])=>[x,y]),SOCKETS.map(p=>[at(p.x),at(p.z)]))
    assert.deepEqual(labels.map(row=>row[0]),large?['RADIANT ARMED · 23 s','DIRE ARMED · 31 s']:[])
    assert(boxes.every(([x,y,w,h])=>x>=0&&y>=0&&x+w<=size&&y+h<=size))
    for (const site of sites) assert(boxes.every(([x,y,w,h])=>at(site.x)<x||at(site.x)>x+w||at(site.z)<y||at(site.z)>y+h))
  })
}
