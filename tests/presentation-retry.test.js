import test from 'node:test';
import assert from 'node:assert/strict';
import {createPresentationRetry,needsInPageRetry} from '../client/presentation-retry.js';

const seat={room:'AABBCC',token:'test-seat',savedInTab:true};
test('pre-seat startup and a readable matching saved seat retain navigation recovery',()=>{
  for(const value of [undefined,{}, {room:seat.room}])assert.equal(needsInPageRetry(value,()=>assert.fail('unseated storage read')),false);
  assert.equal(needsInPageRetry(seat,()=>({...seat})),false);
});
test('memory-only, unavailable, stale or foreign tab records require in-document recovery',()=>{
  assert.equal(needsInPageRetry({...seat,savedInTab:false},()=>assert.fail('known unavailable')),true);
  for(const stored of [null,{...seat,room:'112233'},{...seat,token:'fixture-other'}])assert.equal(needsInPageRetry(seat,()=>stored),true);
});
test('each attempted redraw surfaces its genuine error and only a new frame clears the fault',async()=>{
  const retry=createPresentationRetry();retry.failed('draw','first failure');
  await assert.rejects(retry.run(async()=>{},()=>{throw Error('second draw failure');}),/second draw failure/);
  retry.failed('restore','second draw failure');assert.equal(retry.pending,false);
  await assert.rejects(retry.run(async()=>{throw Error('preparation failure');},()=>assert.fail('draw')),/preparation failure/);
  assert.equal(retry.issue.reason,'second draw failure');
  await assert.rejects(retry.run(async()=>{},()=>false),/new battlefield frame/);
  assert.equal(await retry.run(async()=>{},()=>true),true);assert.equal(retry.issue,null);
});
test('repeated Retry shares one pending attempt and a disconnect keeps the seat graphics gate',async()=>{
  const retry=createPresentationRetry();retry.failed('draw','fault');let release;
  const wait=retry.run(()=>new Promise(r=>{release=r;}),()=>assert.fail('stale draw'));
  assert.equal(retry.pending,true);assert.equal(await retry.run(()=>assert.fail('extra prep'),()=>true),false);
  retry.interrupt();assert.equal(retry.pending,false);assert.equal(retry.issue.reason,'fault');
  release();assert.equal(await wait,false);assert.equal(retry.issue.reason,'fault');
  assert.ok(await retry.run(async()=>{},()=>true));
});
test('a late rejection from a disconnected or left attempt cannot replace a newer fault or seat',async()=>{
  const retry=createPresentationRetry();retry.failed('draw','old');let reject;
  const old=retry.run(()=>new Promise((_,r)=>{reject=r;}),()=>true);retry.failed('draw','new');
  reject(Error('old GPU'));assert.equal(await old,false);assert.equal(retry.issue.reason,'new');
  let resolve;const beforeLeave=retry.run(()=>new Promise(r=>{resolve=r;}),()=>assert.fail('old draw'));
  retry.clear();resolve();assert.equal(await beforeLeave,false);assert.equal(retry.issue,null);
});
