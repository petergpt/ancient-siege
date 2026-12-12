import * as T from 'three';
const TAU=Math.PI*2;
function wave(angle,k){return Math.sin(angle*3.0+k)*.48+Math.cos(angle*5.0+k*2)*.33+Math.sin(angle+k*3)*.19;}
// Narrow raised joints and cleaved faces give the linked cliff cells a geological
// surface. Their outer edge follows the registered solid footprint at every level.
export function rockFaces(variant,coarse=false){
  const faces=[],n=24,rows=coarse?[-.5,-.18,.19,.50]:[-.5,-.25,-.22,.12,.15,.40,.50];
  const radius=(j,top)=>top?1:coarse?1:[1,1,.997,1,.997,1,1][j];
  const point=(i,j)=>{
    const a=i/n*TAU,top=j===rows.length-1,k=radius(j,top)*.5;
    const concavity=j===0||top?1:1-.001*(.5+.5*wave(a,variant));
    const y=rows[j]+(j===0||top?0:.066)*wave(a,variant+.51);
    return [Math.cos(a)*k*concavity,y,Math.sin(a)*k*concavity];
  };
  for(let i=0;i<n;i++){
    const a=i/n*TAU,m=.96+.12*wave(a,variant);
    for(let j=1;j<rows.length;j++){
      const p=point(i,j-1),q=point(i+1,j-1),u=point(i,j),v=point(i+1,j);
      const band=coarse?[.78,1.02,1.1][j-1]:[.79,.58,.98,.65,1.04,1.19][j-1];
      faces.push([p,u,q,band*m],[q,u,v,band*m*(.97+.04*Math.sin(i*4.11))]);
    }
    const u=point(i,rows.length-1),v=point(i+1,rows.length-1);
    const cut=[u[0]*.67,.491+.007*wave(a,variant+1),u[2]*.67];
    const next=[v[0]*.67,.491+.007*wave(a+TAU/n,variant+1),v[2]*.67];
    const tone=.95+.15*Math.sin((i>>2)*2.11+variant);
    faces.push([u,cut,v,tone],[v,cut,next,tone*.91],[[.05,.5,-.08],next,cut,tone*.91]);
  }
  return faces;
}
// The outer 24-sided silhouette remains at distance. Its narrow material
// courses and the interior cap tessellation are subpixel beyond the pit rim.
export function distantRockFaces(variant){
  const faces=[],n=24;
  const point=(i,y)=>[Math.cos(i/n*TAU)*.5,y,Math.sin(i/n*TAU)*.5];
  for(let i=0;i<n;i++){
    const a=point(i,-.5),b=point(i+1,-.5),c=point(i,.5),d=point(i+1,.5);
    const tone=.89+.10*wave(i/n*TAU,variant);
    faces.push([a,c,b,tone],[b,c,d,tone],[[0,.5,0],d,c,tone*1.12]);
  }
  return faces;
}
export function rockMesh(variant,distant=false){
  const xyz=[],colors=[];
  for(const [a,b,c,s] of (distant?distantRockFaces(variant):rockFaces(variant)))for(const p of [a,b,c]){
    xyz.push(...p);colors.push(s,s*(1-.014*variant),s*(1-.024*variant));
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
}
export function striatedStone(material,detail){
  material.onBeforeCompile=shader=>{
    shader.uniforms.rockGrain=detail;
    shader.vertexShader='varying vec3 rockLocal;varying vec3 rockWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nrockLocal=position;rockWorld=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='varying vec3 rockLocal;varying vec3 rockWorld;uniform sampler2D rockGrain;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 normalFace=abs(normalize(cross(dFdx(rockWorld),dFdy(rockWorld))));
      vec2 stoneUV=normalFace.y>.65?rockWorld.xz:(normalFace.x>normalFace.z?rockWorld.zy:rockWorld.xy);
      float grit=texture2D(rockGrain,stoneUV*.89).r;
      float cut=rockWorld.y*4.4+dot(rockWorld.xz,vec2(.67,-.58))+.48*sin(rockWorld.x*.7+rockWorld.z*.85)+.15*sin(rockWorld.z*4.1);
      float vein=1.-smoothstep(.01,max(.034,fwidth(cut)*1.4),abs(fract(cut)-.5));
      float fold=.5+.5*cos(cut*6.283185);
      diffuseColor.rgb*= (.48+.85*grit)*(.89+.16*fold);
      diffuseColor.rgb+=vec3(.043,.036,.033)*vein;
    `);
  };
}
