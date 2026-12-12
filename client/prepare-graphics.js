import * as T from 'three';
import {pendingServiceFinish} from './service-rifle.js';
import {goldProgramMeshes} from './witnessed-creep-gold.js';
import {finishColorProgram} from './finish-color-witness.js';

export function preparationTasks(keepAlive,progress){
  let started=performance.now(),longest=0,count=0;
  return {
    async checkpoint(force=false,delay=0){
      keepAlive();
      // Polling a pending GPU fence or parallel compiler is not progress.
      if(!delay)progress?.();
      const duration=performance.now()-started;
      if(duration<8&&!force)return;
      longest=Math.max(longest,duration);count++;
      if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
      else if(globalThis.scheduler?.yield)await scheduler.yield();
      else await new Promise(resolve=>setTimeout(resolve,0));
      keepAlive();started=performance.now();
    },
    metrics:()=>({yields:count,longestTaskMs:Math.round(Math.max(longest,performance.now()-started))})
  };
}
function lighting(scene,exclude){
  const target=new T.Scene();target.fog=scene.fog;target.environment=scene.environment;
  scene.traverse(obj=>{
    if(!obj.isLight||obj===exclude)return;
    const light=obj.clone(false);light.position.copy(obj.getWorldPosition(new T.Vector3()));target.add(light);
  });
  return target;
}
function representative(node,mat){
  if(node.isSprite)return new T.Sprite(mat);
  if(node.isSkinnedMesh){
    const probe=new T.SkinnedMesh(node.geometry,mat);
    probe.bind(node.skeleton,node.bindMatrix);
    return probe;
  }
  if(!node.isInstancedMesh)return new T.Mesh(node.geometry,mat);
  const probe=new T.InstancedMesh(node.geometry,mat,1);
  if(node.instanceColor)probe.setColorAt(0,new T.Color(1,1,1));
  return probe;
}
// Each retained material keeps its prepared program resident until its owning
// pool is disposed. Compilation here never draws a body or issues a sight query.
function retainedMaterial(pool){
  const mat=pool.material.clone();
  mat.defines={...pool.material.defines};
  mat.onBeforeCompile=pool.material.onBeforeCompile;
  mat.customProgramCacheKey=()=>pool.material.customProgramCacheKey();
  mat.depthWrite=false;
  return mat;
}
const paidPrograms=new WeakMap();
export function rangedPayoutPrograms(pool){
  let meshes=paidPrograms.get(pool);
  if(meshes)return meshes;
  const {fall}=wavePreparationMeshes(pool);
  const [coins,amount]=goldProgramMeshes(pool.geometry);
  meshes=[fall,coins,amount];
  paidPrograms.set(pool,meshes);
  pool.addEventListener('dispose',function release(){
    pool.removeEventListener('dispose',release);
    // The shared wave owner releases the fall mesh and its material.
    coins.dispose();coins.material.dispose();amount.material.map.dispose();amount.material.dispose();
    paidPrograms.delete(pool);
  });
  return meshes;
}
const finishPrograms=new WeakMap();
export function preparedFinishColor(pool) {
  if(finishPrograms.has(pool))return finishPrograms.get(pool);
  const quad=finishColorProgram();
  finishPrograms.set(pool,quad);
  pool.addEventListener('dispose',function release(){
    pool.removeEventListener('dispose',release);
    quad.geometry.dispose();quad.material.dispose();finishPrograms.delete(pool);
  });
  return quad;
}

const wavePrograms=new WeakMap();
function wavePreparationMeshes(pool){
  let record=wavePrograms.get(pool);
  if(record)return record;
  const depth=retainedMaterial(pool),fall=retainedMaterial(pool);
  depth.depthFunc=T.EqualDepth;depth.colorWrite=false;
  fall.transparent=true;
  record={depth:representative(pool,depth),fall:representative(pool,fall)};
  wavePrograms.set(pool,record);
  pool.addEventListener('dispose',function release(){
    pool.removeEventListener('dispose',release);
    for(const mesh of [record.depth,record.fall]){mesh.dispose();mesh.material.dispose();}
    wavePrograms.delete(pool);
  });
  return record;
}
// The terrain, trees and river attach their paint in onBeforeCompile. Three
// links those programs without uploading the sampler images. Visit the live
// uniform holders late in preparation so an image which replaced its fallback
// during linking can reach the GPU before the first match draw.
export async function preparePaint(renderer,materials,tasks){
  const uploaded=new Set(),maps=['map','normalMap','roughnessMap','metalnessMap'];
  function send(texture){
    if(!texture?.isTexture||uploaded.has(texture)||!texture.image||texture.image.complete===false||
       texture.isRenderTargetTexture||texture.isFramebufferTexture||texture.isDepthTexture||texture.isVideoTexture)return false;
    renderer.initTexture(texture);uploaded.add(texture);
    return true;
  }
  for(const material of materials){
    for(const key of maps)if(send(material[key]))await tasks.checkpoint();
    const uniforms=renderer.properties.get(material).uniforms;
    if(!uniforms)continue;
    for(const [key,slot] of Object.entries(uniforms)){
      // Three refreshes built-in map uniforms at draw time. An older copy
      // here may refer to a placeholder the loader has already disposed.
      if(!material.isShaderMaterial&&maps.includes(key))continue;
      if(send(slot?.value))await tasks.checkpoint();
    }
  }
  return uploaded.size;
}

