// Two cast wicket leaves fold back onto the cheeks of the original T1 core.
// Their surfaces are cropped from its own triangles so the gaps between the
// horns remain open at grazing angles. The existing shield collar owns time.
import * as THREE from 'three';
import {midTowerFaces} from './mid-tower.js';
import {outerTurn} from './side-roads.js';

const castings = [
  {foot:3.76,height:.82,width:.57,hinge:.49,
    metal:['#816a40','#e4cc8d','#695e48','#777951','#ada074','#706b4e','#72684a','#c7ad70','#5e5b49'],
    pin:'#dac897',edge:'#64634e'},
  {foot:3.46,height:1.10,width:.60,hinge:.48,
    metal:['#704b41','#e3ac77','#795547','#a47961','#b68970','#74564d','#69504c','#bc8c67','#55434a'],
    pin:'#d9ae83',edge:'#5a4140'}
];

// The rebated nose meets its mate below the finial and the top of the
// original gemstone. Each section specifies height, nose and heel.
const sections = [
  [0,.37,.49],[.10,.19,.77],[.22,.075,.91],[.36,.020,.98],[.50,.022,1],
  [.64,.028,.98],[.78,.070,.90],[.90,.22,.78],[1,.46,.63]
];
const bevelStops = [0,.075,.14,.35,.58,.72,.85,.94,1];
const relief = [.002,.015,.012,.019,.024,.015,.011,.017,.002];

const number = n => Number(n).toFixed(6);
function linearRGB(tint) {
  return 'vec3('+new THREE.Color(tint).toArray().map(number).join(',')+')';
}
function profile(stops,values) {
  let source='';
  for (let i=1;i<stops.length;i++) {
    source+='if(t<='+number(stops[i])+')return mix('+values[i-1]+','+values[i]+
      ',clamp((t-'+number(stops[i-1])+')/'+number(stops[i]-stops[i-1])+',0.,1.));\n';
  }
  return source+'return '+values.at(-1)+';';
}
const shaderProfiles = [
  'vec2 wicketSection(float t){',
  profile(sections.map(row=>row[0]),sections.map(([,nose,heel])=>'vec2('+number(nose)+','+number(heel)+')')),'}',
  ...castings.map((casting,team)=>
    'vec4 wicketMetal'+team+'(float t){'+profile(bevelStops,casting.metal.map((c,i)=>
      'vec4('+linearRGB(c)+','+number(relief[i])+')'))+'}')
].join('\n');

function finish() {
  // All color and virtual bevel thickness are evaluated on the occupied
  // stock facade. One depth step resolves coplanar samples on both worlds.
  const material=new THREE.MeshPhongMaterial({color:0xffffff,specular:0x27251e,
    shininess:17,polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:-1,depthWrite:false});
  material.customProgramCacheKey=()=> 'outer-wicket-fitted-v1';
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec3 wicketFace; attribute float wicketOpen; varying vec4 vWicket;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvWicket=vec4(wicketFace,wicketOpen);');
    shader.fragmentShader='varying vec4 vWicket;\n'+shaderProfiles+'\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float u=vWicket.w, x=abs(vWicket.x), y=vWicket.y, team=vWicket.z;
      if(u<0.0)discard;
      vec2 section=wicketSection(y)*mix(.57,.60,team);
      float baseHinge=mix(.49,.48,team);
      float hinge=baseHinge*(1.-(1.-team)*.32*smoothstep(.69,1.,y));
      vec2 folded=hinge+(section-hinge)*cos(1.24*u);
      float flute=(x-folded.x)/max(.0001,folded.y-folded.x);
      vec2 stud=vec2(x-baseHinge,min(abs(y-.32),abs(y-.69))*mix(.82,1.10,team));
      float cap=max(abs(stud.x)*.8660254+stud.y*.5,stud.y)/.043;
      if((flute<0. || flute>1.) && cap>1.)discard;
      vec4 metal=team>.5?wicketMetal1(flute):wicketMetal0(flute);
      vec3 edge=mix(${linearRGB(castings[0].edge)},${linearRGB(castings[1].edge)},team);
      float end=min(y,1.-y);
      float head=smoothstep(.0,.045,end);
      metal.rgb=mix(edge,metal.rgb,head);
      float crown=metal.a*head;
      if(cap<1.){
        vec3 brass=mix(${linearRGB(castings[0].pin)},${linearRGB(castings[1].pin)},team);
        metal.rgb=mix(brass,edge,smoothstep(.45,1.,cap));
        crown=.023+.018*(1.-cap);
      }
      diffuseColor.rgb*=metal.rgb;`);
    // Measured facet relief perturbs the lighting normal only. Cutout edges
    // cannot write a second depth or add coverage outside the stock stone.
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      vec3 qx=dFdx(-vViewPosition),qy=dFdy(-vViewPosition);
      vec3 rx=cross(qy,normal),ry=cross(normal,qx);
      float det=dot(qx,rx);
      normal=normalize(max(abs(det),1.e-7)*normal-
        sign(det)*(dFdx(crown)*rx+dFdy(crown)*ry));`);
  };
  return material;
}

