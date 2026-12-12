import test from 'node:test';
import assert from 'node:assert/strict';
import {OBSTACLES,canStand,heightAt,rayCover} from '../game/map.js';
import {moveOperator} from '../game/neutrals.js';

function walk(start,heading,ticks,team) {
  const dx=.075*Math.sin(heading),dz=-.075*Math.cos(heading);
  let position=start;
  for(let tick=0;tick<ticks;tick++)
    position=moveOperator(position.x,position.z,dx,dz,0,false,[],team,[]);
  return position;
}

// Original connected routes through the registered ground on match E7597B.
const crossings=[
  ['South Lotus southwest approach',86.32054,55.55052,.76220,-.64735],
  ['South Lotus south approach',89.41477,57.89088,.14222,-.98984],
  ['South Lotus northwest exit',87.93677,51.69666,-.88907,-.45778],
  ['South Lotus second exit',87.95599,51.66503,-.75431,-.65652],
  ['North chasm lip',-94.84084,-64.76882,-.42295,-.90615],
  ['North Watcher bank',-81.71834,-67.05555,-.27511,-.96141],
  ['Radiant lower bank',-73.22738,36.27413,-.47644,-.87921],
];
for(const [name,x,z,dx,dz] of crossings)test(name+' admits walking both ways',()=>{
  for(const team of [0,1])for(const offset of [-.07,0,.07]){
    const heading=Math.atan2(dx,-dz)+offset;
    const end=walk({x,z},heading,48,team);
    assert.ok(Math.abs(Math.hypot(end.x-x,end.z-z)-3.6)<1e-6);
    const back=walk(end,heading+Math.PI,48,team);
    assert.ok(Math.hypot(back.x-x,back.z-z)<1e-6);
    if(name==='North Watcher bank'||name==='Radiant lower bank')assert.ok(heightAt(end.x,end.z)<heightAt(x,z)-1);
  }
});
test('registered trunks and the rock at the end of the chasm crossing retain their bodies and cover',()=>{
  for(const id of ['tree-1805','tree-1908','chasm-top-cliff-33-258']){
    const body=OBSTACLES.find(o=>o.id===id);
    for(const team of [0,1])assert.equal(canStand(body.x,body.z,.34,[],team),false);
    const hit=rayCover({x:body.x,y:body.y+body.h*.5,z:body.z},{x:1,y:0,z:0},.05,[]);
    assert.equal(hit?.id,id);
  }
});
