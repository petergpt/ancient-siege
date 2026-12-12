import assert from 'node:assert/strict'
import test from 'node:test'
import {BUILDINGS,LIMIT,SOCKETS} from '../game/map.js'
import {tacticalMap} from '../client/map-hud.js'

const towers = BUILDINGS.filter(s => s.type === 'tower')
const outers = towers.filter(s => s.tier === 1)
const projection = (size, coordinate) => size * .035 + (coordinate + LIMIT) * (size * .93 / (2 * LIMIT))

// Keep the marks and text that were actually painted to the foreground canvas.
// Map tiles use a separate canvas, just as they do in the client.
function mapCanvas(clientWidth) {
  let path = []
  const shapes = [], labels = [], attrs = new Map()
  const ink = {
    beginPath(){path=[]},
    moveTo(x,y){path.push([x,y])},
    lineTo(x,y){path.push([x,y])},
    arc(x,y,r){path.push([x,y,r])},
    stroke(){shapes.push({kind:'stroke',color:this.strokeStyle,path:[...path]})},
    fill(){shapes.push({kind:'fill',color:this.fillStyle,path:[...path]})},
    fillRect(x,y,w,h){shapes.push({kind:'rect',color:this.fillStyle,x,y,w,h})},
    fillText(text,x,y){labels.push({text,x,y,font:this.font})},
    measureText(text){return {width: text.length*(parseFloat(this.font?.match(/([\d.]+)px/)?.[1]) || 12)*.62}},
    createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},
  }
  const context = new Proxy(ink,{get:(target,key)=>target[key]??(()=>{})})
  const node = {clientWidth,width:0,height:0,getContext:()=>context,shapes,labels,
    getAttribute:key=>attrs.get(key)??null,setAttribute:(key,value)=>attrs.set(key,value)}
  ink.canvas = node
  return node
}
function installCanvas(t) {
  const previous = globalThis.document
  globalThis.document = {createElement:()=>mapCanvas(382)}
  t.after(()=>{if(previous===undefined)delete globalThis.document;else globalThis.document=previous})
}
function fixture(tower) {
  const owner = {id:'p7',team:tower.team,bot:false,hp:100,x:0,z:0,yaw:0}
  const state = {observerId:owner.id,variant:'regular',mode:'private',phase:'live',time:10,
    field:[],sockets:[],players:[owner],structures:towers.map(s=>({...s,hp:200,shieldOpen:true}))}
  return {owner,state}
}
function render(node,state,owner,large,pressure,lang='en',observer=false) {
  node.shapes.length=0;node.labels.length=0
  tacticalMap(node,state,owner,large,observer,lang,null,false,pressure)
  return node.shapes.find(mark=>mark.kind==='fill'&&mark.color==='#ffd170')
}

test('static pressure triangle, lane and accessible label identify only the authorized outer on both maps',t=>{
  installCanvas(t)
  for(const tower of outers){
    const {owner,state}=fixture(tower)
    const lane={top:'Superior',mid:'Central',bottom:'Inferior'}[tower.lane]
    const item={tower:tower.id,lane:tower.lane,text:'Ataque en T1 · '+lane}
    for(const [large,width] of [[false,111.6],[true,382],[true,640]]){
      const node=mapCanvas(width), size=large?640:216
      const badge=render(node,state,owner,large,item,'es')
      assert(badge)
      assert(node.labels.some(label=>label.text===lane.toUpperCase()+' T1'))
      assert(node.getAttribute('aria-label').includes(item.text))
      const tx=projection(size,tower.x),tz=projection(size,tower.z)
      const stem=node.shapes.find(mark=>mark.kind==='stroke'&&mark.color==='#ffd170')
      assert(Math.hypot(stem.path[0][0]-tx,stem.path[0][1]-tz)<1e-8)
      assert.equal(badge.path.length,3)
      const xs=badge.path.map(p=>p[0]),ys=badge.path.map(p=>p[1])
      const loX=Math.min(...xs),hiX=Math.max(...xs),loY=Math.min(...ys),hiY=Math.max(...ys)
      assert(loX>0&&loY>0&&hiX<size&&hiY<size)
      assert((hiX-loX)*width/size>=9&&((hiY-loY)*width/size)>=7.8)
      // Two dark cutouts form the exclamation mark independently of team color.
      const glyphs=node.shapes.filter(p=>p.kind==='rect'&&p.color==='#211a14'&&p.x>loX&&p.x<hiX&&p.y>loY&&p.y<hiY)
      assert.equal(glyphs.length,2)
      const square=node.shapes.find(p=>p.kind==='rect'&&Math.abs(p.x+p.w/2-tx)<1e-6&&Math.abs(p.y+p.h/2-tz)<1e-6)
      assert(square&&node.shapes.indexOf(square)>node.shapes.indexOf(badge))
      for(const adjacent of [...towers.filter(s=>s!==tower),...SOCKETS]){
        const ax=projection(size,adjacent.x),az=projection(size,adjacent.z)
        const deltaX=Math.max(loX-ax,0,ax-hiX),deltaZ=Math.max(loY-az,0,az-hiY)
        assert(Math.hypot(deltaX,deltaZ)>(large?7:10.8),tower.id+' crowds '+(adjacent.id||'socket'))
      }
      const first=structuredClone(badge)
      state.time+=1
      assert.deepEqual(render(node,state,owner,large,item,'es'),first)
      const english={...item,text:tower.lane+' T1 under attack'}
      assert(render(node,state,owner,large,english))
      assert(node.labels.some(label=>label.text===tower.lane.toUpperCase()+' T1'))
      assert(node.getAttribute('aria-label').includes(english.text))
      assert.equal(render(node,state,owner,large,null),undefined)
      assert(!node.getAttribute('aria-label').includes(english.text))
    }
  }
})

