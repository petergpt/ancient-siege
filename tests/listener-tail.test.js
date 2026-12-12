import assert from 'node:assert/strict'
import test from 'node:test'
import {createAudio} from '../client/audio.js'
import {heightAt} from '../game/map.js'

function mixerProbe(t) {
  let now=0
  const notes=[]
  const param=()=>({value:0,ramps:[],setValueAtTime(v){this.value=v},exponentialRampToValueAtTime(){},
    linearRampToValueAtTime(v,at){this.ramps.push([v,at])},setTargetAtTime(){},cancelScheduledValues(){}})
  const node=()=>({to:null,connect(other){this.to=other},disconnect(){this.to=null}})
  const source=kind=>({...node(),kind,frequency:param(),start(at=now){this.startAt=at;notes.push(this)},
    stop(at=now){this.stopAt=at}})
  const speaker=node()
  class Context {
    state='running';sampleRate=100;destination=speaker
    get currentTime(){return now}
    createGain(){return {...node(),gain:param()}}
    createDynamicsCompressor(){return {...node(),threshold:param(),ratio:param()}}
    createBiquadFilter(){return {...node(),frequency:param(),gain:param(),Q:param()}}
    createStereoPanner(){return {...node(),pan:param()}}
    createBuffer(){return {getChannelData:()=>new Float32Array(200)}}
    createBufferSource(){return source('noise')}
    createOscillator(){return source('oscillator')}
    close(){return Promise.resolve()}
  }
  const old=Object.getOwnPropertyDescriptor(globalThis,'AudioContext')
  Object.defineProperty(globalThis,'AudioContext',{configurable:true,value:Context})
  t.after(()=>{if(old)Object.defineProperty(globalThis,'AudioContext',old);else delete globalThis.AudioContext})
  const mixer=createAudio()
  mixer.set({voice:false,captions:false})
  mixer.unlock()
  t.after(()=>mixer.dispose())
  const point=(id,x,z)=>({id,x,z,y:heightAt(x,z)+1.62,yaw:0})
  const owner=point('p2',60,-60),ally=point('p0',-60,60)
  const view=(p,matchTime=4)=>mixer.update(p,Infinity,matchTime,true,[],[],[],p.id,'match','p2')
  function record(fn){const index=notes.length;fn();return notes.slice(index)}
  const play=(type,p,receiver=owner)=>record(()=>mixer.event({type,weapon:'rifle',actor:'p7',x:p.x+5,y:p.y,z:p.z},receiver))
  function chain(note){const path=[];for(let n=note;n;n=n.to)path.push(n);return path}
  return {mixer,owner,ally,view,play,record,chain,speaker,setTime:v=>{now=v}}
}

test('handoff cancels future arrivals, briefly releases a sounding bed, and leaves public and new-ear routes intact',t=>{
  const h=mixerProbe(t)
  h.view(h.owner)
  const arrival=h.play('arrival',h.owner)
  assert.deepEqual(arrival.map(s=>s.startAt),[0,0,.5,1])
  const originalStops=arrival.map(s=>s.stopAt)
  const publicWave=h.play('wave',h.owner)
  const publicStops=publicWave.map(s=>s.stopAt)
  h.setTime(.875)
  h.view(h.owner,4.875)
  assert.deepEqual(arrival.map(s=>s.stopAt),originalStops)
  h.view(h.ally,4.875)
  assert.equal(arrival[0].stopAt,.879)
  assert.ok(h.chain(arrival[0]).some(n=>n.gain?.ramps.some(([v,at])=>v===0&&at===.879)))
  assert.equal(arrival[3].stopAt,.875)
  assert.equal(arrival[3].to,null)
  assert.deepEqual(publicWave.map(s=>s.stopAt),publicStops)
  assert(publicWave.every(s=>h.chain(s).at(-1)===h.speaker))
  assert.deepEqual(h.play('arrival',h.owner,h.ally),[])
  const fresh=h.play('arrival',h.ally,h.ally)
  assert.equal(fresh[3].startAt,1.875)
  assert(fresh.every(s=>h.chain(s).at(-1)===h.speaker))
  h.setTime(.885)
  h.view(h.ally,4.885)
  assert(fresh.every(s=>s.stopAt>.885))
})

