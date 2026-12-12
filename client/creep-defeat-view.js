// A participant receipt confirms a defeat. A last-frame depth sample identifies
// the actual body that was drawn at that location, independently of the receipt.
import * as T from 'three';
import {sightClear} from '../game/combat.js';
import {poseLocalWaveDefeat} from './wave-defeat-pose.js';
import {poseWitnessedSiegeDefeat} from './siege-defeat-pose.js';
import {createWitnessedCreepGold} from './witnessed-creep-gold.js';
import {createFinishColorWitness} from './finish-color-witness.js';
import {poseLocalWaveFlinch} from './wave-art.js';
import {createWaveFlinchTracker} from './wave-flinch.js';
import {canShowCreepDefeat,createCreepDefeatTracker,liveOwner} from './creep-defeat.js';

const CAPACITY=8, DURATION=.160, PAID_DURATION=.620;
const paidBodyLight=new T.Color(0x75431e);
const identity=new T.Matrix4(),inverse=new T.Matrix4(),box=new T.Box3(),ray=new T.Ray(),heldRay=new T.Raycaster(),localRay=new T.Ray(),hit=new T.Vector3();
const px=new T.Vector3(), point=new T.Vector3(), size=new T.Vector2(), savedScissor=new T.Vector4();

// An alternate ray only nominates a pixel. The same one-pixel depth and
// equipment tests still have to identify the actual submitted bone-zero surface.
export function selectWitnessHeight(unit,clearAt){
  if(clearAt(.80))return .80;
  if(unit==='ranged'&&clearAt(1.25))return 1.25;
  return null;
}

