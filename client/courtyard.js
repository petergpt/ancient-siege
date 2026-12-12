// Concentric stone courses follow the sampled fountain exit. The small bevel
// and gilded inlay stay below boot height on both sides of a terrace break.
import {heightAt} from '../game/map.js';
const TAU=Math.PI*2;
export function courtyardTiles(site,palette,emit,chooseTone,spacing=.42){
  const edge=palette.edge??palette.trim,gold=palette.gold??palette.metal;
  function patch(r0,r1,a,b,tone,lift){
    function facet(a,b,c,depth){
      function middle(p,q){
        const x=(p[0]+q[0])*.5,z=(p[2]+q[2])*.5;
        return [x,heightAt(x,z)+lift,z];
      }
      if(depth<3){
        const u=middle(a,b),v=middle(b,c),w=middle(c,a);
        const centre=heightAt((a[0]+b[0]+c[0])/3,(a[2]+b[2]+c[2])/3)+lift;
        const error=Math.max(Math.abs(centre-(a[1]+b[1]+c[1])/3),Math.abs(u[1]-(a[1]+b[1])*.5),Math.abs(v[1]-(b[1]+c[1])*.5),Math.abs(w[1]-(c[1]+a[1])*.5));
        if(error>.034){
          facet(a,u,w,depth+1);facet(u,b,v,depth+1);facet(w,v,c,depth+1);facet(u,v,w,depth+1);return;
        }
      }
      emit(a,b,c,tone);
    }
    const point=(r,t)=>{
      const x=site.x+r*Math.cos(t),z=site.z+r*Math.sin(t);
      return [x,heightAt(x,z)+lift,z];
    };
    const angular=Math.max(1,Math.ceil((b-a)*r1/spacing)),radial=Math.max(1,Math.ceil((r1-r0)/spacing));
    for(let u=0;u<angular;u++){
      const left=a+(b-a)*u/angular,right=a+(b-a)*(u+1)/angular;
      for(let j=0;j<radial;j++){
        const lo=r0+(r1-r0)*j/radial,hi=r0+(r1-r0)*(j+1)/radial;
        const A=point(lo,left),B=point(lo,right),C=point(hi,left),D=point(hi,right);
        if(lo>0)facet(A,B,C,0);
        facet(C,B,D,0);
      }
    }
  }
  const colors=[palette.stone,edge,palette.stone,palette.shade??palette.shadow,edge,palette.stone];
  for(let level=0;level<7;level++){
    const count=(level+1)*7,r0=level*.865+.014,r1=(level+1)*.865-.012;
    for(let i=0;i<count;i++){
      const a=(i+(level%2)*.5)*TAU/count,angleGap=.021/r1;
      patch(r0,r1,a+angleGap,a+TAU/count-angleGap,chooseTone?chooseTone():colors[(i*5+level*3)%colors.length],.035);
    }
  }
  patch(4.86,4.965,0,TAU,gold,.05);
}
