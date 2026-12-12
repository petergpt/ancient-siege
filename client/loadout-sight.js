// Grounded supplies use their actual opaque geometry. The ammo case spins and
// bobs locally, so its union of possible poses is a conservative blocker.
import {Box3,Raycaster,Vector3} from 'three';
import {pickupAvailable} from '../game/lane-ammo.js';
import {fieldModel} from './models.js';

const meshes=new Map();
const groundTypes=new Set(['armor','medpack','dressing']);
const ray=new Raycaster(),hits=[],intersection=new Vector3();
let ammoBounds;

export const isGroundedLoadout=row=>row.kind==='pickup'&&groundTypes.has(row.type);

function meshFor(type){
  if(!meshes.has(type)){
    const model=fieldModel({kind:'pickup',type,charge:1});
    model.updateMatrixWorld(true);
    meshes.set(type,model);
  }
  return meshes.get(type);
}

function ammoEnvelope(){
  if(!ammoBounds){
    const box=new Box3().setFromObject(meshFor('ammo'));
    const radius=Math.hypot(Math.max(-box.min.x,box.max.x),Math.max(-box.min.z,box.max.z));
    ammoBounds=new Box3(new Vector3(-radius,box.min.y-.055,-radius),new Vector3(radius,box.max.y+.055,radius));
  }
  return ammoBounds;
}

export function loadoutSightClear(state,origin,point,target){
  ray.ray.direction.set(point.x-origin.x,point.y-origin.y,point.z-origin.z);
  const distance=ray.ray.direction.length();
  if(!distance)return false;
  ray.ray.direction.multiplyScalar(1/distance);
  ray.far=distance;
  for(const row of state.field){
    if(row.id===target.id||row.kind!=='pickup'||(!groundTypes.has(row.type)&&row.type!=='ammo')||
       !pickupAvailable(row,state.time)||!Number.isFinite(row.x)||!Number.isFinite(row.y)||!Number.isFinite(row.z))continue;
    ray.ray.origin.set(origin.x-row.x,origin.y-row.y,origin.z-row.z);
    if(row.type==='ammo'){
      const bounds=ammoEnvelope();
      if(bounds.containsPoint(ray.ray.origin))return false;
      const hit=ray.ray.intersectBox(bounds,intersection);
      if(hit&&hit.distanceToSquared(ray.ray.origin)<=distance*distance)return false;
    }else{
      hits.length=0;
      ray.intersectObject(meshFor(row.type),true,hits);
      if(hits.length)return false;
    }
  }
  return true;
}
