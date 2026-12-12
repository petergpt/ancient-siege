// Each slot checks a small backing-pixel patch after all world geometry, and the very
// same patch after the first-person depth clear and held equipment. Proxies
// borrow the actual torso geometry, material vertex path and current skeleton.
import * as T from 'three';

export function createOperatorDepth(renderer){
 const gl=renderer.getContext(),world=new T.Scene(),hands=new T.Scene(),slots=[];
 const saved=new T.Vector4(),size=new T.Vector2(),probePoint=new T.Vector3(),materials=new Map();
 const plane=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
 const handMaterial=new T.RawShaderMaterial({glslVersion:T.GLSL3,colorWrite:false,depthWrite:false,depthTest:true,depthFunc:T.GreaterDepth,
   vertexShader:'in vec3 position;void main(){gl_Position=vec4(position.xy,1.,1.);}',
   fragmentShader:'precision mediump float;out vec4 color;void main(){color=vec4(0.);}'});
 let opened=null;
 function material(source){
   if(!materials.has(source)){
     const m=source.clone();if(source.defines)m.defines={...source.defines};
     m.onBeforeCompile=source.onBeforeCompile;m.customProgramCacheKey=()=>source.customProgramCacheKey();
     m.colorWrite=false;m.depthWrite=false;m.depthTest=true;m.depthFunc=T.EqualDepth;
     materials.set(source,m);
   }
   return materials.get(source);
 }
 function wire(mesh,slot,key){
   mesh.frustumCulled=false;
   mesh.onBeforeRender=()=>{renderer.state.scissor(slot.pixel);gl.beginQuery(gl.ANY_SAMPLES_PASSED,slot[key]);opened=slot[key];};
   mesh.onAfterRender=()=>{if(opened){gl.endQuery(gl.ANY_SAMPLES_PASSED);opened=null;}};
   return mesh;
 }
 function prepare(camera,bodies){
   // Compile against the unlit depth scene. Both kinds of witness use the
   // same fullscreen held-depth shader. No surface or visibility query runs.
   renderer.compile(new T.Mesh(plane,handMaterial),camera,hands);
   for(const body of bodies){
     if(!body?.isMesh||Array.isArray(body.material))continue;
     const proxy=body.isSkinnedMesh?new T.SkinnedMesh(body.geometry,material(body.material)):new T.Mesh(body.geometry,material(body.material));
     if(body.isSkinnedMesh)proxy.bind(body.skeleton,body.bindMatrix);
     renderer.compile(proxy,camera,world);
   }
 }
 function get(i){
   if(!slots[i]){
     const s={pixel:new T.Vector4(),worldQuery:null,heldQuery:null,body:null,hands:null};
     s.hands=wire(new T.Mesh(plane,handMaterial),s,'heldQuery');hands.add(s.hands);slots[i]=s;
   }
   return slots[i];
 }
 function queryMatches(q,needsSamples){
   if(!q||!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))return false;
   const answer=gl.getQueryParameter(q,gl.QUERY_RESULT);return needsSamples?(answer===true||answer===1):(answer===false||answer===0);
 }
 function pass(scene,camera){
   const enabled=renderer.getScissorTest();renderer.getScissor(saved);
   try{renderer.setScissorTest(true);renderer.render(scene,camera);}
   finally{if(opened){gl.endQuery(gl.ANY_SAMPLES_PASSED);opened=null;}renderer.setScissor(saved);renderer.setScissorTest(enabled);}
 }
 function reset(){
   for(const s of slots){
     for(const k of ['worldQuery','heldQuery']){if(s[k]&&!gl.isContextLost())gl.deleteQuery(s[k]);s[k]=null;}
     if(s.body)s.body.visible=false;s.hands.visible=false;
   }
 }
 function startWorld(samples,camera){
   renderer.getDrawingBufferSize(size);
   for(const s of slots){if(s.body)s.body.visible=false;s.hands.visible=false;}
   for(let i=0;i<samples.length;i++){
     const sample=samples[i],s=get(i),body=sample.body;
     if(!s.body||!!s.body.isSkinnedMesh!==!!body.isSkinnedMesh){
       if(s.body)world.remove(s.body);
       s.body=wire(body.isSkinnedMesh?new T.SkinnedMesh(body.geometry,material(body.material)):new T.Mesh(body.geometry,material(body.material)),s,'worldQuery');
       s.body.matrixAutoUpdate=false;world.add(s.body);
     }
     s.body.geometry=body.geometry;s.body.material=material(body.material);
     s.body.matrix.copy(body.matrixWorld);
     if(body.isSkinnedMesh){
       s.body.skeleton=body.skeleton;s.body.bindMode=body.bindMode;s.body.bindMatrix.copy(body.bindMatrix);
       s.body.bindMatrixInverse.copy(body.bindMatrixInverse);
     }
     s.body.matrixWorldNeedsUpdate=true;
     probePoint.copy(sample.point).project(camera);
     const half=Math.max(1,Math.min(3,Math.round(size.y/240)));
     s.pixel.set(Math.floor((probePoint.x*.5+.5)*size.x)-half,Math.floor((probePoint.y*.5+.5)*size.y)-half,2*half+1,2*half+1);
     s.worldQuery??=gl.createQuery();s.body.visible=!!s.worldQuery;sample.slot=s;
   }
   if(samples.length)pass(world,camera);
 }
 function endHeld(samples,cam,hasHeld){
   if(!hasHeld||!samples.length)return;
   for(const sample of samples){const s=sample.slot;s.heldQuery??=gl.createQuery();s.hands.visible=!!s.heldQuery;}
   pass(hands,cam);
 }
 function dispose(){reset();for(const m of materials.values())m.dispose();materials.clear();handMaterial.dispose();plane.dispose();world.clear();hands.clear();}
 return {prepare,startWorld,endHeld,passed:(s,h)=>!!s&&queryMatches(s.worldQuery,true)&&(!h||queryMatches(s.heldQuery,false)),reset,dispose};
}
