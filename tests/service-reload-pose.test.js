import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,PerspectiveCamera,Vector3,Raycaster} from 'three';
import {weapon,weaponPlate} from '../client/models.js';
import {createServiceHands,poseServiceHands,poseServiceReload} from '../client/service-hands.js';

test('the working rifle clears the crosshair during reload and keeps the withdrawn magazine in view',()=>{
  const camera=new PerspectiveCamera(57,16/9,.025,8);
  const ray=new Raycaster(),point=new Vector3();
  for(const team of [0,1])for(const low of [true,false]){
    const gun=weapon('rifle',team,true,true,low);
    gun.add(weaponPlate('rifle',team));
    const hands=createServiceHands(team,low,gun);
    const root=new Group();
    root.add(hands);
    for(const offset of [-.060,0,.060]){
      for(let n=0;n<=20;n++){
        const t=n/20;
        root.position.set(.158+offset,-.176,-.43);
        root.rotation.set(.014,.12,-.032);
        poseServiceHands(hands,t);
        poseServiceReload(root,hands.userData.progress);
        root.updateMatrixWorld(true);
        // Include the sight arms and space around the central aim point.
        for(const x of [-.075,0,.075])for(const y of [-.075,0,.075]){
          ray.setFromCamera({x:x/camera.aspect,y},camera);
          assert.equal(ray.intersectObject(gun,true).length,0,'blocked at '+t+' with offset '+offset);
        }
        if(n!==10)continue;
        const mag=gun.userData.magazine,vertices=mag.geometry.attributes.position;
        for(let i=0;i<vertices.count;i++){
          point.fromBufferAttribute(vertices,i).applyMatrix4(mag.matrixWorld).project(camera);
          assert(Math.abs(point.x)<1 && Math.abs(point.y)<1,'magazine outside the frame');
        }
      }
    }
  }
});
