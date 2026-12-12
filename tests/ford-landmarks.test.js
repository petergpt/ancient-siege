import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {heightAt,canStand,walkableGround,rayCover,OBSTACLES} from '../game/map.js';
import {watersideProps} from '../client/woodland.js';
import {midBankDressing} from '../client/mid-bank-dressing.js';
import {createGroundArtSight} from '../client/overhead-art-sight.js';
import {fordPoint,fordStandards,oldFordFlag,dressTimber} from '../client/ford-landmarks.js';
import {renderedHeight} from '../client/ramp-corner.js';

test('Mid replaces only its four flags and keeps their new plinths off the lane',()=>{
  assert.deepEqual(watersideProps.filter(oldFordFlag).map(o=>o.kind).sort(),[2,2,3,3]);
  assert.equal(fordStandards.length,4);
  for(const site of fordStandards){
    const [x,,z]=fordPoint(site.run,site.side,0);
    for(const r of [0,.15,.30,.45])for(let i=0;i<64;i++){
      const angle=Math.PI*i/32;
      assert.equal(walkableGround(x+r*Math.cos(angle),z+r*Math.sin(angle)),false);
    }
  }
  for(let run=-15;run<=7;run+=.2)for(let side=-2;side<=2;side+=.5){
    const [x,,z]=fordPoint(run,side,0);
    assert.ok(canStand(x,z));
  }
});

test('Mid timber and all its fittings stay within the registered panel',()=>{
  const panel=OBSTACLES.find(o=>o.id==='mid-planks');
  const {x,y,z,halfX,halfZ,h}=panel;
  dressTimber((a,b,c)=>{
    for(const [px,py,pz] of [a,b,c]){
      assert.ok(Math.abs(px-x)<=halfX+1e-6 && Math.abs(pz-z)<=halfZ+1e-6);
      assert.ok(py>=y && py<=y+h);
    }
  },panel);
  const sight=createGroundArtSight(midBankDressing());
  for(const side of [-1,1])for(const dx of [0,.95,halfX-.01,halfX+.01]){
    const point=dz=>new Vector3(x+dx*side,y+1.62,z+dz);
    assert.equal(sight(point(-.5),point(.5)),dx>halfX);
  }
});

function at(run,side,lift){
  const [x,,z]=fordPoint(run,side,0);
  return new Vector3(x,heightAt(x,z)+lift,z);
}

// At the convex crests, even a few centimetres of raised masonry can hide
// a target from a crouched observer. Compare both directions on each grid.
for(const packed of [false,true])test('Mid preserves clear eye rays on the '+(packed?'packed':'native')+' ground mesh',()=>{
  const grid=packed?{origin:-120,step:15/11}:{origin:-125,step:250/282};
  const mesh=midBankDressing(grid,undefined,packed);
  const sight=createGroundArtSight(mesh);
  const sides=[-2,-1,0,1,2];
  let checked=0;
  for(const a of [-15,-11,-8.4,-6,-4.5,-2,0,1.5,3,6,9])for(const b of [-12,-8.45,-6.8,-4.2,-1,1.7,3.6,6.4,10]){
    if(Math.abs(a-b)<2)continue;
    for(const s of sides)for(const t of sides)for(const eye of [1.03,1.62])for(const body of [.80,1.15]){
      const from=at(a,s,eye),to=at(b,t,body);
      if(!canStand(from.x,from.z)||!canStand(to.x,to.z))continue;
      const dir=to.clone().sub(from),dist=dir.length();
      dir.normalize();
      if(rayCover(from,dir,dist))continue;
      let clearance=Infinity;
      for(let i=0;i<=100 && clearance>=.001;i++){
        const q=dist*i/100,x=from.x+dir.x*q,y=from.y+dir.y*q,z=from.z+dir.z*q;
        clearance=Math.min(clearance,y-renderedHeight(x,z,grid));
      }
      if(clearance<.001)continue;
      checked++;
      assert.ok(sight(from,to),JSON.stringify({from,to,clearance}));
    }
  }
  assert.ok(checked>8300);
});
