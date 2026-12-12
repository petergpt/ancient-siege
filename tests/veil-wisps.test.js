import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {eyeHeight} from '../game/combat.js';
import {smokeGeometryData,smokeOccludes,measureSmoke} from '../game/smoke.js';
import {createOverheadVeil} from '../client/overhead-veil.js';
import {createVeilCloud,poseVeilCloud,veilCoreMaterial} from '../client/veil-smoke-art.js';
import {heightAt} from '../game/map.js';

const owner={x:0,y:100,z:0};
const eye={x:0,y:100+eyeHeight(owner),z:0};
const cloud={kind:'smoke',id:'fx1',burst:true,burstAt:1,ends:13,radius:4,x:0,y:eye.y,z:-9};
const state={time:2,effects:[cloud]};
const visible=p=>!smokeOccludes(state,eye,p);

test('every overhead wisp originates on a unique, currently admitted point and never updates the depth buffer',()=>{
  const scene=new T.Scene(),veil=createOverheadVeil(scene,veilCoreMaterial);
  let prior=Infinity;
  for(const allow of [visible,p=>p.x>0&&visible(p)]){
    veil.update(state,owner,eye,allow,2.5,0,false);
    const shell=scene.getObjectByName('Witnessed Veil surface');
    const mist=scene.getObjectByName('Witnessed mist');
    assert.equal(mist.parent,shell);
    assert.equal(mist.material.depthTest,true);
    assert.equal(mist.material.depthWrite,false);
    assert.equal(shell.material.depthWrite,true);
    assert.equal(shell.material.transparent,false);
    const g=shell.geometry;
    const accepted=new Set(g.index.array.subarray(0,g.drawRange.count));
    const samples=mist.geometry.attributes.samplePoint;
    const n=mist.geometry.instanceCount;
    assert.equal(n,accepted.size);
    assert(n>0&&n<prior);
    prior=n;
    for(let i=0;i<n;i++){
      const index=samples.getW(i);
      assert(accepted.delete(index));
      for(let j=0;j<3;j++)assert.equal(samples.getComponent(i,j),g.attributes.position.getComponent(index,j));
    }
  }
  let disposed=0;
  const mist=scene.getObjectByName('Witnessed mist');
  mist.material.addEventListener('dispose',()=>disposed++);
  mist.geometry.addEventListener('dispose',()=>disposed++);
  veil.update(state,owner,eye,()=>false,3,0,false);
  assert.equal(scene.children.length,0);
  assert.equal(disposed,2);
  veil.dispose();
});

test('reduced motion freezes the two overhead layers without changing accepted faces',()=>{
  const scene=new T.Scene(),veil=createOverheadVeil(scene,veilCoreMaterial);
  veil.update(state,owner,eye,visible,2.5,.8,false);
  const mist=scene.getObjectByName('Witnessed mist'),shell=mist.parent;
  assert.equal(mist.material.uniforms.clock.value,2.5);
  assert.equal(mist.material.uniforms.night.value,.8);
  const g=shell.geometry,indices=g.index.array.slice(0,g.drawRange.count);
  veil.update(state,owner,eye,visible,4,.3,true);
  assert.equal(mist.material.uniforms.clock.value,0);
  assert.equal(shell.material.uniforms.clock.value,0);
  assert.equal(mist.material.uniforms.night.value,.3);
  assert.deepEqual(g.index.array.subarray(0,g.drawRange.count),indices);
  veil.dispose();
});

test('all first-person detail levels keep the original clipped core and constrain the decorative fringe',()=>{
  const row={...cloud,x:9,y:heightAt(9,-7)+1.2,z:-7};
  row.limits=measureSmoke(row,[]);
  assert(row.limits?.length);
  for(const low of [false,true]){
    const group=createVeilCloud(low);
    for(const radius of [.4,2,4]){
      row.radius=radius;
      poseVeilCloud(group,row,5,low,.4,true);
      const [core,fringe]=group.children,expected=smokeGeometryData(row);
      assert.deepEqual(core.geometry.attributes.position.array,expected.positions);
      assert.deepEqual(core.geometry.index.array,expected.indices);
      assert.equal(core.material.depthWrite,true);
      assert.equal(core.material.transparent,false);
      assert.equal(fringe.material.depthWrite,false);
      assert.equal(fringe.material.uniforms.clock.value,0);
      assert.equal(fringe.material.uniforms.hullRadius.value,radius);
      assert(fringe.material.uniforms.limitMap.value.image.data.some(n=>n<255));
    }
    group.userData.disposeCloud();
  }
});
