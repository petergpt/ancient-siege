import * as T from 'three';
import {createOverheadMarks} from './overhead-marks.js';
import {createOverheadCrest} from './overhead-crest.js';
import {eyeHeight} from '../game/combat.js';
import {heightAt,rayCover} from '../game/map.js';

const finite=Number.isFinite;
export function overheadOwner(state,player,pose){
  return !!(pose?.overhead && player?.hp>0 && player.id===pose.seatId &&
    player.id===state?.observerId && !pose.followCamera && !pose.deathView &&
    !state.result && (state.phase==='live'||state.phase==='assembly'));
}

export function positionOverhead(camera,feet,aspect,look,zoom=1){
  const x=feet.x+(look?.x??0),z=feet.z+(look?.z??0);
  // A longer lens keeps the scale of the near and far sides of the lane
  // similar. The camera faces north for either faction, independent of yaw.
  if(camera.aspect!==aspect||camera.fov!==31){
    camera.aspect=aspect;camera.fov=31;camera.updateProjectionMatrix();
  }
  const y=feet.y+.75;
  camera.position.set(x,y+24*zoom,z-.5+16.5*zoom);
  camera.up.set(0,1,0);
  camera.lookAt(x,y,z-.5);
  camera.updateMatrixWorld();
}

export function createOverheadFollow(){
  let focus=null,zoom=1;
  function reset(){focus=null;}
  function follow(camera,feet,aspect,look,scale,dt,snap=false){
    const wanted={x:feet.x+(look?.x??0),y:heightAt(feet.x,feet.z),z:feet.z+(look?.z??0)};
    if(!focus||snap||Math.hypot(wanted.x-focus.x,wanted.z-focus.z)>7){
      focus=wanted;zoom=scale;
    }else{
      // Follow the terrain under the boots, not the owner's jump arc or
      // crouch. Settle packet corrections faster in the plane than in height.
      const ease=rate=>1-Math.exp(-rate*Math.min(.1,Math.max(0,dt)));
      focus.x+=(wanted.x-focus.x)*ease(19);focus.z+=(wanted.z-focus.z)*ease(19);
      focus.y+=(wanted.y-focus.y)*ease(7);zoom+=(scale-zoom)*ease(13);
    }
    positionOverhead(camera,focus,aspect,null,zoom);
  }
  return {follow,reset};
}

// Orders land on terrain even when the pointer overlaps a canopy or a unit.
// Walk down the ray to the first ground crossing, then refine it on a slope.
export function overheadGround(camera,x,y){
  if(!finite(x)||!finite(y)||Math.abs(x)>1||Math.abs(y)>1)return null;
  const ray=new T.Raycaster();
  ray.setFromCamera({x,y},camera);
  const origin=ray.ray.origin,d=ray.ray.direction;
  if(d.y>=-.1)return null;
  const above=t=>origin.y+t*d.y>heightAt(origin.x+t*d.x,origin.z+t*d.z);
  let lo=0,hi=0;
  while(hi<camera.far&&above(hi)){lo=hi;hi+=.4;}
  if(hi>=camera.far)return null;
  for(let i=0;i<10;i++){
    const mid=(lo+hi)/2;
    if(above(mid))lo=mid;else hi=mid;
  }
  return {x:origin.x+hi*d.x,z:origin.z+hi*d.z};
}

export function aimFromOwner(owner,point){
  if(!owner||!point||![owner.x,owner.y,owner.z,point.x,point.y,point.z].every(finite))return null;
  const dx=point.x-owner.x,dz=point.z-owner.z,distance=Math.hypot(dx,dz);
  // The player's own mesh and the marker at its feet cannot select a target.
  if(distance<.54)return null;
  return {yaw:Math.atan2(dx,-dz),pitch:T.MathUtils.clamp(Math.atan2(point.y-owner.y-eyeHeight(owner),distance),-1.52,1.52)};
}

const vertex='varying vec2 screenUV; void main(){screenUV=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
function fullscreen(fragment,uniforms,toneMapped){
  return new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms,toneMapped,
    depthWrite:false,depthTest:false,blending:T.NoBlending});
}

