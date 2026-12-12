import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFENDER_GATES,BASE_FENCES,FOUNTAINS,SOCKETS,canStand,moveCapsule,heightAt,rayCover} from '../game/map.js';
import {BASE_BLOCKERS,FENCE_NODES,FORT_SOURCE} from '../game/fortifications.js';
import {META} from '../game/registration.js';

test('four faction passages preserve same-build origins and allow allied and neutral transit on both bearings',()=>{
  assert.equal(FORT_SOURCE.map_sha1,META.sha1);assert.equal(FORT_SOURCE.manifest,META.manifest);
  assert.equal(DEFENDER_GATES.length,4);
  for(const [i,g] of DEFENDER_GATES.entries()){
    const s=BASE_BLOCKERS[i],hx=+g.alongX,hz=1-hx;
    assert.equal(s.team,g.team);assert.equal(g.x,s.origin[0]/83);assert.equal(g.z,-s.origin[1]/83);
    const across=(dir,lat)=>({x:g.middle.x+hz*dir+hx*lat,z:g.middle.z+hx*dir+hz*lat});
    let trials=0;
    for(const lateral of [-.45,0,.45]){
      for(const sign of [-1,1]){
        const a=across(-sign*1.12,lateral),b=across(sign*1.12,lateral);
        if(!canStand(a.x,a.z,.34)||!canStand(b.x,b.z,.34))continue;
        const dx=b.x-a.x,dz=b.z-a.z;
        for(const team of [g.team,undefined]){
          const end=moveCapsule(a.x,a.z,dx,dz,.34,undefined,team);
          assert.ok(Math.hypot(end.x-b.x,end.z-b.z)<1e-6,g.id+' allied/neutral passage');
        }
        const blocked=moveCapsule(a.x,a.z,dx,dz,.34,undefined,1-g.team);
        assert.ok((g.alongX?blocked.z-g.middle.z:blocked.x-g.middle.x)*sign<-.35,g.id+' repels enemy');
        assert.equal(canStand(g.middle.x,g.middle.z,.34,undefined,1-g.team),false);
        assert.equal(canStand(g.middle.x,g.middle.z,.34,undefined,g.team),true);
        const d=Math.hypot(dx,dz);
        const hit=rayCover({...a,y:heightAt(a.x,a.z)+1.54},{x:dx/d,y:0,z:dz/d},d);
        assert.equal(hit,null,'The force field permits sight and fire through the centre');
        trials++;
      }
    }
    assert.ok(trials>=2,g.id+' must admit both directions');
  }
});

test('fence sections align with surveyed fence nodes and stop player and weapon paths',()=>{
  assert.equal(Object.keys(FENCE_NODES).length,4);assert.ok(BASE_FENCES.length>=40);
  for(const f of BASE_FENCES){
    assert.equal(canStand(f.x,f.z,.34,undefined,f.team),false);
    assert.equal(canStand(f.x,f.z,.34,undefined,1-f.team),false);
    const p={x:f.x,y:f.y+1.3,z:f.z},dir={x:f.alongX?0:1,y:0,z:f.alongX?1:0};
    const ref=rayCover(p,dir,.1);
    assert.ok(ref?.material==='stone'&&ref.distance===0,f.id);
  }
  for(const t of [0,1])for(const p of [FOUNTAINS[t],SOCKETS[t]]){
    assert.equal(canStand(p.x,p.z,.34,undefined,t),true);
  }
});
