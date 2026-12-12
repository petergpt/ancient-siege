// The 7.42 gates have two separate diagonal flights each. Centers, directions
// and widths below are projected from the pinned 4096px overhead. Floor marks
// stay on native renderer triangles so they never mask a grazing shot.
import * as T from 'three';
import {LANDMARKS, heightAt} from '../game/map.js';

const paint = /* glsl */ `
varying vec3 gateWorld;
uniform vec2 courtOrigin;
uniform float southCourt;
float coal=0.;
float patina=1.;
float seed(vec2 id){return fract(sin(dot(id,vec2(27.31,72.19)))*4375.13);}
float ramp(vec2 p,vec2 center,vec2 forward,float width,float lengthM,inout vec3 color) {
  vec2 local=p-center;
  float s=dot(local,forward)+lengthM*.5;
  float t=dot(local,vec2(-forward.y,forward.x));
  if (s<0. || s>lengthM || abs(t)>width*.5) return 0.;
  float curb=step(width*.5-.44,abs(t));
  float count=mix(8.,4.,curb);
  float row=floor(s*count/lengthM);
  float piece=mix(1.36+.14*seed(vec2(row,9.)),.44,curb);
  float tt=mix(t+mod(row,2.)*.68,abs(t)-width*.5+.44,curb);
  float cell=floor(tt/piece), variation=seed(vec2(row,cell));
  float noise=.5+.31*sin(18.*p.x-9.*p.y+variation)+.18*cos(11.*p.x+14.*p.y);
  float wiggle=mix(.017,.007,curb)*sin(tt*8.5+row*4.1);
  float inRow=fract((s+wiggle)*count/lengthM)*lengthM/count;
  float inBlock=fract((tt+.012*cos(s*16.+variation))/piece)*piece;
  float along=min(inRow,lengthM/count-inRow);
  float across=min(inBlock,piece-inBlock);
  float edge=min(min(along,across),.72*(along+across)-.028-.051*variation);
  float footprint=smoothstep(.011,.035,edge);
  float nose=(1.-smoothstep(.032,.089,inRow))*footprint;
  float riser=(1.-smoothstep(.026,.122,lengthM/count-inRow))*footprint;
  vec3 joint=mix(vec3(.060,.065,.073),vec3(.155,.145,.098),southCourt);
  vec3 face=mix(vec3(.175,.184,.214),vec3(.40,.362,.265),southCourt);
  face *= (.74+.34*variation+.095*noise) * (1.+.21*nose-.38*riser);
  vec3 tread=mix(joint*(.92+.12*noise),face,footprint);
  if(curb>.5) {
    float rimRun=fract(s*4./lengthM)*lengthM*.25;
    tread*=1.06-.14*smoothstep(.22,.33,inBlock);
    if(row<.5) {
      vec2 socket=vec2(rimRun-lengthM*.125,inBlock-.22);
      float r=length(socket);
      tread=mix(tread,vec3(.16,.118,.075),1.-smoothstep(.15,.18,r));
      tread=mix(tread,vec3(.72,.42,.125),1.-smoothstep(.075,.12,r));
      coal=max(coal,1.-smoothstep(.026,.096,r));
    }
  }
  color=tread;
  return 1.;
}
bool paintCourt(out vec3 color) {
  vec2 p=gateWorld.xz-courtOrigin;
  bool south=southCourt>.5;
  vec2 c=p*vec2(1.,south?-1.:1.);
  float r=length(p);
  if(r<2.085) {
    float row=step(.64,r)+step(1.45,r);
    float n=row<.5?7.:row<1.5?12.:18.;
    float az=atan(p.y,p.x)/6.283185+.5+.027*row;
    float along=abs(fract(az*n)-.5)*2.;
    float radial=min(abs(r-.64),abs(r-1.45));
    float distanceToJoint=min(radial,(1.-along)*max(.02,r)*3.14159/n);
    float fill=smoothstep(.012,.033,distanceToJoint);
    float cut=smoothstep(.027,.077,distanceToJoint);
    float value=seed(vec2(floor(az*n),row));
    vec3 bond=mix(vec3(.19,.179,.239),vec3(.288,.340,.337),southCourt);
    vec3 sill=mix(vec3(.165,.173,.195),vec3(.377,.349,.270),southCourt);
    color=mix(bond,sill,step(1.5,row))*(.86+.22*value+.06*(1.-cut));
    color=mix(mix(vec3(.067,.065,.084),vec3(.146,.146,.125),southCourt),color,fill);
    if(row>1.5 && mod(floor(az*n),3.)==1.)
      color*=1.-.24*step(abs(fract(az*n)-.5)*.6,max(0.,.045-.24*abs(r-1.76)));
    return true;
  }
  if(abs(c.x)>10.1 || c.y<-.5 || c.y>9.4)return false;
  if(ramp(p,south?vec2(-6.32,-3.33):vec2(-6.24,3.60),
     south?vec2(-.697,-.717):vec2(-.716,.698),south?4.70:4.65,south?5.32:5.25,color)>.5)return true;
  if(ramp(p,south?vec2(4.80,-4.67):vec2(6.10,3.50),
     south?vec2(.727,-.687):vec2(.719,.695),south?4.80:4.75,5.30,color)>.5)return true;

  // The closed bluff between the flights carries a broken bed of rock. The
  // southern crystal fans out in short fractured faces just below the crest.
  float forward=c.y-(south?5.65:5.8);
  float outline=abs(c.x)*.32+abs(forward)*.62;
  float wrinkle=.105*sin(p.x*5.4+p.y*3.1)+.07*cos(p.y*8.-p.x);
  if(outline+wrinkle>1.)return false;
  patina=(1.-smoothstep(.54,1.,outline+wrinkle)) * smoothstep(.3,1.,gateWorld.y);
  if(patina<.015)return false;
  vec2 bank=vec2(c.x*1.53+c.y*.29,c.y*2.05+c.x*.46);
  float row=floor(bank.y);
  bank.x+=row*.42+.16*sin(c.y*5.);
  vec2 id=floor(bank),f=fract(bank)-.5;
  float v=seed(id), side= abs(f.x+.21*f.y), edge=max(side,abs(f.y+.16*f.x));
  float chip=smoothstep(.44,.53,edge+.075*abs(f.x-f.y));
  vec3 joint=mix(vec3(.070,.074,.086),vec3(.12,.140,.106),southCourt);
  vec3 rock=mix(vec3(.120,.130,.15),vec3(.201,.215,.183),southCourt);
  rock*=.84+v*.21+.14*step(f.y,.11+.27*f.x)-.16*smoothstep(.16,.45,f.y);
  color=mix(rock,joint,chip*.83);
  if(south && abs(c.x)<1.27 && abs(forward)<.86) {
    vec2 stem=vec2(c.x*2.17,c.y*1.61);
    float i=floor(stem.x);
    float offset=(seed(vec2(i,20.))-.5)*.8;
    vec2 q=vec2(fract(stem.x)-.5,forward+offset);
    q.x-=q.y*.23*sign(c.x+.07);
    float lengthM=.23+seed(vec2(i,12.))*.40;
    float k=abs(q.x)/.18 + max(0.,abs(q.y)-lengthM*.56)/(lengthM*.44);
    if(k<1. && abs(q.y)<lengthM) {
      vec3 quartz=mix(vec3(.065,.158,.180),vec3(.173,.295,.307),smoothstep(-.13,.02,q.x));
      quartz*=.83+.22*step(q.y,lengthM*.56-.82*abs(q.x));
      color=mix(quartz,color,smoothstep(.82,1.,k));
    }
  }
  return true;
}
`;

