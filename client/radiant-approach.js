import {SRGBColorSpace,TextureLoader} from 'three';

// The western 768 pixels cover 28 metres of the registered lane. Three
// square faces down its eastern edge belong to the existing raised flags.
export function onRadiantApproach(x,z){
  return x>-43 && x<-15 && z>12 && z<40;
}

export const radiantApproachPaint=`
uniform sampler2D approachStone;
uniform float approachReady;
vec3 paintRadiantApproach(vec3 base,vec3 point,float grain){
  vec2 uv=(point.xz-vec2(-43.,12.))/28.;
  if(approachReady<.5||min(uv.x,uv.y)<=0.||max(uv.x,uv.y)>=1.)return base;
  vec4 paint=texture2D(approachStone,vec2(uv.x*.75,uv.y));
  return mix(base,paint.rgb*clamp(.81+.19*grain,.84,1.13),paint.a);
}
`;

export function flagstoneMaterial(base){
  const material=base.clone();
  material.userData.approachFlag=true;
  material.customProgramCacheKey=()=>'radiant-approach-flags';
  material.onBeforeCompile=shader=>{
    base.onBeforeCompile(shader);
    shader.vertexShader='varying vec3 flagFace;varying float flagSeed;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nflagFace=position;flagSeed=fract(dot(instanceMatrix[3].xz,vec2(.371,.619)));');
    shader.fragmentShader='uniform sampler2D approachStone;uniform float approachReady;varying vec3 flagFace;varying float flagSeed;\n'+shader.fragmentShader.replace(
      '#include <lights_lambert_fragment>',`
      if(approachReady>.5){
        float row=floor(flagSeed*3.);
        vec2 uv=clamp(flagFace.xz+.5,vec2(.005),vec2(.995));
        vec3 face=texture2D(approachStone,vec2(.75+.25*uv.x,(row+uv.y)/3.)).rgb;
        float rise=smoothstep(.12,.49,flagFace.y);
        vec3 wear=clamp(diffuseColor.rgb/vec3(.44,.41,.29),vec3(.77),vec3(1.14));
        diffuseColor.rgb=face*wear*mix(.63,1.,rise);
      }
      #include <lights_lambert_fragment>`);
  };
  return material;
}

// One optional texture per world, shared by the terrain and foreground stones.
export function bindApproachSurface(materials){
  if(!materials.size)return;
  const stone={value:null},ready={value:0};
  const alive=new Set(materials);
  for(const material of materials){
    const previous=material.onBeforeCompile;
    material.onBeforeCompile=function(shader,renderer){
      previous.call(this,shader,renderer);
      shader.uniforms.approachStone=stone;
      shader.uniforms.approachReady=ready;
    };
    function dispose(){
      material.removeEventListener('dispose',dispose);
      alive.delete(material);
      if(!alive.size)stone.value?.dispose();
    }
    material.addEventListener('dispose',dispose);
  }
  if(typeof document==='undefined')return;
  new TextureLoader().load(new URL('../assets/materials/radiant-mid-approach.webp',import.meta.url).href,texture=>{
    if(!alive.size){texture.dispose();return;}
    texture.colorSpace=SRGBColorSpace;
    texture.flipY=false;
    texture.anisotropy=4;
    stone.value=texture;
    ready.value=1;
  });
}
