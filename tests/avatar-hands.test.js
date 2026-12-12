import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Vector3} from 'three';
import {hands} from '../client/models.js';
import {wristSocket} from '../client/blade-gloves.js';
import {poseHeldKnife} from '../client/weapon-action-art.js';
import {contactRig,poseContact} from '../client/interaction-rig.js';

const end=(mesh,x,y,z)=>mesh.localToWorld(new Vector3(x,y,z));
const close=(a,b)=>assert.ok(a.distanceTo(b)<.00001,JSON.stringify({a,b}));
test('interaction sleeves meet the moving glove socket in both perspectives',()=>{
  for(const team of [0,1])for(const first of [true,false])for(const kind of ['aegis','gate','medic','reload']){
    const rig=contactRig(team,first,kind==='reload'?'pistol':null,kind==='medic');
    rig.rotation.set(.42,0,-.02);rig.position.set(.05,-.139,-.545);
    for(let i=0;i<=40;i++){
      poseContact(rig,kind,i/40);
      for(const {upper,lower,hand} of rig.userData.limbs){
        close(end(upper,0,1,0),end(lower,0,0,0));
        close(end(lower,0,1,0),end(hand,...wristSocket));
        assert.ok(end(lower,0,1,0).distanceTo(end(hand,0,0,0))>.07);
      }
    }
  }
});
test('slot three preserves fixed-length cloth seams through the entire moving pose',()=>{
  for(const team of [0,1]){
    const rig=hands('knife',team),wrist=rig.userData.grip;
    const {upper,fore}=wrist.userData;
    for(const pose of [{},{pull:1},{sweep:1},{recover:1,recoil:1}]){
      for(let i=0;i<=16;i++){
        poseHeldKnife(new Group(),wrist,pose,false,0,i*Math.PI/8,1);
        close(end(upper,0,0,-.294),end(fore,0,0,0));
        close(end(fore,0,0,-.278),end(wrist,0,0,0));
      }
    }
    poseHeldKnife(new Group(),wrist,null,true,0,.4,1);
    const at=wrist.position.clone();
    poseHeldKnife(new Group(),wrist,null,true,0,3.7,1);
    close(at,wrist.position);
    poseHeldKnife(new Group(),wrist,null,false,0,1.5,1);
    assert.ok(at.distanceTo(wrist.position)>.012);
  }
});
