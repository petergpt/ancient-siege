import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Vector3,MeshLambertMaterial} from 'three';
import {LANES,OBSTACLES,canStand,heightAt,rayCover} from '../game/map.js';
import {watersideProps} from '../client/woodland.js';
import {createGroundArtSight} from '../client/overhead-art-sight.js';
import {bends,laneLandmarks,formerBendFlag,showLaneLandmarks} from '../client/lane-landmarks.js';

test('the two ornaments share the bank material and replace only three side flags',()=>{
  assert.deepEqual(watersideProps.filter(formerBendFlag).map(p=>p.kind).sort(),[2,2,3]);
  const mat=new MeshLambertMaterial(),meshes=laneLandmarks(mat);
  assert.equal(meshes.length,2);
  for(const [i,mesh] of meshes.entries()){
    assert.equal(mesh.material,mat);
    const {position,color,finish,normal}=mesh.geometry.attributes;
    assert.equal(color.count,position.count);
    assert.equal(finish.count,position.count);
    assert.ok(position.count/3<1600);
    for(const attr of [position,color,finish,normal])assert.ok(attr.array.every(Number.isFinite));
    const anchors=bends[i].trees.map(([seed])=>OBSTACLES.find(o=>o.type==='tree'&&o.seed===seed));
    for(let j=0;j<position.count;j++){
      const x=position.getX(j),y=position.getY(j),z=position.getZ(j);
      // Only the backing, inside an existing trunk, may extend below the
      // suspended brackets. No plinth or road decal can add a collision edge.
      if(y-heightAt(x,z)<2.75)assert.ok(anchors.some(t=>Math.hypot(x-t.x,z-t.z)<t.r));
    }
  }
});

test('the overhead view removes both hanging silhouettes and restores them on return',()=>{
  const meshes=laneLandmarks();
  for(const name of ['','Local overhead camera','','Local overhead camera','']){
    showLaneLandmarks(meshes,{name});
    assert.ok(meshes.every(m=>m.visible===(name==='')));
  }
});

for(const bend of bends)test(bend.name+' leave ground sight clear from both approaches',t=>{
  const group=new Group();group.add(...laneLandmarks());
  const sight=createGroundArtSight(group),lane=LANES[bend.top?'top':'bottom'],poses=[];
  for(let i=1;i<lane.length;i++){
    const a=lane[i-1],dx=lane[i].x-a.x,dz=lane[i].z-a.z,d=Math.hypot(dx,dz);
    for(let u=0;u<d;u++)for(let side=-3;side<=3;side+=.5){
      const x=a.x+(dx*u-dz*side)/d,z=a.z+(dz*u+dx*side)/d;
      if(Math.hypot(x-bend.x,z-bend.z)<=19&&canStand(x,z))poses.push({x,z,y:heightAt(x,z)});
    }
  }
  let checked=0;
  for(let i=0;i<poses.length;i+=3)for(let j=0;j<poses.length;j+=7){
    const a=poses[i],b=poses[j];
    for(const eye of [1.03,1.62,2.33]){
      const from=new Vector3(a.x,a.y+eye,a.z),to=new Vector3(b.x,b.y+1.12,b.z);
      const dir=to.clone().sub(from),dist=dir.length();dir.normalize();
      if(dist<1||rayCover(from,dir,dist))continue;
      checked++;
      assert.ok(sight(from,to),JSON.stringify({from,to}));
    }
  }
  t.diagnostic(poses.length+' legal positions, '+checked+' clear rays preserved');
  assert.ok(poses.length>=500&&checked>=31000);
});