export function createCreepDefeatView(renderer,world,colorWitness=createFinishColorWitness){
  const witnessFrame=new T.Matrix4(),upper=[];
  const motionPreference=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const gl=renderer.getContext(),tracker=createCreepDefeatTracker(),flinches=createWaveFlinchTracker(),live=[],probes=[],sampled=[],effects=[],idle=[];
  const canQuery=typeof gl.createQuery==='function'&&typeof gl.getQueryParameter==='function';
  const heldMaterial=new T.RawShaderMaterial({glslVersion:T.GLSL3,colorWrite:false,depthWrite:false,depthTest:true,depthFunc:T.EqualDepth,
    vertexShader:'in vec3 position;void main(){gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader:'precision mediump float;out vec4 color;void main(){color=vec4(0.);}'});
  const screenGeometry=new T.BufferGeometry();
  screenGeometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const worldTest=new T.Scene(),heldTest=new T.Scene(),layouts=new Map();
  const discTransform=new T.Matrix4();
  let prior=null,current=null,activeQuery=null,disabled=false;
  function torsoLayout(pool){
    if(layouts.has(pool))return layouts.get(pool);
    const source=pool.geometry,bone=source.getAttribute('waveBone'),indices=source.index?.array;
    const feet=source.getAttribute('waveFeet'),arm=source.getAttribute('waveArm');
    const streams=Object.entries(source.attributes).filter(([,a])=>a.isInstancedBufferAttribute||a.data?.isInstancedInterleavedBuffer);
    // The bounded probe knows how to copy exactly one row from these two streams.
    // An unrecognised pose layout cannot borrow a valid identity from a nearby shape.
    if(!pool.isInstancedMesh||!indices||bone?.itemSize!==1||!feet?.isInstancedBufferAttribute||
       !arm?.isInstancedBufferAttribute||feet.itemSize!==4||arm.itemSize!==4||
       feet.meshPerAttribute!==1||arm.meshPerAttribute!==1||streams.length!==2||
       Object.keys(source.morphAttributes).length||!Object.hasOwn(pool.material,'onBeforeCompile'))return null;
    // Bone zero is the rigid carriage on siege engines and the torso on infantry.
    // A turning wheel or a raised throwing arm cannot qualify its carriage.
    const faces=[];
    for(let i=0;i<indices.length;i+=3){
      if(bone.getX(indices[i])===0&&bone.getX(indices[i+1])===0&&bone.getX(indices[i+2])===0)
        faces.push(indices[i],indices[i+1],indices[i+2]);
    }
    if(!faces.length)return null;
    const material=depthFunc=>{
      // Reuse the actual wave vertex program, including the marching torso.
      // Lights and fragment color never write into the participant's framebuffer.
      const mat=pool.material.clone();
      if(pool.material.defines)mat.defines={...pool.material.defines};
      mat.onBeforeCompile=pool.material.onBeforeCompile;
      mat.customProgramCacheKey=()=>pool.material.customProgramCacheKey();
      mat.colorWrite=false;mat.depthWrite=false;mat.depthTest=true;mat.depthFunc=depthFunc;
      return mat;
    };
    const layout={source,faces,geometries:[],previous:material(T.EqualDepth)};
    layouts.set(pool,layout);return layout;
  }
  function slot(index,layout,poseBuffer,poseIndex,material){
    let geometry=layout.geometries[index];
    if(!geometry){
      geometry=new T.BufferGeometry();
      for(const [name,source] of Object.entries(layout.source.attributes)){
        const attr=name==='waveFeet'||name==='waveArm'?
          new T.InstancedBufferAttribute(new Float32Array(4),4).setUsage(T.DynamicDrawUsage):source;
        geometry.setAttribute(name,attr);
      }
      geometry.setIndex(layout.faces);geometry.boundingSphere=layout.source.boundingSphere;
      layout.geometries[index]=geometry;
    }
    for(const name of ['waveFeet','waveArm']){
      const src=poseBuffer.getAttribute(name),dst=geometry.getAttribute(name);
      dst.copyAt(0,src,poseIndex);dst.needsUpdate=true;
    }
    if(!probes[index]){
      const body=new T.InstancedMesh(geometry,layout.previous,1),hands=new T.Mesh(screenGeometry,heldMaterial);
      const probe={body,hands,pixel:new T.Vector4(),world:null,held:null};
      for(const [object,scene,key] of [[body,worldTest,'world'],[hands,heldTest,'held']]){
        object.frustumCulled=false;
        object.onBeforeRender=()=>{
          const q=probe[key];
          renderer.state.scissor(probe.pixel);
          if(q){gl.beginQuery(gl.ANY_SAMPLES_PASSED,q);activeQuery=q;}
        };
        object.onAfterRender=()=>{if(activeQuery){gl.endQuery(gl.ANY_SAMPLES_PASSED);activeQuery=null;}};
        scene.add(object);
      }
      probes[index]=probe;
    }
    const s=probes[index];
    s.body.geometry=geometry;s.body.material=material;
    s.body.matrixAutoUpdate=false;
    return s;
  }
  function read(q){
    // QUERY_RESULT is legal only after availability. Never wait for the driver.
    if(!q||!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))return false;
    const result=gl.getQueryParameter(q,gl.QUERY_RESULT);
    return result===true||result===1;
  }
  function release(probe){
    for(const key of ['world','held']){
      if(probe[key]&&!gl.isContextLost())gl.deleteQuery(probe[key]);probe[key]=null;
    }
  }
  function freeEffect(e){
    e.colorProof?.dispose();
    const g=e.mesh.geometry;
    // Three removes every attached attribute/index from the renderer on dispose.
    // The sculpt is shared with the living wave pool; retire only owned pose buffers.
    for(const name of Object.keys(g.attributes))if(name!=='waveFeet'&&name!=='waveArm')g.deleteAttribute(name);
    g.setIndex(null);e.mesh.dispose();g.dispose();e.mesh.material.dispose();e.depthMaterial.dispose();
  }
  function retire(e){
    e.gold?.dispose();e.gold=null;
    e.colorProof?.reset();e.lastMetalPixel=null;
    world.remove(e.group);delete e.group.userData.creepId;delete e.group.userData.ownerCreepAward;
    e.anchor=null;e.height=null;e.born=0;e.group.matrix.identity();e.visual.position.set(0,0,0);
    e.visual.rotation.set(0,0,0);e.visual.scale.set(1,1,1);idle.push(e);
  }
  function reset(){
    tracker.reset();flinches.reset();current=prior=null;live.length=sampled.length=0;
    for(const probe of probes)release(probe);
    for(const e of effects)retire(e);effects.length=0;
  }
  function clearSight(state,scope,camera,x,y,z,id,heldRoot,heldCamera){
    point.set(x,y,z);px.copy(point).project(camera);
    if(px.z<=-1||px.z>=1||Math.abs(px.x)>=1||Math.abs(px.y)>=1||
       !sightClear(state,camera.position,point))return false;
    // An equal quantised depth at two overlapping solids cannot identify which
    // body owned the pixel. Conservatively reject this ray for both witnesses.
    ray.origin.copy(camera.position);ray.direction.subVectors(point,camera.position);
    const distance=ray.direction.length();if(!distance)return false;
    ray.direction.divideScalar(distance);
    for(const rows of [state.players,state.creeps,state.field]){
      for(const o of rows??[]){
        if(o.id===id||o.id===scope.ownerId||!(o.hp>0)||!Number.isFinite(o.x)||!Number.isFinite(o.y)||!Number.isFinite(o.z))continue;
        const r=o.kind==='player'?.47:o.kind==='creep'?(o.type==='siege'?1.1:o.vanguard?.56:.43):o.kind==='boss'?1.6:.6;
        const h=o.kind==='player'?(o.crouched?1.36:1.9):o.kind==='boss'?3.3:o.vanguard?2.3:o.type==='siege'?2:1.55;
        if(Math.abs(o.x-x)>distance+r||Math.abs(o.z-z)>distance+r)continue;
        box.min.set(o.x-r,o.y-.04,o.z-r);box.max.set(o.x+r,o.y+h,o.z+r);
        if(ray.intersectBox(box,hit)&&hit.distanceTo(camera.position)<=distance+.02)return false;
      }
    }
    // Current real equipment is submitted with a separate camera/depth clear.
    // Object-local geometry boxes err towards suppressing a partly covered torso.
    if(heldRoot?.visible&&heldCamera){
      heldRoot.updateWorldMatrix(true,true);heldCamera.updateMatrixWorld();
      heldRay.setFromCamera(px,heldCamera);let covered=false;
      heldRoot.traverseVisible(o=>{
        if(covered||!o.isMesh||!o.geometry)return;
        const g=o.geometry;if(!g.boundingBox)g.computeBoundingBox();
        if(!g.boundingBox)return;
        inverse.copy(o.matrixWorld).invert();localRay.copy(heldRay.ray).applyMatrix4(inverse);
        if(localRay.intersectsBox(g.boundingBox))covered=true;
      });
      if(covered)return false;
    }
    return true;
  }
  function spawn(w,now,reducedMotion){
    if(effects.length>=CAPACITY)return;
    const found=idle.findIndex(e=>e.pool===w.pool);let e;
    if(found>=0)e=idle.splice(found,1)[0];
    else{
      if(idle.length+effects.length>=CAPACITY)freeEffect(idle.shift());
      const group=new T.Group(),visual=new T.Group(),g=new T.BufferGeometry(),base=w.pool.geometry;
      for(const [name,a] of Object.entries(base.attributes)){
        if(name==='waveFeet'||name==='waveArm')g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(4),4));
        else g.setAttribute(name,a);
      }
      g.setIndex(base.index);g.boundingSphere=base.boundingSphere;
      const material=w.pool.material.clone();
      if(w.pool.material.defines)material.defines={...w.pool.material.defines};
      material.onBeforeCompile=w.pool.material.onBeforeCompile;
      material.customProgramCacheKey=()=>w.pool.material.customProgramCacheKey();
      material.transparent=true;material.depthWrite=false;material.depthTest=true;
      const weight={value:0};
      material.userData.castSettle=weight;
      if(w.unit==='siege')visual.userData.siegeDefeatSettle=weight;
      // Query the same shader deformation as this retained body. Two simultaneous
      // drops can have different ages even when they use the same living pool.
      const depthMaterial=material.clone();
      if(material.defines)depthMaterial.defines={...material.defines};
      depthMaterial.onBeforeCompile=material.onBeforeCompile;
      depthMaterial.customProgramCacheKey=material.customProgramCacheKey;
      depthMaterial.userData.castSettle=weight;
      depthMaterial.transparent=false;depthMaterial.colorWrite=false;depthMaterial.depthFunc=T.LessEqualDepth;
      const mesh=new T.InstancedMesh(g,material,1);mesh.setMatrixAt(0,identity);mesh.frustumCulled=false;
      group.name='Lane creep defeat';group.matrixAutoUpdate=false;visual.add(mesh);group.add(visual);
      e={group,visual,mesh,depthMaterial,pool:w.pool};
    }
    for(const name of ['waveFeet','waveArm']){
      const a=e.mesh.geometry.getAttribute(name);if(a){a.array.set(w[name]);a.needsUpdate=true;}
    }
    e.group.matrix.fromArray(w.worldMatrix??w.matrix);e.group.matrixWorldNeedsUpdate=true;
    e.group.userData.creepId=w.id;e.unit=w.unit;e.anchor=w.worldMatrix??w.matrix;e.height=w.height;e.born=now;
    e.finishShown=false;
    if(w.ownerAward){
      e.group.userData.ownerCreepAward=w.ownerAward;
      e.gold=createWitnessedCreepGold({delta:w.ownerAward.delta,reducedMotion});
      if(e.gold){
        e.group.add(e.gold.group);
        const coins=e.gold.coins;
        coins.onBeforeRender=(_renderer,_scene,camera)=>sampleMetal(e,coins,camera);
        coins.onAfterRender=()=>e.colorProof?.after();
      }
    }
    world.add(e.group);effects.push(e);
  }
  function start(state,scope,camera,now,heldRoot,heldCamera,reducedMotion,ownerSight,insideVeil=false){
    const own=liveOwner(state,scope);
    if(!own||!canQuery||gl.isContextLost()||!Number.isFinite(now)||
       now<scope.receivedAt||now-scope.receivedAt>100){reset();return;}
    if(prior&&(prior.scope.epoch!==scope.epoch||prior.scope.ownerId!==own.id||
       prior.state.matchId!==state.matchId||prior.team!==own.team||prior.deaths!==own.deaths||
       state.tick<prior.state.tick||state.time<prior.state.time||scope.receivedAt<prior.scope.receivedAt||
       now-prior.at>100||state.tick-prior.state.tick>6))reset();
    const visible=[];let sawUpper=false;
    function loseSight(e){
      const last=e.lastMetalPixel;
      if(last && now>=last.at && now-last.at<=100 && now-e.born<PAID_DURATION*1000 &&
         !state.creeps.some(c=>c.id===e.group.userData.creepId && c.hp>0)){
        scope.onWitnessLost?.({...last.pixel,creditId:e.group.userData.ownerCreepAward.creditId,
          reducedMotion:Boolean(reducedMotion||motionPreference?.matches)});
      }
      retire(e);
    }
    if(prior){
      // This is the last completed picture, before this draw changes the camera.
      // Keep only the physical metal pixel that passed its own world AND held
      // tests. It supplies no 3D coordinates and never renews the body's lease.
      for(const {effect,pixel} of prior.metalSamples){
        if(effect.colorProof.passed()&&scope.screenPixelClear?.(pixel))
          effect.lastMetalPixel={pixel,at:prior.at};
      }
      for(const p of prior.samples){
        const passed=read(p.probe.world)&&(!prior.held||read(p.probe.held));
        if(p.effect){
          const e=p.effect;
          if(!passed){const i=effects.indexOf(e);if(i>=0){effects.splice(i,1);loseSight(e);}}
          else if(p.bodyPixel && !e.finishShown && scope.screenPixelClear?.(p.bodyPixel)){
            e.finishShown=true;
            scope.onFinishShown?.(e.group.userData.ownerCreepAward.creditId);
          }
        }else if(passed){visible.push(p.witness);if(p.witness.height!==.80)sawUpper=true;}
      }
      tracker.presented(prior.state,prior.scope,visible,prior.at);
    }
    // Overhead submissions now offer only personally witnessed bodies. The
    // previous depth sample still has to identify the same living torso.
    if(ownerSight&&(insideVeil||reducedMotion||motionPreference?.matches))flinches.reset();
    else flinches.update(state,scope,now,prior,sawUpper?visible.filter(w=>w.height===.80):visible);
    prior=null;
    const poses=tracker.take(state,scope,now);
    const leaseSight=(x,y,z,id)=>{
      if(ownerSight&&!ownerSight({x,y,z},id))return false;
      return clearSight(state,scope,camera,x,y,z,id,heldRoot,heldCamera);
    };
    const clear=(a,height,id)=>height===.80?
      leaseSight(a[12],a[13]+.80,a[14],id):
      leaseSight(a[12]+height*a[4],a[13]+height*a[5],a[14]+height*a[6],id);
    for(const w of poses)if(clear(w.worldMatrix??w.matrix,w.height,w.id))spawn(w,now,reducedMotion||motionPreference?.matches);
    for(let i=effects.length-1;i>=0;i--){
      const e=effects[i],age=(now-e.born)/1000;
      const id=e.group.userData.creepId;
      const duration=e.gold?PAID_DURATION:DURATION;
      const bodyDuration=e.unit==='siege'?DURATION:duration;
      if(age>=duration||state.creeps.some(c=>c.id===id&&c.hp>0)){
        retire(e);effects.splice(i,1);continue;
      }
      if(!clear(e.anchor,e.height,id)){loseSight(e);effects.splice(i,1);continue;}
      if(e.unit==='siege'){
        poseWitnessedSiegeDefeat(e.visual,{elapsedSeconds:Math.min(age,bodyDuration),durationSeconds:bodyDuration,
          reducedMotion:reducedMotion||motionPreference?.matches});
      }else{
        poseLocalWaveDefeat(e.visual,{unit:e.unit,elapsedSeconds:age,durationSeconds:duration,reducedMotion:reducedMotion||motionPreference?.matches});
      }
      if(ownerSight||e.gold||e.unit==='siege'||e.height!==.80){
        e.visual.updateWorldMatrix(true,false);
        point.set(0,e.height,0).applyMatrix4(e.visual.matrixWorld);
        if(!leaseSight(point.x,point.y,point.z,id)){
          loseSight(e);effects.splice(i,1);continue;
        }
      }
      // After the carriage settles, only its separate depth probe and paid gold remain.
      // Keep its final matrix for the same current owner, world and held-pixel tests.
      e.mesh.visible=age<bodyDuration;
      const remaining=Math.max(0,1-age/bodyDuration);
      const material=e.mesh.material;
      material.opacity=e.gold&&e.unit!=='siege'?Math.min(1,remaining/.30):.78*remaining;
      // Warm the falling sculpt in its own depth-tested pass, including its first picture.
      if(material.emissive){
        material.emissive.copy(e.pool.material.emissive);
        if(e.gold)material.emissive.lerp(paidBodyLight,Math.max(0,1-age/.24));
      }
      e.gold?.pose(age,duration,camera);
    }
    current={state,scope,camera,team:own.team,deaths:own.deaths,heldRoot,heldCamera,ownerSight,insideVeil,metalSamples:[]};live.length=0;
  }
  function offer(e,pool,index){
    if(!current||!(e.hp>0)||e.team===current.team||!canShowCreepDefeat(e.type))return;
    if((e.type==='siege')!==(pool.material.defines?.SIEGE_ENGINE===1))return;
    live.push({e,pool,index});
    if(!flinches.has(e.id))return;
    const pose=flinches.pose(e,()=>{
      point.fromArray(pool.instanceMatrix.array,index*16+12).applyMatrix4(pool.matrixWorld);
      return clearSight(current.state,current.scope,current.camera,point.x,point.y+.80,point.z,e.id,current.heldRoot,current.heldCamera);
    });
    if(pose)poseLocalWaveFlinch(pool,index,pose);
    return pose;
  }
  function pass(scene,camera){
    const enabled=renderer.getScissorTest();renderer.getScissor(savedScissor);
    try{renderer.setScissorTest(true);renderer.render(scene,camera);}
    finally{
      if(activeQuery){gl.endQuery(gl.ANY_SAMPLES_PASSED);activeQuery=null;}
      renderer.setScissor(savedScissor);renderer.setScissorTest(enabled);
    }
  }
  function sampleLiving(c,layout){
    const {e,pool,index}=c,matrix=Array.from(pool.instanceMatrix.array.subarray(index*16,index*16+16));
    const probe=slot(sampled.length,layout,pool.geometry,index,layout.previous),witness={id:e.id,unit:e.type,pool,matrix,height:c.height};
    if(c.upperMatrix)witness.worldMatrix=c.upperMatrix;
    for(const name of ['waveFeet','waveArm']){
      const attr=pool.geometry.getAttribute(name);if(attr)witness[name]=Array.from(attr.array.subarray(index*4,index*4+4));
    }
    probe.pixel.set(Math.floor((c.x*.5+.5)*size.x),Math.floor((c.y*.5+.5)*size.y),1,1);
    probe.body.matrix.copy(pool.matrixWorld);probe.body.matrixWorldNeedsUpdate=true;
    probe.body.instanceMatrix.array.set(matrix);probe.body.instanceMatrix.needsUpdate=true;
    probe.world??=gl.createQuery();probe.body.visible=!!probe.world;
    sampled.push({probe,witness});
  }
  function sampleMetal(effect,coins,camera){
    if(!current?.scope.onWitnessLost||!current.scope.screenPixelClear||current.camera!==camera||current.insideVeil)return;
    const canvas=renderer.domElement,width=canvas?.clientWidth,height=canvas?.clientHeight;
    if(!(width>0&&height>0))return;
    renderer.getDrawingBufferSize(size);
    coins.getMatrixAt(0,discTransform);
    px.setFromMatrixPosition(discTransform).applyMatrix4(coins.matrixWorld).project(camera);
    if(!(Math.abs(px.x)<1&&Math.abs(px.y)<1&&Math.abs(px.z)<1))return;
    const x=Math.floor((px.x*.5+.5)*size.x),y=Math.floor((px.y*.5+.5)*size.y);
    const pixel={x:(x+.5)/size.x,y:1-(y+.5)/size.y,width,height};
    if(!current.scope.screenPixelClear(pixel))return;
    effect.colorProof??=colorWitness(renderer);
    if(effect.colorProof.before(x,y,camera)){
      current.metalSamples.push({effect,pixel});
    }
  }
  function worldDrawn(camera){
    sampled.length=0;upper.length=0;if(!current)return;
    renderer.getDrawingBufferSize(size);
    for(const p of probes){p.body.visible=false;p.hands.visible=false;}
    for(const e of effects){
      const layout=torsoLayout(e.pool);if(!layout)continue;
      e.group.updateWorldMatrix(true,true);
      point.set(0,e.height,0).applyMatrix4(e.visual.matrixWorld);px.copy(point).project(camera);
      const probe=slot(sampled.length,layout,e.mesh.geometry,0,e.depthMaterial);
      probe.pixel.set(Math.floor((px.x*.5+.5)*size.x),Math.floor((px.y*.5+.5)*size.y),1,1);
      probe.body.matrix.copy(e.mesh.matrixWorld);probe.body.matrixWorldNeedsUpdate=true;
      probe.body.setMatrixAt(0,identity);probe.body.instanceMatrix.needsUpdate=true;
      probe.world??=gl.createQuery();probe.body.visible=!!probe.world;
      // The body and the personal reward stay distinct when the HUD or held kit
      // covered the sampled torso. Never carry the body's position into the receipt.
      let bodyPixel=null;
      if(e.gold && e.mesh.visible && !e.finishShown && !current.insideVeil && current.scope.onFinishShown){
        const canvas=renderer.domElement;
        const pixel={x:(probe.pixel.x+.5)/size.x,y:1-(probe.pixel.y+.5)/size.y,
          width:canvas.clientWidth,height:canvas.clientHeight};
        if(current.scope.screenPixelClear?.(pixel))bodyPixel=pixel;
      }
      sampled.push({probe,effect:e,bodyPixel});
    }
    for(const c of live){
      const {pool,index}=c;
      point.fromArray(pool.instanceMatrix.array,index*16+12).applyMatrix4(pool.matrixWorld);point.y+=.80;
      px.copy(point).project(camera);c.x=px.x;c.y=px.y;c.z=px.z;c.score=px.x*px.x+px.y*px.y;
    }
    // Preserve existing infantry witnesses when the query budget is full.
    live.sort((a,b)=>Number(a.e.type==='siege')-Number(b.e.type==='siege')||a.score-b.score);
    for(const c of live){
      if(sampled.length>=CAPACITY)break;
      if(Math.abs(c.x)>=1||Math.abs(c.y)>=1||c.z<=-1||c.z>=1)continue;
      const {e,pool,index}=c,layout=torsoLayout(pool);
      if(!layout)continue;
      const a=pool.instanceMatrix.array,at=index*16;
      const height=selectWitnessHeight(e.type,h=>{
        if(h===.80)return clearSight(current.state,current.scope,camera,a[at+12],a[at+13]+.80,a[at+14],e.id,null,null);
        // Only the torso centre was admitted by both grounded eyes before
        // overhead world submission. A different pixel cannot borrow that proof.
        if(current.ownerSight)return false;
        witnessFrame.fromArray(a,at).premultiply(pool.matrixWorld);
        point.set(0,h,0).applyMatrix4(witnessFrame);
        return clearSight(current.state,current.scope,camera,point.x,point.y,point.z,e.id,null,null);
      });
      if(height===null)continue;
      c.height=height;
      if(height===.80)sampleLiving(c,layout);
      else{
        c.x=px.x;c.y=px.y;c.upperMatrix=witnessFrame.toArray();
        upper.push(c);
      }
    }
    // Extra caster coverage uses only slots left after the ordinary witnesses.
    for(const c of upper){
      if(sampled.length>=CAPACITY)break;
      sampleLiving(c,torsoLayout(c.pool));
    }
    if(sampled.length)pass(worldTest,camera);
  }
  function finish(camera,hasHeld,now){
    if(!current)return;
    if(hasHeld&&sampled.length){
      // The first-person pass cleared world depth. Check that exactly the same
      // physical pixel still has the clear depth, after all held surfaces drew.
      for(const {probe} of sampled){probe.held??=gl.createQuery();probe.hands.visible=!!probe.held;}
      pass(heldTest,camera);
    }
    for(const {effect} of current.metalSamples)effect.colorProof.finish(camera,hasHeld);
    prior={...current,samples:sampled.slice(),held:hasHeld,at:now};current=null;
  }
  function dispose(){
    reset();for(const p of probes)p.body.dispose();
    for(const e of idle)freeEffect(e);idle.length=0;
    for(const layout of layouts.values()){
      for(const g of layout.geometries){
        if(!g)continue;
        for(const name of Object.keys(g.attributes))if(name!=='waveFeet'&&name!=='waveArm')g.deleteAttribute(name);
        g.dispose();
      }
      layout.previous.dispose();
    }
    screenGeometry.dispose();heldMaterial.dispose();
  }
  function safe(call){
    return (...args)=>{
      if(disabled)return;
      try{return call(...args);}
      catch(error){
        // The optional visual cannot make an otherwise healthy game frame fail.
        disabled=true;reset();console.warn('Lane defeat visibility unavailable',error);
      }
    };
  }
  return {clearSight,start:safe(start),offer,worldDrawn:safe(worldDrawn),finish:safe(finish),reset,dispose};
}
