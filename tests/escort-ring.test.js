import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createGame,snapshot} from '../game/core.js'
import {TOWER_WINDOW} from '../game/tower-window.js'
import {createEscortRing,escortFront} from '../client/escort-ring.js'
import {heightAt} from '../game/map.js'
function arena(){
  const g=createGame({mode:'practice',variant:'ancient-assault'})
  const s={...structuredClone(snapshot(g,g.players[0].id)),variant:'ancient-assault',time:45,phase:'live'}
  const me=s.players[0],t=s.structures.find(b=>b.team!==me.team&&b.lane==='mid'&&b.tier===1)
  Object.assign(me,{x:t.x-24,z:t.z,hp:100})
  return {s,me,t}
}
test('the escort mark is owner-only and goes away on an invalid or distant target',()=>{
  const {s,me,t}=arena()
  assert.equal(escortFront(s,me,t.id),t)
  for(const change of [{phase:'ended'},{variant:'regular'},{paused:true},{result:{}},{observerId:'other'}])
    assert.equal(escortFront({...s,...change},me,t.id),undefined)
  for(const change of [{hp:0},{team:t.team},{x:t.x-37},{flashUntil:s.time+1}])
    assert.equal(escortFront(s,{...me,...change},t.id),undefined)
  assert.equal(escortFront(s,me,'absent'),undefined)
  t.hp=0
  assert.equal(escortFront(s,me,t.id),undefined)
})
test('the ring obeys lane order and the two-barracks rule for the inner towers',()=>{
  const {s,me,t}=arena()
  const second=s.structures.find(b=>b.team===t.team&&b.lane===t.lane&&b.tier===2)
  const inner=s.structures.find(b=>b.team===t.team&&b.tier===4)
  const allowed=b=>escortFront(s,{...me,x:b.x,z:b.z},b.id)
  assert.equal(allowed(second),undefined)
  t.hp=0
  assert.equal(allowed(second),second)
  const racks=s.structures.filter(b=>b.team===t.team&&b.lane===t.lane&&b.type==='barracks')
  racks[0].hp=0
  assert.equal(allowed(inner),undefined)
  racks[1].hp=0
  assert.equal(allowed(inner),inner)
})
test('one depth-tested noninteractive mesh follows the actual escort radius, reuses buffers and disposes',()=>{
  const {t}=arena(),scene=new T.Scene(),ring=createEscortRing(scene),mesh=scene.children[0]
  assert.equal(mesh.visible,false)
  ring.show(t)
  assert.equal(mesh.visible,true)
  assert.equal(ring.target(),t.id)
  assert.equal(mesh.material.depthWrite,false)
  assert.equal(mesh.material.depthTest,true)
  assert.equal(mesh.material.forceSinglePass,true)
  const g=mesh.geometry,pos=g.attributes.position,version=pos.version
  assert.equal(g.drawRange.count,1368)
  ring.show(null)
  assert.equal(ring.target(),null)
  assert.equal(mesh.visible,false)
  ring.show({...t,hp:10})
  assert.equal(pos.version,version)
  ring.show({...t,shieldOpen:true})
  assert.equal(g.drawRange.count,1728)
  assert.equal(pos.version,version+1)
  for(let i=0;i<g.drawRange.count;i++){
    const x=pos.getX(i),z=pos.getZ(i)
    assert.ok(Math.abs(Math.hypot(x-t.x,z-t.z)-TOWER_WINDOW.escort)<.126)
    assert.ok(pos.getY(i)>=heightAt(x,z)-.001)
  }
  let released=0
  for(const obj of [g,mesh.material])obj.addEventListener('dispose',()=>released++)
  ring.dispose()
  assert.equal(released,2)
  assert.equal(scene.children.length,0)
})
test('overhead can show a useful arc without the tower, or pan entirely away and fall back to distance',()=>{
  const {t}=arena(),scene=new T.Scene(),ring=createEscortRing(scene)
  const camera=new T.OrthographicCamera(-2,2,2,-2,.1,100)
  function above(x){
    camera.position.set(x,50,t.z)
    camera.up.set(0,0,-1)
    camera.lookAt(x,0,t.z)
    camera.updateMatrixWorld()
    ring.show(t,camera)
    return ring.target()
  }
  assert.equal(above(t.x+16),t.id)
  assert.equal(above(t.x+32),null)
  assert.equal(above(t.x),null)
  assert.equal(above(t.x-16),t.id)
  ring.dispose()
})