export async function prepareSurfaces(renderer,scene,heldScene,stage,portraitLight,tasks,engagement,groundArtSight){
  const camera=new T.PerspectiveCamera(75,1,.04,400),gl=renderer.getContext();
  const programs=new Map(),handPrograms=new Set(),geometries=new Set(),paint=new Set(),batches=[];
  function register(node,held,variant){
    const attributes=Object.keys(node.geometry.attributes).sort().join(',');
    for(const source of (Array.isArray(node.material)?node.material:[node.material])){
      const mat=variant?variant(source):source;
      const key=[mat.uuid,node.type,!!node.isInstancedMesh,!!node.instanceColor,attributes].join('/');
      if(!programs.has(key))programs.set(key,representative(node,mat));
      if(held)handPrograms.add(key);
      paint.add(mat);
    }
  }
  // Only inventory, hands and their effects can enter the first-person
  // lighting pass. Linking that second variant for creeps, heroes and smoke
  // adds work on cold starts and never helps a draw during the match.
  for(const [root,held] of [[stage,false],[scene,false],[engagement.equipment,true]])root?.traverse(node=>{
    if(!node.geometry||!node.material)return;
    geometries.add(node.geometry);
    if(node.isInstancedMesh)batches.push(node);
    register(node,held);
  });
  // A teammate can already be in front of the spawn camera. Link the faded
  // variants with real skin/paint attributes before the first match frame.
  for(const root of engagement.allies??[])root.traverse(node=>{
    if(node.isMesh)register(node,false,engagement.allyMaterial);
  });
  const group=new T.Group(),target=new T.WebGLRenderTarget(2,2),uploads=new T.Scene();
  const uploadMaterial=new T.MeshBasicMaterial();
  try{
    // Lighting copies keep portrait and match programs isolated. No live scene
    // object changes visibility while input or another frame runs.
    const battlefield=lighting(scene,portraitLight),equipment=lighting(heldScene);
    for(const [profile,keys] of [[battlefield,programs.keys()],[equipment,handPrograms]]){
      for(const k of keys){
        group.add(programs.get(k));
        if(group.children.length>=6){renderer.compile(group,camera,profile);group.clear();await tasks.checkpoint();}
      }
      if(group.children.length){renderer.compile(group,camera,profile);group.clear();}
      await tasks.checkpoint(true);
    }
    await groundArtSight?.prepare(tasks);
    const parallel=gl.getExtension('KHR_parallel_shader_compile');
    if(parallel){
      const handles=renderer.info.programs.map(p=>p.program);
      while(handles.some(h=>!gl.getProgramParameter(h,parallel.COMPLETION_STATUS_KHR))){
        await tasks.checkpoint(true,10);
      }
    }
    // Three links in compile(), but defers driver diagnostics and uniform /
    // attribute discovery until first use. Resolve the actual submitted rifle
    // and flash layouts in their proper lighting profiles while still loading.
    // Inspect each mesh individually: the support glove morphs; the trigger
    // glove has the same ordinary vertex attributes but does not morph.
    const encounters=new Set();
    for(const [profile,roots] of [[battlefield,engagement.world],[equipment,engagement.held]]){
      const meshes=[];
      for(const root of roots)root.traverse(node=>{if(node.isMesh)meshes.push(node);});
      for(const mesh of meshes){
        const finish=pendingServiceFinish(mesh.material);
        const targets=finish?[mesh,new T.Mesh(mesh.geometry,finish)]:[mesh];
        for(const object of targets){
          for(const material of renderer.compile(object,camera,profile))
            encounters.add(renderer.properties.get(material).currentProgram);
        }
        await tasks.checkpoint();
      }
    }
    // The depth witness and the visible fall use different light/fog and
    // transparency profiles. Prepare both for every actual wave layout.
    const unlitProbe=new T.Scene(),caster=batches.find(node=>node.material?.defines?.STAFF_BEARER===1);
    for(const pool of batches){
      if(!pool.geometry.hasAttribute('waveBone'))continue;
      const meshes=wavePreparationMeshes(pool);
      for(const [mesh,profile] of [[meshes.depth,unlitProbe],[meshes.fall,battlefield]]){
        const materials=renderer.compile(mesh,camera,profile);
        if(pool.material.defines?.SIEGE_ENGINE===1||(pool===caster&&mesh===meshes.fall))
          for(const material of materials)encounters.add(renderer.properties.get(material).currentProgram);
      }
      await tasks.checkpoint();
    }
    // One live pool supplies both teams' ranged shader and both LODs. Keep
    // these compile-only owners until this view disposes its pool. Restoration
    // reuses them with the new GL context.
    // Its fall mesh is already prepared above.
    if(caster)for(const mesh of rangedPayoutPrograms(caster).slice(1)){
      for(const material of renderer.compile(mesh,camera,battlefield))
        encounters.add(renderer.properties.get(material).currentProgram);
      await tasks.checkpoint();
    }
    // This query shader only contributes decorative proof. A driver unable to
    // compile it can still present the normal battlefield and paid receipt.
    let optionalColor;
    if(caster){
      try{
        const quad=preparedFinishColor(caster);
        renderer.compile(quad,camera,unlitProbe);
        optionalColor=renderer.properties.get(quad.material).currentProgram;
        if(optionalColor)encounters.add(optionalColor);
      }catch{}
      await tasks.checkpoint();
    }
    if(parallel){
      while(renderer.info.programs.some(p=>!gl.getProgramParameter(p.program,parallel.COMPLETION_STATUS_KHR))){
        await tasks.checkpoint(true,10);
      }
    }
    // On WebGL implementations without parallel compile, allow the command
    // queue to drain without blocking the UI on the first driver log query.
    const reflectionFence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    try{
      if(reflectionFence){
        gl.flush();
        for(;;){
          const status=gl.clientWaitSync(reflectionFence,0,0);
          if(status===gl.WAIT_FAILED)throw Error('Unable to prepare first-person programs');
          if(status!==gl.TIMEOUT_EXPIRED)break;
          await tasks.checkpoint(true,8);
        }
      }
    }finally{if(reflectionFence&&!gl.isContextLost())gl.deleteSync(reflectionFence);}
    // Three asks the driver for logs, uniforms and attributes on first use.
    // Resolve these after the fence for every linked variant, including the
    // camera copy and scenery reached only after leaving spawn. Keep existing
    // mandatory checks. An optional variant can still retry on its first use.
    for(const program of renderer.info.programs.slice()){
      if(encounters.has(program)&&program!==optionalColor){
        program.getUniforms();
        if(program.diagnostics?.runnable===false)throw Error('Unable to prepare first-person graphics');
      }else try{program.getUniforms();}catch{}
      await tasks.checkpoint();
    }
    const all=[...geometries,...batches];
    for(let i=0;i<all.length;i+=16){
      for(const source of all.slice(i,i+16)){
        let mesh;
        if(source.isInstancedMesh){
          // Sharing the original attributes makes Three allocate their real GPU
          // buffers before a gate or long rotation reveals that static sector.
          // Keep ownership/disposal on the game mesh. Zero instances need no draw.
          mesh=new T.InstancedMesh(source.geometry,uploadMaterial,0);
          mesh.instanceMatrix=source.instanceMatrix;mesh.instanceColor=source.instanceColor;
        }else mesh=new T.Mesh(source,uploadMaterial);
        mesh.frustumCulled=false;uploads.add(mesh);
      }
      // Every offscreen upload restores the active framebuffer before yielding.
      const prior=renderer.getRenderTarget(),ranges=[];
      try{
        // Three uploads attributes and binds index buffers before checking
        // the draw length. Preload them without shading the entire map.
        for(const mesh of uploads.children)if(!mesh.isInstancedMesh){
          const range=mesh.geometry.drawRange;
          ranges.push([range,range.count]);range.count=0;
        }
        renderer.setRenderTarget(target);renderer.render(uploads,camera);
      }finally{
        for(const [range,count] of ranges)range.count=count;
        renderer.setRenderTarget(prior);uploads.clear();
      }
      await tasks.checkpoint();
    }
    const preparedTextures=await preparePaint(renderer,paint,tasks);
    return {engagementPrograms:encounters.size,variants:programs.size,heldVariants:handPrograms.size,preparedTextures,uploadedGeometries:geometries.size,uploadedInstanceBatches:batches.length,parallelShaders:!!parallel};
  }finally{
    uploadMaterial.dispose();target.dispose();
    for(const obj of programs.values())if(obj.isInstancedMesh)obj.dispose();
  }
}
