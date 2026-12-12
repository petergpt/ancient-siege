import test from 'node:test';
import assert from 'node:assert/strict';
import {guardDrawPasses,createDrawRetry} from '../client/draw-recovery.js';

test('a failed native submission propagates after pass cleanup; repeated retries reuse the same render depth',()=>{
  const failure=new Error('native draw failed'),depths=[],draws=[];
  const renderer={
    activeDepth:0,fail:false,
    renderBufferDirect(camera,scene,geo,material,object,group){
      draws.push([camera,scene,geo,material,object,group]);
      if(this.fail)throw failure;
    },
    render(scene,camera){
      depths.push(this.activeDepth++);
      for(const geo of ['terrain','operator','foliage'])this.renderBufferDirect(camera,scene,geo,'mat','mesh','group');
      this.activeDepth--;return 'submitted';
    }
  };
  guardDrawPasses(renderer);
  for(let attempt=0;attempt<4;attempt++){
    renderer.fail=true;
    assert.throws(()=>renderer.render('world','eye'),error=>error===failure);
    assert.equal(renderer.activeDepth,0);
    renderer.fail=false;assert.equal(renderer.render('world','eye'),'submitted');
  }
  assert.deepEqual(depths,Array(8).fill(0));
  assert.equal(draws.length,16);
  assert.deepEqual(draws.at(-1),['eye','world','foliage','mat','mesh','group']);
});

test('an operation outside a scene pass still propagates its original error',()=>{
  const error=new Error('direct error'),renderer={render(){return 9},renderBufferDirect(){throw error}};
  guardDrawPasses(renderer);assert.equal(renderer.render({},{}),9);
  assert.throws(()=>renderer.renderBufferDirect(),v=>v===error);
});

test('explicit retry while still lost reports immediately; subsequent driver restore can succeed',async()=>{
  let lost=true,resets=0;
  const a=createDrawRetry(()=>lost?'context still lost':null,()=>{resets++;},async()=>'ready');
  await assert.rejects(a.attempt(),/context still lost/);assert.equal(resets,0);
  lost=false;assert.equal(await a.attempt(),'ready');assert.equal(resets,1);
});

test('a native loss interrupts an in-flight explicit retry without blocking a second attempt on restored graphics',async()=>{
  let reason=null,release,resets=0,prepares=0;
  const a=createDrawRetry(()=>reason,()=>{resets++;},()=>++prepares===1?new Promise(done=>{release=done;}):'ready');
  const first=a.attempt();assert.equal(a.attempt(),first);await Promise.resolve();
  reason='context lost during preparation';a.interrupt(reason);
  await assert.rejects(first,/lost during preparation/);await assert.rejects(a.attempt(),/lost during preparation/);
  reason=null;assert.equal(await a.attempt(),'ready');release();assert.equal(resets,2);assert.equal(prepares,2);
});

import {firstFrameDelay} from '../client/draw-recovery.js'
import {preparationTasks} from '../client/prepare-graphics.js'
test('a restored seat can finish a long warmup while stalled work and a missing first frame still time out',async()=>{
  let now=1000,progress=0
  const tasks=preparationTasks(()=>{},()=>{progress=now})
  const wait=()=>firstFrameDelay(now,1000,false,progress)
  assert.equal(wait(),45000)
  now=34000
  await tasks.checkpoint()
  now=46000
  assert.equal(wait(),33000)
  now=66000
  await tasks.checkpoint(true)
  now=110999
  await tasks.checkpoint(true,1) // polling an unchanged fence
  assert.equal(wait(),1)
  now++
  assert.equal(wait(),0)
  // Readiness starts its own timer. Later progress cannot extend it.
  assert.equal(firstFrameDelay(70000,66000,true,69000),6000)
  assert.equal(firstFrameDelay(76000,66000,true,75000),0)
})
