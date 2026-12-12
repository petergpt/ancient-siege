import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {BUILDINGS,heightAt} from '../game/map.js';
import {createTowerFalls} from '../client/tower-fall.js';

const towers=BUILDINGS.filter(b=>b.type==='tower'),mid=towers.find(b=>b.id==='tower-0-mid-1');
function fixture(sites=[mid]){
  const scene=new T.Scene(),sounds=[],fall=createTowerFalls(scene,(...args)=>sounds.push(args));
  const me={id:'p0',hp:100,x:sites[0].x+8,z:sites[0].z,deaths:0};
  const before={matchId:'match',observerId:me.id,phase:'live',tick:640,time:10,events:[],
    structures:sites.map(({id})=>({id,hp:1}))};
  const after={...before,tick:644,time:10.0625,structures:sites.map(({id})=>({id,hp:0})),
    events:sites.map((s,i)=>({id:i+1,type:'structure_destroyed',entity:s.id,t:10.0625,tick:644,
      team:1-s.team,defender:s.team,lane:s.lane,tier:s.tier,building:'tower'}))};
  return {scene,sounds,fall,me,before,after,mesh:scene.children[0],draw:(s=after,now=62.5,still=false,epoch=1)=>fall.update(s,me,epoch,now,still)};
}
const snapshot=mesh=>{
  const n=mesh.geometry.drawRange.count;
  return ['position','color'].map(key=>{
    const a=mesh.geometry.getAttribute(key);
    return a.array.slice(0,n*a.itemSize);
  });
};
test('all 22 public towers have complete bounded carvings, no collision or input, and no residual draw',async()=>{
  assert.equal(towers.length,22);
  for(const site of towers){
    const {scene,sounds,fall,mesh,draw,before,after}=fixture([site]);
    await fall.prepare({checkpoint:async()=>{}});
    const original=structuredClone(after);
    draw(before,0);draw();
    assert.deepEqual(after,original);
    assert.equal(sounds.length,1);
    assert.deepEqual(mesh.position.toArray(),[site.x,heightAt(site.x,site.z),site.z]);
    assert(mesh.material.depthTest&&!mesh.material.depthWrite&&mesh.material.transparent&&mesh.material.forceSinglePass);
    const slots=mesh.geometry.attributes.position.count;
    const start=mesh.geometry.drawRange.count;
    assert(start>1800&&start<slots&&mesh.visible);
    const [xyz,rgba]=snapshot(mesh);
    assert(xyz.every(Number.isFinite)&&rgba.every(Number.isFinite));
    draw(after,400);
    assert(mesh.geometry.drawRange.count>start); // both falling stone and first impact dust fit
    assert(mesh.geometry.drawRange.count<slots);
    assert.notDeepEqual(snapshot(mesh)[0],xyz);
    draw(after,800);draw(after,1120);
    assert(!mesh.visible);assert.equal(sounds.length,1);
    fall.dispose();assert.equal(scene.children.length,0);
  }
});
test('the public site alone determines stone and sound even if an event contains untrusted positions or an actor',()=>{
  const a=fixture(),b=fixture();
  Object.assign(b.after.events[0],{x:300,y:20,z:-100,actor:'hidden'});
  b.after.players=[{id:'hidden',x:99}];
  for(const run of [a,b]){
    run.draw(run.before,0);run.draw();run.draw(run.after,140);
    run.draw({...run.after,tick:648,time:10.125},150);
    assert.equal(run.sounds.length,1);
  }
  assert.deepEqual(a.sounds,b.sounds);
  assert.deepEqual(snapshot(a.mesh),snapshot(b.mesh));
});
test('only a recent, matching standing-to-gone transition can start a fall',()=>{
  const reject=[
    ({before})=>before.structures[0].hp=0,({after})=>after.structures[0].hp=1,
    ({after})=>after.events=[],({after})=>after.events[0].building='barracks',
    ({after})=>after.events[0].entity='unknown',({after})=>after.events[0].team=0,
    ({after})=>after.events[0].lane='top',({after})=>after.events[0].tier=4,
    ({after})=>after.events[0].defender=1,({after})=>after.events[0].t=11,
    ({after})=>after.events[0].tick=640,({after})=>after.events[0].tick=645,
    ({after})=>after.time+=.31,({me})=>me.x=mid.x+38,
    ({after})=>after.matchId='elsewhere',({after})=>after.observerId='ally',
    ({after})=>after.paused=true,({after})=>after.phase='ended',
    ({me})=>me.hp=0,({me})=>me.flashUntil=12
  ];
  for(const change of reject){
    const f=fixture();change(f);f.draw(f.before,0);f.draw();
    assert(!f.mesh.visible&&f.sounds.length===0,String(change));
  }
  for(const boundary of ['join','connection','inactive','life','stalled','rewind']){
    const f=fixture();
    if(boundary!=='join')f.draw(f.before,0);
    if(boundary==='life')f.me.deaths++;
    if(boundary==='rewind')f.after.time=9;
    f.draw(f.after,boundary==='stalled'?550:62.5,false,boundary==='connection'?2:boundary==='inactive'?null:1);
    f.draw({...f.after,tick:648,time:10.125},600);
    assert(!f.mesh.visible&&f.sounds.length===0,boundary);
  }
});
test('reduced motion and standing on the plinth leave only a still floor mark',()=>{
  const f=fixture(),close=fixture();
  f.draw(f.before,0);f.draw(f.after,62.5,true);
  const still=snapshot(f.mesh);
  assert(f.sounds[0][2]);assert(still[0].every((v,i)=>i%3!==1||v<.2));
  f.draw(f.after,390,false);assert.deepEqual(snapshot(f.mesh),still);
  close.me.x=mid.x+1.2;close.draw(close.before,0);close.draw();
  assert.deepEqual(snapshot(close.mesh)[0],still[0]);
  const moving=fixture();moving.draw(moving.before,0);moving.draw();
  moving.draw(moving.after,210,true);moving.draw(moving.after,300,false);
  assert.deepEqual(snapshot(moving.mesh),still);assert.equal(moving.sounds.length,1);
  moving.draw(moving.after,330,false,null);assert(!moving.mesh.visible);
});
test('late but fresh packets catch up and simultaneous public losses use at most two reusable slots',()=>{
  const sites=towers.filter(b=>b.team===0&&b.tier>=3).slice(0,3);
  const f=fixture(sites);
  f.me.x=-70;f.me.z=65;
  assert(sites.every(b=>Math.hypot(f.me.x-b.x,f.me.z-b.z)<38));
  f.after.time+=.15;
  f.draw(f.before,0);f.draw(f.after,200);
  assert.equal(f.sounds.length,2);assert.equal(f.scene.children.length,2);
  assert(Math.abs(f.sounds[0][1]-.15)<1e-9);
  const first=f.mesh.geometry;
  f.draw(f.after,520);f.draw(f.after,890);f.draw(f.after,1101);
  assert(f.scene.children.every(m=>!m.visible));
  f.fall.clear();f.draw(f.before,1200);f.draw(f.after,1400);
  assert.equal(f.sounds.length,4);assert.equal(f.mesh.geometry,first);assert.equal(f.scene.children.length,2);
});
