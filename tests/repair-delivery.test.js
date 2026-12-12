import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WebSocket} from 'ws';
import {createSiegeServer,BUILD} from '../server/index.js';
import {PROTOCOL,applyStateDelta} from '../game/wire.js';

async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'siege-delivery-'));
  const host=createSiegeServer({directory});
  t.after(async()=>{await host.close();await rm(directory,{recursive:true,force:true});});
  const {port}=await host.listen(0,'127.0.0.1');
  return async options=>{
    const ws=new WebSocket('ws://127.0.0.1:'+port+'/ws');
    const log=[],send=m=>ws.send(JSON.stringify(m));
    ws.on('message',buf=>log.push(JSON.parse(buf)));
    await once(ws,'open');
    const get=async predicate=>{
      const abort=AbortSignal.timeout(8000);
      while(!log.some(predicate))await once(ws,'message',{signal:abort});
      return log.find(predicate);
    };
    send({type:'join',protocol:PROTOCOL,build:BUILD,delta:true,...options});
    const seat=await get(m=>m.type==='welcome');
    await get(m=>m.type==='state');
    return {send,get,seat,log,ws};
  };
}

test('a second repair burst delivers the latest full picture without retry, even at the receipt limit',async t=>{
  const join=await fixture(t),{send,get,log}=await join({mode:'private'});
  // Withhold receipts throughout. Ordinary publication stops after five pictures.
  await get(m=>m.delta?.seq===5);
  send({type:'resync',repair:40});
  const first=await get(m=>m.repair===40);
  assert.equal(first.type,'state');
  assert.equal(first.state.wireSeq,6);
  for(let repair=41;repair<=60;repair++)send({type:'resync',repair});
  const latest=await get(m=>m.repair===60);
  assert.equal(latest.type,'state');
  assert.ok(latest.state.wireSeq>first.state.wireSeq);
  assert.ok(log.filter(m=>m.repair>=41).length<20,'the burst must coalesce');
  assert.ok(latest.state.players.every(p=>p.team===0||p.x===undefined));
  const delta=await get(m=>m.delta?.base===latest.state.wireSeq);
  assert.equal(applyStateDelta(latest.state,delta.delta).wireSeq,latest.state.wireSeq+1);
});

test('a completed round can answer a deferred untagged repair',async t=>{
  const join=await fixture(t),{send,get}=await join({mode:'training'});
  send({type:'skipLesson'});
  send({type:'resync',repair:9});
  const first=await get(m=>m.repair===9);
  assert.equal(first.state.phase,'ended');
  send({type:'resync'});
  const next=await get(m=>m.type==='state'&&m.state.wireSeq>first.state.wireSeq);
  assert.equal(next.repair,undefined);
  assert.equal(next.state.phase,'ended');
});

test('pending requests belong to one round and connection only',async t=>{
  const join=await fixture(t),a=await join({mode:'private'});
  a.send({type:'resync',repair:1});
  await a.get(m=>m.repair===1);
  a.send({type:'resync',repair:2});
  a.send({type:'reset'});
  const next=await a.get(m=>m.type==='state'&&m.state.matchId!==a.seat.matchId);
  assert.equal(next.repair,undefined);
  a.send({type:'resync',repair:3});
  await a.get(m=>m.repair===3);
  a.send({type:'resync',repair:4});
  const b=await join({room:a.seat.room,token:a.seat.token});
  const first=await b.get(m=>m.type==='state');
  assert.equal(first.state.wireSeq,1);
  assert.equal(first.repair,undefined);
});
