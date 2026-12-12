import test from 'node:test';
import assert from 'node:assert/strict';
import {createCreepDefeatTracker} from '../client/creep-defeat.js';

const matchId = 'fd6f0031e436975c129b8e16';
const melee = {id:'c:1:mid:1:1', kind:'creep', type:'melee', team:1, hp:6};
const ranged = {id:'c:1:mid:1:3', kind:'creep', type:'ranged', team:1, hp:15};
const p0 = {id:'p0', team:0, hp:100, deaths:0, connected:true};
const pose = {id:melee.id, feet:[5.14, 1.55, -3.89]};
const time = tick => (tick - 1600) / 64;
const scope = (receivedAt, extra={}) => ({ownerId:'p0', povId:'p0', epoch:1, receivedAt, ...extra});
function state(tick, creeps=[], receipts=[], patch={}) {
  return {matchId, phase:'live', time:time(tick), tick, observerId:p0.id,
    players:[{...p0, engagementReceipts:receipts}], creeps, ...patch};
}
function receipt(unit=melee, tick=3076, patch={}) {
  return {kind:'creep', unit:unit.type, unitId:unit.id, at:time(tick), ...patch};
}
function initial(units=[melee], poses=[pose]) {
  const tracker = createCreepDefeatTracker();
  tracker.presented(state(3075,units), scope(1000), poses, 1006);
  return tracker;
}

const archived = [
  {id:3382, unit:melee, drawn:3075, terminal:3076, delivered:3079},
  {id:3577, unit:ranged, drawn:3082, terminal:3083, delivered:3085},
  {id:5348, unit:{...melee,id:'c:1:mid:1:0'}, drawn:3165, terminal:3167, delivered:3168},
  {id:5542, unit:{...melee,id:'c:1:mid:1:2'}, drawn:3171, terminal:3174, delivered:3175}
];
for (const {id, unit, drawn, terminal, delivered} of archived) {
  test('owner p0 can use the previous body pose once for archived typed receipt #' + id, () => {
    const tracker = createCreepDefeatTracker();
    const anchor = {id:unit.id, feet:[1,2,3]};
    const before = state(drawn,[unit]);
    const after = state(delivered,[],[receipt(unit,terminal,{creditId:id,delta:30,teamAward:30})]);
    const arrived = 1000 + (delivered-drawn)*1000/64;
    tracker.take(before,scope(1000),1000);
    tracker.presented(before,scope(1000),[anchor],1001);
    const result = tracker.take(after,scope(arrived),arrived+1);
    assert.equal(result.length,1);
    assert.equal(result[0],anchor);
    assert.deepEqual(tracker.take(after,scope(arrived),arrived+2),[]);
    assert.deepEqual(tracker.take(after,scope(arrived+3),arrived+3),[]);
  });
}

test('two near-simultaneous units use their own last poses and do not require a credit or a killer field', () => {
  const otherPose = {id:ranged.id,feet:[4,5,6]};
  const tracker = initial([melee,ranged],[pose,otherPose]);
  const receipts = [receipt(ranged,3077,{delta:0,outside:true,finisher:'p0'}),receipt(melee,3076,{delta:0,teamAward:0})];
  assert.deepEqual(tracker.take(state(3079,[],receipts),scope(1050),1060),[otherPose,pose]);
});

test('a newer empty, covered or unresolved submitted frame invalidates an earlier visible body', () => {
  for (const [rows,eligible] of [[[melee],[]],[[],[]],[[melee],null]]) {
    const tracker = initial();
    tracker.presented(state(3075,rows),scope(1000),eligible,1010);
    assert.deepEqual(tracker.take(state(3079,[],[receipt()]),scope(1050),1060),[]);
  }
});

test('nonlethal hits, other-seat credits and generic lane grants do not authorize either Medic target', () => {
  for (const id of ['c:0:top:1:0','c:0:top:1:1']) {
    const tracker = createCreepDefeatTracker();
    const unit = {...melee,id,team:0};
    const self = {...p0,id:'p8',team:1};
    const pov = scope(10,{ownerId:'p8',povId:'p8'});
    const s = state(4200,[unit],[],{observerId:'p8',players:[self,{id:'p6',engagementReceipts:[receipt(unit,4201)]}]});
    tracker.presented(s,pov,[{id}],11);
    const after = {...s,time:time(4202),tick:4202,creeps:[],
      players:[{...self,engagementReceipts:[{at:time(4201),kind:'lane',delta:15}]},s.players[1]],
      events:[{type:'hit',actor:'p8',target:id},{type:'credits',actor:'p6',delta:15}]};
    assert.deepEqual(tracker.take(after,{...pov,receivedAt:30},32),[]);
  }
});

test('no mapped visible opposing body, live body, unsupported type or mismatched receipt yields no pose', () => {
  for (const [rows,drawn,payout,live] of [
    [[melee],[pose],receipt(ranged),[]],
    [[melee],[pose],receipt(melee,3076,{unit:'ranged'}),[]],
    [[melee],[pose],{kind:'creep',at:time(3076)},[]],
    [[melee],[pose],receipt(melee,3076,{unitId:'unmapped',unit:undefined}),[]],
    [[{...melee,kind:'player'}],[pose],receipt(),[]],
    [[{...melee,team:0}],[pose],receipt(),[]],
    [[{...melee,type:'neutral'}],[pose],receipt(melee,3076,{unit:'neutral'}),[]],
    [[{...melee,hp:0}],[pose],receipt(),[]],
    [[melee],[pose],receipt(),[melee]],
    [[melee],[{id:'wrong'}],receipt(),[]]
  ]) {
    const tracker = initial(rows,drawn);
    assert.deepEqual(tracker.take(state(3079,live,[payout]),scope(1060),1061),[]);
  }
});

