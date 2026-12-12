import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createGame,snapshot} from '../game/core.js';
import {heightAt,LANDMARKS} from '../game/map.js';
import {eyeHeight} from '../game/combat.js';
import {outpostLandmarks} from '../client/outposts.js';
import {createGroundArtSight} from '../client/overhead-art-sight.js';
import {positionOverhead} from '../client/overhead-view.js';
import {overheadFieldState,overheadOwnerSight} from '../client/overhead-visibility.js';
import {createCreepDefeatTracker} from '../client/creep-defeat.js';
import {createAwardFeedback} from '../client/award-feedback.js';
import {createAwardBatch} from '../client/award-batch.js';

// Two legal positions on opposite sides of the actual North Outpost. The
// ordinary collision ray misses the decorative masonry on this line.
const north=LANDMARKS.find(site=>site.id==='outpost-top');
function at(dx,dz,h=0){
  const x=north.x+dx,z=north.z+dz;
  return new T.Vector3(x,heightAt(x,z)+h,z);
}

test('the North Outpost blocks all nine grounded torso rays even though the elevated perspective clears them',()=>{
  const art=outpostLandmarks();
  art.updateMatrixWorld(true);
  const allows=createGroundArtSight(art);
  const base=at(0,2.5),eye=base.clone();
  eye.y+=eyeHeight({});
  const camera=new T.PerspectiveCamera(43,16/9,.18,180);
  positionOverhead(camera,base,16/9);
  for(const height of [.28,.8,1.25]){
    for(const offset of [-.27,0,.27]){
      const sample=at(0,-4,height);
      sample.x+=offset;
      assert.equal(allows(eye,sample),false,`ground ray at ${offset}, ${height}`);
      assert.equal(allows(camera.position,sample),true,`elevated ray at ${offset}, ${height}`);
    }
  }
  assert.equal(allows(at(3,2.5,eyeHeight({})),at(3,-4,.8)),true,'clear ground approach past the side of the outpost');
});

test('the blocked approach withholds the world anchor while both approaches credit the same private +30',()=>{
  const art=outpostLandmarks();
  art.updateMatrixWorld(true);
  const allows=createGroundArtSight(art);
  for(const [dx,expected] of [[0,false],[3,true]]){
    const base=at(dx,2.5),feet=at(dx,-4),target=feet.clone();
    target.y+=.8;
    const pitch=Math.atan2(target.y-base.y-eyeHeight({}),base.z-feet.z);
    const game=createGame({seed:10101}),owner=game.players[0];
    Object.assign(owner,{...base,yaw:0,pitch,scoped:true,weapon:'marksman'});
    const creep={id:'lane-melee',kind:'creep',type:'melee',team:1,lane:'mid',wave:2,hp:6,maxHp:100,yaw:0,...feet};
    Object.assign(game,{phase:'live',tick:256,time:4,creeps:[creep]});
    const scoped=()=>({...snapshot(game,owner.id),matchId:'outpost'});
    const state=scoped();
    assert(state.creeps.some(c=>c.id===creep.id),'the prior packet really contained this hostile');
    const eye={...base,y:base.y+eyeHeight(owner),pitch,yaw:0,fov:32.76,aspect:16/9};
    const opaqueAt=()=>false; // The gameplay ray and held optics clear both approaches.
    const field=overheadFieldState(state,owner.id,{eye,now:1000,receivedAt:1000,ownView:true,opaqueAt,groundArtSight:allows});
    assert.equal(field.creeps.some(c=>c.id===creep.id),expected);
    const awards=createAwardBatch(),wallet=createAwardFeedback(),tracker=createCreepDefeatTracker();
    const scope=receivedAt=>({ownerId:owner.id,povId:owner.id,receivedAt,epoch:1,creepFinishFor:awards.creepFinishFor});
    tracker.take(state,scope(1000),1000);
    wallet.sample(state,owner.id,true);
    // The native elevated-depth check is separately tested. Give every creep
    // admitted by this exact ground-visibility pass a successful elevated pixel.
    tracker.presented(state,scope(1000),field.creeps,1001);
    game.tick++;game.time+=1/64;game.damage(creep,6,owner);
    const after=scoped(),recipient=after.players.find(p=>p.id===owner.id);
    const receipt=recipient.engagementReceipts.find(r=>r.unitId===creep.id);
    assert.equal(receipt.delta,30);
    awards.add(wallet.sample(after,owner.id,true));
    const poses=tracker.take(after,scope(1016),1017);
    assert.equal(poses.length,expected?1:0);
    if(expected)assert.equal(poses[0].ownerAward?.delta,30);
    assert.equal(overheadOwnerSight(after,recipient,eye,opaqueAt,allows)(target,creep.id),expected);
  }
});

