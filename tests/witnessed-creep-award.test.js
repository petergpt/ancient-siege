import test from 'node:test';
import assert from 'node:assert/strict';
import {createAwardFeedback} from '../client/award-feedback.js';
import {createAwardBatch} from '../client/award-batch.js';
import {createCreepDefeatTracker} from '../client/creep-defeat.js';

const owner={id:'p7',team:1,hp:32,deaths:5,connected:true};
const body=(id,type)=>({id,kind:'creep',type,team:0,hp:12});
const melee=body('c:0:mid:29:0','melee'),caster=body('c:0:mid:29:3','ranged'),siege=body('c:0:mid:16:0','siege');
const state=(tick,creeps,receipts=[],patch={})=>({matchId:'paired',tick,time:tick/64,observerId:'p7',phase:'live',
  players:[{...owner,engagementReceipts:receipts}],creeps,...patch});
const receipt=(unit,id,delta)=>({at:101/64,kind:'creep',unitId:unit.id,unit:unit.type,creditId:id,delta,finisher:'p7'});
function fixture(units,drawn=units) {
  const wallet=createAwardFeedback(),batch=createAwardBatch(),defeat=createCreepDefeatTracker();
  const scope=t=>({receivedAt:t,epoch:1,ownerId:'p7',povId:'p7',creepFinishFor:batch.creepFinishFor});
  const before=state(100,units);
  batch.add(wallet.sample(before,'p7',true));
  defeat.take(before,scope(1000),1000);
  defeat.presented(before,scope(1000),drawn,1001);
  function take(s,at=1040,scoped=scope(at)){
    batch.add(wallet.sample(s,'p7',true));
    return defeat.take(s,scoped,at);
  }
  return {take,wallet,batch,defeat,scope};
}

test('each visible finishing unit in one paid paint carries its own typed personal credit; the original wallet/audio batch remains intact',()=>{
  const f=fixture([melee,caster,siege]);
  const rows=[receipt(melee,1001,5),receipt(caster,1002,12),receipt(siege,1003,25),
    {kind:'lane',creditId:1004,at:101/64,delta:30},{kind:'operator',role:'assist',target:'p1',creditId:1005,at:101/64,delta:60}];
  const s=state(102,[],rows);
  const output=f.take(s);
  assert.deepEqual(output.map(p=>p.ownerAward),rows.slice(0,3).map(r=>(
    {creditId:r.creditId,unitId:r.unitId,unit:r.unit,delta:r.delta})));
  assert.deepEqual(f.take(s),[],'same retained receipt cannot make another body cue');
  let sounds=0,pictures=0;
  const batch=f.batch.present(()=>pictures++,()=>sounds++);
  assert.equal(batch.delta,132);assert.equal(batch.count,5);assert.equal(sounds,1);assert.equal(pictures,1);
  assert.equal(f.batch.creepFinishFor(rows[0],'p7'),null,'a later frame cannot reuse a spent payment');
});

test('a visible shared or unrewarded defeat cannot borrow a positive unrelated credit',()=>{
  for(const change of [{finisher:'p1'},{finisher:undefined},{delta:0,teamAward:30,creditId:undefined},
    {outside:true,delta:0,creditId:undefined}]){
    const f=fixture([caster]);
    const s=state(102,[],[{...receipt(caster,10,30),...change},{kind:'lane',creditId:11,at:101/64,delta:30}]);
    const [pose]=f.take(s);
    assert.equal(pose,caster);assert.equal(pose.ownerAward,undefined);
    assert(f.batch.present().delta>=30);
  }
  const f=fixture([caster]);
  assert.deepEqual(f.take(state(102,[],[{kind:'lane',at:101/64,delta:30,creditId:500}])),[]);
});

test('a real personal payment survives as an ordinary award if there was no matching submitted body or the recipient missed the deadline',()=>{
  for(const [drawn,delay,live] of [[[],1040,[]],[[melee],1040,[]],[[caster],1110,[]],[[caster],1040,[caster]]]){
    const f=fixture([caster],drawn),s=state(102,live,[receipt(caster,100,30)]);
    assert.deepEqual(f.take(s,delay),[]);
    assert.equal(f.batch.present().delta,30);
  }
  for(const changed of [{observerId:'p1'},{paused:true},{players:[{...owner,hp:0}]},{players:[{...owner,flashUntil:3}]}]){
    const f=fixture([caster]);
    assert.deepEqual(f.take(state(102,[],[receipt(caster,100,30)],changed)),[]);
  }
});

test('receipt rejoin, cleared pending grant and same-ID collisions never start paid world feedback',()=>{
  const r=receipt(caster,11,30),s=state(102,[],[r]);
  const fresh=fixture([caster]);
  assert.deepEqual(fresh.take(s,1040,{...fresh.scope(1040),epoch:2}),[]);
  const t=fixture([caster]);t.batch.add(t.wallet.sample(s,'p7',true));
  for(const change of [{unitId:melee.id},{unit:'melee'},{at:r.at+.001},{delta:60},{finisher:'p0'}])
    assert.equal(t.batch.creepFinishFor({...r,...change},owner.id),null);
  t.batch.clear();
  const [pose]=t.defeat.take(s,t.scope(1040),1040);
  assert.equal(pose,caster);assert.equal(pose.ownerAward,undefined);
});