export function twinGateDistrict(software=false) {
  const root=new T.Group();root.name='Twin Gate approaches';
  const step=software?15/11:250/282, origin=software?-120:-125;
  for (const gate of LANDMARKS.filter(s=>s.kind==='gate')) {
    const south=gate.side==='bottom';
    const material=new T.MeshLambertMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    material.onBeforeCompile=shader=>{
      shader.uniforms.southCourt={value:south?1:0};
      shader.uniforms.courtOrigin={value:new T.Vector2(gate.x,gate.z)};
      shader.vertexShader='varying vec3 gateWorld;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\n gateWorld=position;');
      shader.fragmentShader=paint+'\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 stone;
        if(!paintCourt(stone))discard;
        float grain=sin(gateWorld.x*23.+gateWorld.z*11.+sin(gateWorld.z*14.))*sin(gateWorld.z*16.-gateWorld.x*7.);
        diffuseColor.rgb=stone*(1.+.071*grain);
        diffuseColor.a*=patina;
      `).replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance+=vec3(.46,.17,.036)*coal;');
    };
    // Survey triangles and near terrain share the exact same diagonal. Baking
    // relief into the surface shading leaves both the ramp lip and aperture free.
    const ix0=Math.floor((gate.x-10.5-origin)/step);
    const iz0=Math.floor((gate.z-(south?10.4:2.5)-origin)/step);
    const cols=Math.ceil((gate.x+10.5-origin)/step)-ix0;
    const rows=Math.ceil((gate.z+(south?2.5:10.4)-origin)/step)-iz0;
    const vertices=[],indices=[];
    for(let iz=0;iz<=rows;iz++)for(let ix=0;ix<=cols;ix++) {
      const x=origin+(ix+ix0)*step, z=origin+(iz+iz0)*step;
      vertices.push(x,heightAt(x,z),z);
      if(ix<cols && iz<rows){
        const i=iz*(cols+1)+ix,n=i+cols+1;indices.push(i,n,i+1,n,n+1,i+1);
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();
    const mesh=new T.Mesh(geometry,material);mesh.name=gate.name+' segmented approaches';
    mesh.renderOrder=-1;root.add(mesh);
  }
  return root;
}
