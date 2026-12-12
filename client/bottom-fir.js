import * as T from 'three';

// Pines on the two shoulders of the Radiant Bottom bow. Use their registered
// site for every child bough, including those which overhang the edge.
export function bottomFirSeed(site,art){
  if(!art.pine||site.x<=-31||site.x>=1||site.z<=64||site.z>=90)return 0;
  return .1+.89*((site.seed*97)%251)/251;
}

export function firPlate(){
  const spare=new T.DataTexture(new Uint8Array([80,95,80,255]),1,1);spare.needsUpdate=true;
  const bottomFirPlate={value:spare},bottomFirReady={value:0};
  let disposed=false;
  if(typeof document!=='undefined'){
    new T.TextureLoader().load(new URL('../assets/materials/bottom-fir-whorls.webp',import.meta.url).href,map=>{
      if(disposed){map.dispose();return;}
      map.flipY=false;map.anisotropy=4;map.needsUpdate=true;
      bottomFirPlate.value=map;bottomFirReady.value=1;
    });
  }
  return {bottomFirPlate,bottomFirReady,dispose(){
    disposed=true;
    if(bottomFirPlate.value!==spare)bottomFirPlate.value.dispose();
    spare.dispose();
  }};
}

const firPigment=/* glsl */`
  uniform sampler2D bottomFirPlate;
  uniform float bottomFirReady;
  vec3 firPaint(vec2 uv,float bark){
    // The panels have separate horizontal wraps. Keep the texture gradients
    // continuous at the wrap and the mip footprint inside the selected panel.
    vec2 scale=vec2(mix(.746,.246,bark),.994);
    vec2 at=vec2(mix(.002,.752,bark),.003)+scale*vec2(fract(uv.x),clamp(uv.y,0.,1.));
    vec3 ink=textureGrad(bottomFirPlate,at,scale*dFdx(uv),scale*dFdy(uv)).rgb;
    return ink*ink;
  }
  vec3 firNeedleTone(vec3 ink,float seed){
    // Modulate the map's original fine-needle value. Even deep shadow and
    // the old warm underside retain their local lighting and original hue.
    float value=dot(ink,vec3(.24,.63,.13));
    float relief=clamp(1.+(value-.067)*3.25+.025*(seed-.5),.82,1.28);
    float tip=smoothstep(.083,.155,value);
    return relief*mix(vec3(.986,.997,1.012),vec3(1.033,1.004,.978),tip);
  }
  vec3 firBole(vec3 base,vec3 ink){
    float value=dot(ink,vec3(.24,.63,.13));
    float plate=clamp(1.+3.2*(value-.12),.77,1.20);
    return base*plate*mix(vec3(.98,.993,1.01),vec3(1.021,1.,.975),smoothstep(.12,.20,value));
  }
`;

export function firInstances(shape,rows){
  const painted=new T.BufferGeometry();
  for(const [key,a] of Object.entries(shape.attributes))painted.setAttribute(key,a);
  painted.setIndex(shape.index);
  for(const group of shape.groups)painted.addGroup(group.start,group.count,group.materialIndex);
  painted.boundingSphere=shape.boundingSphere;painted.boundingBox=shape.boundingBox;
  painted.setAttribute('firSeed',new T.InstancedBufferAttribute(Float32Array.from(rows,row=>row.firSeed||0),1));
  return painted;
}

export function firMaterial(base,{bottomFirPlate,bottomFirReady},bark){
  const mat=base.clone();
  mat.userData.bottomFirReady=bottomFirReady;
  mat.customProgramCacheKey=()=>base.customProgramCacheKey()+(bark?'/fir-bole':'/fir-bough');
  mat.onBeforeCompile=function(shader,renderer){
    base.onBeforeCompile.call(base,shader,renderer);
    Object.assign(shader.uniforms,{bottomFirPlate,bottomFirReady});
    shader.vertexShader='attribute float firSeed;varying vec4 firUV;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      float offset=fract(dot(instanceMatrix[3].xz,vec2(.217,.319)));
      firUV=vec4(uv.x+offset,1.-uv.y,normal.y,firSeed);`);
    shader.fragmentShader=firPigment+'\nvarying vec4 firUV;\n'+shader.fragmentShader.replace(
      '#include <lights_lambert_fragment>',`
      if(firUV.w>.0 && bottomFirReady>.5 ${bark?'':'&& firUV.z>.06'}){
        vec2 at=firUV.xy;
        ${bark?'at.y=clamp(at.y,.001,.999);':`at.x+=.17*firUV.w;
        at.y=clamp(at.y+.065*sin(6.283*(at.x+firUV.w)),.0,1.);`}
        vec3 ink=firPaint(at,${bark?'1.':'0.'});
        float value=dot(ink,vec3(.24,.63,.13));
        ${bark?'diffuseColor.rgb=firBole(diffuseColor.rgb,ink);':'diffuseColor.rgb*=firNeedleTone(ink,firUV.w);'}
        // Height from the painted needle and bark ridges perturbs the diffuse
        // light within a face. The rasterised triangle and its depth stay fixed.
        vec3 dp1=dFdx(-vViewPosition),dp2=dFdy(-vViewPosition);
        vec3 r1=cross(dp2,normal),r2=cross(normal,dp1);
        float det=dot(dp1,r1);
        normal=normalize(normal-clamp(sign(det)/max(abs(det),.00001)*${bark?'.012':'.016'}*
             (dFdx(value)*r1+dFdy(value)*r2),vec3(-.10),vec3(.10)));
      }
      #include <lights_lambert_fragment>`);
  };
  return mat;
}
