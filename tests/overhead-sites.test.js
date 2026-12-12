import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot} from '../game/core.js'
import {heightAt} from '../game/map.js'
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js'
import {fieldSignal,makeSiteSignal} from '../client/field-view.js'
import {overheadFieldState} from '../client/overhead-visibility.js'
import {addOverheadSites} from '../client/overhead-sites.js'

const visible=(sites,ground=()=>true,inFrame=undefined)=>{
  const out={field:[]}
  addOverheadSites(out,{field:sites,time:5},ground,inFrame)
  return out.field
}
const site=(type,props={})=>({id:'site-'+type,kind:'site',type,x:4,y:1,z:3,charge:1,team:-1,...props})

test('visible fixed signals retain only their current appearance, never occupants, capture progress or upcoming effects',()=>{
  const rows=[
    site('watcher',{owner:0,activeUntil:40,signalUntil:7,progress:1}),
    site('gate',{flareUntil:5.1,destination:'other'}),
    site('rune',{effect:'haste',preview:'illusion',previewAt:120}),
    site('lotus',{charge:2,progress:1}),
    site('bounty',{ownerTeam:1}),
    site('shrine',{progress:2}),
  ]
  const got=visible(rows)
  assert.deepEqual(got.map(r=>r.type),rows.map(r=>r.type))
  assert.equal(got[0].owner,0)
  assert.equal(got[1].flareUntil,5.1)
  assert.equal(got[2].effect,'haste')
  assert.equal(got[3].charge,2)
  for(const row of got){
    for(const key of ['progress','activeUntil','signalUntil','destination','preview','previewAt','ownerTeam'])
      assert(!Object.hasOwn(row,key))
    const node=makeSiteSignal()
    fieldSignal(row,5,node)
    assert(node.visible&&node.userData.fieldIcon.geometry.attributes.position.count>0)
  }
  const [dark]=visible([site('watcher',{owner:1,darkUntil:7})])
  assert.equal(dark.owner,-1)
  const after={field:[]}
  addOverheadSites(after,{field:[site('gate',{flareUntil:5.25})],time:5},()=>true,undefined,5.25)
  assert.deepEqual(after.field,[],'arrival lapses even if a later packet is still in transit')
  assert.deepEqual(visible(rows,()=>false),[])
  assert.deepEqual(visible(rows,()=>undefined),[])
  assert.deepEqual(visible(rows,()=>true,()=>false),[])
  assert.deepEqual(visible([site('gate',{flareUntil:5}),site('shop'),site('camp'),site('watcher',{x:NaN}),
    site('watcher',{active:false}),...['rune','lotus','shrine','bounty'].map(type=>site(type,{charge:0}))]),[])
})

test('a screened lotus does not reveal the count or move the visible flower to the other side',()=>{
  const pool=site('lotus',{charge:2})
  const node=makeSiteSignal()
  for(const first of [true,false]){
    const ground=p=>first?p.x<pool.x:p.x>pool.x
    const [row]=visible([pool],ground)
    assert.equal(row.charge,1)
    fieldSignal(row,5,node)
    const geo=node.userData.fieldIcon.geometry
    geo.computeBoundingBox()
    assert(first?geo.boundingBox.max.x<0:geo.boundingBox.min.x>0)
    if(!first)assert.deepEqual(visible([{...pool,charge:1}],ground),[])
  }
  fieldSignal(pool,5,node)
  const full=node.userData.fieldIcon.geometry
  full.computeBoundingBox()
  assert(full.boundingBox.min.x<0&&full.boundingBox.max.x>0)
})

test('the actual participant wire keeps the site across turns, then withdraws its signal on cover or depletion',()=>{
  const g=createGame({seed:7301}),p=g.players[0],site=g.field.find(f=>f.id==='site-rune-top')
  Object.assign(g,{phase:'live',tick:320,time:5})
  Object.assign(site,{charge:1,effect:'water'})
  Object.assign(p,{x:site.x,z:site.z+4,y:heightAt(site.x,site.z+4),pitch:0})
  let prior
  const encoder=createWireEncoder()
  const receive=()=>{
    g.tick+=4;g.time+=4/64
    const outgoing={...snapshot(g,p.id),matchId:'pool'}
    const packet=JSON.parse(JSON.stringify(encodeState(encoder,outgoing)))
    prior=packet.type==='state'?packet.state:applyStateDelta(prior,packet.delta)
    assert(prior.field.some(f=>f.id===site.id))
    return prior
  }
  const shown=(s,{art=()=>true,ownView=true,move=0}={})=>{
    const me=s.players.find(r=>r.id===p.id)
    const eye={x:me.x+move,y:me.y+1.62,z:me.z,yaw:me.yaw,pitch:0,fov:70,aspect:1.6}
    const out=overheadFieldState(s,p.id,{eye,ownView,now:1000,receivedAt:980,
      opaqueAt:()=>true,groundArtSight:art,inOverheadFrame:(_,row)=>row.id===site.id})
    return !!out?.field.some(f=>f.id===site.id)
  }
  for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]){
    p.yaw=yaw
    assert(shown(receive()),'current visible rune survives the turn')
  }
  assert(!shown(prior,{ownView:false}))
  assert(!shown(prior,{art:()=>false}))
  assert(!shown(prior,{move:.35,art:from=>from.x>p.x+.2}),'the received eye must also see it')
  const veil={id:'veil',kind:'smoke',burst:true,x:site.x,y:site.y+1,z:site.z+2,radius:4,ends:10}
  assert(!shown({...prior,effects:[veil]}))
  site.charge=0
  assert(!shown(receive()))
  site.charge=1
  assert(shown(receive()))
  assert(!shown({...prior,field:[]}))
})
