import test from 'node:test';
import assert from 'node:assert/strict';
import {Color,Raycaster,Vector3} from 'three';
import {operator,distantOperator,operatorWorkingTorso} from '../client/models.js';
import {poseScoutCrown} from '../client/scout-crown.js';
import {poseWardenYoke} from '../client/warden-yoke.js';

// These are the previous maximum triangle counts for the distant torso
// (Quartermaster's jacket already has its own crest draw), with rifle equipped.
const budgets={scout:1116,warden:1412,quartermaster:440,medic:1496,trickster:1044};
function shell(root,role){
  const torso=root.children[0];
  return role==='quartermaster'?torso.children.find(o=>o.isMesh&&o!==root.userData.mantle):torso;
}
function draws(root){
  let count=0;
  root.traverseVisible(o=>{if(o.isMesh)count++;});
  return count;
}

test('field glass, eye slits and enamel are front-facing and uncovered in both detail levels',()=>{
  const ray=new Raycaster(new Vector3(),new Vector3(0,0,1));
  for(const team of [0,1]){
    const glow=team?0xffe18c:0xacffdf;
    const probes={
      scout:[[-66,1648,glow],[58,1648,0x071523],[71,1666,0xfff8db]],
      warden:[[57,1647,glow],[340,1403,team?0xbf352b:0x108e99]],
      quartermaster:[[65,1633,0x071523],[0,1717,0xfff8db],[64,1672,team?0xfc7434:0x54daca]],
      medic:[[63,1628,glow],[266,1417,0xbc2e28]],
      trickster:[[69,1626,0xedcdff],[196,1409,0xb768ec]],
    };
    for(const [role,marks] of Object.entries(probes))for(const make of [operator,distantOperator]){
      const model=make({team,role,weapon:'rifle'});
      model.updateMatrixWorld(true);
      const mesh=shell(model,role);
      for(const [x,y,ink] of marks){
        ray.ray.origin.set((x+.2)*.001,(y+.1)*.001,-1);
        const hit=ray.intersectObject(mesh,false)[0];
        const label=[role,team,make.name,x,y].join(' ');
        assert.ok(hit,label);
        assert.equal(new Color().fromBufferAttribute(mesh.geometry.attributes.color,hit.face.a).getHex(),ink,label);
      }
    }
  }
});

test('the field kit stays inside the previous bounds and draw budget and leaves the studio rig alone',()=>{
  for(const team of [0,1])for(const [role,limit] of Object.entries(budgets)){
    const e={team,role,weapon:'rifle'};
    const studio=operator(e,{studio:true}),near=operator(e),far=distantOperator(e);
    const reference=shell(studio,role).geometry,field=shell(near,role).geometry;
    assert.equal(shell(operator(e),role).geometry,field);
    assert.equal(shell(operator(e,{studio:true}),role).geometry,reference);
    assert.notEqual(field,reference);
    assert.equal(draws(near),draws(studio));
    assert.equal(draws(far),role==='scout'||role==='quartermaster'?6:5);
    assert.ok(field.index.count<reference.index.count,role);
    assert.ok(shell(far,role).geometry.index.count<=limit*3,role);
    reference.computeBoundingBox();
    field.computeBoundingBox();
    assert.ok(reference.boundingBox.containsBox(field.boundingBox),role);
    for(const root of [near,far]){
      const torso=root.children[0],base=torso.geometry;
      const crouch=role==='scout'?poseScoutCrown:role==='warden'?poseWardenYoke:null;
      for(const working of [true,false]){
        operatorWorkingTorso(torso,working);
        const standing=torso.geometry;
        crouch?.(torso,true);
        assert.equal(torso.geometry.index,standing.index);
        const pos=torso.geometry.attributes.position;
        assert.ok(pos.array.every(Number.isFinite),role);
        crouch?.(torso,false);
        assert.equal(torso.geometry,standing);
        assert.equal(torso.geometry.attributes.position,base.attributes.position);
      }
    }
  }
});
