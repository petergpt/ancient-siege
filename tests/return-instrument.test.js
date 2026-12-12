import assert from 'node:assert/strict';
import test from 'node:test';
import {observeCalls,observeFirstBotStep} from '../scripts/return-instrument.mjs';

test('captures existing brain records while preserving WeakMap insertion and later mutation',()=>{
  const g={players:Array.from({length:10},(_,i)=>({id:'p'+i}))};
  const original=WeakMap.prototype.set,brains=new WeakMap();
  const captured=observeFirstBotStep(g,s=>{
    for(const [i,p] of s.players.entries())assert.equal(brains.set(p,{seat:i,decisionAt:1,targetSince:0}),brains);
  });
  assert.equal(WeakMap.prototype.set,original);brains.get(g.players[0]).activity='guard';
  assert.equal(captured.get('p0').activity,'guard');
});
test('cues, home task, sustained movement, first use-radius crossing and actual defuse are distinct',()=>{
  const p={id:'p0',team:0,x:0,z:4,hp:100,speed:4,vx:0,vz:-4,yaw:0,input:{mx:0,mz:1}},
    b={id:'socket0',x:0,z:0,team:0},m={activity:'escort'};
  const g={time:20,tick:1280,players:[p],sockets:[b],structures:[],events:[],
    emit(type,data){const e={...data,type,id:this.events.length,t:this.time};this.events.push(e);return e;}};
  const core={snapshotFrame(){return {};},snapshot(g,id){return {events:g.events.filter(e=>e.type==='planted'),observerId:id};}};
  const {episodes,sample}=observeCalls(g,{canStand:()=>true},new Map([['p0',m]]),core);
  g.emit('plant_start',{socket:b.id,team:1,player:'p5'});
  g.time=24;g.tick+=256;g.emit('planted',{socket:b.id,team:1,player:'p5',fuseEnd:59});
  for(let i=1;i<=64;i++){g.time=24+i/64;g.tick++;m.activity='defuse';p.z-=.0625;sample();}
  g.time=30;g.tick+=320;g.emit('defused',{socket:b.id,team:0,player:'p0'});
  const r=episodes[0],{beforeArm,armed}=r.players.p0;
  assert.equal(beforeArm.cueProjected,false);assert.equal(armed.cueProjected,true);
  assert.equal(armed.firstHomeTask,24+1/64);assert.equal(armed.firstHomewardMotion,24);
  assert.equal(armed.firstWithinReach,24+40/64);assert.equal(armed.walked,4);assert.equal(r.outcome,'defused');
});
