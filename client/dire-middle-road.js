import {SRGBColorSpace,TextureLoader} from 'three';

// Two native stands on either side of the crest outside Dire's middle high ground.
export function direRoadStand(x,z){
  const along=(x-41.5)*.721-(z+35.72)*.693;
  const across=(x-41.5)*.693+(z+35.72)*.721;
  return along>-13 && along<12 && Math.abs(across)>3.1 && Math.abs(across)<8.65;
}

const uniforms='uniform sampler2D direBasalt; uniform float direBasaltReady;\n';
export const direBarkPaint=uniforms+`
vec3 direBarkGrain(vec2 coord){
  vec2 p=coord*vec2(1.12,.88);
  vec2 uv=vec2(.801,.001)+fract(p)*vec2(.198,.498);
  vec2 scale=vec2(.198,.498);
  vec3 bark=textureGrad(direBasalt,uv,dFdx(p)*scale,dFdy(p)*scale).rgb;
  return mix(vec3(1.),bark/vec3(.117,.082,.089),direBasaltReady);
}
`;
export const direApproachPaint=direBarkPaint+`
vec3 paintDireApproach(vec3 prior,vec2 world,float grain){
  vec2 uv=(world-vec2(26.,-52.))/34.;
  if(direBasaltReady<.5||min(uv.x,uv.y)<=0.||max(uv.x,uv.y)>=1.)return prior;
  vec4 stone=texture2D(direBasalt,vec2(.8*uv.x,uv.y));
  return mix(prior,stone.rgb*clamp(.81+.19*grain,.84,1.14),stone.a);
}
`;

export function direBarkMaterial(original){
  const material=original.clone();
  material.userData.direTimber=true;
  material.customProgramCacheKey=()=>'dire-middle-trunks';
  material.onBeforeCompile=function(shader,renderer){
    original.onBeforeCompile.call(this,shader,renderer);
    shader.vertexShader='varying vec2 charredBarkUV;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',`#include <project_vertex>
      float girth=max(.14,length(instanceMatrix[0].xyz));
      float rise=length(instanceMatrix[1].xyz);
      charredBarkUV=vec2(uv.x,uv.y*rise/(3.14*girth))+fract(instanceMatrix[3].xz*.63);`);
    shader.fragmentShader=direBarkPaint+'varying vec2 charredBarkUV;\n'+shader.fragmentShader.replace(
      '#include <lights_lambert_fragment>','diffuseColor.rgb*=direBarkGrain(charredBarkUV);\n #include <lights_lambert_fragment>');
  };
  return material;
}

export function bindDireRoad(materials){
  if(!materials.size)return;
  const atlas={value:null},ready={value:0};
  const alive=new Set(materials);
  for(const material of materials){
    const compile=material.onBeforeCompile;
    material.onBeforeCompile=function(shader,renderer){
      compile.call(this,shader,renderer);
      shader.uniforms.direBasalt=atlas;
      shader.uniforms.direBasaltReady=ready;
    };
    function dispose(){
      material.removeEventListener('dispose',dispose);
      alive.delete(material);
      if(!alive.size)atlas.value?.dispose();
    }
    material.addEventListener('dispose',dispose);
  }
  if(typeof document==='undefined')return;
  new TextureLoader().load(new URL('../assets/materials/dire-mid-basalt.webp',import.meta.url).href,map=>{
    if(!alive.size){map.dispose();return;}
    map.flipY=false;map.colorSpace=SRGBColorSpace;map.anisotropy=4;
    atlas.value=map;ready.value=1;
  });
}

// The broken leader and its two smaller forks share the limb beneath them.
// Position Y spans the knot at the base to the original upper tip.
export function direSnagGeometry(three){
  const positions=[],uv=[],sides=5;
  function limb(points){
    let previous;
    for(const [x,y,z,radius] of points){
      const ring=[];
      for(let i=0;i<=sides;i++){
        const a=(i%sides)*2*Math.PI/sides+.28;
        ring.push([x+radius*Math.cos(a),y,z+radius*.78*Math.sin(a)]);
      }
      if(previous){
        for(let i=0;i<sides;i++){
          const j=i+1;
          for(const [vertex,u] of [[previous[i],i],[ring[i],i],[previous[j],j],[previous[j],j],[ring[i],i],[ring[j],j]]){
            positions.push(...vertex);uv.push(u/sides,vertex[1]+.5);
          }
        }
      }
      previous=ring;
    }
  }
  limb([[0,-.55,0,.42],[.13,-.33,.12,.39],[.32,-.16,.13,.32],[.08,.08,-.03,.27],[-.27,.27,-.14,.18],[-.19,.39,-.18,.11],[-.46,.49,-.12,.015]]);
  limb([[.29,-.18,.10,.24],[.65,-.08,.36,.20],[.98,.03,.37,.13],[1.16,.04,.26,.09],[1.41,.14,.32,.012]]);
  limb([[.07,.064,-.01,.16],[-.13,.15,.28,.12],[-.42,.18,.47,.08],[-.57,.26,.59,.012]]);
  const geometry=new three.BufferGeometry();
  geometry.setAttribute('position',new three.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new three.Float32BufferAttribute(uv,2));
  geometry.computeVertexNormals();
  return geometry;
}