test('an open shield alone, an obsolete tower, or a foreign or inactive owner produces no pressure mark',t=>{
  installCanvas(t)
  const tower=outers[0],{owner,state}=fixture(tower)
  const item={tower:tower.id,lane:tower.lane,text:'Bottom T1 under attack'}
  const node=mapCanvas(382)
  const quiet=(s,me,offer,observer=false)=>{
    assert.equal(render(node,s,me,false,offer,'en',observer),undefined)
    assert(!node.getAttribute('aria-label').includes(item.text))
  }
  quiet(state,owner,undefined);quiet(state,owner,null)
  for(const replacement of [{tower:'unknown'},{tower:towers.find(s=>s.tier===2).id},
    {tower:outers.find(s=>s.team!==owner.team).id},{lane:'not-a-lane'},{text:''}])quiet(state,owner,{...item,...replacement})
  for(const change of [{hp:0},{tier:2},{type:'barracks'},{team:1-owner.team},{lane:'bogus'},{x:NaN}]){
    quiet({...state,structures:state.structures.map(s=>s.id===tower.id?{...s,...change}:s)},owner,item)
  }
  quiet({...state,structures:[]},owner,item)
  for(const change of [{variant:'tower-race'},{variant:'lane-camp'},{variant:'loadout'},{variant:'loadout-6v6'},
    {lesson:{}},{range:{}},{mode:'training'},{mode:'range'},{mode:'tour'},{phase:'assembly'},{phase:'ended'},
    {paused:true},{result:{}},{observerId:'p2'},{players:[]}]){
    quiet({...state,...change},owner,item)
  }
  for(const change of [{hp:0},{connected:false},{bot:true},{team:1-owner.team}]){
    quiet({...state,players:[{...owner,...change}]},owner,item)
    quiet(state,{...owner,...change},item)
  }
  quiet(state,owner,item,true)
  for(const mode of ['private','practice','unranked'])assert(render(node,{...state,mode},owner,false,item))
})

test('the pressure map preserves the fallen-road key, inner defense, open tower square and selected route',t=>{
  installCanvas(t)
  const tower=outers.find(t=>t.team===1&&t.lane==='mid'), {state,owner}=fixture(tower)
  const inner=towers.find(t=>t.team===1&&t.tier===4)
  const fallen=towers.find(t=>t.team===0&&t.lane==='top'&&t.tier===2)
  const ally={id:'p8',name:'Stitch',team:1,bot:true,hp:100,x:inner.x+2,z:inner.z-1}
  state.players.push(ally)
  state.structures.find(s=>s.id===fallen.id).hp=0
  state.defenseAlly={actor:ally.id,tower:inner.id}
  const waypoint={kind:'supply',label:'Supply',distance:24,bearing:'E',points:[tower],destination:tower}
  const item={tower:tower.id,lane:tower.lane,text:'Mid T1 under attack'}
  for(const large of [false,true]){
    const node=mapCanvas(large?382:111.6)
    tacticalMap(node,state,owner,large,false,'en',waypoint,false,item)
    const description=node.getAttribute('aria-label')
    assert.match(description,/Mid T1 under attack/)
    assert.match(description,/Fallen towers: Radiant top T2/)
    assert.match(description,/Stitch defending Dire/)
    assert.match(description,/Waypoint Supply/)
    const placement=node.shapes.findIndex(p=>p.kind==='fill'&&p.color==='#ffd170')
    const fall=node.shapes.findIndex(p=>p.kind==='stroke'&&p.color==='#191d20')
    const defense=node.shapes.findIndex(p=>p.kind==='fill'&&p.color==='#82f6df')
    const route=node.shapes.findIndex(p=>p.kind==='stroke'&&p.color==='#b0e7f2')
    assert(placement>=0&&placement<fall&&placement<defense&&placement<route)
  }
})
