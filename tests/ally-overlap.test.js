import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {allyShellOpacity,allyAimOpacity,createAllyOverlap} from '../client/ally-overlap.js';

test('a backpack covering the reticle softens smoothly while crouched, distant and off-axis allies remain solid',()=>{
  const eye=new T.Vector3(0,1.62,0),forward=new T.Vector3(0,0,-1);
  const opacity=(x,z,crouched=false)=>allyAimOpacity(eye,forward,new T.Vector3(x,0,z),crouched);
  assert.equal(opacity(0,-.7),.1);
  assert.ok(opacity(.55,-.65)<.3,'a shoulder in the adjacent fountain seat');
  assert.ok(opacity(0,-1.4)>opacity(0,-.7)&&opacity(0,-1.4)<opacity(0,-2));
  for(const [x,z,crouched] of [[0,-1,true],[1,-1],[0,1],[0,-2.4],[.85,0]]){
    assert.equal(opacity(x,z,crouched),1);
  }
  forward.set(0,-.6,-1).normalize();
  assert.ok(opacity(0,-1,true)<.2);
  forward.set(0,1,0);
  assert.equal(opacity(0,-1),1);
});

test('a faded operator keeps independent opacity while sharing the prepared program variant',()=>{
  const f=fixture(),warm=f.overlap.warmMaterial(f.material);
  assert.notEqual(warm,f.material);
  assert.equal(warm.transparent,true);
  assert.equal(warm.opacity,.5);
  assert.equal(f.overlap.warmMaterial(f.material),warm);
  let faded;
  f.draw({render(){
    if(f.body.material!==f.material)faded=f.body.material;
  }});
  assert.notEqual(faded,warm);
  assert.equal(faded.customProgramCacheKey(),warm.customProgramCacheKey());
  assert.equal(faded.transparent,true);
  assert.equal(faded.opacity,.045);
  assert.equal(warm.opacity,.5);
  let disposed=0;
  for(const m of [faded,warm])m.addEventListener('dispose',()=>disposed++);
  f.overlap.dispose();
  assert.equal(disposed,2);
  assert.equal(f.material.opacity,1);
});

test('overlap uses the local eye and vertical bounds; the unchanged lane pass starts at .55 m',()=>{
  const feet=new T.Vector3();
  const eye=(x,y)=>new T.Vector3(x,y,0);
  assert.equal(allyShellOpacity(eye(.21,1.06),feet,false),.045);
  assert.ok(allyShellOpacity(eye(.4,1.62),feet,false)>.045);
  assert.equal(allyShellOpacity(eye(.55,1.62),feet,false),1);
  assert.equal(allyShellOpacity(eye(0,2.35),feet,true),1);
  assert.equal(allyShellOpacity(eye(.85,1.06),feet,true),1);
});

function fixture(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),material=new T.MeshBasicMaterial();
  const mesh=()=>new T.Mesh(new T.BoxGeometry(.3,1.6,.3),material);
  const terrain=mesh(),lamp=new T.HemisphereLight(),background=new T.Color('green');
  scene.background=background;scene.add(terrain,lamp);
  const overlap=createAllyOverlap(scene);
  const ally={id:'p1',team:0,hp:100},enemy={id:'p5',team:1,hp:100},me={id:'p0',team:0,hp:100};
  const allyRig=new T.Group(),body=mesh(),marker=new T.Group(),symbol=mesh();
  marker.add(symbol);allyRig.add(body,marker);
  allyRig.position.x=.21;
  const rival=mesh(),wave=mesh();scene.add(allyRig,rival,wave);
  camera.position.set(0,1.06,0);
  const state={players:[me,ally,enemy],effects:[]};
  const actors=new Map([[ally.id,{mesh:allyRig,marker}],[enemy.id,{mesh:rival}]]);
  return {overlap,draw(renderer){overlap.render(renderer,camera,me,state,actors);},scene,camera,background,body,terrain,symbol,rival,wave,material,allyRig,lamp};
}

test('the ally shell precedes all rival and wave draws and retains real depth; the chevron and shared material remain intact',()=>{
  const f=fixture(),passes=[];
  f.draw({render(scene,camera){
    const rows=new Map();
    scene.traverseVisible(node=>{if(node.material&&node.layers.test(camera.layers))rows.set(node,node.material);});
    passes.push(rows);
  }});
  assert.deepEqual(passes.map(rows=>[...rows.keys()]),[[f.terrain],[f.body,f.symbol],[f.rival,f.wave]]);
  assert.equal(passes[1].get(f.body).opacity,.045);
  assert.equal(passes[1].get(f.body).depthWrite,true);
  assert.equal(passes[1].get(f.symbol),f.material);
  assert.equal(f.material.opacity,1);
  f.allyRig.position.x=.85;
  let normal=0;f.draw({render(){normal++;}});assert.equal(normal,1);
  f.overlap.dispose();
});

test('native submission failure restores the original layers, materials and background for in-document retry',()=>{
  const f=fixture();
  let passes=0;
  assert.throws(()=>f.draw({render(){if(++passes===2)throw Error('test draw');}}),/test draw/);
  for(const node of [f.camera,f.lamp,f.body,f.rival,f.wave,f.symbol])assert.equal(node.layers.mask,1);
  assert.equal(f.body.material,f.material);
  assert.equal(f.scene.background,f.background);
  assert.equal(f.material.transparent,false);
  f.overlap.dispose();
});
