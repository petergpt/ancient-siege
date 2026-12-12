import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createGroundArtSight} from '../client/overhead-art-sight.js';

const through=(allows,x)=>allows({x,y:0,z:2},{x,y:0,z:-2});
const cube=()=>new T.BoxGeometry(1,1,1);
const solid=()=>new T.MeshBasicMaterial();

test('an early camera switch finishes every pending eye cell and sees edits made during preparation',async()=>{
  const root=new T.Group(),group=new T.InstancedMesh(cube(),solid(),2);
  const zero=new T.Matrix4().makeScale(0,0,0);
  group.setMatrixAt(0,zero);group.setMatrixAt(1,new T.Matrix4().makeTranslation(4,0,0));
  root.add(group);
  for(let i=0;i<36;i++){
    const mesh=new T.Mesh(cube(),solid());mesh.position.x=20+i;root.add(mesh);
  }
  const allows=createGroundArtSight(root);
  let release;
  const pending=allows.prepare({checkpoint:()=>new Promise(done=>{release=done;})});
  assert.equal(typeof release,'function');
  group.setMatrixAt(0,new T.Matrix4().makeTranslation(-8,0,0));group.instanceMatrix.needsUpdate=true;
  allows.sync();
  assert.equal(through(allows,-8),false);
  assert.equal(through(allows,55),false);
  assert.equal(through(allows,4),false);
  assert.equal(through(allows,0),true);
  release();await pending;
  group.setMatrixAt(0,zero);group.setMatrixAt(1,zero);group.instanceMatrix.needsUpdate=true;
  allows.sync();
  assert.equal(through(allows,-8),true);
  assert.equal(through(allows,4),true);
  group.setMatrixAt(0,new T.Matrix4());group.instanceMatrix.needsUpdate=true;
  allows.sync();assert.equal(through(allows,0),false);
});

test('a canceled loading slice resumes without leaving duplicate solid or missing alternate geometry',async()=>{
  const root=new T.Group(),mesh=new T.Mesh(cube(),solid());mesh.userData.overheadAlternate=true;
  root.add(mesh);
  for(let i=0;i<20;i++){
    const copy=new T.Mesh(cube(),solid());copy.position.x=10+i;root.add(copy);
  }
  const allows=createGroundArtSight(root);
  await assert.rejects(allows.prepare({checkpoint(){throw Error('context lost');}}),/context lost/);
  await allows.prepare({checkpoint(){}});
  assert.equal(through(allows,29),false);
  assert.equal(through(allows,0),false);
  mesh.geometry=cube().translate(-20,0,0);allows.sync();
  assert.equal(through(allows,0),true);
  assert.equal(through(allows,-20),false);
});

test('group bounds preserve gaps, turning card envelopes and exact transformed triangle tests',async()=>{
  const root=new T.Group();
  const g=new T.BufferGeometry(),at=[],corners=[],extents=[];
  for(const x of [-12,0,12])for(const [u,v] of [[-1,0],[1,0],[-1,1],[1,1]]){
    at.push(x,-.5,0);corners.push(u,v);extents.push(x===0?0:1,1);
  }
  for(const [key,values,n] of [['position',at,3],['corner',corners,2],['extent',extents,2]])
    g.setAttribute(key,new T.Float32BufferAttribute(values,n));
  const cards=new T.Mesh(g,solid());cards.position.x=2;root.add(cards);
  const pieces=new T.InstancedMesh(new T.SphereGeometry(.5,18,12),solid(),2);
  pieces.position.x=40;pieces.scale.set(2,1,1);
  pieces.setMatrixAt(0,new T.Matrix4().makeTranslation(-3,0,0));
  pieces.setMatrixAt(1,new T.Matrix4().makeTranslation(3,0,0));root.add(pieces);
  const allows=createGroundArtSight(root);await allows.prepare({checkpoint(){}});
  assert.equal(through(allows,-10),false);
  assert.equal(through(allows,14.9),false);
  assert.equal(through(allows,2),true);
  assert.equal(through(allows,40),true);
  assert.equal(through(allows,34.8),false);
  assert.equal(allows({x:34.8,y:.45,z:2},{x:34.8,y:.45,z:-2}),true);
});

test('thin, tall and sloped patches match direct triangle tests across local cell boundaries',()=>{
  const slope=new T.PlaneGeometry(200,3,128,3);
  slope.rotateX(-Math.PI/2);
  const pos=slope.attributes.position;
  for(let i=0;i<pos.count;i++)pos.setY(i,Math.sin(pos.getX(i)*.23)*1.7+pos.getZ(i)*.5);
  const wall=new T.PlaneGeometry(200,3,128,3);
  const material=new T.MeshBasicMaterial({side:T.DoubleSide});
  for(const geometry of [slope,slope.toNonIndexed(),wall]){
    const mesh=new T.Mesh(geometry,material);
    mesh.rotation.y=.27;mesh.scale.set(1.2,.8,1.7);mesh.position.set(-5,.5,3);
    mesh.updateMatrixWorld(true);
    const allows=createGroundArtSight(mesh);
    let clear=0,blocked=0;
    for(let i=0;i<176;i++){
      const x=-110+i*1.25,z=2.1*Math.sin(i*.27),h=2.7*Math.cos(i*.3);
      const from=mesh.localToWorld(new T.Vector3(x,h,z));
      const to=mesh.localToWorld(new T.Vector3(x+5.5,Math.sin(i*.14)*2,-z-.1));
      const direction=to.clone().sub(from).normalize();
      const direct=new T.Raycaster(from,direction,0,from.distanceTo(to)).intersectObject(mesh).length===0;
      assert.equal(allows(from,to),direct,'sample '+i+' indexed '+!!geometry.index);
      if(direct)clear++;else blocked++;
    }
    assert(clear>10&&blocked>10);
  }
});
