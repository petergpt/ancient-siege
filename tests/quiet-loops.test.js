import test from 'node:test'
import assert from 'node:assert/strict'
import {observeQuietLoop} from '../scripts/quality/quiet-loops.mjs'

const sample=(s,t,{x=t%2?6:0,z=0,hp=100,moving=true,quiet=true}={})=>{
  const p=Object.freeze({x,z,hp,input:Object.freeze({mx:moving?1:0,mz:0})})
  observeQuietLoop(Object.freeze({time:t}),p,s,quiet)
}
test('matrix flags extended sideways travel that short stall checks miss and merges overlapping windows',()=>{
  const s={}
  for(let t=0;t<45;t++)sample(s,t)
  assert.deepEqual(s.quietLoops,[{start:0,end:44,windows:16,firstWindow:{x:0,z:0,width:6,depth:0,travel:174}}])
  for(let t=46;t<=75;t++)sample(s,t)
  assert.equal(s.quietLoops.length,2)
  assert.equal(s.quietLoops[1].start,46)
})
test('matrix keeps seat samples separate and ignores progress, waits, fights, death and missing seconds',()=>{
  const seats=Array.from({length:7},()=>({}))
  for(let t=0;t<30;t++){
    sample(seats[0],t,{x:t})
    sample(seats[1],t,{z:t})
    sample(seats[2],t,{moving:t<23})
    sample(seats[3],t,{quiet:t!==13})
    sample(seats[4],t,{hp:t===11?0:100})
    if(t!==17)sample(seats[5],t)
    sample(seats[6],t,{moving:t<24,x:t%2?12:0})
  }
  assert(seats.slice(0,6).every(s=>!s.quietLoops))
  assert.equal(seats[6].quietLoops.length,1)
})