test('a siege receipt requires the same freshly drawn opposing engine and can be consumed only once', () => {
  const siege = {...melee, id:'c:1:mid:4:0', type:'siege'};
  const visible = {id:siege.id, unit:siege.type};
  const paid = receipt(siege, 8867, {creditId:89184});
  const after = state(8869, [], [paid]);

  // Room 117463 documented a 127 ms gap from packet 8862 to the paid packet.
  // The second case is a controlled timely presentation of the same engine.
  for (const [tick, arrival, expected] of [[8862, 1127, []], [8866, 1047, [visible]]]) {
    const tracker = createCreepDefeatTracker();
    tracker.presented(state(tick,[siege]),scope(1000),[visible],1001);
    assert.deepEqual(tracker.take(after,scope(arrival),arrival+1),expected);
    assert.deepEqual(tracker.take(after,scope(arrival),arrival+2),[]);
  }
});

test('four ticks and 100ms inclusive apply across source arrival, successful submission, delivery and evaluation', () => {
  for (const [drawTick,submit,receiptTick,deliveredTick,delivered,now,want] of [
    [3075,1090,3076,3079,1100,1100,1], [3075,1090,3076,3079,1100,1100.01,0],
    [3075,1098,3076,3079,1110,1111,0], [3075,1100.1,3076,3079,1101,1101,0],
    [3075,1001,3076,3080,1060,1061,0], [3075,1001,3075,3079,1060,1061,0],
    [3075,1001,3080,3079,1060,1061,0], [3075,1001,3076,3079,1060,1059,0],
    [3075,1055,3076,3079,1054,1060,0], [3075,999,3076,3079,1054,1060,0]
  ]) {
    const tracker = createCreepDefeatTracker();
    tracker.presented(state(drawTick,[melee]),scope(1000),[pose],submit);
    assert.equal(tracker.take(state(deliveredTick,[],[receipt(melee,receiptTick)]),scope(delivered),now).length,want);
  }
});

test('an owner already retaining the four-second receipt cannot resurrect it on first draw, correction or rejoin', () => {
  const r = receipt();
  const active = state(3268,[],[r]); // 192 ticks after the original receipt.
  const tracker = initial();
  assert.deepEqual(tracker.take(active,scope(4000),4000),[]);
  tracker.reset();
  tracker.presented(active,scope(4001,{epoch:2}),[pose],4005);
  assert.deepEqual(tracker.take(state(3269,[],[r]),scope(4015,{epoch:2}),4016),[]);
  const correction = state(3075,[melee]);
  tracker.presented(correction,scope(4020,{epoch:2}),[pose],4025);
  assert.deepEqual(tracker.take(state(3079,[],[r]),scope(4035,{epoch:2}),4040),[]);
});

test('a receipt rejected before a witness, including on a skipped frame, is spent on its first observed delivery', () => {
  for (const record of ['take','presented']) {
    const tracker = initial([],[]);
    const presented = state(3076,[melee],[receipt(melee,3077)]);
    if (record === 'take') tracker.take(presented,scope(1020),1020);
    tracker.presented(presented,scope(1020),[pose],1021);
    assert.deepEqual(tracker.take(state(3079,[],[receipt(melee,3077)]),scope(1050),1050),[]);
  }
});

test('sight and identity never transfer across epoch, match, seat, observed camera, life, blindness or terminal state', () => {
  const r = receipt();
  for (const [scopePatch,statePatch] of [
    [{epoch:2},{}], [{epoch:null},{}], [{receivedAt:NaN},{}], [{povId:'p1'},{}],
    [{ownerId:'p1',povId:'p1'},{}], [{},{observerId:'p1'}], [{},{matchId:'fresh'}], [{},{matchId:null}],
    [{},{players:[{...p0,hp:0,engagementReceipts:[r]}]}], [{},{players:[{...p0,deaths:1,engagementReceipts:[r]}]}],
    [{},{players:[{...p0,flashUntil:100,engagementReceipts:[r]}]}],
    [{},{players:[{...p0,connected:false,engagementReceipts:[r]}]}],
    [{},{players:[{...p0,deaths:undefined,engagementReceipts:[r]}]}],
    [{},{creeps:null}], [{},{phase:'ended'}], [{},{paused:true}], [{},{result:{winner:0}}]
  ]) {
    assert.deepEqual(initial().take(state(3079,[],[r],statePatch),scope(1060,scopePatch),1061),[]);
  }
  assert.deepEqual(initial().take(state(3079,[],[r]),null,1061),[]);
});

test('a disconnected or followed frame clears prior proof; delayed GPU data from the previous epoch cannot install a pose', () => {
  const tracker = initial();
  tracker.take(state(3076,[]),null,1016);
  const newScope = scope(1030,{epoch:2});
  tracker.take(state(3077,[melee]),newScope,1030);
  tracker.presented(state(3077,[melee]),scope(1030,{epoch:1}),[pose],1032);
  assert.deepEqual(tracker.take(state(3079,[],[receipt(melee,3078)]),{...newScope,receivedAt:1050},1050),[]);
});

test('a backwards sample clears witnesses and consumes its receipts before any later presentation', () => {
  const tracker = initial();
  tracker.take(state(3076,[melee]),scope(1020),1020);
  tracker.presented(state(3076,[melee]),scope(1020),[pose],1021);
  assert.deepEqual(tracker.take(state(3075,[],[receipt(melee,3077)]),scope(1030),1030),[]);
  tracker.presented(state(3076,[melee]),scope(1031),[pose],1032);
  assert.deepEqual(tracker.take(state(3079,[],[receipt(melee,3077)]),scope(1055),1060),[]);
});
