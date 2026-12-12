// Ground finishes follow the two small-camp turns and the Radiant home-jungle trails.
import {SRGBColorSpace,TextureLoader} from 'three';

export const campGroundPaint=/* glsl */`
uniform sampler2D campGround;
uniform float campGroundReady;
uniform sampler2D wolfHollow;
uniform float wolfHollowReady;
uniform sampler2D bottomTurnout;
uniform float bottomTurnoutReady;
vec3 paintBottomTurnout(vec3 base,vec2 p,float grain){
  vec2 uv=(p-vec2(15.,66.))/vec2(46.,17.);
  if(bottomTurnoutReady<.5||min(uv.x,uv.y)<=0.||max(uv.x,uv.y)>=1.)return base;
  vec4 stone=texture2D(bottomTurnout,uv);
  return mix(base,stone.rgb*clamp(.76+.24*grain,.8,1.2),stone.a);
}
vec3 paintWolfHollow(vec3 base,vec2 p,float grain){
  vec2 uv=(p-vec2(-46.,47.))/32.;
  if(min(uv.x,uv.y)<=0.||max(uv.x,uv.y)>=1.||wolfHollowReady<.5)return base;
  vec4 ground=texture2D(wolfHollow,uv);
  return mix(base,ground.rgb*clamp(.63+.37*grain,.8,1.2),ground.a);
}
vec3 paintCampGround(vec3 base,vec2 p,float grain){
  if(p.x>0.)base=paintBottomTurnout(base,p,grain);
  if(campGroundReady<.5)return base;
  bool southern=p.x>0.;
  vec2 origin=southern?vec2(36.,52.):vec2(-69.,-79.);
  vec2 uv=(p-origin)/32.;
  if(min(uv.x,uv.y)<=0.||max(uv.x,uv.y)>=1.)return base;
  vec4 earth=texture2D(campGround,vec2(.5*(uv.x+(southern?1.:0.)),uv.y));
  float micro=clamp(.19+.81*grain,.68,1.26);
  return mix(base,earth.rgb*micro,earth.a);
}
`;

export function attachCampGround(material){
  const ready={value:0},map={value:null};
  const hollowReady={value:0},hollow={value:null};
  const turnoutReady={value:0},turnout={value:null};
  const previous=material.onBeforeCompile,programKey=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.uniforms.campGround=map;
    shader.uniforms.campGroundReady=ready;
    shader.uniforms.wolfHollow=hollow;
    shader.uniforms.wolfHollowReady=hollowReady;
    shader.uniforms.bottomTurnout=turnout;
    shader.uniforms.bottomTurnoutReady=turnoutReady;
  };
  material.customProgramCacheKey=()=>programKey+'/camp-ground-hollow';
  if(typeof document==='undefined')return;
  let disposed=false;
  function loadGround(url,sampler,loaded){
    new TextureLoader().load(url.href,texture=>{
      if(disposed){texture.dispose();return;}
      texture.flipY=false;
      texture.colorSpace=SRGBColorSpace;
      texture.anisotropy=4;
      sampler.value=texture;
      loaded.value=1;
    });
  }
  loadGround(new URL('../assets/materials/camp-verge.webp',import.meta.url),map,ready);
  loadGround(new URL('../assets/materials/radiant-wolf-hollow.webp',import.meta.url),hollow,hollowReady);
  loadGround(new URL('../assets/materials/radiant-bottom-turnout.webp',import.meta.url),turnout,turnoutReady);
  material.addEventListener('dispose',()=>{
    disposed=true;
    map.value?.dispose();
    hollow.value?.dispose();
    turnout.value?.dispose();
  });
}
