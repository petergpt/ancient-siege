import assert from 'node:assert/strict'
import test from 'node:test'
import {createAudio} from '../client/audio.js'
import {heightAt} from '../game/map.js'

test('muted mix delivers fresh local cues in the new ear at its actual position before the rest of the frame',t=>{
  const events=[],eyes=[],bus=new EventTarget()
  const original=globalThis.window
  globalThis.window=bus
  t.after(()=>{if(original===undefined)delete globalThis.window;else globalThis.window=original})
  bus.addEventListener('siege:caption',e=>events.push(e.detail))
  let now=1000
  t.mock.method(performance,'now',()=>now)
  const mix=createAudio(eye=>eyes.push(eye))
  mix.set({captions:true,muted:true})
  const eye=(id,x,z,yaw)=>({id,x,z,y:heightAt(x,z)+1.62,yaw})
  const a=eye('p2',-60,60,0), b=eye('p0',60,-60,Math.PI)
  const update=p=>mix.update(p,Infinity,4,true,[],[],[],p.id,'archive','p2')
  const cue=(type,p)=>({type,x:p.x+6,y:p.y,z:p.z,actor:'p7'})
  update(a)
  mix.event(cue('step',a),a)
  assert.equal(events.at(-1).direction,'right')
  assert.equal(events.at(-1).listeningEye,eyes[0])
  now+=10
  update(a)
  mix.event(cue('step',a),a)
  assert.equal(eyes.length,1)
  assert.equal(events.length,1)
  update(b)
  mix.event(cue('step',a),b)
  assert.equal(events.length,1,'the previous remote source is out of hearing')
  // Opposite yaw, mirrored position: the first new step has the same caption
  // direction inside the old debounce interval, at a site over 160 m away.
  mix.event({...cue('step',b),x:b.x-6},b)
  assert.equal(events[1].direction,'right')
  assert.equal(events[1].listeningEye,eyes[1])
  mix.event(cue('shot',b),b)
  assert.equal(events[2].direction,'left')
  assert.equal(events[2].listeningEye,eyes[1])
  mix.event({type:'wave'},b)
  assert.equal(events[3].listeningEye,undefined)
  update(a)
  assert.notEqual(eyes[2],eyes[0])
  mix.event(cue('step',a),a)
  assert.equal(events[4].listeningEye,eyes[2])
})
