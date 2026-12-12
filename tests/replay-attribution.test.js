import assert from 'node:assert/strict';
import test from 'node:test';
import {parseLedger} from '../client/debrief.js';

const match='abc', roster=[
  {id:'p0',team:0,callsign:'Finch',name:'Late-Guest'},
  {id:'p5',team:1,callsign:'Rook',name:'Dire_End'}
];
const header={type:'header',tick:0,data:{matchId:match}};
const event=(tick,id,type,data)=>({type:'event',tick,data:{type,t:tick/64,tick,id,...data}});
const seat=(tick,playerId,name,connected=true)=>({type:'seat',tick,data:{playerId,name,connected,ack:0}});
const plant=(tick,id)=>event(tick,id,'planted',{socket:'socket1',team:0,player:'p0'});
const hit=(tick,id)=>event(tick,id,'hit',{actor:'p0',target:'roshan',amount:40});
function read(rows,people=roster,expected=match) {
  return parseLedger(new Response(rows.map(r=>JSON.stringify(r)).join('\n')),people,expected);
}

test('names each operator at their original event, including a seat change on the same tick',async()=>{
  const rows=[header,seat(0,'p5','Dire_End'),plant(11,1),
    event(12,2,'defused',{player:'p5',socket:'socket1'}),plant(20,3),
    seat(20,'p0','Late-Guest'),event(20,4,'elimination',{actor:'p5',target:'p0'}),plant(21,5),
    seat(23,'p0','Late-Guest',false),seat(32,'p0','Late-Guest'),plant(33,6),
    // Flushed later, but stamped before the switch.
    {...plant(19,7),tick:34}];
  const {events,describe}=await read(rows);
  assert.deepEqual(events,rows.filter(r=>r.type==='event').map(r=>r.data));
  assert.deepEqual(events.map(describe),[
    'planted   ·   Finch (bot) / socket1','defused   ·   Dire_End / socket1',
    'planted   ·   Finch (bot) / socket1','elimination   ·   Dire_End / Late-Guest',
    'planted   ·   Late-Guest / socket1','planted   ·   Late-Guest / socket1',
    'planted   ·   Finch (bot) / socket1']);
});

test('role exchanges follow the actual callsign flag, preserving custom handles and the initial bots',async()=>{
  const rows=[header,plant(1,1),seat(2,'p0','Finch'),seat(2,'p1','Rock-Roll'),plant(3,2),
    {type:'role-swap',tick:4,data:{from:'p0',to:'p1',fromUsesCallsign:true,toUsesCallsign:false}},
    event(4,3,'elimination',{actor:'p0',target:'p1'})];
  const people=[{id:'p0',callsign:'Lock',name:'Lock'},{id:'p1',callsign:'Finch',name:'Rock-Roll'}];
  const {events,describe}=await read(rows,people);
  assert.deepEqual(events.map(describe),['planted   ·   Finch (bot) / socket1',
    'planted   ·   Finch / socket1','elimination   ·   Lock / Rock-Roll']);
});

test('private seat history identifies the bot between an explicit departure and a new owner',async()=>{
  const departed=seat(20,'p0','Former',false);
  departed.data.vacated=true;
  const rows=[header,seat(0,'p0','Former'),plant(20,1),departed,plant(20,2),
    seat(20,'p0','Replacement'),plant(20,3)];
  const {events,describe}=await read(rows);
  assert.deepEqual(events.map(describe),[
    'planted   ·   Former / socket1','planted   ·   Finch (bot) / socket1','planted   ·   Replacement / socket1']);
});

test('strategy follows the source elimination and the distinct people who landed the confirmed raid hits',async()=>{
  const rows=[header,event(10,1,'elimination',{actor:'p0',target:'p5'}),hit(11,2),
    seat(20,'p0','Late-Guest'),seat(20,'p5','Dire_End'),hit(30,3)];
  const {describe}=await read(rows);
  assert.match(describe({type:'strategy_pick',actor:'p0',target:'p5',team:0,lane:'mid',building:'tower',tier:1,
    t:2,pickAt:10/64,gap:1,windowSeconds:1}),/^Finch \(bot\) eliminated Rook \(bot\)/);
  assert.match(describe({type:'strategy_raid',boss:'roshan',participants:['p0'],damage:80,raidStart:11/64,
    raidEnd:30/64}),/^Finch \(bot\) and Late-Guest dealt 80/);
});

test('unknown seat, wrong match, and missing integer event time have a site-only label',async()=>{
  const rows=[header,plant(10,1),event(12,2,'planted',{player:'p8',socket:'socket0'}),
    seat(14,'p0','Late-Guest'),event(18.5,4,'planted',{player:'p0',socket:'socket1'})];
  const normal=await read(rows);
  assert.equal(normal.describe(normal.events[1]),'planted   ·   socket0');
  assert.equal(normal.describe(normal.events[2]),'planted   ·   socket1');
  const crossed=await read(rows,roster,'another');
  assert.deepEqual(crossed.events.map(crossed.describe),['planted   ·   socket1','planted   ·   socket0','planted   ·   socket1']);
});
