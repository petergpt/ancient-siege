import * as T from 'three';
import {rng} from '../game/map.js';
// A hollow culm and its lanced leaves make a different near silhouette from an oak.
// The normalized clump grows from the registered footprint to the reference crown.
export function bambooGeometry(variant){
  const xyz=[],rgb=[],random=rng(8127+variant*53);
  function tri(a,b,c,tone){const col=new T.Color(tone);for(const point of [a,b,c]){xyz.push(...point);rgb.push(col.r,col.g,col.b);}}
  function stem(a,b,r0,r1,tone){
    const ring=(p,r,i)=>[p[0]+r*Math.cos(i*2.0944),p[1],p[2]+r*Math.sin(i*2.0944)];
    for(let i=0;i<3;i++){
      const p=ring(a,r0,i),q=ring(a,r0,i+1),s=ring(b,r1,i),t=ring(b,r1,i+1);
      tri(p,s,q,tone);tri(q,s,t,tone);
    }
  }
  const green=['#80975d','#708951','#99ad6b','#79935e'];
  for(let k=0;k<5;k++){
    const a=k*2.40+variant*.45,dx=Math.cos(a),dz=Math.sin(a),h=k===0?1:.70+random()*.28;
    const spread=k===0?0:.045+random()*.055,radius=k===0?.019:.008+random()*.004;
    const p=t=>[dx*(.013+spread*t*t),t*h,dz*(.013+spread*t*t)];
    let base=p(0);
    for(let j=1;j<=4;j++){
      const t=j/4,end=p(t),rad=radius*(1-.56*t);
      stem(base,end,rad+radius*.10,rad,'#869666');
      if(j===1||j===3){const ring=[end[0],end[1]+.004,end[2]];stem(end,ring,rad*1.18,rad*1.17,'#a8ac7c');}
      base=end;
      if(j<2)continue;
      const sides=k===0?2:1;
      for(let f=0;f<sides;f++){
        const angle=a+(j%2?1:-1)*.79+f*2.61;
        const c=Math.cos(angle),s=Math.sin(angle),length=.09+random()*.08;
        const tip=[end[0]+c*length,end[1]+.026,end[2]+s*length],mid=[(tip[0]+end[0])*.5,(tip[1]+end[1])*.5+.015,(tip[2]+end[2])*.5];
        tri(end,[mid[0]+.004*s,mid[1],mid[2]-.004*c],tip,'#899362');
        for(let n=0;n<5;n++){
          const v=.24+n*.152,bearing=angle+(n%2?1:-1)*(.45+random()*.49);
          const bx=end[0]+c*length*v,bz=end[2]+s*length*v,by=end[1]+.023*v+.010*Math.sin(v*Math.PI);
          const l=.043+random()*.037,ex=Math.cos(bearing)*l,ez=Math.sin(bearing)*l,w=.006+random()*.003;
          const a=[bx,by,bz],b=[bx+ex*.45+Math.sin(bearing)*w,by+.012,bz+ez*.45-Math.cos(bearing)*w],
            leafTip=[bx+ex,by-.009-random()*.01,bz+ez],d=[bx+ex*.38-Math.sin(bearing)*w,by+.009,bz+ez*.38+Math.cos(bearing)*w];
          const tone=green[(j+n+k)%4];tri(a,b,leafTip,tone);tri(a,leafTip,d,tone);
        }
      }
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.computeVertexNormals();return g;
}
