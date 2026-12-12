import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {groundBatch,instanceBatch} from '../client/ground-batch.js';
import {createGroundArtSight} from '../client/overhead-art-sight.js';

function makeGround(columns=2){
  const pos=new T.Float32BufferAttribute([-1,-1,-5,1,-1,-5,0,1,-5,-1,-1,5,1,-1,5,0,1,5],3);
  const g=new T.BufferGeometry();g.setAttribute('position',pos);
  const terrain=new T.Mesh(g,new T.MeshBasicMaterial());
  const tiles=[0,3].map(k=>({
    indices:[k,k+1,k+2],
    box:new T.Box3(new T.Vector3(-1,-1,pos.getZ(k)),new T.Vector3(1,1,pos.getZ(k)))
  }));
  const batch=groundBatch(terrain,tiles,columns);
  assert.equal(batch.meshes[0].geometry.attributes.position,pos);
  return batch;
}
test('ground strips follow turns and zoom without uploading changed indices',()=>{
  const camera=new T.PerspectiveCamera(75,1,.1,30),batch=makeGround();
  const g=batch.meshes[0].geometry;
  const drawn=()=>Array.from(g.index.array.slice(g.drawRange.start,g.drawRange.start+g.drawRange.count));
  assert.equal(batch.update(camera),true);assert.deepEqual(drawn(),[0,1,2]);
  const version=g.index.version;
  assert.equal(batch.update(camera),false);assert.equal(g.index.version,version);
  camera.rotation.y=Math.PI;batch.update(camera);assert.deepEqual(drawn(),[3,4,5]);
  camera.rotation.y=Math.PI/2;batch.update(camera);assert.deepEqual(drawn(),[]);
  camera.rotation.y=0;camera.position.z=10;batch.update(camera);assert.deepEqual(drawn(),[0,1,2,3,4,5]);
  camera.far=8;camera.updateProjectionMatrix();batch.update(camera);assert.deepEqual(drawn(),[3,4,5]);
  assert.equal(g.index.version,version);
});

test('static plants keep their tint, edge intersections and off-camera eye cover on repeated turns',()=>{
  const camera=new T.PerspectiveCamera(90,1,.1,30),batch=makeGround();
  const source=new T.InstancedMesh(new T.BoxGeometry(2,2,2),new T.MeshBasicMaterial(),3);
  for(const [i,[x,z,color]] of [[0,-5,0xff0000],[0,5,0x00ff00],[5.4,-5,0x0000ff]].entries()){
    source.setMatrixAt(i,new T.Matrix4().makeTranslation(x,0,z));source.setColorAt(i,new T.Color(color));
  }
  source.computeBoundingSphere();
  const plant=instanceBatch([source]),{mesh}=plant,root=new T.Group();root.add(mesh);
  const sight=createGroundArtSight(root,[source]);
  function look(yaw){camera.rotation.y=yaw;batch.update(camera);plant.update(batch.frustum);sight.sync();}
  function tint(i){const c=new T.Color();mesh.getColorAt(i,c);return c.getHex();}
  look(0);assert.equal(mesh.count,2);assert.deepEqual([tint(0),tint(1)],[0xff0000,0x0000ff]);
  assert.equal(sight({x:0,y:0,z:0},{x:0,y:0,z:7}),false);
  const version=mesh.instanceMatrix.version;look(0);assert.equal(mesh.instanceMatrix.version,version);
  look(Math.PI);assert.equal(mesh.count,1);assert.equal(tint(0),0x00ff00);
  assert.equal(sight({x:0,y:0,z:0},{x:0,y:0,z:-7}),false);
  look(0);assert.equal(mesh.count,2);assert.deepEqual([tint(0),tint(1)],[0xff0000,0x0000ff]);
  assert.equal(source.count,3);
});

test('pooled sectors keep individual LOD, transforms and tints across overlapping uploads',()=>{
  const geometry=new T.BoxGeometry(),material=new T.MeshBasicMaterial();
  const sources=[-1,0,1].map((x,i)=>{
    const mesh=new T.InstancedMesh(geometry,material,1);
    mesh.setMatrixAt(0,new T.Matrix4().makeTranslation(x,0,-4));
    mesh.setColorAt(0,new T.Color([0xff0000,0x00ff00,0x0000ff][i]));
    mesh.computeBoundingSphere();return mesh;
  });
  const {mesh,update}=instanceBatch(sources),ground=makeGround();
  const first=new T.Matrix4(),tint=new T.Color();
  mesh.getMatrixAt(0,first);mesh.getColorAt(0,tint);
  assert.deepEqual(first,new T.Matrix4().makeTranslation(-1,0,-4));
  assert.equal(tint.getHex(),0xff0000);
  ground.update(new T.PerspectiveCamera(75,1,.1,30));
  const updateAndRead=()=>{
    update(ground.frustum);
    const rows=[],matrix=new T.Matrix4(),color=new T.Color();
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,matrix);mesh.getColorAt(i,color);
      rows.push([matrix.elements[12],color.getHex()]);
    }
    return rows;
  };
  const all=[[-1,0xff0000],[0,0x00ff00],[1,0x0000ff]];
  assert.deepEqual(updateAndRead(),all);
  mesh.instanceMatrix.clearUpdateRanges();
  sources[0].visible=false;assert.deepEqual(updateAndRead(),all.slice(1));
  sources[1].visible=false;assert.deepEqual(updateAndRead(),all.slice(2));
  assert.deepEqual(mesh.instanceMatrix.updateRanges,[{start:0,count:32},{start:0,count:16}]);
  sources[2].visible=false;assert.deepEqual(updateAndRead(),[]);assert.equal(mesh.visible,false);
  for(const source of sources)source.visible=true;
  assert.deepEqual(updateAndRead(),all);assert.equal(mesh.visible,true);
  assert(sources.every(source=>source.instanceMatrix.version===0&&source.count===1));
});

test('an overhead draw never removes off-camera ground from the independent eye test',()=>{
  const batch=makeGround(1),root=new T.Group();root.add(...batch.meshes);
  const camera=new T.PerspectiveCamera(75,1,.1,30);batch.update(camera);
  assert.equal(batch.meshes[1].visible,false);
  const sight=createGroundArtSight(root);
  assert.equal(sight({x:0,y:0,z:0},{x:0,y:0,z:8}),false);
  assert.equal(sight({x:0,y:0,z:0},{x:4,y:0,z:0}),true);
});
