import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createHeroBadges} from '../client/hero-badges.js';

// Finch's admitted Mid crossing at 22.1875 s in 4415 match
// 3388372d4d19a114221f92b8. No private ledger is needed to run this test.
const eye={id:'p0',team:0,hp:28,role:'scout',x:-10.605950308,y:1.542168675,z:8.793225445};
const pack=[
  {id:'p7',kind:'player',role:'quartermaster',x:8.56,z:-7.98,hp:22,maxHp:100},
  ...[[8.55,-4.9,71],[7.2,-5.14,44],[7.57,-6.42,61],[8.83,-6.12,42]].map(([x,z,hp],i)=>({
    id:'c:1:mid:1:'+i,kind:'creep',type:i===3?'ranged':'melee',x,z,hp,maxHp:i===3?55:80
  }))
].map(row=>({...row,team:1,y:1.54}));

function crossing(viewer=eye){
  const camera=new T.PerspectiveCamera(78,1280/760,.055,490);
  camera.position.set(viewer.x,viewer.y+1.62,viewer.z);
  camera.rotation.set(0,-1.043320928,0,'YXZ');camera.updateMatrixWorld();
  return camera;
}

function draw(batch,camera,rows,overhead=false,height=760,viewer=eye){
  const state={time:22.1875,effects:[],structures:[]};
  const halfH=height*.5,halfW=halfH*camera.aspect;
  batch.begin(camera,height,height);
  for(const row of rows){
    const model=new T.Group();model.position.copy(row);
    assert.ok(batch.add(model,row,viewer,Math.hypot(row.x-viewer.x,row.z-viewer.z),overhead,state),row.id);
  }
  batch.finish();
  assert.equal(batch.mesh.count,rows.length);
  return rows.map((row,i)=>{
    const matrix=new T.Matrix4();batch.mesh.getMatrixAt(i,matrix);
    const pos=new T.Vector3().setFromMatrixPosition(matrix).project(camera);
    const size=new T.Vector3().setFromMatrixScale(matrix);
    const head=new T.Vector3(row.x,row.y+(row.kind==='creep'?1.55:1.99),row.z);
    const depth=-head.clone().applyMatrix4(camera.matrixWorldInverse).z;
    const pixels=halfH*camera.projectionMatrix.elements[5]/depth;
    head.project(camera);
    assert.ok(Math.abs(pos.x-head.x)*halfW<.001,'marker drifted sideways');
    assert.ok(Math.abs(pos.z-head.z)<.00001,'marker changed occlusion depth');
    const status=batch.mesh.geometry.getAttribute('status');
    assert.ok(Math.abs(status.getX(i)-row.hp/(row.maxHp??100))<1e-6);
    assert.equal(status.getY(i),row.id===viewer.id?2:row.team===viewer.team?0:1);
    return {id:row.id,x:pos.x*halfW,y:pos.y*halfH,w:size.x*pixels,h:size.y*pixels};
  });
}

function separate(rects){
  for(const [i,a] of rects.entries())for(const b of rects.slice(0,i))
    assert.ok(Math.abs(a.x-b.x)>(a.w+b.w)/2||Math.abs(a.y-b.y)>(a.h+b.h)/2,
      a.id+' and '+b.id+' overlap');
}

const laneEye={...eye,x:-13,z:9};
function onLane(id,d,lateral){
  const yaw=1.043320928;
  return {...pack[0],id:'p'+id,team:id<5?0:1,
    x:laneEye.x+Math.sin(yaw)*d+Math.cos(yaw)*lateral,
    z:laneEye.z-Math.cos(yaw)*d+Math.sin(yaw)*lateral};
}

test('five Mid crests clear the hit confirmation and each other on desktop and compact screens',()=>{
  const batch=createHeroBadges(),camera=crossing(laneEye);
  const rows=[onLane(1,21,-3.7),onLane(4,20,3.65),onLane(5,24,-1.5),onLane(9,26,0),onLane(7,27,2.9)];
  camera.rotation.x=.02;camera.updateMatrixWorld();
  for(const [w,h] of [[1088,648],[780,442]]){
    camera.aspect=w/h;camera.fov=80;camera.updateProjectionMatrix();
    const drawLane=rr=>draw(batch,camera,rr,false,h,laneEye);
    const bars=drawLane(rows);
    separate(bars);
    assert.deepEqual(drawLane([...rows].reverse()).reverse(),bars);
    for(const [i,bar] of bars.entries()){
      const [alone]=drawLane([rows[i]]);
      const bottom=bar.y-bar.h*.5;
      assert.ok(bottom>=15.99&&bottom<=46.01,'keep the 14 px hit flash clear and the stack bounded');
      assert.ok(bar.w>=alone.w*.8599&&bar.w<=alone.w+.001,'retain the role and HP scale');
      assert.ok(Math.abs(alone.w-(72-.58*Math.hypot(rows[i].x-laneEye.x,rows[i].z-laneEye.z)))<.001);
    }
  }
  batch.dispose();
});

