import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Object3D,Vector3} from 'three';
import {OBSTACLES,rayCover} from '../game/map.js';
import {sampleMuzzle,clearTracerOrigin} from '../client/muzzle-pose.js';

test('the field tracer projects to the actual barrel for different lenses, lean and yaw',()=>{
  const equipment=new PerspectiveCamera(57,1.65,.025,8),camera=new PerspectiveCamera(84,1.65,.055,490),barrel=new Object3D();
  camera.position.set(-46,45,26);
  for(const fov of [60,78,100])for(const offset of [-.06,0,.06])for(const yaw of [-1.5,.1,2.8]){
    camera.fov=fov;camera.updateProjectionMatrix();camera.rotation.set(.27,-yaw,.01,'YXZ');camera.updateMatrixWorld();
    barrel.position.set(.158+offset,-.17,-.93);
    const rendered=barrel.getWorldPosition(new Vector3()).project(equipment);
    const traced=sampleMuzzle(barrel,equipment,camera,[],new Vector3()).project(camera);
    assert(Math.hypot(rendered.x-traced.x,rendered.y-traced.y)<1e-10);
  }
});

test('a registered trunk keeps the cosmetic barrel on the camera side and the server hit remains immutable',()=>{
  const trunk=OBSTACLES.find(o=>o.type==='tree'&&o.h>4);
  const camera=new PerspectiveCamera(78,1,.055,490),equipment=new PerspectiveCamera(57,1,.025,8),barrel=new Object3D();
  camera.position.set(trunk.x,trunk.y+1.6,trunk.z+trunk.r+.42);barrel.position.z=-.90;
  camera.updateMatrixWorld();const muzzle=sampleMuzzle(barrel,equipment,camera,[],new Vector3());
  assert(muzzle.z>trunk.z+trunk.r);assert(muzzle.distanceTo(camera.position)<.42);
  const end=new Vector3(trunk.x,trunk.y+1.6,trunk.z-trunk.r-.31),saved=end.clone();
  const eye={x:trunk.x+1.1,y:trunk.y+1.7,z:trunk.z-trunk.r-.31};
  assert(rayCover(muzzle,end.clone().sub(muzzle).normalize(),end.distanceTo(muzzle)-.06,[]));
  assert.deepEqual(clearTracerOrigin(muzzle,end,eye,[],new Vector3()).toArray(),[eye.x,eye.y,eye.z]);
  assert.deepEqual(end,saved);
});
