import test from 'node:test';
import assert from 'node:assert/strict';
import {Ray,Vector3} from 'three';
import {OBSTACLES,heightAt} from '../game/map.js';
import {measureSmoke,smokeGeometryData,smokeReach,smokeOccludes} from '../game/smoke.js';

const panel=OBSTACLES.find(o=>o.material==='wood');
const cloud=()=>({kind:'smoke',burst:true,burstAt:1,ends:13,radius:4,x:panel.x,y:panel.y+1.15,z:panel.z+1});
function intersectsMesh(cloud,a,b){
  const local=p=>new Vector3(p.x-cloud.x,p.y-cloud.y,p.z-cloud.z);
  const {indices,positions}=smokeGeometryData(cloud),va=local(a),vb=local(b),v0=new Vector3(),v1=new Vector3(),v2=new Vector3(),out=new Vector3();
  const d=new Vector3().subVectors(vb,va),length=d.length(),ray=new Ray(va,d.normalize());
  const fromCenter=new Ray(new Vector3(),va.clone().normalize());
  let inside=false;
  for(let i=0;i<indices.length;i+=3){
    v0.fromArray(positions,indices[i]*3);v1.fromArray(positions,indices[i+1]*3);v2.fromArray(positions,indices[i+2]*3);
    if(ray.intersectTriangle(v0,v1,v2,false,out)&&out.distanceTo(va)<=length)return true;
    if(fromCenter.intersectTriangle(v0,v1,v2,false,out)&&out.length()>=va.length())inside=true;
  }
  return inside;
}

test('cloud fills the near side of wooden cover and leaves the far side visible',()=>{
  const e=cloud();e.limits=measureSmoke(e,[]);
  assert.equal(e.limits.length,114);
  const towardPanel={x:0,y:0,z:-1},away={x:0,y:0,z:1};
  assert.ok(smokeReach(e,towardPanel)<1);assert.ok(smokeReach(e,away)>3.9);
  const game={time:3,effects:[e]},x=e.x,y=e.y;
  assert.ok(smokeOccludes(game,{x:x-.35,y,z:e.z+.3},{x:x+.35,y,z:e.z+.3}));
  assert.equal(smokeOccludes(game,{x:x-.25,y,z:panel.z-.55},{x:x+.25,y,z:panel.z-.55}),false);
  assert.ok(smokeOccludes(game,{x,y,z:e.z+6},{x,y,z:e.z-4}));
  assert.equal(smokeOccludes(game,{x:x-1,y:y+4.1,z:e.z},{x:x+1,y:y+4.1,z:e.z}),false);
  game.time=13;assert.equal(smokeOccludes(game,{x,y,z:e.z},{x:x+.3,y,z:e.z}),false);
});

test('renderer triangles and authoritative occlusion agree for crossing and contained rays at three growth stages',()=>{
  const e=cloud();e.limits=measureSmoke(e,[]);const game={time:3,effects:[e]};let seed=330905;
  function coordinate(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed/4294967296-.5)*11;}
  function point(){return {x:e.x+coordinate(),y:e.y+coordinate(),z:e.z+coordinate()};}
  for(const radius of [.45,2,4]){
    e.radius=radius;
    for(let j=0;j<120;j++){
      const a=point(),b=point();
      assert.equal(smokeOccludes(game,a,b),intersectsMesh(e,a,b));
    }
  }
});

test('terrain sampling clips the downward shell and preserves room above it',()=>{
  const e={kind:'smoke',x:0,z:0,y:heightAt(0,0)+1.25,radius:4,burst:true,ends:20};
  e.limits=measureSmoke(e,[]);
  assert.ok(smokeReach(e,{x:0,y:-1,z:0})<=1.27);
  assert.ok(smokeReach(e,{x:0,y:1,z:0})>3.9);
  const game={time:2,effects:[e]},a={x:-.2,y:e.y-2,z:0},b={...a,x:.2};
  assert.equal(smokeOccludes(game,a,b),false);
});
