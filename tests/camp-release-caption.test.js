import test from 'node:test'
import assert from 'node:assert/strict'
import {createAudio} from '../client/audio.js'

const listener={x:0,y:1.6,z:0,yaw:0}
const owner={id:'p7',team:1}
const release={type:'camp-bolt',id:47048,t:69.90625,tick:6074,x:8,y:1.6,z:0}

function setup(t,settings={}){
  const w=new EventTarget(),old=globalThis.window
  globalThis.window=w
  t.after(()=>{if(old===undefined)delete globalThis.window;else globalThis.window=old})
  const cues=[]
  w.addEventListener('siege:caption',e=>cues.push(e.detail))
  const audio=createAudio()
  audio.set({captions:true,...settings})
  const listen=(eye='p7')=>audio.update(listener,100,70,true,[],[],[],eye,'254458','p7',1)
  listen()
  return {audio,cues,listen}
}

test('the camp release caption uses the existing 19 m 3D mix, including silent settings',t=>{
  const {audio,cues}=setup(t,{muted:true,volume:0,subtitleLanguage:'es'})
  const noTarget=()=>assert.fail('positioned release must not query a target')
  // Anonymous positioned releases are usable. Endpoints and entity IDs add no information to the label.
  audio.event({...release,x:18.99,to:'p7',toX:0,toZ:0},owner,noTarget)
  assert.equal(cues.length,1)
  const {listeningEye,intensity,...labels}=cues[0]
  assert(intensity>0&&intensity<.01)
  assert.deepEqual(listeningEye,{matchId:'254458',ownerId:'p7',eyeId:'p7'})
  assert.deepEqual(labels,{soundType:'camp-bolt',text:'Camp projectile released',spanishText:'Disparo del campamento',direction:'right',category:'creep'})
  for(const out of [{x:-19},{x:0,y:20.61,z:0},{x:0,y:-17.41,z:0}]){
    audio.event({...release,...out},owner,noTarget)
  }
  assert.equal(cues.length,1)
  audio.set({captions:false})
  audio.event({...release,x:-2.1},owner,noTarget)
  assert.equal(cues.length,1)
})

test('camp release location is not reconstructed from a target, entity, endpoint or centered legacy audio',t=>{
  const {audio,cues}=setup(t)
  // The ordinary sound router can receive an older format with no positioned source.
  // Both a successful legacy lookup and a withheld lookup keep bearings unclaimed.
  const drawnTarget={id:'p7',x:8,y:1.6,z:0}
  for(const lookup of [()=>null,()=>drawnTarget])for(const record of [
    {id:1},{to:'p7',toX:0,toZ:5},{entity:'old-neutral'},{target:'p7'},{actor:'p7'},
    {x:NaN,z:2},{x:2,z:NaN},{x:2}
  ])audio.event({type:'camp-bolt',...record},owner,lookup)
  assert.equal(cues.length,0)
  audio.event({...release,x:.5},owner)
  assert.equal(cues.length,1)
  assert.equal(cues[0].direction,'')
})

test('coincident releases share the ordinary row in one bin; a new listening eye has a distinct token',t=>{
  const {audio,cues,listen}=setup(t)
  audio.event(release,owner)
  audio.event({...release,id:47049,x:8.1},owner)
  assert.equal(cues.length,1)
  const firstEye=cues[0].listeningEye
  listen('p6')
  audio.event(release,{id:'p6',team:1})
  assert.equal(cues.length,2)
  assert.notEqual(cues[1].listeningEye,firstEye)
  assert.equal(cues[1].listeningEye.eyeId,'p6')
  listen()
  audio.event(release,owner)
  assert.equal(cues.length,3)
  assert.notEqual(cues[2].listeningEye,firstEye)
})
