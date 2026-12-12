import assert from 'node:assert/strict';
import test from 'node:test';
import {labelTask,observeDefenderDecisions} from '../scripts/defender-decisions.mjs';

test('tags own and opposing task destinations and preserves unclassified guard goals',()=>{
  const g={sockets:[{team:0,x:0,z:0,type:'socket'},{team:1,x:100,z:0,type:'socket'}]};
  const p={hp:100,team:1};const task=(activity,x,extra={})=>labelTask(p,{activity,goal:{x,z:0},...extra},g);
  assert.equal(task('guard',93),'guard own socket');assert.equal(task('guard',7),'guard enemy socket');
  assert.equal(task('guard',50),'unclassified guard');
  assert.equal(task('defend',0,{watch:{team:1,tier:4}}),'defend own inner');
  assert.equal(task('defend',0,{watch:{team:0,tier:4}}),'unclassified defend');
  assert.equal(task('plant',0,{goal:g.sockets[0]}),'plant enemy socket');
  p.hp=0;assert.equal(task('plant',0),'dead');
});
test('an existing assignment and the first actual subsequent decision stay separate',()=>{
  const sockets=[0,1].map(t=>({id:'s'+t,team:t,type:'socket',x:100*t,z:0,armedAt:null}));
  const player={id:'p0',hp:100,x:9,z:0,team:0,input:{}},brain={activity:'escort',decisionAt:1.09};
  const g={time:1,tick:64,players:[player],sockets,structures:[],emit(type,data){return {type,...data,id:this.tick,tick:this.tick};}};
  const core={snapshotFrame:()=>null,snapshot:g=>({events:[{id:g.tick}]})};
  const observer=observeDefenderDecisions(g,core,new Map([['p0',brain]]));
  const destroy=(lane,team,tier=0)=>g.emit('structure_destroyed',{entity:'target',building:tier?'tower':'barracks',lane,defender:team,tier});
  destroy('mid',0);destroy('top',0);destroy('mid',1);destroy('mid',0);observer.sample();
  g.time=1.1;g.tick++;brain.activity='defend';brain.watch={id:'inner',tier:4,team:0};brain.decisionAt=1.26;observer.sample();
  destroy('mid',0,4);g.time=1.2;g.tick++;destroy('mid',0,4);observer.sample();
  const {warnings}=observer.finish();assert.deepEqual(warnings.map(w=>w.stage),['first lane breached','first own inner lost','both own inners lost']);
  assert.equal(warnings[0].players.p0.current.task,'escort');
  assert.equal(warnings[0].players.p0.firstChoice.task,'defend own inner');assert.equal(warnings[0].players.p0.firstChoice.at,1.1);
  assert.equal(warnings[0].players.p0.projected,true);
});
