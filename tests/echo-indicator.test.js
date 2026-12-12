import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {updateEchoIndicator} from '../client/echo-indicator.js';

function fixture(){
  const camera=new T.PerspectiveCamera(74,16/9,.05,200),model=new T.Group();
  const me={id:'cue',team:0,hp:100};
  const e={id:'emitter',kind:'echo',team:0,x:0,y:0,z:-7,hp:1,starts:10,ends:14};
  const state={matchId:'a',tick:45,phase:'live',observerId:me.id,time:11,effects:[e]};
  const pose={tooltips:true,seatId:me.id,creepDefeatScope:{ownerId:me.id,povId:me.id,receivedAt:1000}};
  camera.position.y=1.62;camera.updateMatrixWorld();
  model.position.set(e.x,e.y,e.z);model.rotation.y=1.7;
  function draw({row=e,now=1050,clear=()=>true,still=false}={}){
    updateEchoIndicator(model,row,state,me,pose,now,camera,720,still,clear);
    return model.userData.echoIndicator;
  }
  return {draw,camera,me,state,pose,e,model};
}

test('a live friendly Echo uses one depth-tested mark and hides it immediately on lost sight or destruction',()=>{
  const {draw,model,e}=fixture();
  const mark=draw({clear:p=>p.y===.18});
  assert.ok(mark.visible&&mark.material.depthTest);
  assert.equal(draw({clear:()=>false}).visible,false);
  assert.equal(draw(),mark);
  assert.equal(model.children.length,1);
  e.hp=0;
  assert.equal(draw().visible,false);
});

test('no opposing, expired, stale, blinded, spectator, or disabled marks',()=>{
  for(const change of [f=>f.e.team=1,f=>f.e.starts=12,f=>f.e.ends=11.05,
    f=>f.me.hp=0,f=>f.me.flashUntil=12,f=>f.pose.seatId='other',f=>f.pose.creepDefeatScope=null,
    f=>f.pose.focusedHud=true,f=>f.pose.tooltips=false,f=>f.pose.recordedPlayback=true,f=>f.state.paused=true]){
    const f=fixture();assert.ok(f.draw().visible);change(f);
    assert.equal(f.draw().visible,false);
  }
  const {draw}=fixture();draw();
  assert.equal(draw({now:1500}).visible,false);
});

test('overhead requires the same live device in the current filtered frame and source',()=>{
  const {draw,pose,state,e}=fixture();
  const row={id:e.id,kind:e.kind,team:e.team,x:e.x,y:e.y,z:e.z};
  Object.assign(pose,{overhead:true,overheadOwnView:true,overheadState:{...state}});
  assert.ok(draw({row}).visible);
  pose.overheadOwnView=false;assert.equal(draw({row}).visible,false);
  pose.overheadOwnView=true;pose.overheadState.tick++;
  assert.equal(draw({row}).visible,false);
  pose.overheadState.tick--;pose.overheadState.effects=[];
  assert.equal(draw({row}).visible,false);
});

test('reduced motion keeps a still, camera-facing waveform across view changes',()=>{
  const {draw,model,camera}=fixture();
  const mark=draw({still:true}),size=mark.scale.x;
  assert.equal(draw({still:true,now:1250}).scale.x,size);
  assert.notEqual(draw({now:1250}).scale.x,size);
  camera.position.set(0,24,10);camera.lookAt(model.position);camera.updateMatrixWorld();
  draw({still:true});model.updateMatrixWorld();
  assert.ok(mark.getWorldQuaternion(new T.Quaternion()).angleTo(camera.quaternion)<1e-6);
});
