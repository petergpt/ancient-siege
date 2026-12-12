import assert from 'node:assert/strict';
import test from 'node:test';
import {createAwardFeedback} from '../client/award-feedback.js';

const seat = 'p7';
const lane = (id, time, delta = 15) => ({kind:'lane', creditId:id, at:time, delta, teamAward:30});
function snapshot(tick, receipts = [], changes = {}) {
  const owner = {id:seat, hp:100, deaths:0, engagementReceipts:receipts, ...changes.owner};
  return {matchId:'room-a', phase:'live', tick, time:tick/64, observerId:seat,
    players:[owner, {id:'p6', hp:100, engagementReceipts:[lane(2000,tick/64)]}], ...changes.state};
}
function start(tick = 64) {
  const feed = createAwardFeedback();
  assert.deepEqual(feed.sample(snapshot(tick),seat,true),[]);
  return feed;
}
test('only accepted personal awards drive distinct outcome kinds, roles and actual credit amounts', () => {
  const feed=start(), at=65/64;
  const rows=[
    {...lane(101,at),kind:'operator',role:'kill',target:'p3',delta:120},
    {...lane(105,at),kind:'operator',role:'credit',target:'p4',finisher:'tower',delta:3},
    {...lane(110,at),kind:'operator',role:'assist',target:'p5',delta:20},
    ...['melee','ranged','siege'].map((unit,i)=>({...lane(111+i,at),kind:'creep',unit,unitId:'c'+i,finisher:i?'p6':seat})),
    {...lane(120,at,1),unit:'siege',unitId:'hidden',finisher:seat,x:10,z:20},
  ];
  const awards=feed.sample(snapshot(65,rows),seat,true);
  assert.deepEqual(awards.map(a=>[a.id,a.kind,a.role,a.delta]),[
    [101,'operator','kill',120],[105,'operator','credit',3],[110,'operator','assist',20],
    [111,'creep','finish',15],[112,'creep','share',15],[113,'creep','share',15],[120,'lane','share',1]]);
  assert.deepEqual(awards.at(-1),{id:120,at,kind:'lane',role:'share',delta:1});
  assert.deepEqual(awards[3],{id:111,at,kind:'creep',role:'finish',unit:'melee',unitId:'c0',delta:15});
  assert.equal(awards[1].target,'p4');
  assert.ok(awards.every(a=>!('teamAward' in a)));
});
test('hit, elimination, teammate payment, passive balance change, lost visibility and cap each make zero awards', () => {
  const feed=start(),at=65/64;
  const events=['hit','elimination','credits'].map(type=>({id:999,t:at,type,actor:seat,delta:60,reason:'Lane bounty'}));
  const noPayout=[
    {...lane(10,at,0),kind:'operator',role:'kill',target:'p4'},
    {...lane(11,at,0),kind:'creep',unit:'siege',unitId:'c1',outside:true,finisher:seat},
    {at,kind:'operator',role:'assist',target:'p4',delta:60},
    {at,creditId:12,kind:'creep',unit:'fogged',unitId:'c2',delta:1},
    lane(14,at,-3),lane(15,at,NaN),{...lane(16,at),kind:'passive'}];
  assert.deepEqual(feed.sample(snapshot(65,noPayout,{owner:{credits:6000},state:{events,creeps:[]}}),seat,true),[]);
});
test('a single packet flurry, tied timestamps, later retention, new deltas and same-seat rewind yield one per credit ID', () => {
  const feed=start(), at=66/64;
  const frame=snapshot(66,[lane(8,at),lane(4,at),lane(8,at)]);
  assert.deepEqual(feed.sample(frame,seat,true).map(a=>a.id),[4,8]);
  assert.deepEqual(feed.sample(frame,seat,true),[]);
  assert.deepEqual(feed.sample(snapshot(68),seat,true),[]);
  assert.deepEqual(feed.sample(snapshot(66,[lane(8,at)]),seat,true),[]);
  assert.deepEqual(feed.sample(snapshot(69,[lane(8,at),lane(12,69/64)]),seat,true).map(a=>a.id),[12]);
  feed.reset();
  assert.deepEqual(feed.sample(snapshot(65),seat,true),[]);
  assert.deepEqual(feed.sample(snapshot(70,[lane(12,69/64)]),seat,true),[]);
  assert.deepEqual(feed.sample(snapshot(71,[lane(12,71/64),lane(14,71/64)]),seat,true).map(a=>a.id),[14]);
});
test('starting a match, rejoining, changing life, watching allies, opening a menu or entering a pause is silent', () => {
  for(const change of [{eligible:false},{state:{paused:true}},{state:{waitingFor:1}},{state:{observerId:'p6'}},{owner:{hp:0}},
                       {owner:{connected:false}},{state:{phase:'ended',result:{winner:1}}}]){
    const feed=start(),snap=(t,c={})=>snapshot(t,[lane(t,t/64)],c);
    assert.deepEqual(feed.sample(snap(65,change),seat,change.eligible!==false),[]);
    assert.deepEqual(feed.sample(snap(66),seat,true),[]);
    assert.deepEqual(feed.sample(snap(67),seat,true).map(a=>a.id),[67]);
  }
  const feed=createAwardFeedback();
  assert.deepEqual(feed.sample(snapshot(65,[lane(65,65/64)]),seat,true),[]);
  assert.deepEqual(feed.sample(snapshot(66,[lane(66,66/64)],{owner:{deaths:1}}),seat,true),[]);
  assert.deepEqual(feed.sample(snapshot(67,[lane(67,67/64)],{owner:{deaths:1}}),seat,true).map(a=>a.id),[67]);
  assert.deepEqual(feed.sample(snapshot(64,[lane(1,1)],{state:{matchId:'room-b'}}),seat,true),[]);
  assert.deepEqual(feed.sample(snapshot(65,[lane(2,65/64)],{state:{matchId:'room-b'}}),seat,true).map(a=>a.id),[2]);
});
test('invalid and expired timestamps stay silent; the authority four-second inclusive boundary is honored', () => {
  const feed=start(1);
  const state=snapshot(400,[lane(1,0),lane(2,6.26),lane(3,NaN),lane(4,2.249),lane(5,2.25)]);
  assert.deepEqual(feed.sample(state,seat,true).map(a=>a.id),[5]);
  assert.deepEqual(feed.sample(null,seat,true),[]);
  assert.deepEqual(feed.sample(state,seat,true),[]);
});
