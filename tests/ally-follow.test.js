import test from 'node:test'
import assert from 'node:assert/strict'
import {createAllyFollow} from '../client/ally-follow.js'

const owner={id:'p2',team:0,hp:0,deaths:18}
const base={id:'p0',team:0,hp:86,deaths:3,x:1,y:0,z:2,yaw:3.13,pitch:0}
function packet(follower,tick,at,options={}){
  const p={...owner,...options.owner},ally={...base,...options.ally}
  const state={matchId:'one',phase:'live',tick,time:tick/64,players:[p,ally],
    observerId:ally.id,events:[],...options.state}
  follower.receive(state,p,at)
  return ally
}
function follow(){
  const f=createAllyFollow(),a=packet(f,64,100)
  assert.equal(f.sample(a,100),undefined)
  return f
}

test('moving camera uses received endpoints and shortest arc, including a frame timestamp just before receipt',()=>{
  const f=follow(),b=packet(f,68,162.5,{ally:{x:1.3,y:.2,z:1.85,yaw:-3.13,pitch:-.2}})
  assert.deepEqual(f.sample(b,162),{x:1,y:0,z:2,yaw:3.13,pitch:0})
  const mid=f.sample(b,193.75)
  assert(Math.abs(mid.x-1.15)<1e-10&&Math.abs(mid.y-.1)<1e-10&&Math.abs(mid.z-1.925)<1e-10)
  assert(Math.abs(mid.yaw-Math.PI)<1e-10&&mid.pitch===-.1)
  assert.equal(f.sample(b,225),undefined)
  assert.equal(f.sample(b,300),undefined)
  assert.equal(b.x,1.3)
})

test('first actual ally frame uses its current pose after fall; no backward slide before the next packet',()=>{
  const f=createAllyFollow()
  let b
  for(let i=0;i<=16;i++)b=packet(f,64+i*3,100+i*47,{ally:{x:1+i*.06}})
  assert.equal(f.sample(b,860),undefined)
  assert.equal(f.sample(b,873),undefined)
  const c=packet(f,115,900,{ally:{x:2.1}})
  assert(f.sample(c,917).x>=b.x)
})

test('boundaries use the new authorized sample directly and never interpolate from the prior body',()=>{
  for(const option of [
    {owner:{id:'p3'}},{owner:{deaths:19}},{owner:{team:1},ally:{team:1}},
    {state:{matchId:'two'}},{ally:{id:'p1'}},{ally:{deaths:4}},
    {ally:{x:4}},{ally:{y:3}},{state:{events:[{type:'travel_arrived',actor:'p0',tick:67}]}},
    {state:{events:[{type:'aegis_revived',actor:'p0',tick:67}]}},
    {state:{events:[{type:'respawn',actor:'p0',tick:68}]}}
  ]){
    const f=follow(),b=packet(f,68,162.5,{...option,ally:{x:1.1,...option.ally}})
    assert.equal(f.sample(b,178),undefined,JSON.stringify(option))
    assert.equal(f.sample(b,195),undefined)
  }
})

test('invalid or stale samples and long render gaps retire old poses',()=>{
  for(const option of [
    {owner:{hp:100}},{ally:{team:1}},{ally:{hp:0}},{ally:{x:undefined}},
    {ally:{yaw:undefined}},{state:{observerId:'absent'}},{state:{paused:true}},
    {state:{phase:'ended'}},{state:{result:{winner:0}}}
  ]){
    const f=follow(),invalid=packet(f,68,160,option)
    assert.equal(f.sample(invalid,173),undefined)
    const valid=packet(f,71,205,{ally:{x:1.3}})
    assert.equal(f.sample(valid,209),undefined)
  }
  for(const [tick,at] of [[63,150],[64,150],[66,99],[88,150],[68,275]]){
    const f=follow(),b=packet(f,tick,at,{ally:{x:1.35}})
    assert.equal(f.sample(b,at+10),undefined)
  }
  const f=follow()
  const b=packet(f,68,162.5,{ally:{x:1.15}})
  assert(f.sample(b,170))
  const c=packet(f,72,225,{ally:{x:1.3}})
  const d=packet(f,76,287.5,{ally:{x:1.45}})
  const e=packet(f,80,350,{ally:{x:1.6}})
  assert.equal(f.sample(e,359),undefined)
  assert.equal(f.sample(c,360),undefined)
  assert.equal(f.sample(d,360),undefined)
  f.clear()
  assert.equal(f.sample(e,365),undefined)
})

test('consecutive three- and four-tick deliveries keep the moving eye on a bounded continuous clock',()=>{
  const f=createAllyFollow(), step=1000/60, metresPerTick=4.8/64
  // Include the authentic 67ms then 35ms callback spacing at F010C8 #4866.
  const received=[[64,0],[67,47],[70,94],[73,141],[77,208],[80,243],
    [83,290],[86,337],[89,384],[93,447],[96,494]]
  let prior,latest,next=0,last,peak=0,lastEyeTick
  for(let at=0;at<500;at+=step){
    while(next<received.length&&received[next][1]<=at){
      const [tick,when]=received[next++]
      prior=latest
      latest=packet(f,tick,when,{ally:{x:tick*metresPerTick}})
      lastEyeTick=tick
    }
    const x=(f.sample(latest,at)??latest).x
    if(prior)assert(x>=prior.x&&x<=latest.x)
    if(last!==undefined&&lastEyeTick>=80)peak=Math.max(peak,x-last)
    if(last!==undefined)assert(x>=last)
    last=x
  }
  assert(peak<.18,'metres in one 60Hz interval: '+peak)
})

test('turns stay on the latest received leg and a frozen tick or stalled stream snaps to its endpoint',()=>{
  const f=follow()
  let ally=packet(f,67,147,{ally:{x:1.2,z:2}})
  f.sample(ally,160)
  ally=packet(f,71,209,{ally:{x:1.2,z:2.3}})
  for(const at of [210,222,240,257]){
    const p=f.sample(ally,at)??ally
    assert.equal(p.x,1.2)
    assert(p.z>=2&&p.z<=2.3)
  }
  const repeat=packet(f,71,260,{ally:{x:1.2,z:2.3}})
  assert.equal(f.sample(repeat,265),undefined)
  assert.equal(f.sample(ally,270),undefined)
  const next=packet(f,74,309,{ally:{x:1.2,z:2.5}})
  assert(f.sample(next,320))
  assert.equal(f.sample(next,465),undefined)
  const recovered=packet(f,85,480,{ally:{x:1.7,z:2.6}})
  assert.equal(f.sample(recovered,490),undefined)
})

test('a delayed spectator packet keeps rotation and position on the same interpolation clock',()=>{
  const f=createAllyFollow();
  let latest;
  for(const [tick,at] of [[64,100],[67,146],[70,194],[74,277],[77,301]]){
    const distance=(tick-64)*.03;
    latest=packet(f,tick,at,{ally:{x:1+distance,yaw:distance,pitch:distance*.5}});
    const pose=f.sample(latest,at+7)??latest;
    assert(Math.abs(pose.x-1-pose.yaw)<1e-9);
    assert(Math.abs(pose.pitch*2-pose.yaw)<1e-9);
  }
});
