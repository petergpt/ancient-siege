// Existing wood finishes on the Southern camp and Radiant lane approaches.
// Existing triangles, canopy cutouts and their depth remain the boundary.
import * as T from 'three';

// The two smaller stands flank the lane through the Radiant tier-two tower.
const stands=[[-31.6,62.1,15.5,11.3],[-24.55,29.15,5.3,7.6],[-37.15,22.65,5.2,5.7]];
// Follow the sloping lane-edge trees from the bottom ramp toward the tower.
// The skewed ellipse ends inside the two verges, clear of the camp interior.
const bottomRoad={x:38.0,z:75.1,rx:22.0,rz:8.6,slope:-.096};
export function bottomRoadWood(x,z){
  const dx=x-bottomRoad.x;
  const dz=z-bottomRoad.z-bottomRoad.slope*dx;
  return (dx/bottomRoad.rx)**2+(dz/bottomRoad.rz)**2<1;
}
export function southernWood(x,z){
  return stands.some(([cx,cz,rx,rz])=>((x-cx)/rx)**2+((z-cz)/rz)**2<1);
}
const roadLocation=`
  float bottomRoadTimber(vec2 point){
    float dx=point.x-${bottomRoad.x.toFixed(1)};
    vec2 across=vec2(dx,point.y-${bottomRoad.z}-dx*(${bottomRoad.slope}))/vec2(${bottomRoad.rx.toFixed(1)},${bottomRoad.rz});
    return 1.-step(1.,dot(across,across));
  }`;
export const woodLocation=`
  float timberStand(vec2 point,vec4 stand){
    vec2 d=(point-stand.xy)/stand.zw;
    return 1.-step(1.,dot(d,d));
  }
  float southernGrove(vec2 point){
    return max(timberStand(point,vec4(${stands[0].join(',')})),
      max(timberStand(point,vec4(${stands[1].join(',')})),timberStand(point,vec4(${stands[2].join(',')}))));
  }`;

export function woodSurface(){
  const neutral=new T.DataTexture(new Uint8Array([165,165,165,255]),1,1);
  neutral.needsUpdate=true;
  const woodBark={value:neutral},woodReady={value:0};
  let retired=false;
  if(typeof document!=='undefined')new T.TextureLoader().load(new URL('../assets/materials/southern-wood-bark.webp',import.meta.url).href,map=>{
    if(retired){map.dispose();return;}
    map.wrapS=T.RepeatWrapping;
    woodBark.value=map;woodReady.value=1;
  });
  return {woodBark,woodReady,dispose(){
    retired=true;
    if(woodBark.value!==neutral)woodBark.value.dispose();
    neutral.dispose();
  }};
}

export const woodFinish=`
  uniform sampler2D woodBark;
  uniform float woodReady;
  vec3 woodPlate(vec2 p,float pine,float crown){
    // Leave a texel of separation between the four repeating plates.
    vec2 at=.5*(vec2(pine,crown)+.008+.984*fract(p));
    return textureGrad(woodBark,at,.492*dFdx(p),.492*dFdy(p)).rgb;
  }
  vec3 woodPigment(vec2 coord,float pine,float base){
    vec3 pigment=woodPlate(coord*vec2(2.,1.85),pine,0.);
    vec3 collar=mix(vec3(.63,.76,.60),vec3(1.),smoothstep(.03,.63,base));
    // Undo the ochre tint of the stock shaft before applying the authored pigment.
    vec3 color=pow(pigment,vec3(2.2))/vec3(.185,.136,.072);
    return mix(vec3(1.),color*collar,woodReady);
  }
  vec3 turnoutBark(vec2 coord,float height){
    // Long, separate vertical fissures follow the shaft. Only the lowest
    // part takes damp colour. The underlying wood tint and light stay live.
    vec3 plate=woodPlate(coord*vec2(2.4,.43),1.,0.);
    float ridge=smoothstep(.16,.53,dot(plate,vec3(.30,.56,.14)));
    vec3 grain=mix(vec3(.63,.65,.68),vec3(1.57,1.37,1.26),ridge);
    vec3 foot=mix(vec3(.81,.94,.79),vec3(1.),smoothstep(.04,.53,height));
    return mix(vec3(1.),grain*foot,woodReady);
  }`;

