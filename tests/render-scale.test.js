import assert from 'node:assert/strict'
import test from 'node:test'
import {createRenderScale,renderRatio} from '../client/render-scale.js'

test('large displays are budgeted by area without changing the viewport or oversampling small low-quality windows',()=>{
  const area=(w,h,dpr,preset,step=0)=>Math.round(w*h*renderRatio(w,h,dpr,preset,step)**2)
  assert.equal(area(1920,1080,1,'competitive'),1920*1080)
  assert.equal(area(3840,2160,1,'competitive'),2560*1440)
  assert.equal(area(1280,720,1.5,'competitive'),1920*1080)
  assert.equal(area(1366,768,1,'low'),Math.round(1366*768*.7))
  assert.equal(area(2160,3840,2,'low'),1036800)
  assert.equal(area(667,375,3,'low',2),667*375)
  for(const preset of ['low','competitive'])for(const dpr of [.8,1,2,3]){
    const steps=[0,1,2,3,4].map(step=>renderRatio(1600,900,dpr,preset,step))
    assert(steps.every((ratio,i)=>ratio>0&&ratio<=(steps[i-1]??dpr)))
    assert.equal(renderRatio(1600,900,dpr,preset),renderRatio(900,1600,dpr,preset))
  }
})

test('a sustained stall can recover even when every new frame took over 300 ms',()=>{
  const scale=createRenderScale()
  let now=0
  const frame=(dt,active=true)=>scale.sample(now+=dt,active)
  frame(16)
  for(const duration of [602,692,608,651])frame(duration)
  assert.equal(scale.step,3)
  assert.equal(renderRatio(1280,720,1,'competitive',scale.step)*1280,896)
  for(const duration of [343,285,238,294])frame(duration)
  assert.equal(scale.step,4)
  assert.equal(renderRatio(1280,720,1,'competitive',scale.step)*1280,576)
  for(let i=0;i<160;i++)frame(50)
  assert.equal(scale.step,4)
  // Preserve headroom for a full eight seconds before restoring a tier.
  for(let i=0;i<319;i++)frame(25)
  assert.equal(scale.step,4)
  assert.equal(frame(25),true)
  assert.equal(scale.step,3)
  for(let i=0;i<320;i++)frame(25)
  assert.equal(scale.step,2)
  for(let i=0;i<1000;i++)frame(16)
  assert.equal(scale.step,0)
})

test('interruptions and a brief cluster of slow frames cannot trigger emergency scaling',()=>{
  const s=createRenderScale()
  let now=0
  const frame=(dt,active=true)=>s.sample(now+=dt,active)
  frame(16)
  for(const gap of [()=>frame(590,false),()=>frame(2900),()=>frame(16),()=>s.reset()]){
    for(let i=0;i<3;i++)frame(510)
    gap()
    assert.equal(s.step,0)
  }
  for(let i=0;i<100;i++)frame(180,false)
  assert.equal(s.step,0)
  for(const [w,h] of [[375,667],[1920,1080],[2048,2048],[3840,1600]]){
    for(const level of [3,4]){
      const r=renderRatio(w,h,3,'low',level)
      assert.equal(r,renderRatio(h,w,3,'low',level))
      assert(r<=renderRatio(w,h,3,'low',level-1))
    }
  }
})

test('gameplay must run slowly for whole windows, isolated hitches and menu time never lower detail',()=>{
  const s=createRenderScale()
  let now=1
  const run=(n,dt,active=true)=>{
    let changes=0
    for(let i=0;i<n;i++)if(s.sample(now+=dt,active))changes++
    return changes
  }
  run(120,16)
  run(1,250)
  run(180,16)
  run(150,60,false)
  run(1,1100)
  run(48,40)
  assert.equal(s.step,0)
  run(1,33,false)
  run(49,40)
  assert.equal(s.step,0)
  assert.equal(run(55,40),2)
  assert.equal(s.step,2)
  run(1,1200)
  run(245,16)
  run(10,100,false)
  run(485,16)
  assert.equal(s.step,2)
  assert.equal(run(30,16),1)
  assert.equal(s.step,1)
  run(510,16)
  assert.equal(s.step,0)
  run(130,50)
  s.reset()
  assert.equal(s.step,0)
})
