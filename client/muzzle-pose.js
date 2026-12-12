import {Vector3} from 'three';
import {rayCover} from '../game/map.js';
const direction=new Vector3();

// The viewmodel and battlefield have different lenses. Map the barrel's exact
// screen position into the gameplay camera while keeping its physical depth.
export function sampleMuzzle(anchor,equipmentCamera,gameCamera,structures,out){
  equipmentCamera.worldToLocal(anchor.getWorldPosition(out));
  out.x*=equipmentCamera.projectionMatrix.elements[0]/gameCamera.projectionMatrix.elements[0];
  out.y*=equipmentCamera.projectionMatrix.elements[5]/gameCamera.projectionMatrix.elements[5];
  gameCamera.localToWorld(out);
  direction.subVectors(out,gameCamera.position);const distance=direction.length();
  if(distance>.001){
    direction.multiplyScalar(1/distance);
    const cover=rayCover(gameCamera.position,direction,distance,structures);
    if(cover)out.copy(gameCamera.position).addScaledVector(direction,Math.max(0,cover.distance-.025));
  }
  return out;
}

// An offset barrel can sit on the other side of a corner from the server eye.
// Fall back to the disclosed shot ray when joining that barrel to the hit would cross cover.
export function clearTracerOrigin(muzzle,end,event,structures,out){
  direction.subVectors(end,muzzle);const distance=direction.length();
  if(distance>.06&&rayCover(muzzle,direction.multiplyScalar(1/distance),distance-.06,structures)){
    return out.set(event.x,event.y,event.z);
  }
  return out.copy(muzzle);
}