// Extend the ordinary instanced bark material in place. Roadside trunks and
// their branches keep the same sector, bounds and draw as the rest of the wood.
export function turnoutShaft(material,timber){
  const previous=material.onBeforeCompile,oldKey=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>oldKey+'-turnout';
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    if(this!==material)return; // Dire's separately painted clone shares the base bark callback.
    shader.uniforms.woodBark=timber.woodBark;shader.uniforms.woodReady=timber.woodReady;
    shader.vertexShader=roadLocation+'\nvarying vec4 turnoutStem;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec2 pivot=instanceMatrix[3].xz;
      vec3 axis=instanceMatrix[1].xyz;
      float height=uv.y*length(axis),phase=dot(pivot,vec2(.213,.417));
      turnoutStem=vec4(uv.x+phase,height/max(.58,length(instanceMatrix[0].xyz)*3.14159)+phase*.37,
        height+(1.-step(.97,normalize(axis).y)),bottomRoadTimber(pivot));
    `);
    shader.fragmentShader=woodFinish+'\nvarying vec4 turnoutStem;\n'+shader.fragmentShader.replace('#include <lights_lambert_fragment>',`
      if(turnoutStem.w>.5)diffuseColor.rgb*=turnoutBark(turnoutStem.xy,turnoutStem.z);
      #include <lights_lambert_fragment>
    `);
  };
}

export function woodlandShaft(base,timber,pine){
  const material=base.clone();
  material.customProgramCacheKey=()=>'southern-wood-shaft';
  material.onBeforeCompile=shader=>{
    shader.uniforms.woodBark=timber.woodBark;shader.uniforms.woodReady=timber.woodReady;
    shader.uniforms.woodPine={value:+pine};
    shader.vertexShader='varying vec3 shaftUV;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec2 center=instanceMatrix[3].xz;
      float height=uv.y*length(instanceMatrix[1].xyz);
      float phase=dot(center,vec2(.213,.417));
      shaftUV=vec3(uv.x+phase,height/max(.58,length(instanceMatrix[0].xyz)*3.14159)+phase*.37,height);
    `);
    shader.fragmentShader=woodFinish+'\nuniform float woodPine;varying vec3 shaftUV;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>','#include <color_fragment>\n diffuseColor.rgb*=woodPigment(shaftUV.xy,woodPine,shaftUV.z);');
  };
  return material;
}

// Local bark and foliage use two rows of a single RGB plate. This treatment
// runs after the existing crown's diffuse paint and before ordinary lighting.
export function woodlandCrown(material,timber,pine){
  const previous=material.onBeforeCompile,oldKey=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>oldKey+'-southern-crown';
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.uniforms.woodBark=timber.woodBark;shader.uniforms.woodReady=timber.woodReady;
    shader.vertexShader=woodLocation+roadLocation+'\nvarying vec4 groveLeaf;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec2 pivot=instanceMatrix[3].xz;
      vec3 point=(instanceMatrix*vec4(position,1.)).xyz;
      groveLeaf=vec4(point,southernGrove(pivot)+2.*bottomRoadTimber(pivot));
    `);
    shader.fragmentShader=woodFinish+'\nvarying vec4 groveLeaf;\n'+shader.fragmentShader.replace('#include <lights_lambert_fragment>',`
      if(groveLeaf.w>.5 && woodReady>.5){
        vec3 face=abs(cross(dFdx(groveLeaf.xyz),dFdy(groveLeaf.xyz)));
        vec2 leafUV=face.y>max(face.x,face.z)?groveLeaf.xz:(face.z>face.x?groveLeaf.xy:groveLeaf.zy);
        vec3 leaf=woodPlate(leafUV*.73,${pine?'1.':'0.'},1.);
        vec3 coat=leaf*leaf*1.16;
        if(groveLeaf.w>1.5){
          // Keep the fine needle/leaf shapes underneath the local bronze
          // tips and cool shade rather than painting over the whole crown.
          float tip=smoothstep(.22,.63,dot(leaf,vec3(.23,.66,.11)));
          diffuseColor.rgb*=mix(vec3(.84,.92,.96),vec3(1.25,1.12,.91),tip);
        }else diffuseColor.rgb=mix(diffuseColor.rgb,coat,${pine?'.69':'.79'});
      }
      #include <lights_lambert_fragment>
    `);
  };
}