test('local gunshot noise and oscillator tails stop on a clock rewind and an explicit same-seat transport reset',t=>{
  const h=mixerProbe(t)
  h.view(h.owner)
  const local=h.play('shot',h.owner)
  const centered=h.record(()=>h.mixer.shot('rifle',null))
  const centeredStops=centered.map(s=>s.stopAt)
  assert(local.some(s=>s.kind==='noise'&&s.startAt===.009))
  h.setTime(.005)
  h.view(h.owner,3)
  assert(local.every(s=>s.stopAt<=.009000001))
  assert(local.filter(s=>s.startAt>.005).every(s=>s.to===null&&s.stopAt===.005))
  assert.deepEqual(centered.map(s=>s.stopAt),centeredStops)
  const after=h.play('shot',h.owner)
  h.setTime(.006)
  h.mixer.stopSpatial()
  assert(after.every(s=>s.stopAt<=.010000001))
  const resumed=h.play('shot',h.owner)
  assert(resumed.every(s=>h.chain(s).at(-1)===h.speaker))
  assert(resumed.some(s=>s.stopAt>.05))
})

test('terrain contacts require a fresh precise participant receipt and use its actual point for own and other shots',t=>{
  const h=mixerProbe(t),p={...h.owner,hp:100}
  const listen=(time,gen)=>h.mixer.update(p,Infinity,time,true,[],[],[],p.id,'match',p.id,gen)
  const impact={id:111,t:4.1,type:'impact',actor:p.id,material:'wood',x:p.x+5,y:p.y,z:p.z}
  const play=e=>h.record(()=>h.mixer.event(e,p,()=>assert.fail('material audio must not infer a source'),'match',p.id))
  listen(4,2)
  assert.deepEqual(play({...impact,t:4}),[])
  listen(4.1,2)
  for(const [material,actor,count] of [['wood',p.id,4],['trunk','p7',3],['stone','p7',3]]){
    const notes=play({...impact,material,actor})
    assert.equal(notes.length,count)
    assert.ok(notes.every(n=>h.chain(n).some(node=>node.pan?.value>0)))
  }
  for(const change of [{x:undefined},{y:NaN},{z:Infinity},{occluded:true},{actor:undefined},{id:undefined},
      {material:'flesh'},{material:'shield'},{x:p.x+39},{t:4.101},{t:3.99}]){
    assert.deepEqual(play({...impact,...change}),[])
  }
  h.mixer.set({reducedMotion:true,mono:true})
  const reduced=play(impact)
  assert.equal(reduced.length,3)
  assert.ok(reduced.every(n=>h.chain(n).some(node=>node.pan?.value===0)))
  h.mixer.set({muted:true})
  assert.deepEqual(play(impact),[])
  h.mixer.set({muted:false,volume:0})
  assert.deepEqual(play(impact),[])
})

test('ear, transport and clock baselines suppress retained terrain contacts and release their old panner',t=>{
  const h=mixerProbe(t),owner={...h.owner,hp:92},ally={...h.ally,hp:75}
  const listen=(p,time,gen)=>h.mixer.update(p,Infinity,time,true,[],[],[],p.id,'match',owner.id,gen)
  const strike=(p,time)=>h.record(()=>h.mixer.event({id:10,type:'impact',actor:'p7',material:'wood',
    t:time,x:p.x+1,y:p.y,z:p.z},p,()=>null,'match',owner.id))
  listen(owner,4,1)
  listen(owner,4.1,1)
  const prior=strike(owner,4.1)
  assert.equal(prior.length,4)
  h.setTime(.01)
  listen(ally,4.12,1)
  assert.ok(prior.every(note=>note.stopAt<=.01400001))
  assert.deepEqual(strike(ally,4.1),[])
  listen(ally,4.17,1)
  assert.equal(strike(ally,4.17).length,4)
  listen(ally,4.2,2)
  assert.deepEqual(strike(ally,4.17),[])
  listen(ally,4.25,2)
  assert.equal(strike(ally,4.25).length,4)
  h.mixer.stopSpatial()
  assert.deepEqual(strike(ally,4.25),[])
  listen(ally,4.3,2)
  assert.deepEqual(strike(ally,4.25),[])
  listen(ally,5.1,2)
  assert.deepEqual(strike(ally,5.06),[])
  listen(ally,3,2)
  assert.deepEqual(strike(ally,2.99),[])
  // The delayed observer and postmatch reconstruction never supply a participant generation.
  listen(ally,3.1,undefined)
  listen(ally,3.2,undefined)
  assert.deepEqual(strike(ally,3.2),[])
})

