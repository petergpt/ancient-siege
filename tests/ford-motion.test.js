import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {operator,distantOperator,creep} from '../client/models.js';
import {poseOperatorTravel} from '../client/operator-travel.js';
import {poseQuartermasterStride,writeHeroContacts} from '../client/quartermaster-rig.js';
import {poseWavePool,writeWavePose,createWaveShadows,footPose} from '../client/wave-art.js';
import {createRiverFootfalls} from '../client/river-footfalls.js';
import {waterDepth} from '../client/river-audio.js';
import {WATER_HEIGHT} from '../game/map.js';

const flat=()=>0,grade=(x,z)=>.17*x+.091*z;
const make=(role,team=0,model=operator)=>({mesh:model({role,team,weapon:'pistol'})});
function advance(a,i,ground=flat,dx=0,dz=-.08,crouched=false){
  const m=a.mesh,p=m.position;
  p.set(p.x+dx,ground(p.x+dx,p.z+dz),p.z+dz);
  m.scale.y=crouched?.73:1;
  const row={x:p.x,z:p.z,y:p.y,vx:dx*60,vz:dz*60,grounded:true,crouched};
  if(m.userData.stride)poseQuartermasterStride(m,dx,dz,1/60,ground,true,Math.hypot(row.vx,row.vz));
  else poseOperatorTravel(a,row,dx,dz,1/60,ground,false);
  m.updateMatrixWorld(true);
  return a.travel??m.userData.stride;
}

test('both teams and detail levels bend their knees and place the rendered boot vertices on a grade',()=>{
  const v=new T.Vector3();
  for(const maker of [operator,distantOperator])for(const team of [0,1])for(const role of ['scout','warden','trickster','medic']){
    const a=make(role,team,maker),other=make(role,team,maker);
    const legs=a.mesh.userData.legs;
    assert.equal(legs[0].geometry,other.mesh.userData.legs[0].geometry);
    assert.notEqual(legs[0].skeleton,other.mesh.userData.legs[0].skeleton);
    for(const crouched of [false,true]){
      let contacts=0,raised=0,flexed=0;
      for(let i=0;i<48;i++){
        const g=advance(a,i,grade,.02,crouched?-.022:-.077,crouched);
        for(const [side,leg] of legs.entries()){
          assert.ok(leg.userData.sole.length>=8);
          const b=leg.skeleton.bones;
          if(b[0].quaternion.angleTo(b[1].quaternion)>.5)flexed++;
          let lift=Infinity;
          for(let j=0;j<leg.geometry.attributes.position.count;j++){
            if(leg.geometry.attributes.position.getY(j)>-.905)continue;
            leg.getVertexPosition(j,v).applyMatrix4(leg.matrixWorld);
            lift=Math.min(lift,v.y-grade(v.x,v.z));
          }
          assert.ok(lift>-.00001);
          if(g.feet[side].planted){assert.ok(lift<.00001);contacts++;}
          if(lift>.058)raised++;
        }
      }
      assert.ok(contacts>10&&raised>3&&flexed>3,role);
    }
  }
});

test('at 4.8 metres per second, heroes take four steps per second and hold a planted boot still',()=>{
  for(const role of ['scout','warden','trickster','medic','quartermaster']){
    const a=make(role);
    let steps=0,holds=0;
    const previous=[null,null];
    for(let i=0;i<180;i++){
      const gait=advance(a,i);
      if(i<60)continue;
      for(const [j,f] of gait.feet.entries()){
        if(f.touch)steps++;
        if(f.planted&&previous[j]){
          assert.ok(Math.hypot(f.point.x-previous[j].x,f.point.z-previous[j].z)<.00001);
          holds++;
        }
        previous[j]=f.planted?{...f.point}:null;
      }
    }
    assert.ok(steps>=7&&steps<=9,role+' '+steps);
    assert.ok(holds>45);
  }
});

test('a strafe follows travel, reversal keeps foot identity and a jump releases both pins',()=>{
  const a=make('warden'),m=a.mesh;
  for(let i=0;i<60;i++)advance(a,i,flat,.065,0);
  const phase=a.travel.phase;
  advance(a,61,flat,-.065,0);
  assert.ok((phase-a.travel.phase+1)%1<.05);
  assert.equal(m.rotation.y,0);
  assert.ok(Math.abs(a.travel.feet[1].point.z-a.travel.feet[0].point.z)>.22);
  m.position.y=1;
  poseOperatorTravel(a,{grounded:false},0,0,.016,flat,false);
  assert.equal(a.travel,null);
  const [left,right]=m.userData.legs.map(leg=>leg.skeleton.bones[2].position.y);
  assert.ok(Math.abs(left-right)>.1);
  poseOperatorTravel(a,{grounded:true},0,0,.016,flat,true);
  assert.ok(m.children[0].position.length()<1e-9);
});

