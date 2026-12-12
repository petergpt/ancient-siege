import test from 'node:test';
import assert from 'node:assert/strict';
import {intervals,distribution,responses} from '../scripts/frame-journey.js';

test('frame timing keeps stalls and reports elapsed-time throughput',()=>{
  const result=intervals([0,10,20,30,1030].map(at=>({at})),'at');
  assert.equal(result.n,4);assert.equal(result.max,1000);
  assert.equal(result.fps,3.88);assert.equal(result.over100,1);assert.equal(result.over250,1);
  assert.equal(distribution([null,undefined,NaN]).n,0);
});

test('input samples require actual camera motion or a new view, and retain long switches',()=>{
  const keys=[{trusted:true,code:'KeyW',at:10,timestamp:9},{trusted:false,code:'KeyW',at:55,timestamp:55},
    {trusted:true,code:'KeyO',at:90,timestamp:85}];
  const frames=[[5,1],[13,1.001],[28,1.05],[90,2],[2012,5,'overhead']].map(([at,x,view='first'])=>({at,x,z:0,view}));
  const got=responses(keys,frames,[{at:15},{at:30},{at:2020}]);
  assert.equal(got.length,2);assert.equal(got[0].submit,18);assert.equal(got[0].nextRaf,20);
  assert.equal(got[1].submit,1922);assert.equal(got[1].nextRaf,1930);assert.equal(got[1].eventDelay,5);
});
