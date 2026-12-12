// The valley is ringed by three low-poly ranges beyond the playable ground.
// Distant features share the sky draw. The air follows the camera, while
// the ridges and two hill forts are fixed in the world for real parallax.
import * as T from 'three';
import {rng} from '../game/map.js';

const tau=2*Math.PI;
const mix=(a,b,u)=>a+(b-a)*u;
const clamp=x=>Math.min(1,Math.max(0,x));
const polar=(a,r,h)=>[Math.cos(a)*r,h,Math.sin(a)*r];

export function valleyHorizon(){
  // The fragment shader reconstructs the view ray directly. A cube covers
  // every direction with twelve triangles and no spherical UV seam.
  const dome=new T.BoxGeometry(460,460,460);
  const xyz=Array.from(dome.attributes.position.array),index=Array.from(dome.index.array);
  const ink=new Array(dome.attributes.position.count*4).fill(0);
  const random=rng(18063),colour=new T.Color();
  function vertex(p,c){
    xyz.push(...p);ink.push(c.r,c.g,c.b,1);
    return xyz.length/3-1;
  }
  function triangle(a,b,c,tint){
    colour.set(tint);
    index.push(vertex(a,colour),vertex(b,colour),vertex(c,colour));
  }
  function quad(a,b,c,d,tint){
    colour.set(tint);
    const i=vertex(a,colour);
    vertex(b,colour);vertex(c,colour);vertex(d,colour);
    index.push(i,i+1,i+2,i,i+2,i+3);
  }

  // Each ridge folds along the fall line. Snow only catches the high outer
  // summits. Mist between the layers lets the combat silhouettes read first.
  function range(layer,radius,segments,base,height,low,high,sunlit){
    const mist=new T.Color(low),shade=new T.Color(high),face=new T.Color(sunlit);
    const snow=new T.Color('#ffebc7'),ice=new T.Color('#bed0da');
    const nodes=[],step=tau/segments;
    for(let i=0;i<segments;i++){
      const a=i*step;
      const teeth=Math.abs(Math.sin(8*a+layer*1.87))*.43+
        Math.abs(Math.sin(17*a+layer*2.06))*.27+Math.abs(Math.sin(38*a+1.74))*.18+.12*random();
      const mass=.45+.22*Math.cos(a*5+layer*2.7)+.19*Math.sin(a*11+layer*1.45);
      const h=base+height*(mass+.63*(teeth-.50));
      const fold=step*Math.sin(a*9+layer)*1.48;
      const ridge=polar(a,radius,h);
      const snowLine=polar(a+fold*.27+(random()-.5)*step*.64,radius-3.6,h-1.2-random()*9.6);
      const slope=polar(a+fold+(random()-.5)*step*.63,radius-16,mix(2,h,.38+.29*random()));
      const toe=polar(a+fold*1.6,radius-29,-17);
      nodes.push({ridge,snowLine,slope,toe});
    }
    // The slope normal comes from actual relief. Each pair of neighbours
    // shares its exact ridge, snow line and foot to prevent daylight cracks.
    const anchor=new T.Vector3(),edge=new T.Vector3(),normal=new T.Vector3(),key=new T.Vector3(-58,83,-48).normalize();
    const tint=new T.Color(),tip=new T.Color();
    function plane(a,b,c,frost=0){
      anchor.fromArray(a);normal.fromArray(b).sub(anchor);
      normal.cross(edge.fromArray(c).sub(anchor)).normalize();
      if(normal.y<0)normal.negate();
      const sun=clamp((normal.dot(key)+.14)*.88);
      tint.copy(shade).lerp(face,sun);
      if(frost)tint.lerp(tip.copy(ice).lerp(snow,sun),frost);
      for(const p of [a,b,c]){
        const haze=clamp((base+.39*height-p[1])/(base+.44*height));
        index.push(vertex(p,colour.copy(tint).lerp(mist,.07+.86*haze)));
      }
    }
    for(let i=0;i<segments;i++){
      const p=nodes[i],q=nodes[(i+1)%segments];
      if(layer===0){
        const frost=clamp((Math.max(p.ridge[1],q.ridge[1])-56)/16);
        plane(p.ridge,q.ridge,p.snowLine,frost);
        plane(p.snowLine,q.ridge,q.snowLine,frost*.85);
        plane(p.snowLine,q.snowLine,p.slope);
        plane(p.slope,q.snowLine,q.slope);
      }else{
        plane(p.ridge,q.ridge,p.slope);
        plane(p.slope,q.ridge,q.slope);
      }
      plane(p.slope,q.slope,p.toe);
      plane(p.toe,q.slope,q.toe);
    }
  }

  // The long ramparts point toward the two homes. Even the nearest facade
  // lies outside the navigation square. Warm and cool roofs echo the houses.
  function citadel(angle,dire){
    const radius=224,side=Math.sin(angle),front=Math.cos(angle);
    const at=(x,y)=>[radius*front-side*x,y,radius*side+front*x];
    const stone=dire?'#89767a':'#627e8b',lit=dire?'#c29a7d':'#98abad';
    const wall=dire?'#998485':'#799198',roof=dire?'#726675':'#557484';
    const edge=dire?'#d7b08a':'#c3c1a6';
    function block(x,y,w,top,colour){
      quad(at(x-w,y),at(x+w,y),at(x+w,top),at(x-w,top),colour);
    }
    function spire(x,y,w,h){
      const crown=y+h*.65;
      block(x,y,w,crown,stone);
      block(x+w*.52,y,w*.48,crown,lit);
      block(x,crown-h*.105,w*1.14,crown,roof);
      block(x,crown-h*.07,w*1.14,crown-h*.047,edge);
      triangle(at(x-w*1.23,crown),at(x+w*1.23,crown),at(x,y+h),roof);
      triangle(at(x-.04*w,crown),at(x+w*1.23,crown),at(x,y+h),stone);
      block(x,y+h*.30,w*.18,y+h*.48,edge);
    }
    triangle(at(-47,6),at(-10,42),at(7,31),wall);
    triangle(at(-47,6),at(7,31),at(44,3),stone);
    triangle(at(-10,42),at(11,41),at(44,3),lit);
    triangle(at(-10,42),at(44,3),at(-21,7),stone);
    spire(0,39,3.9,35);
    spire(-9.6,37,2.55,22);
    spire(7.6,37,2.15,27);
    block(0,33,17,47,wall);
    for(let j=-4;j<=4;j++)block(j*3.4,46,.9,48,wall);
    for(const sign of [-1,1]){
      spire(sign*14,32,2.25,18);
      spire(sign*5.4,36,1.65,17);
      spire(sign*23,22,1.76,15);
      block(sign*18,24,5,33,stone);
    }
    block(0,27,8.4,42,stone);
    triangle(at(-8.4,42),at(8.4,42),at(0,50),roof);
    triangle(at(.2,42),at(8.4,42),at(0,50),lit);
    block(0,32,1.9,39,edge);
    triangle(at(-1.9,39),at(1.9,39),at(0,41.7),edge);
  }
  range(0,298,168,28,76,'#dad5bd','#91a6b9','#dbc7aa');
  range(1,251,156,19,50,'#c3c9bb','#748da3','#b3b8ae');
  citadel(-.49,true);citadel(2.02,false);
  range(2,196,138,9,27,'#abc2c5','#64818e','#8fabac');
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('ridgeInk',new T.Float32BufferAttribute(ink,4));
  geometry.setIndex(index);
  return geometry;
}