test('North Outpost masonry also gates the fresh ranged windup and single-charge lane case',()=>{
  const art=outpostLandmarks();
  art.updateMatrixWorld(true);
  const groundArtSight=createGroundArtSight(art);
  for(const [offset,open] of [[0,false],[3,true]]){
    const ownerPos=at(offset,2.5),feet=at(offset,-4);
    const game=createGame({seed:10101}),owner=game.players[0];
    const pitch=Math.atan2(feet.y+.8-ownerPos.y-eyeHeight(owner),ownerPos.z-feet.z);
    Object.assign(owner,{...ownerPos,pitch,yaw:0});
    Object.assign(game,{phase:'live',tick:256,time:4});
    const caster={id:'c:1:mid:1:3',kind:'creep',type:'ranged',team:1,lane:'mid',wave:1,hp:55,maxHp:55,
      windupEnd:4.5,yaw:0,...feet};
    game.creeps=[caster];
    const eye={...ownerPos,y:ownerPos.y+eyeHeight(owner),pitch,yaw:0,fov:78,aspect:16/9};
    const frame=()=>({...snapshot(game,owner.id),matchId:'outpost'});
    const project=state=>overheadFieldState(state,owner.id,{eye,now:1000,receivedAt:1000,ownView:true,opaqueAt:()=>false,groundArtSight});
    const before=frame();
    assert.equal(before.creeps.find(c=>c.id===caster.id).windupEnd,4.5);
    const seen=project(before).creeps.find(c=>c.id===caster.id);
    assert.equal(seen?.windupEnd,open?4.5:undefined);
    game.tick++;game.time+=1/64;
    assert.equal(game.damage(caster,caster.hp,owner,'rifle'),55);
    const after=frame(),caseRow=after.field.find(o=>o.name==='Lane ammo case');
    assert(caseRow && caseRow.charge===1 && !('expires' in caseRow));
    const onMap=project(after).field.find(o=>o.id===caseRow.id);
    assert.equal(onMap?.charge,open?1:undefined);
    assert.equal(project({...after,observerId:'p1'}),null);
    const dead=frame();
    dead.players=dead.players.map(p=>p.id===owner.id?{...p,hp:0}:p);
    assert.equal(project(dead),null);
  }
});

test('repeat ground rays respect submillimetre cover edges and both directions of a moving instance',()=>{
  const root=new T.Group()
  const mesh=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial(),1)
  root.add(mesh)
  const allows=createGroundArtSight(root)
  const move=x=>{
    mesh.setMatrixAt(0,new T.Matrix4().makeTranslation(x,0,0))
    mesh.instanceMatrix.needsUpdate=true
    allows.sync()
  }
  const seen=x=>allows({x,y:0,z:2},{x,y:0,z:-2})
  move(0)
  assert.equal(seen(.499999),false)
  assert.equal(seen(.500001),true)
  assert.equal(seen(.499999),false)
  move(3)
  assert.equal(seen(.499999),true)
  move(0)
  assert.equal(seen(.499999),false)
  mesh.dispose();mesh.geometry.dispose();mesh.material.dispose()
})