test('the first-person clearance follows aim without lifting a low or off-axis bar into the sight',()=>{
  const batch=createHeroBadges(),camera=crossing(laneEye);
  const hero=onLane(9,26,0),creep={...onLane(7,22,0),kind:'creep',maxHp:80};
  for(const row of [hero,creep]){
    const [aimed]=draw(batch,camera,[row],false,760,laneEye);
    assert.ok(aimed.y-aimed.h*.5>15.99);
  }
  for(const [row,pitch] of [[hero,.105],[onLane(5,24,7),0]]){
    camera.rotation.x=pitch;camera.updateMatrixWorld();
    const [bar]=draw(batch,camera,[row],false,760,laneEye);
    const head=new T.Vector3(row.x,row.y+1.99,row.z).project(camera);
    assert.ok(Math.abs(bar.y-bar.h*.5-head.y*380-3)<.001);
  }
  batch.dispose();
});

test('Mid crossing keeps the four damaged wave units and hero legible, independent of receipt order',()=>{
  const batch=createHeroBadges(),camera=crossing();
  const crowded=draw(batch,camera,pack);
  separate(crowded);
  assert.deepEqual(draw(batch,camera,[...pack].reverse()).reverse(),crowded);
  for(const [i,row] of pack.entries()){
    const [alone]=draw(batch,camera,[row]);
    assert.ok(crowded[i].y-alone.y>=0&&crowded[i].y-alone.y<=21.001);
  }
  batch.dispose();
});

test('the controlled overhead marker stays anchored through a coincident ally and clears on separation',()=>{
  const batch=createHeroBadges(),camera=crossing();
  camera.position.set(eye.x+4,eye.y+10,eye.z+7);camera.lookAt(eye.x,eye.y,eye.z);
  camera.updateMatrixWorld();
  const ally={...eye,id:'p1',role:'medic'};
  const [own]=draw(batch,camera,[eye],true);
  const pair=draw(batch,camera,[ally,eye],true);
  separate(pair);
  assert.deepEqual(pair[1],own);
  assert.deepEqual(draw(batch,camera,[ally],true)[0],{...own,id:ally.id});
  batch.dispose();
});

test('the treatment cross travels with one visible wounded ally and never replaces the role or health',()=>{
  const batch=createHeroBadges(),camera=crossing(),state={time:1,effects:[],structures:[]};
  const ally={...pack[0],team:eye.team},model=new T.Group();
  model.position.copy(ally);
  const status=batch.mesh.geometry.getAttribute('status');
  function frame(row,patient,overhead){
    batch.begin(camera,760,760,patient);
    const visible=batch.add(model,row,eye,25,overhead,state);
    batch.finish();
    if(!visible)return null;
    const m=new T.Matrix4();batch.mesh.getMatrixAt(0,m);
    return {kind:status.getY(0),hp:status.getX(0),role:status.getZ(0),
      at:new T.Vector3().setFromMatrixPosition(m),size:new T.Vector3().setFromMatrixScale(m)};
  }
  for(const overhead of [false,true]){
    const marked=frame(ally,ally.id,overhead),plain=frame(ally,null,overhead);
    assert.equal(marked.kind,3);assert.equal(plain.kind,0);
    assert.equal(marked.hp,plain.hp);assert.equal(marked.role,plain.role);
    assert.deepEqual(marked.at,plain.at);assert.equal(marked.size.y,plain.size.y);
    assert.ok(marked.size.x>plain.size.x);
    assert.equal(frame(pack[0],ally.id,overhead).kind,1);
    assert.equal(frame({...ally,hp:100},ally.id,overhead).kind,0);
    assert.equal(frame(ally,'different',overhead).kind,0);
    model.position.copy(camera.position);model.position.z+=50;model.position.x-=50;
    assert.equal(frame(ally,ally.id,overhead),null);
    model.position.copy(ally);
  }
  batch.dispose();
});
