import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LANES} from '../game/map.js';
import {analyzeStrategy,strategyText} from '../game/strategy.js';
const seats=[{id:'p0',team:0},{id:'p1',team:0},{id:'p7',team:1}];

test('replay attributes only same-lane territory sequences inside an observed legal shield window',()=>{
  const target='tower-1-mid-1';
  const rows=[
    {type:'shield',entity:target,open:true,t:40},
    {type:'elimination',...LANES.mid[Math.floor(LANES.mid.length/2)],actor:'p0',target:'p7',t:42},
    {type:'structure_destroyed',entity:target,building:'tower',lane:'mid',tier:1,t:46,team:0},
    {type:'structure_destroyed',entity:'tower-1-mid-2',lane:'mid',t:49,team:0}
  ];
  const [summary]=analyzeStrategy(rows,seats);
  assert.equal(summary.type,'strategy_pick');assert.equal(summary.gap,4);assert.equal(summary.windowSeconds,6);
  assert.match(strategyText(summary,{p0:'Finch',p7:'Mule'}),/Finch eliminated Mule/);
  assert.equal(analyzeStrategy(rows.slice(1),seats).length,0);
  rows[1]={...rows[1],...LANES.top[Math.floor(LANES.top.length/2)]};
  assert.equal(analyzeStrategy(rows,seats).length,0);
});
test('boss and lane trade contains simultaneous opposing structure progress; interrupted attempts stay separate',()=>{
  const hit=(t,actor,amount)=>({type:'hit',t,actor,target:'roshan',amount});
  const gain=t=>({type:'structure_destroyed',team:1,entity:'barracks-0-top-melee',building:'barracks',lane:'top',tier:0,t});
  const rows=[hit(100,'p0',100),hit(103,'p1',200),gain(104),hit(105,'p0',100),gain(112),hit(120,'p1',10)];
  const summaries=analyzeStrategy(rows,seats),trade=summaries.find(e=>e.type==='strategy_trade');
  assert.equal(summaries.length,2);assert.deepEqual(trade.participants,['p0','p1']);
  assert.equal(trade.damage,400);assert.equal(trade.t,104);
});