test('a wide instance can shadow a neighboring cell and a batch rebuild removes every prior cell',()=>{
  const root=new T.Group(),mesh=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial(),130)
  root.add(mesh)
  const allows=createGroundArtSight(root)
  function rebuild(sign){
    for(let i=0;i<mesh.count;i++){
      const m=new T.Matrix4().makeScale(i===0?30:1,1,1)
      mesh.setMatrixAt(i,m.setPosition(sign*(13+40*i),0,0))
    }
    mesh.instanceMatrix.needsUpdate=true;allows.sync()
  }
  const clear=x=>allows({x,y:0,z:2},{x,y:0,z:-2})
  for(const sign of [1,-1,1]){
    rebuild(sign)
    assert.equal(clear(-sign),false)
    assert.equal(clear(-3*sign),true)
    assert.equal(clear(sign*28.000001),true)
    for(const i of [1,25,63,64,129]){
      assert.equal(clear(sign*(13+40*i+.499999)),false)
      assert.equal(clear(sign*(13+40*i+.500001)),true)
      assert.equal(clear(-sign*(13+40*i)),true)
    }
  }
  mesh.dispose();mesh.geometry.dispose();mesh.material.dispose()
})

test('the ground sight index agrees with a separate mesh per instance over cell edges, diagonals and misses',()=>{
  const g=new T.ConeGeometry(.9,3,7),mat=new T.MeshBasicMaterial()
  const divided=new T.Group(),separate=new T.Group(),batch=new T.InstancedMesh(g,mat,100)
  divided.add(batch)
  for(let i=0;i<100;i++){
    const mesh=new T.Mesh(g,mat)
    mesh.position.set(12*(i%10-5),0,12*(Math.floor(i/10)-5))
    mesh.rotation.y=i*.3;mesh.scale.x=1+i%4
    mesh.updateMatrix();batch.setMatrixAt(i,mesh.matrix);separate.add(mesh)
  }
  const a=createGroundArtSight(divided),b=createGroundArtSight(separate)
  let clear=0
  for(let i=0;i<600;i++){
    const eye={x:-66+i*.22,y:1.1,z:Math.sin(i*.49)*54}
    const target={x:eye.x+Math.cos(i)*20,y:.1,z:eye.z+Math.sin(i)*30}
    assert.equal(a(eye,target),b(eye,target))
    if(a(eye,target))clear++
  }
  assert(clear>0&&clear<600)
  batch.dispose();g.dispose();mat.dispose()
})

test('switching card and solid LOD clears all old partitions and both cached ray outcomes',async()=>{
  const root=new T.Group(),cards=new T.BufferGeometry(),solid=new T.BoxGeometry(2,2,2)
  const positions=[],corners=[],extents=[]
  for(let i=0;i<64;i++)for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
    positions.push(12+i*24,0,0);corners.push(x,y);extents.push(1,1)
  }
  cards.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  cards.setAttribute('corner',new T.Float32BufferAttribute(corners,2))
  cards.setAttribute('extent',new T.Float32BufferAttribute(extents,2))
  const mesh=new T.Mesh(cards,new T.MeshBasicMaterial())
  mesh.userData.overheadAlternate=true;root.add(mesh)
  const allows=createGroundArtSight(root)
  await allows.prepare({checkpoint:async()=>{}})
  const clear=x=>allows({x,y:0,z:2},{x,y:0,z:-2})
  for(const geometry of [cards,solid,cards,solid]){
    mesh.geometry=geometry;allows.sync()
    assert.equal(clear(0),geometry===cards)
    for(const i of [0,25,63]){
      const x=12+i*24
      assert.equal(clear(x-.999999),geometry===solid)
      assert.equal(clear(x+1.000001),true)
    }
  }
  cards.dispose();solid.dispose();mesh.material.dispose()
})

test('packed structure life invalidates cached sight in both directions without trusting camera visibility',async()=>{
  const root=new T.Group(),box=new T.BoxGeometry(1,1,1),mat=new T.MeshBasicMaterial()
  const life={alive:true},sources=[0,3,6].map(x=>{
    const mesh=new T.Mesh(box,mat)
    mesh.position.x=x;mesh.updateMatrixWorld()
    mesh.visible=false
    if(x!==6)mesh.userData.overheadStructure=life
    return mesh
  })
  const allows=createGroundArtSight(root,sources)
  await allows.prepare({checkpoint:async()=>{}})
  const clear=x=>allows({x,y:0,z:2},{x,y:0,z:-2})
  for(const alive of [true,false,true,false,true]){
    life.alive=alive;allows.sync()
    assert.equal(clear(0),!alive,'masonry')
    assert.equal(clear(3),!alive,'trim')
    assert.equal(clear(6),false,'culled scenery')
  }
  box.dispose();mat.dispose()
})
