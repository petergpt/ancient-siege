import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createOperatorDepth} from '../client/operator-witness-depth.js';
import {createOverheadView} from '../client/overhead-view.js';

test('camera preparation restores the framebuffer after failure and never reads or draws a target',()=>{
  const prior={name:'active'},formats=[];
  let active=prior,interrupt=true;
  const renderer={
    outputColorSpace:T.SRGBColorSpace,toneMapping:T.ACESFilmicToneMapping,
    extensions:{has:()=>false},
    getRenderTarget:()=>active,setRenderTarget:t=>{active=t;},
    compile(scene){
      const shader=scene.children[0].material;
      formats.push([active?.width??null,!!shader.uniforms.picture]);
      if(active&&interrupt)throw Error('interrupted');
    }
  };
  const camera=createOverheadView(renderer);
  assert.throws(()=>camera.prepare(),/interrupted/);
  assert.equal(active,prior);
  interrupt=false;camera.prepare();
  assert.equal(active,prior);
  assert.deepEqual(formats,[[null,true],[1,false],[null,true],[1,false]]);
  assert.equal(camera.aim(0,0,{},{}),null);
  camera.dispose();
});

test('preparing operator visibility borrows the true shape without moving a body or issuing a query',()=>{
  const compiled=[],camera=new T.PerspectiveCamera(),group=new T.Group();
  const body=new T.Mesh(new T.BoxGeometry(),new T.MeshLambertMaterial());
  group.add(body);
  const depth=createOperatorDepth({
    getContext:()=>({}),
    compile(mesh,eye,scene){
      assert.equal(eye,camera);assert.equal(scene.fog,null);
      assert.equal(mesh.material.colorWrite,false);
      assert.equal(mesh.material.depthWrite,false);
      compiled.push(mesh);
    }
  });
  depth.prepare(camera,[body]);depth.prepare(camera,[body]);
  assert.equal(compiled.length,4);
  assert.equal(compiled[1].geometry,body.geometry);
  assert.notEqual(compiled[1].material,body.material);
  assert.equal(compiled[1].material,compiled[3].material);
  assert.equal(body.parent,group);
  assert.equal(body.material.colorWrite,true);
  assert.equal(body.material.depthWrite,true);
  let disposed=0;compiled[1].material.addEventListener('dispose',()=>disposed++);
  depth.dispose();assert.equal(disposed,1);
  body.material.dispose();body.geometry.dispose();
});
