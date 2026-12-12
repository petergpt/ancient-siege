import {BufferAttribute,BufferGeometry} from 'three';

// The crouch pose compresses the standing figure vertically. Seat the crown
// vertices on the 19 cm head dome measured in *crouched* metres. Only vertices
// in the Scout's helmet/upper head region use this correction.
const crouchScale=.73,headHeight=1.08,capRadius=.19;
const positionVariants=new WeakMap(),crouchVariants=new WeakMap(),standingVariants=new WeakMap();

function crownPositions(source){
  if(positionVariants.has(source))return positionVariants.get(source);
  const values=new Float32Array(source.count*3);
  for(let i=0;i<source.count;i++){
    let x=source.getX(i),y=source.getY(i),z=source.getZ(i);
    const dy=y*crouchScale-headHeight;
    if(dy>.10&&Math.hypot(x,z)<.225){
      const distance=Math.hypot(x,dy,z);
      if(distance>capRadius){
        const ratio=capRadius/distance;
        x*=ratio;z*=ratio;y=(headHeight+dy*ratio)/crouchScale;
      }
    }
    values.set([x,y,z],i*3);
  }
  const attr=new BufferAttribute(values,3);
  positionVariants.set(source,attr);return attr;
}

export function poseScoutCrown(body,crouched){
  const base=standingVariants.get(body.geometry)??body.geometry;
  if(!crouched){body.geometry=base;return;}
  // The interaction-arm switch must retain the standing rest mesh, even if
  // the first rendered frame for this actor already shows a crouch.
  body.userData.restTorso??=base;
  let posed=crouchVariants.get(base);
  if(!posed){
    posed=new BufferGeometry();
    for(const [key,attr] of Object.entries(base.attributes))
      posed.setAttribute(key,key==='position'?crownPositions(attr):attr);
    posed.setIndex(base.index);posed.boundingSphere=base.boundingSphere;
    crouchVariants.set(base,posed);standingVariants.set(posed,base);
  }
  body.geometry=posed;
}
