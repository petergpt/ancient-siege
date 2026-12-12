import {BufferGeometry,Float32BufferAttribute} from 'three';

// Registered pines on the two verges of the Radiant mid tier-two road.
const roadPines=new Set([787,774,761,749,731,730,714,713,846,856,837,786]);
export const isRoadPine=tree=>roadPines.has(tree.seed);

// Each small branch starts on the stem, widens around a raised rib, then
// drops into adjacent sprays. Leave openings between the three whorls.
export function spruceWhorls(){
  const positions=[],colors=[],tau=Math.PI*2;
  const polar=(angle,radius,y)=>[Math.cos(angle)*radius,y,Math.sin(angle)*radius];
  function face(a,b,c,light){
    positions.push(...a,...b,...c);
    for(const point of [a,b,c]){
      const tips=Math.min(1,Math.hypot(point[0],point[2])*2.5);
      const pigment=light*(.81+.20*tips);
      colors.push(pigment*.90,pigment,pigment*.85);
    }
  }
  for(const [tier,count,bottom,radius,depth] of [[0,7,-.45,.48,.30],[1,6,-.16,.36,.31],[2,5,.10,.235,.32]]){
    for(let j=0;j<count;j++){
      const phase=j*tau/count+tier*.87;
      const reach=radius*(.82+.17*Math.cos(j*2.7+tier));
      const drop=.05*Math.sin(j*2.2+tier);
      const width=Math.PI/count;
      const start=polar(phase-.08,.035,bottom+depth);
      const left=polar(phase+width*.99,reach*.72,bottom+.03+drop);
      const lobe=polar(phase+width*.83,reach*.95,bottom+drop);
      const centre=polar(phase+.02,reach,bottom+.041+drop);
      const spur=polar(phase-width*.54,reach*.93,bottom-.014+drop);
      const right=polar(phase-width,reach*.63,bottom+.055+drop);
      const rib=polar(phase+.04,reach*.58,bottom+.12+drop);
      // Upper fans wind towards the sky. The folded underside is visible
      // while approaching a branch from below its skirt.
      face(start,left,rib,.93);face(left,lobe,rib,.83);face(lobe,centre,rib,1.17);
      face(centre,spur,rib,.88);face(spur,right,rib,1.05);face(right,start,rib,.94);
      face(start,right,centre,.67);face(start,centre,left,.72);
    }
  }
  for(let i=0;i<5;i++){
    const a=i*tau/5,b=(i+1)*tau/5;
    face(polar(a,.050,-.42),[.017,.50,-.025],polar(b,.050,-.42),.76);
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(positions,3));
  g.setAttribute('color',new Float32BufferAttribute(colors,3));
  g.computeVertexNormals();g.computeBoundingSphere();
  return g;
}
