import test from 'node:test'
import assert from 'node:assert/strict'
import {createHoverSampler} from '../client/overhead-hover.js'

test('idle overhead inspection does not repeatedly stall on the same depth pixel',()=>{
  const sampler=createHoverSampler(), cursor={x:.2,y:0}, pan={x:0,z:0}, p={id:'p2',deaths:0,x:-40,z:10}
  const take=(t,zoom=1)=>sampler.inspect(t,cursor,pan,zoom,p)
  assert.equal(take(0),true)
  for(let t=10;t<1000;t+=10)assert.equal(take(t),false)
  cursor.x+=.2
  assert.equal(take(1010),true)
  cursor.y=.2
  assert.equal(take(1020),false)
  assert.equal(take(1061),true)
  pan.x=2
  assert.equal(take(1120),true)
  assert.equal(take(1180,.9),true)
  p.z+=1
  assert.equal(take(1240,.9),true)
  p.deaths++
  assert.equal(take(1241,.9),true)
  sampler.reset()
  assert.equal(take(1242,.9),true)
})
