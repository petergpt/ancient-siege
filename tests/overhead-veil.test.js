import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {eyeHeight} from '../game/combat.js';
import {smokeOccludes,smokeGeometryData} from '../game/smoke.js';
import {createOverheadVeil} from '../client/overhead-veil.js';

const owner={x:0,y:100,z:0},eye={x:0,y:100+eyeHeight(owner),z:0};
const cloud={kind:'smoke',id:'fx1',burst:true,burstAt:1,ends:13,radius:4,x:0,y:eye.y,z:-9};
const state={time:2,effects:[cloud]};

test('overhead smoke draws only visible front faces from a current burst and clears on withdrawal',()=>{
  const scene=new T.Scene(),material=new T.MeshBasicMaterial(),veil=createOverheadVeil(scene,()=>material);
  const allowed=(point)=>!smokeOccludes(state,eye,point);
  assert.equal(veil.update(state,owner,eye,allowed,2,0,false),false);
  const surface=scene.getObjectByName('Witnessed Veil surface');
  assert(surface?.visible);
  const {indices}=smokeGeometryData(cloud),drawn=surface.geometry.drawRange.count;
  assert(drawn>0&&drawn<indices.length/2);
  for(const i of surface.geometry.index.array.subarray(0,drawn))assert(surface.geometry.attributes.position.getZ(i)>0);
  veil.update(state,owner,eye,()=>false,2,0,false);
  assert(!surface.visible);
  assert.equal(scene.children.length,0);
  for(const override of [{burst:false},{burstAt:2.1},{ends:2},{kind:'orb'},{radius:0}]){
    assert.equal(veil.update({...state,effects:[{...cloud,...override}]},owner,eye,()=>true,2,0,false),false);
    assert.equal(scene.children.length,0);
  }
  veil.dispose();material.dispose();
});

test('inside the clipped Veil has only a same-owner positional-free haze',()=>{
  const scene=new T.Scene(),material=new T.MeshBasicMaterial(),veil=createOverheadVeil(scene,()=>material);
  const inside={...cloud,x:eye.x,z:eye.z,limits:Array(114).fill(200)},state={time:2,effects:[inside]};
  assert.equal(veil.update(state,owner,eye,()=>true,2,0,true),true);
  assert.equal(scene.children.length,0);
  assert.equal(veil.update(state,owner,{...eye,z:9},()=>true,2,0,true),false);
  assert.equal(veil.update(state,owner,eye,null,2,0,true),false);
  assert.equal(veil.update({...state,time:13},owner,eye,()=>true,2,0,true),false);
  veil.dispose();material.dispose();
});

test('the near edge can show the personally visible portion of a face larger than the owner viewport',()=>{
  const scene=new T.Scene(),material=new T.MeshBasicMaterial(),veil=createOverheadVeil(scene,()=>material);
  const atEdge={...owner,z:-4.8},camera={...eye,z:atEdge.z,yaw:0,pitch:0,fov:50,aspect:1.6};
  const tan=Math.tan(camera.fov*Math.PI/360);
  const allows=p=>{
    const forward=camera.z-p.z;
    return forward>0&&Math.abs(p.x-camera.x)<forward*tan*camera.aspect&&Math.abs(p.y-camera.y)<forward*tan&&
      !smokeOccludes(state,camera,p);
  };
  assert.equal(veil.update(state,atEdge,camera,allows,2,0,false),false);
  const surface=scene.getObjectByName('Witnessed Veil surface');
  assert(surface?.visible);
  const coarseCount=smokeGeometryData(cloud).positions.length/3;
  const ids=surface.geometry.index.array.subarray(0,surface.geometry.drawRange.count);
  assert(ids.length>=3&&[...ids].every(id=>id>=coarseCount),'all presented edge vertices are measured ground ray intersections');
  veil.dispose();material.dispose();
});
