import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {creep, distantCreep} from '../client/models.js';
import {poseWavePool} from '../client/wave-art.js';
import {createCreepDefeatView} from '../client/creep-defeat-view.js';
import {rangedPayoutPrograms} from '../client/prepare-graphics.js';

const caster={id:'caster',type:'ranged',kind:'creep',hp:8,x:0,y:100,z:0};

function makePool(team,distant) {
  const entity={...caster,team};
  const mesh=distant?distantCreep(entity):creep(entity).children[0];
  const pool=new T.InstancedMesh(mesh.geometry,mesh.material,1);
  poseWavePool(pool);
  pool.setMatrixAt(0,new T.Matrix4().makeTranslation(entity.x,entity.y,entity.z));
  return pool;
}

// The install-free package contains Three's bundled renderer, without the src/
// tree. Read its own program-key implementation instead of duplicating its flags.
async function nativeProgramKey() {
  const bundle=import.meta.resolve('three');
  const core=new URL('./three.core.js',bundle).href;
  const source=(await readFile(new URL(bundle),'utf8')).replaceAll("'./three.core.js'",JSON.stringify(core));
  const module=Buffer.from(source+'\nexport {WebGLPrograms, WebGLLights};').toString('base64');
  const {WebGLPrograms,WebGLLights}=await import('data:text/javascript;base64,'+module);
  const extensions={has:()=>false},maps={get:()=>null};
  const renderer={getRenderTarget:()=>null,toneMapping:T.NoToneMapping,outputColorSpace:T.SRGBColorSpace,
    state:{buffers:{depth:{getReversed:()=>false}}},shadowMap:{enabled:false,type:T.PCFShadowMap}};
  const programs=WebGLPrograms(renderer,maps,maps,extensions,{precision:'highp',vertexTextures:true},{},{numPlanes:0,numIntersection:0});
  const lights=WebGLLights(extensions);
  lights.setup([new T.HemisphereLight(),new T.DirectionalLight()]);
  const scene=new T.Scene();
  scene.fog=new T.FogExp2(0x666666,.01);
  return node=>programs.getProgramCacheKey(programs.getParameters(node.material,lights.state,[],scene,node));
}

function actualPaidEffect(pool,team,reducedMotion) {
  const gl={QUERY_RESULT_AVAILABLE:1,QUERY_RESULT:2,isContextLost:()=>false,createQuery:()=>({}),
    getQueryParameter:()=>true,deleteQuery(){},beginQuery(){},endQuery(){}};
  const renderer={getContext:()=>gl,getDrawingBufferSize:size=>size.set(720,450),state:{scissor(){}},
    getScissorTest:()=>false,getScissor(){},setScissorTest(){},setScissor(){},
    render:scene=>scene.traverseVisible(obj=>{if(obj.isMesh){obj.onBeforeRender();obj.onAfterRender();}})};
  const world=new T.Scene(),view=createCreepDefeatView(renderer,world),camera=new T.PerspectiveCamera(75,1.6,.05,400);
  camera.position.set(0,101.65,4);camera.updateMatrixWorld();
  const entity={...caster,team},owner={id:'p7',team:1-team,hp:30,deaths:0};
  const before={matchId:'wallet',observerId:'p7',phase:'live',players:[owner],creeps:[entity],effects:[],field:[],structures:[],events:[],time:100/64,tick:100};
  const receipt={kind:'creep',finisher:owner.id,creditId:1234,unitId:caster.id,unit:caster.type,at:101/64,delta:30};
  const after={...before,tick:101,time:101/64,creeps:[],players:[{...owner,engagementReceipts:[receipt]}]};
  const scope={povId:'p7',ownerId:'p7',epoch:1,receivedAt:1000,creepFinishFor:r=>r};
  view.start(before,scope,camera,1000,null,null,reducedMotion);
  view.offer(entity,pool,0);view.worldDrawn(camera);view.finish(camera,true,1001);
  view.start(after,{...scope,receivedAt:1016},camera,1016,null,null,reducedMotion);
  const effect=world.getObjectByName('Lane creep defeat');
  assert.equal(effect?.userData.ownerCreepAward.delta,30);
  return {nodes:[effect.children[0].children[0],effect.getObjectByName('Minted gold'),effect.getObjectByName('Personal +30')],
    dispose:()=>view.dispose()};
}

test('prepared ranged programs match the real fall, tinted discs and mapped amount in both roles of the wave pools',async t=>{
  const programKey=await nativeProgramKey();
  let labels=0;
  const textContext={measureText:()=>({width:72,actualBoundingBoxAscent:64,actualBoundingBoxDescent:8}),strokeText(){},fillText(){}};
  const old=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement(tag){
    assert.equal(tag,'canvas');labels++;return {getContext:()=>textContext};
  }}});
  t.after(()=>old?Object.defineProperty(globalThis,'document',old):delete globalThis.document);
  for(const team of [0,1])for(const distant of [false,true]){
    const pool=makePool(team,distant),before=labels;
    const prepared=rangedPayoutPrograms(pool);
    assert.equal(labels,before);
    const [fall,coins,amount]=prepared;
    assert.equal(fall.geometry,pool.geometry);
    assert.deepEqual(fall.material.defines,pool.material.defines);
    assert.equal(fall.material.onBeforeCompile,pool.material.onBeforeCompile);
    assert.equal(coins.geometry.getAttribute('color').itemSize,3);
    assert.equal(coins.material.vertexColors,true);
    assert.equal(amount.material.map.image,null);
    assert.equal(amount.material.map.version,0);
    assert.equal(amount.material.map.colorSpace,T.SRGBColorSpace);
    assert(prepared.every(object=>object.parent===null));
    for(const reduced of [false,true]){
      const live=actualPaidEffect(pool,team,reduced);
      assert.equal(live.nodes[1].count,reduced?1:6);
      assert.equal(live.nodes[2].material.map.isCanvasTexture,true);
      assert.deepEqual(prepared.map(programKey),live.nodes.map(programKey));
      live.dispose();
    }
    assert.equal(labels-before,2);
    pool.dispose();
  }
});

test('duplicate and overlapping graphics preparations retain independent resources and leave source geometry intact',()=>{
  const a=makePool(0,false),b=makePool(0,false);
  const retained=rangedPayoutPrograms(a),other=rangedPayoutPrograms(b);
  assert.equal(rangedPayoutPrograms(a),retained);
  assert.equal(rangedPayoutPrograms(b),other);
  const resources=([fall,coins,amount])=>[fall,coins,fall.material,coins.material,amount.material,amount.material.map];
  const counts=items=>items.map(item=>{
    const count={disposals:0};
    item.addEventListener('dispose',()=>count.disposals++);
    return count;
  });
  const first=counts(resources(retained)),second=counts(resources(other));
  const shared=counts([a.geometry,b.geometry,a.material,b.material]);
  a.dispose();
  assert(first.every(x=>x.disposals===1));
  assert(second.every(x=>x.disposals===0));
  assert(shared.every(x=>x.disposals===0));
  assert.equal(rangedPayoutPrograms(b),other);
  const restored=rangedPayoutPrograms(a);
  assert.notEqual(restored,retained);
  const third=counts(resources(restored));
  a.dispose();b.dispose();
  assert([...first,...second,...third].every(x=>x.disposals===1));
  assert(shared.every(x=>x.disposals===0));
});
