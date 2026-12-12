import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {heightAt,WATER_HEIGHT} from '../game/map.js'
import {dryBasin} from '../client/river-audio.js'
import {createLanePathArt,visitLaneMarks} from '../client/lane-path-art.js'

function marks(start,route,reduced=false){
  const result=[]
  visitLaneMarks(start,route,reduced,(x,z,u,v,opacity)=>result.push({x,z,u,v,opacity}))
  return result
}

test('lane marks follow each real turn and remain on the ground as waypoints are consumed',()=>{
  const start={x:0,z:0},corner={x:4,z:0},end={x:4,z:7}
  const a=marks(start,[corner,corner,end])
  assert(a.some(m=>m.x<4)&&a.some(m=>m.z>0))
  for(const m of a){
    assert(m.x+m.z>1.85&&m.x+m.z<10)
    assert(m.opacity>0&&m.opacity<=1)
    if(m.z===0)assert.deepEqual([m.u,m.v],[1,0])
    else assert.deepEqual([m.x,m.u,m.v],[4,0,1])
  }
  const b=marks(corner,[end])
  for(const m of a.filter(m=>m.z>2))assert(b.some(n=>n.x===m.x&&n.z===m.z))
  const straight=[{x:25,z:0}]
  const first=marks(start,straight),advanced=marks({x:.2,z:0},straight)
  assert(first.length>=3)
  for(const m of first.filter(m=>m.x>2.2))assert(advanced.some(n=>Math.abs(n.x-m.x)<1e-9))
  assert(marks(start,straight,true).length<first.length)
})

test('no marks beyond short routes or on an absent or invalid path',()=>{
  const p={x:1,z:2}
  for(const route of [null,[],[p],[{x:1,z:3}],[{x:NaN,z:0}],[{x:Infinity,z:2}]]){
    assert.deepEqual(marks(p,route),[])
  }
})

test('one depth-tested translucent mesh follows height and water, clears with hints or travel and disposes',()=>{
  const scene=new T.Scene(),art=createLanePathArt(scene),mesh=scene.getObjectByName('Lane path')
  assert.equal(scene.children.length,1)
  assert.equal(mesh.visible,false)
  assert(mesh.material.depthTest&&!mesh.material.depthWrite&&mesh.material.transparent&&mesh.material.forceSinglePass)
  const pose={x:-4,z:0,laneRoute:[{x:14,z:0}],tooltips:true}
  art.update(pose,false)
  assert(mesh.visible)
  const geometry=mesh.geometry,positions=geometry.getAttribute('position')
  assert(geometry.drawRange.count>0&&geometry.drawRange.count<=positions.count)
  let wet=false
  for(let i=0;i<geometry.drawRange.count;i++){
    const x=positions.getX(i),z=positions.getZ(i),ground=heightAt(x,z)
    const water=ground<WATER_HEIGHT&&!dryBasin({x,z})
    wet ||= water
    assert(Math.abs(positions.getY(i)-(water?WATER_HEIGHT:ground)-.064)<.00001)
  }
  assert(wet)
  art.update({...pose,tooltips:false},false);assert(!mesh.visible)
  art.update(pose,true);assert(mesh.visible)
  art.update({...pose,laneRoute:[]},false);assert(!mesh.visible)
  art.update(pose,false);assert(mesh.visible)
  art.update(null);assert(!mesh.visible)
  art.dispose();assert.equal(scene.children.length,0)
})
