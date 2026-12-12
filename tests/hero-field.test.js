import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {operator,distantOperator,creep,distantCreep} from '../client/models.js';
import {poseOperatorTravel} from '../client/operator-travel.js';
import {poseHeroMantle} from '../client/hero-mantles.js';
import {createHeroBadges} from '../client/hero-badges.js';
import {poseWavePool} from '../client/wave-art.js';

test('both field rigs share animated cloth, with an independent pose per actor',()=>{
  for(const team of [0,1])for(const role of ['scout','warden','medic','quartermaster','trickster']){
    const e={role,team,weapon:'rifle'};
    const a=operator(e),b=distantOperator(e);
    assert.equal(a.userData.mantle.geometry,b.userData.mantle.geometry);
    assert.notEqual(a.userData.mantle,b.userData.mantle);
    poseHeroMantle(a,1,4.8);poseHeroMantle(a,1.1,4.8);
    assert.ok(a.userData.mantle.rotation.x<-.11);
    assert.equal(b.userData.mantle.rotation.x,0);
    poseHeroMantle(a,2,4.8,true);assert.equal(a.userData.mantle.rotation.x,0);
    for(const model of [a,b])model.traverse(m=>{
      if(!m.geometry)return;
      m.geometry.computeBoundingSphere();
      assert.ok(Number.isFinite(m.geometry.boundingSphere.radius));
    });
  }
});

test('health bars follow the live view, including flash, smoke, self and damage boundaries',()=>{
  const c=new T.PerspectiveCamera(75,1.5,.05,500);
  c.position.set(0,1001.4,0);c.updateMatrixWorld();
  const model=new T.Group();model.position.set(0,1000,-16);
  const viewer={team:0,id:'p0',hp:95},target={team:1,id:'p6',role:'warden',hp:100};
  const state={time:2,effects:[],structures:[]},batch=createHeroBadges();
  const add=(row=target,overhead=false)=>batch.add(model,row,viewer,16,overhead,state);
  batch.begin(c,720,720);
  assert.ok(add());assert.ok(!add({...target,hp:0}));
  assert.ok(!add({...target,id:'p0'}));assert.ok(add({...target,id:'p0'},true));
  viewer.flashUntil=3;assert.ok(!add());delete viewer.flashUntil;
  state.effects=[{kind:'smoke',x:0,y:1001.45,z:-8,starts:1,ends:13,burst:true,radius:2}];
  assert.ok(!add());state.effects=[];
  assert.ok(!add({...target,kind:'creep',maxHp:100}));
  assert.ok(add({...target,kind:'creep',maxHp:100,hp:12}));
  batch.finish();assert.equal(batch.mesh.count,3);
  assert.equal(batch.mesh.material.depthWrite,false);assert.ok(batch.mesh.material.depthTest);
  batch.begin(c,720,720);assert.equal(batch.mesh.count,0);batch.dispose();
});

test('wave crests and caster focus use the instanced pose and witnessed windup',()=>{
  for(const team of [0,1])for(const type of ['melee','ranged']){
    const e={team,type};
    for(const base of [creep(e).children[0],distantCreep(e)]){
      const pool=new T.InstancedMesh(base.geometry,base.material,2);poseWavePool(pool);
      const g=pool.geometry;
      assert.equal(g.getAttribute('position').count,g.getAttribute('waveBone').count);
      if(type==='ranged'){
        const bronze=g.getAttribute('waveFinish').array;
        assert.ok(bronze.filter(x=>x===3).length>16);
        const shader={uniforms:{},vertexShader:T.ShaderLib.lambert.vertexShader,fragmentShader:T.ShaderLib.lambert.fragmentShader};
        pool.material.onBeforeCompile(shader);
        assert.match(shader.vertexShader,/waveArm.w<0./);
        assert.match(shader.fragmentShader,/float charged/);
      }
    }
  }
});

test('the weight shift tracks planted travel and resets on a teleport or reduced motion',()=>{
  const mesh=operator({team:0,role:'warden',weapon:'pistol'}),actor={mesh};
  const body=mesh.children[0],row={x:0,z:0,grounded:true};
  const step=(dx,reduced=false)=>poseOperatorTravel(actor,row,dx,0,.016,()=>0,reduced);
  for(let i=0;i<10;i++)step(.04);
  assert.ok(Math.abs(body.rotation.y)>.01);
  step(.04,true);assert.equal(body.rotation.y,0);
  step(5);assert.equal(actor.travel,null);
  assert.equal(body.position.length(),0);
  assert.ok(mesh.userData.legs.every(l=>l.matrixAutoUpdate));
});