// Sample the actual composed opaque depth. Shader-posed cloth, marching limbs
// and partial cover have the exact shape which was submitted at the cursor.
// Nothing in this pass searches for an actor or snaps a miss to a nearby body.
export function createOverheadView(renderer){
  const camera=new T.PerspectiveCamera(31,1,.18,180);
  const tracking=createOverheadFollow();
  camera.name='Local overhead camera';
  const screen=new T.Scene(),screenCamera=new T.Camera(),size=new T.Vector2();
  const cursor=new T.Vector2(),ray=new T.Raycaster(),point=new T.Vector3(),floor=new T.Vector3();
  const pixel=new Uint8Array(4);
  let worldTarget,pickTarget,quad,crest,marks,colorMaterial,depthMaterial,last,answer,readAt=0,frame=0;
  function allocate(width,height){
    if(!worldTarget){
      // This color buffer goes straight to the display. Three r181 uses its
      // XR output flag to select the screen's tone mapping and color space on
      // a render target. Reuse the resident first-person shader programs and
      // store their encoded bytes in RGBA8. This never starts an XR session.
      // Other renderer versions keep the ordinary linear composition path.
      const display=T.REVISION==='181'&&renderer.outputColorSpace===T.SRGBColorSpace&&renderer.toneMapping===T.ACESFilmicToneMapping;
      const type=!display&&renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType;
      worldTarget=new T.WebGLRenderTarget(width,height,{type,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
      if(display){
        worldTarget.isXRRenderTarget=true;
        worldTarget.texture.colorSpace=renderer.outputColorSpace;
        // Prevent the texture sampler from decoding the bytes during the copy.
        worldTarget.texture.internalFormat='RGBA8';
      }
      worldTarget.depthTexture=new T.DepthTexture(width,height,T.UnsignedIntType);
      worldTarget.depthTexture.name='Local overhead submitted depth';
      pickTarget=new T.WebGLRenderTarget(1,1,{depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
      colorMaterial=fullscreen(`uniform sampler2D picture;uniform float insideVeil;varying vec2 screenUV;
        void main(){gl_FragColor=texture2D(picture,screenUV);
          if(insideVeil>0.){
            float edge=smoothstep(.14,.76,length(screenUV-vec2(.5)));
            gl_FragColor.rgb=mix(gl_FragColor.rgb,${display?'vec3(.57,.60,.59)':'vec3(.20,.22,.21)'},.34+.17*edge);
          }
          ${display?'':'#include <tonemapping_fragment>\n#include <colorspace_fragment>'}
        }`,{picture:{value:worldTarget.texture},insideVeil:{value:0}},!display);
      depthMaterial=fullscreen(`uniform sampler2D depths;uniform vec2 pointer;varying vec2 screenUV;
        void main(){float n=floor(texture2D(depths,pointer).r*16777215.);
          gl_FragColor=vec4(floor(n/65536.),mod(floor(n/256.),256.),mod(n,256.),255.)/255.;
        }`,{depths:{value:worldTarget.depthTexture},pointer:{value:new T.Vector2()}},false);
      const triangle=new T.BufferGeometry();
      triangle.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
      quad=new T.Mesh(triangle,colorMaterial);quad.frustumCulled=false;screen.add(quad);
      marks=createOverheadMarks(worldTarget.depthTexture);screen.add(marks.mesh);
      crest=createOverheadCrest(worldTarget.depthTexture);screen.add(crest.mesh);
    }else if(worldTarget.width!==width||worldTarget.height!==height)worldTarget.setSize(width,height);
  }
  function prepare(){
    // Compile both fullscreen variants with their actual output formats.
    // Keep only tiny placeholders until a player enters the overhead camera.
    if(!worldTarget)allocate(1,1);
    const previous=renderer.getRenderTarget();
    try{
      renderer.setRenderTarget(null);quad.material=colorMaterial;crest.mesh.visible=marks.mesh.visible=true;renderer.compile(screen,screenCamera);
      crest.mesh.visible=marks.mesh.visible=false;
      renderer.setRenderTarget(pickTarget);quad.material=depthMaterial;renderer.compile(screen,screenCamera);
    }finally{crest.mesh.visible=marks.mesh.visible=false;quad.material=colorMaterial;renderer.setRenderTarget(previous);}
  }
  function draw(world,receipt,owner,canAim,receivedAt,afterWorld,insideVeil=false,localPose=null,ground=null){
    last=null;answer=null;frame++;
    renderer.getDrawingBufferSize(size);allocate(size.x,size.y);
    const previous=renderer.getRenderTarget();
    try{
      // The high eye adds 20–45 m of artificial haze to every tile with
      // first-person fog. Preserve weather but remove this vertical bias.
      const density=world.fog?.density;
      if(finite(density))world.fog.density=density*.36;
      try{renderer.setRenderTarget(worldTarget);renderer.clear();renderer.render(world,camera);}
      finally{if(finite(density))world.fog.density=density;}
      // Witnesses query the exact upright body depth before the fullscreen color copy.
      afterWorld?.(camera);
      renderer.setRenderTarget(previous);renderer.clear();quad.material=colorMaterial;
      colorMaterial.uniforms.insideVeil.value=insideVeil?1:0;
      // Add cover cues only to displayed color. They never enter witness
      // callbacks, the world or the later one-pixel depth read.
      const local=overheadOwner(receipt,owner,localPose)&&!receipt.delayed&&
        receipt.players?.some(p=>p.id===owner.id&&p.team===owner.team&&p.deaths===owner.deaths&&
          p.hp>0&&p.connected!==false&&!(p.flashUntil>receipt.time));
      crest.update(camera,owner,local?localPose:null,size.x,size.y);
      const age=performance.now()-receivedAt;
      // Behind masonry this shape is the entire visible body. Keep it when
      // the player hides instructional text or trims the HUD.
      const show=local&&localPose.overheadOwnView&&
        !insideVeil&&age>=0&&age<500&&receipt.phase==='live'&&!receipt.paused&&
        ground?.observerId===owner.id&&ground.matchId===receipt.matchId&&ground.tick===receipt.tick;
      marks.update(camera,show?ground:null,owner?.team,size.x,size.y);
      renderer.render(screen,screenCamera);
      if(canAim&&receipt)last={receipt,id:owner.id,match:receipt.matchId,team:owner.team,life:owner.deaths,tick:receipt.tick,
        receivedAt,submitted:performance.now()};
    }finally{crest.mesh.visible=marks.mesh.visible=false;renderer.setRenderTarget(previous)}
  }
  function aim(x,y,state,owner){
    const now=performance.now();
    if(!last||state!==last.receipt||!owner||owner.id!==last.id||state.observerId!==owner.id||state.matchId!==last.match||
       state.tick!==last.tick||owner.team!==last.team||owner.deaths!==last.life||!(owner.hp>0)||
       owner.flashUntil>state.time||state.result||state.paused||now-last.submitted>120||now-last.receivedAt>150||
       !finite(x)||!finite(y)||Math.abs(x)>1||Math.abs(y)>1)return null;
    if(answer&&answer.x===x&&answer.y===y&&readAt===frame)return answer.value;
    cursor.set(x,y);ray.setFromCamera(cursor,camera);
    const opaque=rayCover(ray.ray.origin,ray.ray.direction,camera.far,state.structures);
    const previous=renderer.getRenderTarget();
    try{
      depthMaterial.uniforms.pointer.value.set(x*.5+.5,y*.5+.5);
      quad.material=depthMaterial;renderer.setRenderTarget(pickTarget);renderer.render(screen,screenCamera);
      renderer.readRenderTargetPixels(pickTarget,0,0,1,1,pixel);
    }finally{quad.material=colorMaterial;renderer.setRenderTarget(previous)}
    const depth=((pixel[0]*256+pixel[1])*256+pixel[2])/16777215;
    let hit=depth<1?point.set(x,y,depth*2-1).unproject(camera):null;
    if(opaque&&(!hit||opaque.distance<ray.ray.origin.distanceTo(hit)))hit=ray.ray.at(opaque.distance,floor);
    const value=aimFromOwner(owner,hit);
    answer={x,y,value};readAt=frame;return value;
  }
  function reset(){last=null;answer=null;tracking.reset();}
  function dispose(){
    reset();worldTarget?.dispose();pickTarget?.dispose();quad?.geometry.dispose();
    colorMaterial?.dispose();depthMaterial?.dispose();crest?.dispose();marks?.dispose();
  }
  return {camera,prepare,draw,aim,reset,dispose,follow:tracking.follow,ground:(x,y)=>overheadGround(camera,x,y)};
}
