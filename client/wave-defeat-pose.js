// Character-local settling for the authenticated, retained one-instance mesh.
// The submitted feet and arms stay intact. Only its private material gets the
// articulated fold, and the previous rendered sole sets the support height.
const feetCache=new WeakMap();
function solePoints(geometry){
  const pos=geometry.getAttribute('position'),bone=geometry.getAttribute('waveBone');
  if(!pos||!bone)return [];
  if(feetCache.has(pos))return feetCache.get(pos);
  const points=[],floor=[Infinity,Infinity],seen=new Set();
  for(let i=0;i<pos.count;i++){
    const side=bone.getX(i)-1;
    if(side===0||side===1)floor[side]=Math.min(floor[side],pos.getY(i));
  }
  for(let i=0;i<pos.count;i++){
    const side=bone.getX(i)-1;
    if(side!==0&&side!==1||pos.getY(i)>floor[side]+.00015)continue;
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    const key=[side,x.toFixed(4),y.toFixed(4),z.toFixed(4)].join(',');
    if(!seen.has(key)){seen.add(key);points.push([side,x,y,z]);}
  }
  feetCache.set(pos,points);return points;
}
function smooth(a,b,x){const u=Math.max(0,Math.min(1,(x-a)/(b-a)));return u*u*(3-2*u);}

export function poseLocalWaveDefeat(visual,{unit,elapsedSeconds,durationSeconds,reducedMotion=false}){
  if(unit!=='melee'&&unit!=='ranged')return;
  const time=durationSeconds>0&&Number.isFinite(elapsedSeconds)?Math.max(0,Math.min(durationSeconds,elapsedSeconds)):0;
  // Weight gives way in real time. A longer authorized hold leaves the body
  // resting instead of slowing the first buckle. Short holds still reach rest.
  const fallLength=Math.min(.29,durationSeconds>0?durationSeconds:.29);
  const phase=reducedMotion?1:Math.min(1,time/fallLength);
  const ranged=unit==='ranged';
  const knees=1-(1-phase)*(1-phase);
  const fall=smooth(.08,.82,phase);
  const bed=smooth(.76,1,phase);
  // The carrier loses its knees and the shield hand slackens. Its weight
  // rolls over one heel onto its back. The caster instead tips across the
  // free shoulder, leaving the rigid shaft attached to the last posed hand.
  const settle=ranged?.78+.22*knees:.88+.12*knees;
  const pitch=ranged?.18+.18*fall:.78+.28*knees+.38*fall-.04*bed;
  const roll=ranged?.76+.28*knees+.42*fall-.035*bed:-.28-.12*fall;
  visual.rotation.set(pitch,0,roll,'YXZ');
  visual.scale.set(1,1,1);
  visual.position.set(0,0,0);

  const actor=visual.children?.[0],geometry=actor?.geometry,feet=geometry?.getAttribute?.('waveFeet');
  if(!feet)return;
  // Only the transparent copy is owned by the retained presentation. A living
  // pool and the two invisible identity witnesses share none of this state.
  if(actor.material?.transparent){
    const uniform=actor.material.userData.castSettle??={value:0};
    uniform.value=settle;
  }
  const support=solePoints(geometry);
  if(!support.length)return;
  visual.updateMatrix();
  const m=visual.matrix.elements;
  let from=Infinity,to=Infinity;
  for(const [side,x,y,z] of support){
    const at=side*2,height=y+feet.array[at+1],fore=z+feet.array[at];
    from=Math.min(from,height);to=Math.min(to,m[1]*x+m[5]*height+m[9]*fore);
  }
  visual.position.y=from-to;
}
