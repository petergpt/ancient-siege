// Wind-cut conifer tiers and overlapping leaf clusters for the two mid banks.
// Each unit crown fits inside the previous branch envelope.
import * as T from 'three';

export const inMidGrove = (x,z) => Math.abs(.775*x-.632*z)<25 && Math.abs(.632*x+.775*z)<15;

function mesh(points, colours) {
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  geometry.computeVertexNormals();
  return geometry;
}

export function pineCrown() {
  const points=[], colours=[];
  const point=(angle,radius,y)=>[Math.cos(angle)*radius,y,Math.sin(angle)*radius];
  function tri(a,b,c,light) {
    points.push(...a,...b,...c);
    for(const v of [a,b,c]){
      const shade=light*(.97+.15*v[1]);
      colours.push(shade*.93,shade,shade*.94);
    }
  }
  for(let tier=0;tier<3;tier++){
    const base=-.5+tier*.28, radius=(.5-base)*.44, count=9-tier;
    const tip=[0,Math.min(.5,base+.52),0];
    for(let i=0;i<count;i++){
      const angle=i*Math.PI*2/count+tier*.69, next=angle+Math.PI*2/count;
      const a=point(angle,radius*(.90+.08*Math.sin(i*5.2)),base+.028);
      const ridge=point((angle+next)/2,radius*.88,base+.13);
      const b=point(next,radius*(.90+.08*Math.sin(((i+1)%count)*5.2)),base+.028);
      const inner=point((angle+next)/2,radius*.47,base+.08);
      tri(tip,ridge,a,.88);tri(tip,b,ridge,1.07);
      tri(a,ridge,inner,.72);tri(inner,ridge,b,.79);
    }
  }
  return mesh(points,colours);
}

export function leafCrown() {
  const points=[],colours=[];
  const tuft=new T.IcosahedronGeometry(1,0),verts=tuft.attributes.position;
  // Interlock the lobes, with smaller sun-facing facets around their perimeter.
  const lobes=[[0,0,0,.32,1],[-.17,.075,-.09,.255,1.08],[.18,.075,-.06,.235,.95],
    [.06,.15,.14,.215,1.09],[-.14,-.09,.11,.22,.85],[.14,-.08,.12,.216,.94]];
  for(const [x,y,z,r,light] of lobes){
    for(let i=0;i<verts.count;i++){
      const nx=verts.getX(i),ny=verts.getY(i),nz=verts.getZ(i);
      points.push(x+r*nx,y+r*ny,z+r*nz);
      const shade=light*(.92+.16*ny-.06*nx);
      colours.push(shade,shade*1.015,shade*.92);
    }
  }
  tuft.dispose();
  return mesh(points,colours);
}
