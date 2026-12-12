import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {preparePaint,prepareSurfaces} from '../client/prepare-graphics.js';

function fixture(){
  const properties=new Map(),sent=[];
  return {sent,properties,renderer:{properties,initTexture(texture){sent.push(texture);}}};
}

test('buffer preparation keeps live terrain ranges and framebuffer intact on success and interruption',async()=>{
  const scene=new T.Scene(),held=new T.Scene(),stage=new T.Scene();
  const geometry=new T.BoxGeometry(),other=new T.PlaneGeometry();
  geometry.setDrawRange(3,9);
  const material=new T.MeshBasicMaterial(),batch=new T.InstancedMesh(geometry,material,3);
  scene.add(batch,new T.Mesh(geometry,material),new T.Mesh(other,material));
  const original={},engagement={world:[],held:[]};
  let target=original,passes=0,interrupt=false;
  const renderer={
    ...fixture().renderer,info:{programs:[]},compile(){},
    getContext:()=>({getExtension:()=>null,fenceSync:()=>null}),
    getRenderTarget:()=>target,setRenderTarget:value=>{target=value;},
    render(uploads){
      passes++;
      assert.notEqual(target,original);
      assert.equal(geometry.drawRange.count,0);
      assert.equal(other.drawRange.count,0);
      const probe=uploads.children.find(o=>o.isInstancedMesh);
      assert.equal(probe.instanceMatrix,batch.instanceMatrix);
      assert.equal(probe.count,0);
      if(interrupt)throw Error('test lost context');
    }
  };
  renderer.properties.set(material,{});
  function restored(){
    assert.deepEqual(geometry.drawRange,{start:3,count:9});
    assert.equal(other.drawRange.count,Infinity);
    assert.equal(batch.count,3);
    assert.equal(target,original);
  }
  const run=()=>prepareSurfaces(renderer,scene,held,stage,null,{checkpoint:restored},engagement);
  const result=await run();restored();
  assert.equal(result.uploadedGeometries,2);
  assert.equal(result.uploadedInstanceBatches,1);
  interrupt=true;await assert.rejects(run(),/test lost context/);restored();
  assert.equal(passes,2);
});

test('prepared terrain samplers share uploads and read changing paint after a yield',async()=>{
  const {sent,properties,renderer}=fixture();
  const base=new T.DataTexture(),loaded=new T.DataTexture(),fallback=new T.DataTexture();
  const ground=new T.MeshLambertMaterial({map:base}),trees=new T.ShaderMaterial();
  const bark={value:fallback};
  properties.set(ground,{uniforms:{map:{value:fallback},bark,mask:{value:base}}});
  properties.set(trees,{uniforms:{map:bark}});
  let yields=0;
  const tasks={async checkpoint(){yields++;bark.value=loaded;}};
  assert.equal(await preparePaint(renderer,[ground,trees],tasks),2);
  assert.deepEqual(sent,[base,loaded]);assert.equal(yields,2);
  // A fresh context needs both uploads even for the same owners.
  await preparePaint(renderer,[ground,trees],tasks);
  assert.deepEqual(sent,[base,loaded,base,loaded]);
});

test('preparation leaves late images, framebuffer copies and render targets to their owners',async()=>{
  const {sent,properties,renderer}=fixture();
  const dynamic=new T.ShaderMaterial(),map=new T.Texture({complete:true});
  const ordinary=new T.MeshBasicMaterial({map});
  properties.set(ordinary,{});
  const skip=[null,1,{image:{}},new T.Texture(),new T.Texture({complete:false}),
    new T.FramebufferTexture(4,4),new T.DepthTexture(4,4),new T.WebGLRenderTarget(4,4).texture];
  properties.set(dynamic,{uniforms:skip.map(value=>({value}))});
  await preparePaint(renderer,[ordinary,dynamic],{async checkpoint(){}});
  assert.deepEqual(sent,[map]);
});

test('the live surface maps win over stale built-in uniforms and shared channels upload once',async()=>{
  const {sent,properties,renderer}=fixture();
  const material=new T.MeshStandardMaterial(),normal=new T.DataTexture(),finish=new T.DataTexture();
  material.normalMap=normal;material.metalnessMap=material.roughnessMap=finish;
  properties.set(material,{uniforms:{normalMap:{value:new T.DataTexture()}}});
  await preparePaint(renderer,[material],{async checkpoint(){}});
  assert.deepEqual(sent,[normal,finish]);
});

test('a failed context check interrupts paint preparation before another upload',async()=>{
  const {sent,properties,renderer}=fixture(),material=new T.ShaderMaterial();
  properties.set(material,{uniforms:{a:{value:new T.DataTexture()},b:{value:new T.DataTexture()}}});
  await assert.rejects(preparePaint(renderer,[material],{async checkpoint(){throw Error('interrupted');}}),/interrupted/);
  assert.equal(sent.length,1);
});

test('only first-person equipment gets both lighting passes, including shared materials',async()=>{
  const field=new T.Scene(),held=new T.Scene(),stage=new T.Scene(),equipment=new T.Group();
  const uniforms=new Set(),seen={field:new Set(),held:new Set()};
  const ground=new T.MeshLambertMaterial(),creep=new T.MeshLambertMaterial();
  const gun=new T.MeshLambertMaterial(),shared=new T.MeshLambertMaterial();
  const geometry=new T.BoxGeometry();
  field.add(new T.AmbientLight(),new T.Mesh(geometry,ground));
  held.add(new T.DirectionalLight());
  stage.add(new T.Mesh(geometry,creep),new T.Mesh(geometry,shared));
  equipment.add(new T.Mesh(geometry,gun),new T.Mesh(geometry,shared));
  const renderer={
    ...fixture().renderer,info:{programs:[{getUniforms(){uniforms.add('linked')}}]},
    getContext:()=>({getExtension:()=>null,fenceSync:()=>null}),
    getRenderTarget:()=>null,setRenderTarget(){},render(){},
    compile(group,_,profile){
      const set=seen[profile.children.some(o=>o.isDirectionalLight)?'held':'field'];
      for(const item of group.children)set.add(item.material);
    },
  };
  for(const material of [ground,creep,gun,shared])renderer.properties.set(material,{});
  const result=await prepareSurfaces(renderer,field,held,stage,null,{checkpoint(){}},{equipment,world:[],held:[]});
  assert.equal(result.variants,4);
  assert.equal(result.heldVariants,2);
  assert.deepEqual(seen.field,new Set([ground,creep,gun,shared]));
  assert.deepEqual(seen.held,new Set([gun,shared]));
  assert(uniforms.has('linked'));
});