test('turning the gaze while moving does not drag a planted ankle sideways',()=>{
  const a=make('scout'),prior=[null,null];
  let locked=0;
  for(let i=0;i<90;i++){
    a.mesh.rotation.y=i*.013;
    const gait=advance(a,i);
    for(const [side,foot] of gait.feet.entries()){
      if(foot.planted&&prior[side]){
        assert.ok(foot.point.distanceTo(prior[side])<.0001);
        locked++;
      }
      prior[side]=foot.planted?foot.point.clone():null;
    }
  }
  assert.ok(locked>35);
});

test('only grounded feet that pass their sight rays use the bounded shared contact pass',()=>{
  const a=make('scout'),pool=createWaveShadows(3);
  advance(a,0,flat,0,0);
  writeHeroContacts(pool,a.mesh,flat,()=>false);
  assert.equal(pool.count,0);
  writeHeroContacts(pool,a.mesh,flat,p=>p.x>0);
  assert.equal(pool.count,2);
  writeHeroContacts(pool,a.mesh,flat,()=>true);
  assert.equal(pool.count,3);
});

test('melee and caster foot contacts follow displacement, without an impulse when the swing ends',()=>{
  const v=[];
  footPose(.9999,v,0);footPose(.0001,v,2);
  assert.ok(Math.abs(v[2]-v[0]-.0002*1.52)<1e-6);
  for(const type of ['melee','ranged']){
    const e={team:0,type,x:0,y:0,z:0},base=creep(e).children[0];
    const pool=new T.InstancedMesh(base.geometry,base.material,1);poseWavePool(pool);
    const a={phase:0};let touches=0;
    for(let i=0;i<90;i++){
      const dz=i<60?-.05:0;e.z+=dz;
      writeWavePose(pool,0,a,e,0,dz,i/60,0,flat);
      for(const foot of a.waveFeet)if(foot.touch){
        assert.ok(i<60&&Math.abs(foot.point.z-e.z)<.4);touches++;
      }
    }
    assert.equal(touches,3);
    assert.ok(pool.geometry.getAttribute('waveFeet').array.every(v=>v===0));
  }
});

test('the ford wakes once per visible water contact and forgets smoke, gaps, flash, hostile and dry rows',()=>{
  const ripple=createRiverFootfalls(2),me={id:'p0',hp:100,team:0,deaths:0};
  const state={matchId:'m',time:10,observerId:'p0',phase:'live',structures:[],effects:[]};
  const row={kind:'player',x:-2,z:1,team:0,hp:100,grounded:true},eye={x:-2,y:1.7,z:3};
  assert.ok(waterDepth(row)>.014);
  const foot={point:{...row},touch:false},actor={mesh:new T.Group(),lastX:-2,lastZ:.92,travel:{feet:[foot]}};
  function render(touch,{skip=false,reduced=false}={}){
    state.time+=1/60;foot.touch=touch;
    ripple.begin(state,me,eye,reduced);
    if(!skip)ripple.offer(actor,row,3);
    ripple.finish();return ripple.mesh.count;
  }
  assert.equal(render(true),0);
  assert.equal(render(true),1);
  assert.equal(render(false),1);
  const matrix=new T.Matrix4();ripple.mesh.getMatrixAt(0,matrix);
  assert.ok(Math.abs(matrix.elements[13]-WATER_HEIGHT-.018)<1e-6);
  state.effects=[{kind:'smoke',burst:true,starts:1,ends:20,x:-2,y:.8,z:2,radius:1.8}];
  assert.equal(render(false),0);
  state.effects=[];assert.equal(render(false),0);
  assert.equal(render(true),1);assert.equal(render(true),2);assert.equal(render(true),2);
  assert.equal(render(false,{skip:true}),0);assert.equal(render(false),0);
  row.team=1;assert.equal(render(true),0);row.team=0;
  assert.equal(render(false),0);assert.equal(render(true),1);
  me.flashUntil=20;assert.equal(render(true),0);delete me.flashUntil;
  assert.equal(render(true),0);assert.equal(render(true),1);
  assert.equal(render(true,{reduced:true}),0);
  foot.point={x:-23,z:21};assert.equal(waterDepth(foot.point),0);
  assert.equal(render(false),0);assert.equal(render(true),0);
  ripple.dispose();
});
