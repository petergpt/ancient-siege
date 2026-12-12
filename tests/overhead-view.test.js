import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {overheadOwner,positionOverhead,aimFromOwner,createOverheadView} from '../client/overhead-view.js';

const owner={id:'p7',x:2,y:4,z:2,hp:84,deaths:1,team:1};
const state={observerId:owner.id,phase:'live',tick:192,time:2,matchId:'match-a',structures:[]};
const pose={overhead:true,seatId:owner.id};
const almost=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,`${a} versus ${b}`);

test('only a live owned picture may use the elevated camera',()=>{
  assert.equal(overheadOwner(state,owner,pose),true);
  assert.equal(overheadOwner({...state,phase:'assembly'},owner,pose),true);
  for(const [s,p,v] of [[state,owner,{}],[state,{...owner,hp:0},pose],[{...state,result:{winner:0}},owner,pose],
    [{...state,phase:'ended'},owner,pose],[{...state,observerId:'p1'},owner,pose],[state,owner,{...pose,seatId:'p3'}],
    [state,owner,{...pose,followCamera:{}}],[state,owner,{...pose,deathView:{}}]])
    assert.equal(overheadOwner(s,p,v),false);
});

test('the real angled perspective follows the operator, north up, on compact and desktop screens',()=>{
  for(const aspect of [720/450,1920/1080]){
    const cam=new T.PerspectiveCamera(43,aspect,.18,180);
    const at=p=>new T.Vector3(p.x,p.y+.8,p.z).project(cam);
    positionOverhead(cam,owner,aspect);
    const own=at(owner),north=at({...owner,z:owner.z-3}),east=at({...owner,x:owner.x+3});
    almost(own.x,0);assert(own.y<0&&own.y>-.42);assert(north.y>own.y);assert(east.x>own.x);
    const eye=cam.position.clone(),moved={...owner,x:11,y:7,z:-4,yaw:2.14};
    positionOverhead(cam,moved,aspect);almost(at(moved).x,own.x);almost(at(moved).y,own.y);
    assert.deepEqual(cam.position.clone().sub(eye).toArray(),[9,3,-6]);
  }
});

test('aim originates at the standing or crouched operator and never aims at the operator itself',()=>{
  const north={x:2,y:5.62,z:-10};
  almost(aimFromOwner(owner,north).yaw,0);almost(aimFromOwner(owner,north).pitch,0);
  almost(aimFromOwner({...owner,crouched:true},north).pitch,Math.atan2(.56,12));
  almost(aimFromOwner(owner,{x:12,y:5.62,z:2}).yaw,Math.PI/2);
  assert.equal(aimFromOwner(owner,{...owner,y:22}),null);assert.equal(aimFromOwner(owner,{x:NaN,y:0,z:0}),null);
});

test('a stationary map cursor pans with the parallel camera translation and recenters at the original ground point',()=>{
  for(const aspect of [720/450,1280/800]){
    const camera=new T.PerspectiveCamera(),ray=new T.Raycaster();
    const cursor=new T.Vector2(.28,.15),ground=new T.Plane(new T.Vector3(0,1,0),-owner.y);
    const pick=()=>{
      ray.setFromCamera(cursor,camera);
      return ray.ray.intersectPlane(ground,new T.Vector3());
    };
    positionOverhead(camera,owner,aspect);
    const origin=pick(),direction=camera.getWorldDirection(new T.Vector3());
    for(const look of [{x:5,z:0},{x:-3,z:4},{x:0,z:-5},{x:0,z:0}]){
      positionOverhead(camera,{...owner,yaw:2.2,pitch:.74,crouched:true},aspect,look);
      const target=pick();
      almost(target.x-origin.x,look.x);almost(target.z-origin.z,look.z);
      almost(camera.getWorldDirection(new T.Vector3()).distanceTo(direction),0);
      const actor=new T.Vector3(owner.x,owner.y+.8,owner.z).project(camera);
      assert(Math.abs(actor.x)<1&&Math.abs(actor.y)<1,'owner stays on screen');
      const aim=aimFromOwner(owner,target);
      almost(aim.yaw,Math.atan2(target.x-owner.x,owner.z-target.z));
    }
  }
});

test('body witnesses sample the submitted overhead depth before compositing',()=>{
  const output=new T.WebGLRenderTarget(720,450),world=new T.Scene(),steps=[];
  let target=output;
  const renderer={extensions:{has:()=>false},getDrawingBufferSize:v=>v.set(720,450),getRenderTarget:()=>target,
    setRenderTarget(next){target=next;},clear(){},render(scene,camera){steps.push({scene,camera,target});}};
  const overhead=createOverheadView(renderer);
  overhead.draw(world,state,owner,true,performance.now(),camera=>steps.push({camera,target}));
  assert.equal(steps.length,3);
  assert.equal(steps[0].scene,world);
  assert.equal(steps[1].camera,overhead.camera);
  assert.equal(steps[1].target,steps[0].target);
  assert(steps[1].target.depthTexture?.isDepthTexture);
  assert.notEqual(steps[2].scene,world);
  assert.equal(steps[2].target,output);
  assert.equal(target,output);
  overhead.dispose();output.dispose();
});

test('aim is bound to the last submitted scoped frame, owner, life and readable sampled depth',()=>{
  const has=new Set(),renderer={extensions:{has:()=>false},getDrawingBufferSize:v=>v.set(720,450),getRenderTarget:()=>null,
    setRenderTarget(){},clear(){},render(){},readRenderTargetPixels(t,x,y,w,h,bytes){has.add(t);bytes.set([254,0,0,255]);}};
  const v=createOverheadView(renderer);
  const me={...owner,y:500};
  positionOverhead(v.camera,me,1.6);
  const scene=new T.Scene(),at=()=>performance.now();
  assert.equal(v.aim(.3,.1,state,me),null);
  v.draw(scene,state,me,true,at());
  const pick=v.aim(.3,.1,state,me);assert(pick&&Number.isFinite(pick.pitch));assert.equal(has.size,1);
  assert.equal(v.aim(.3,.1,state,me),pick);
  const replacement={...state,creeps:[]};
  assert.equal(v.aim(.3,.1,replacement,me),null,'same tick new scope invalidates cached pixel');
  assert.equal(v.aim(.4,.1,replacement,me),null,'same tick new scope invalidates a new pixel too');
  v.draw(scene,replacement,me,true,at());
  assert(v.aim(.3,.1,replacement,me));
  assert.equal(v.aim(.3,.1,state,me),null);
  v.draw(scene,state,me,true,at());
  for(const [s,p] of [[{...state,tick:193},me],[{...state,paused:true},me],[{...state,matchId:'other'},me],
    [{...state,observerId:'p5'},me],[state,{...me,id:'p5'}],[state,{...me,hp:0}],[state,{...me,deaths:2}],[state,{...me,flashUntil:3}]])
    assert.equal(v.aim(.3,.1,s,p),null);
  assert.equal(v.aim(1.1,.1,state,me),null);
  v.draw(scene,state,me,false,at());assert.equal(v.aim(.3,.1,state,me),null);
  v.draw(scene,state,me,true,at()-1000);assert.equal(v.aim(.3,.1,state,me),null);
  v.reset();assert.equal(v.aim(.3,.1,state,me),null);v.dispose();
});
