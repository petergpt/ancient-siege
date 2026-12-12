import test from 'node:test';
import assert from 'node:assert/strict';
import {MeshBasicMaterial} from 'three';
import {createGame,setInput,snapshot} from '../game/core.js';
import {tickCombat} from '../game/combat.js';
import {heightAt,OBSTACLES} from '../game/map.js';
import {impactGeometries,spawnCoverDebris} from '../client/impact-debris.js';

function stationShot({wood=true,fraction,aligned=true}={}){
  const g=createGame({mode:'private',seed:742});g.time=60;g.phase='live';
  const shooter=g.players[0],subject=g.players[5],planks=OBSTACLES.find(o=>o.id==='mid-planks');
  function place(p,x,z){Object.assign(p,{x,y:heightAt(x,z),z,lift:0,vx:0,vz:0,vy:0,grounded:true,protectionUntil:-1});}
  const a=wood?[planks.x,planks.z+3.4]:[-3,-3],b=wood?[planks.x,planks.z-3.4]:[3,3];
  place(shooter,...a);place(subject,...b);
  Object.assign(shooter,{weapon:'rifle',slot:'primary',primary:{id:'rifle',mag:24,reserve:96},crouched:true,drawUntil:0});
  const yaw=Math.atan2(subject.x-shooter.x,shooter.z-subject.z);
  const pitch=Math.atan2(subject.y+1.07-shooter.y-1.06,Math.hypot(subject.x-shooter.x,subject.z-shooter.z));
  if(fraction!==undefined){
    const creep={id:'passing-creep',kind:'creep',type:'melee',team:1,hp:80,maxHp:80};
    place(creep,a[0]+(b[0]-a[0])*fraction,a[1]+(b[1]-a[1])*fraction);g.creeps.push(creep);
  }
  if(!aligned)place(subject,subject.x+12,subject.z);
  setInput(g,shooter.id,{seq:shooter.input.seq+1,yaw,pitch,fire:true,crouch:true});
  tickCombat(g,1/64);
  const events=g.events.filter(e=>['shot','hit','impact'].includes(e.type));
  return {events,shot:events.find(e=>e.type==='shot'),view:snapshot(g,shooter.id),hp:subject.hp,creep:g.creeps[0]?.hp};
}
test('service rifle retains 34, 17 and 20 through clear air, a plank or one creep',()=>{
  assert.equal(stationShot({wood:false}).hp,66);
  assert.equal(stationShot().hp,83);
  const one=stationShot({wood:false,fraction:.5});assert.equal(one.creep,46);assert.equal(one.hp,80);
});
test('both mixed orders strike wood once and cannot damage the operator behind the second obstacle',()=>{
  const woodFirst=stationShot({fraction:.72}),creepFirst=stationShot({fraction:.25});
  assert.deepEqual(woodFirst.events.map(e=>[e.type,e.material??e.amount]),[['impact','wood'],['hit',17],['shot',undefined]]);
  assert.deepEqual(creepFirst.events.map(e=>[e.type,e.material??e.amount]),[['hit',34],['impact','wood'],['shot',undefined]]);
  assert.equal(woodFirst.hp,100);assert.equal(creepFirst.hp,100);
  assert.equal(woodFirst.creep,63);assert.equal(creepFirst.creep,46);
  const panel=creepFirst.events[1],shot=creepFirst.shot;
  assert.deepEqual([shot.toX,shot.toY,shot.toZ],[panel.x,panel.y,panel.z]);
  assert(woodFirst.shot.toZ<woodFirst.events[0].z);
  const empty=stationShot({fraction:.25,aligned:false});
  assert.deepEqual(creepFirst.shot,empty.shot);
  assert.deepEqual(panel,empty.events.find(e=>e.type==='impact'));
  const receipt=creepFirst.view.events.find(e=>e.type==='impact');assert.deepEqual(receipt,panel);
  assert(!('target' in receipt));assert(!('targetId' in receipt));assert(!('hp' in receipt));
});
test('pooled wood slivers, bark flakes and stone chips use separate silhouettes, palettes and trajectories',()=>{
  const signatures=new Set(),palettes=new Set(),expected={wood:'ConeGeometry',trunk:'BoxGeometry',stone:'DodecahedronGeometry'};
  for(const [material,geometry] of Object.entries(expected)){
    const event={id:57,x:2,y:1,z:3,material},pieces=[];
    assert(spawnCoverDebris(event,{x:2,z:7},(mesh,life,step)=>pieces.push({mesh,life,step}),color=>new MeshBasicMaterial({color})));
    assert(pieces.length>=4);
    for(const {mesh,step,life} of pieces){
      assert(impactGeometries.includes(mesh.geometry));assert.equal(mesh.geometry.type,geometry);
      step(mesh,0);const beginning=mesh.position.clone(),s=mesh.scale.clone();
      if(material==='wood')assert(s.y>5*s.x);
      if(material==='trunk')assert(s.x>3*s.z && s.y<2*s.x);
      if(material==='stone')assert(Math.max(s.x,s.y,s.z)<1.5*Math.min(s.x,s.y,s.z));
      step(mesh,.5);assert(mesh.position.z>beginning.z);assert(s.x>mesh.scale.x);
      assert(life>=.18&&life<.45);
    }
    signatures.add(pieces[0].mesh.geometry);palettes.add(pieces[0].mesh.material.color.getHex());
  }
  assert.equal(signatures.size,3);assert.equal(palettes.size,3);
  assert.equal(spawnCoverDebris({material:'shield'}),false);
});