// Clip a supporting polygon by one axis plane. All generated points remain
// on their source triangle, including intersections on the chest or core.
function crop(poly,axis,limit,sign) {
  const out=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[(i+poly.length-1)%poly.length],b=poly[i];
    const da=(a[axis]-limit)*sign,db=(b[axis]-limit)*sign;
    if((da<0)!==(db<0)) {
      const t=da/(da-db);
      out.push(a.map((v,k)=>v+(b[k]-v)*t));
    }
    if(db>=0)out.push(b);
  }
  return out;
}
function supportingFaces(team) {
  const angle=team?-.82:Math.PI-.82,cos=Math.cos(angle),sin=Math.sin(angle);
  const local=([x,y,z])=>[x*cos-z*sin,y,x*sin+z*cos];
  const f=castings[team],pieces=[];
  for(const [a,b,c] of midTowerFaces(team)){
    let p=[local(a),local(b),local(c)];
    const [s,t,v]=p;
    if((t[0]-s[0])*(v[1]-s[1])-(t[1]-s[1])*(v[0]-s[0])<=1e-7)continue;
    p=crop(p,0,-f.width,1);
    p=crop(p,0,f.width,-1);
    p=crop(p,1,f.foot,1);
    p=crop(p,1,f.foot+f.height,-1);
    p=crop(p,2,.18,1);
    if(p.length>=3)pieces.push(p);
  }
  return pieces;
}

export function createOuterShieldArt(root,towers) {
  const pieces=[supportingFaces(0),supportingFaces(1)], positions=[],chart=[],indices=[],spans=new Map();
  towers.forEach((b,index)=>{
    if (b.type!=='tower' || b.tier!==1)return;
    const yaw=outerTurn(b)+(b.team?-.82:Math.PI-.82),cos=Math.cos(yaw),sin=Math.sin(yaw);
    const fit=castings[b.team],first=positions.length/3;
    for(const poly of pieces[b.team]){
      const base=positions.length/3;
      for(const [x,y,z] of poly) {
        positions.push(b.x+cos*x+sin*z,b.floor+y,b.z-sin*x+cos*z);
        chart.push(x,(y-fit.foot)/fit.height,b.team);
      }
      for(let j=1;j+1<poly.length;j++)indices.push(base,base+j,base+j+1);
    }
    spans.set(index,{id:b.id,first,end:positions.length/3,value:-1});
  });
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('wicketFace',new THREE.Float32BufferAttribute(chart,3));
  const state=new THREE.Float32BufferAttribute(new Float32Array(positions.length/3).fill(-1),1);
  state.setUsage(THREE.DynamicDrawUsage);geometry.setAttribute('wicketOpen',state);
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=finish(),mesh=new THREE.Mesh(geometry,material);
  mesh.name='T1 crest wicket plates';
  mesh.renderOrder=1;
  root.add(mesh);
  return {
    pose(index,openness,alive) {
      const s=spans.get(index),value=alive?openness:-1;
      if(!s || s.value===value)return;
      s.value=value;state.array.fill(value,s.first,s.end);
      state.addUpdateRange(s.first,s.end-s.first);state.needsUpdate=true;
    },
    dispose(){mesh.removeFromParent();geometry.dispose();material.dispose();}
  };
}
