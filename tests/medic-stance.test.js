import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Vector3} from 'three';
import {operator,distantOperator} from '../client/models.js';
import {poseMedicStance} from '../client/medic-stance.js';

for(const [detail,make] of [['close',operator],['distant',distantOperator]])for(const team of [0,1]){
  test(detail+' Medic '+team+' keeps the dressing pose aligned in both authorized stances',()=>{
    const actor=make({team,role:'medic',weapon:'pistol'}),tool=new Group();
    tool.position.set(.09,1.24,-.24);actor.add(tool);
    for(const crouched of [false,true]){
      actor.scale.y=crouched?.73:1;
      for(let i=0;i<60;i++)poseMedicStance(actor,tool,team,true,crouched,0,0,1/60);
      const stance=actor.userData.treatmentStance;
      assert.equal(stance.rig.visible,true);
      const body=actor.children[0],head=body.localToWorld(new Vector3(0,1.65,-.018));
      assert.ok(head.distanceTo(new Vector3(0,crouched?1.08:1.65,0))<.15);
      const knees=stance.legs.map(l=>l.knee.getWorldPosition(new Vector3()));
      assert.ok(knees[0].z<knees[1].z-.18);
      if(crouched){assert.ok(Math.abs(knees[1].y-.076)<.002);assert.ok(knees[0].y>.40);}
      else assert.ok(knees.every(j=>j.y>.43));
      assert.ok(actor.userData.legs.every(l=>!l.visible));
      for(let i=0;i<60;i++)poseMedicStance(actor,tool,team,false,crouched,0,0,1/60);
      assert.ok(!stance.rig.visible&&actor.userData.legs.every(l=>l.visible));
      assert.ok(body.position.length()<.00001&&body.rotation.x===0);
      assert.ok(tool.position.distanceTo(new Vector3(.09,1.24,-.24))<.00001);
    }
  });
}
