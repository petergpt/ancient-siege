import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {BUILDINGS,LIMIT} from '../game/map.js';
import {valleySky,placeValleySky,towerSunlight} from '../client/valley-light.js';
import {positionOverhead} from '../client/overhead-view.js';
import {terrainJoin} from '../client/world-fast.js';
import {towerShutters} from '../client/tower-shutters.js';
import {createWaveShadows,writeWaveShadow} from '../client/wave-art.js';

function sunField(){
  const size=384,data=new Uint8Array(size*size*4);
  for(let k=0;k<data.length;k+=4){
    data[k]=17;data[k+1]=62;data[k+2]=103;data[k+3]=205;
  }
  const survey=new T.DataTexture(data,size,size);
  const project=towerSunlight(survey).next().value;
  return {survey,project,data};
}

test('the mountain layers are deterministic, behind playable ground and absent from depth picking',()=>{
  const sky=valleySky({uniforms:{}}),second=valleySky({uniforms:{}});
  const {position,ridgeInk}=sky.geometry.attributes;
  assert.equal(sky.material.depthWrite,false);
  assert.equal(sky.material.depthTest,true);
  assert.equal(position.count,ridgeInk.count);
  assert.deepEqual(position.array,second.geometry.attributes.position.array);
  assert.deepEqual(ridgeInk.array,second.geometry.attributes.ridgeInk.array);
  let air=0,range=0;
  for(let i=0;i<position.count;i++){
    if(!ridgeInk.getW(i)){air++;continue;}
    assert.ok(Math.hypot(position.getX(i),position.getZ(i))>Math.SQRT2*LIMIT);
    range++;
  }
  assert.ok(air&&range);
  assert.ok(position.array.every(Number.isFinite)&&ridgeInk.array.every(Number.isFinite));
  assert.ok(sky.geometry.index.array.every(i=>i<position.count));
  for(const mesh of [sky,second]){mesh.geometry.dispose();mesh.material.dispose();}
});

test('only an enclosed overhead view can skip the sky and the next eye restores it',()=>{
  const sky=new T.Object3D(),camera=new T.PerspectiveCamera(31,16/9,.18,180);
  function above(x,z,aspect=16/9){
    positionOverhead(camera,{x,y:0,z},aspect,null,.98);
    placeValleySky(sky,camera);
    return sky.visible;
  }
  assert.equal(above(0,0),false);
  assert.equal(above(110,0),true);
  assert.equal(above(0,-100),true);
  assert.equal(above(70,0,5),true);
  assert.equal(above(0,0),false);
  camera.position.set(6,2,1);camera.lookAt(6,2,0);
  placeValleySky(sky,camera);
  assert.equal(sky.visible,true);assert.deepEqual(sky.position,camera.position);
  assert.equal(above(0,0),false);
  camera.fov=72;camera.updateProjectionMatrix();
  placeValleySky(sky,camera);assert.equal(sky.visible,true);
});

test('a lightweight terrain join closes all four mixed-detail borders using existing vertices',()=>{
  const low=19,high=low+16;
  for(let edge=0;edge<4;edge++){
    const indices=terrainJoin(edge,low,high);
    assert.equal(indices.length,36);
    // Project the coarse edge flat and the finer edge one unit above it,
    // tapering to their shared endpoints. The 12 faces must fill this strip.
    function point(k){
      const near=k>=high,n=near?11:3,i=k-(near?high:low);
      assert.ok(i>=0&&i<(n+1)**2);
      const x=i%(n+1),z=Math.floor(i/(n+1)),u=edge%2?z:x;
      assert.equal([z,n-x,n-z,x][edge],0);
      return [u/n,near&&u!==0&&u!==n?1:0];
    }
    let area=0;
    for(let i=0;i<indices.length;i+=3){
      const [a,b,c]=Array.from(indices.subarray(i,i+3),point);
      const cross=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      assert.ok(Math.abs(cross)>0);area+=Math.abs(cross)/2;
    }
    assert.ok(Math.abs(area-10/11)<1e-8);
  }
});

test('only falling and restoring a public tower redraw its sun projection',()=>{
  const {survey,project,data}=sunField(),root=new T.Group();
  const shutters=towerShutters(root,project),initial=survey.version,standing=data.slice();
  const id=BUILDINGS.find(b=>b.id==='tower-0-mid-1').id;
  const draw=(time,hp,shieldOpen=false)=>shutters.update(time,[{id,hp,shieldOpen}]);
  draw(10,1200);draw(10.10,1100,true);draw(10.5,1100,false);
  assert.equal(survey.version,initial);
  draw(10.6,0);draw(10.65,0);
  assert.equal(survey.version,initial+1);
  let restored=0;
  for(let k=0;k<data.length;k++)if(data[k]!==standing[k]){
    assert.equal(k%4,0);assert.equal(data[k],17);restored++;
  }
  assert.ok(restored>0&&restored<100);
  draw(2,1200);
  assert.deepEqual(data,standing);
  assert.equal(survey.version,initial+2);
  shutters.dispose();survey.dispose();
  assert.equal(root.children.length,0);
});

test('overlapping tower silhouettes preserve the original light field in any destruction order',()=>{
  const {survey,project,data}=sunField();
  const towers=BUILDINGS.filter(b=>b.type==='tower').map(b=>({...b,alive:true}));
  const on=data.slice(),inner=towers.filter(b=>b.team===0&&b.tier===4);
  inner[0].alive=false;project(towers);const one=data.slice();
  inner[1].alive=false;project(towers);
  inner[1].alive=true;project(towers);assert.deepEqual(data,one);
  for(const t of towers)t.alive=false;
  project(towers);
  assert.ok(data.every((v,i)=>v===[17,62,103,205][i%4]));
  for(const t of towers)t.alive=true;
  project(towers);assert.deepEqual(data,on);
  survey.dispose();
});

test('reduced motion seats the shield immediately in either direction',()=>{
  const root=new T.Group(),shutters=towerShutters(root),pose=new T.Matrix4();
  const id=BUILDINGS.find(b=>b.type==='tower').id;
  const draw=(t,shieldOpen)=>{
    shutters.update(t,[{id,hp:1200,shieldOpen}],true);
    root.children[0].getMatrixAt(0,pose);
    return pose.elements[5];
  };
  const closed=draw(10,false),open=draw(10.01,true);
  assert.ok(open<closed*.2);assert.equal(draw(10.02,false),closed);
  shutters.dispose();
});

test('an overfull contact pool keeps the existing admitted instance and stops sampling ground',()=>{
  const pool=createWaveShadows(1);
  writeWaveShadow(pool,{x:2,z:6},()=>1);
  const original=pool.instanceMatrix.array.slice();
  writeWaveShadow(pool,{x:22,z:9},()=>assert.fail('capacity checked after sampling ground'));
  assert.equal(pool.count,1);assert.deepEqual(pool.instanceMatrix.array,original);
  pool.dispose();pool.material.dispose();pool.geometry.dispose();
});