test('an admitted ally step takes its bearing from the displayed view while range, gain and throttling stay with the receiver',t=>{
  const h=mixerProbe(t),ear=h.ally,bus=new EventTarget(),captions=[]
  const originalWindow=globalThis.window
  globalThis.window=bus
  t.after(()=>{if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow})
  bus.addEventListener('siege:caption',e=>captions.push(e.detail))
  h.mixer.set({captions:true})
  let wall=1000
  t.mock.method(performance,'now',()=>wall)
  const step=(dx,dz)=>h.record(()=>h.mixer.event({type:'step',actor:'p7',x:ear.x+dx,y:ear.y,z:ear.z+dz},ear))
  const pan=note=>h.chain(note).find(n=>n.pan).pan.value

  h.view(ear)
  const raw=step(-5,5.1)
  const rawPan=pan(raw[0])
  assert.equal(captions[0].direction,'behind')
  wall+=1000
  h.view({...ear,displayed:{x:ear.x+.1,y:ear.y,z:ear.z+.03,yaw:-.1}})
  const aligned=step(-5,5.1)
  assert.equal(captions[1].direction,'left')
  assert.equal(captions[1].intensity,captions[0].intensity)
  assert.equal(aligned.length,raw.length)
  assert.ok(pan(aligned[0])<rawPan)
  assert.equal(pan(raw[0]),rawPan)

  wall+=10
  h.view(ear)
  assert.equal(step(-5,5.1).length,raw.length)
  assert.equal(captions.length,2)

  wall+=1000
  h.view({...ear,displayed:{...ear,x:ear.x+.25}})
  assert.deepEqual(step(17.05,0),[])
  assert.equal(captions.length,2)
  assert.equal(step(-1.9,0).length,raw.length)
  assert.equal(captions[2].direction,'')
})

test('overhead pans and captions by screen direction with the same range and gain as the ground ear',t=>{
  const h=mixerProbe(t),bus=new EventTarget(),captions=[]
  const saved=globalThis.window
  globalThis.window=bus
  t.after(()=>{if(saved===undefined)delete globalThis.window;else globalThis.window=saved})
  bus.addEventListener('siege:caption',e=>captions.push(e.detail))
  h.mixer.set({captions:true})
  const shot=()=>h.play('shot',h.owner)
  const pan=notes=>h.chain(notes[0]).find(n=>n.pan).pan.value
  h.view({...h.owner,yaw:Math.PI})
  assert.ok(pan(shot())<-.9)
  assert.equal(captions[0].direction,'left')
  h.view({...h.owner,yaw:Math.PI,overhead:true})
  assert.ok(pan(shot())>.9)
  assert.equal(captions[1].direction,'right')
  assert.equal(captions[1].listeningEye.overhead,true)
  assert.notEqual(captions[1].listeningEye,captions[0].listeningEye)
  assert.equal(captions[1].intensity,captions[0].intensity)
  h.view({...h.owner,yaw:-Math.PI/2,overhead:true})
  assert.ok(pan(shot())>.9)
  assert.equal(captions.length,2,'rotating aim does not renew a caption')
  const far={...h.owner,x:h.owner.x+12.1}
  assert.deepEqual(h.play('step',far),[],'the overhead ear still has the 17 m step limit')
  h.view({...h.owner,yaw:Math.PI})
  assert.ok(pan(shot())<-.9)
  assert.equal(captions[2].direction,'left')
})
