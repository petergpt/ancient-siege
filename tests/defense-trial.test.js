import assert from 'node:assert/strict';
import test from 'node:test';
import {defensePair,summarize} from '../scripts/quality/defense-trial.mjs';

test('defense trial waits for the visible warning and compares calls on one clock',()=>{
  const {opportunity,early,wait}=defensePair(70142,0);
  assert(opportunity&&opportunity.reportedDistance<=24);
  assert.equal(early.requestedAt,opportunity.at);
  assert.equal(early.receipt.label,'Defend '+opportunity.lane);
  assert.equal(early.receipt.anchor,opportunity.tower);
  assert.equal(wait.requestedAt,wait.exposedAt);
  if(wait.exposedAt!==null){
    assert(wait.requestedAt>early.requestedAt);
    assert.equal(wait.receipt.label.toLowerCase(),opportunity.lane+' lane');
    assert.equal(wait.receipt.anchor,opportunity.tower);
  }else assert.equal(wait.receipt,null);
  for(const arm of [early,wait]){
    assert.equal(arm.end,opportunity.at+30);
    if(arm.receipt)assert.equal(arm.receipt.at,arm.requestedAt+1/64);
    if(arm.arrival){
      assert(arm.responders.includes(arm.arrival.id));
      assert(!arm.nearbyAtCall.includes(arm.arrival.id));
      assert(arm.arrival.at>=arm.responseAt);
    }
  }
});

test('missing warnings, short windows and unexposed controls stay visible in paired denominators',()=>{
  const opportunity={at:16,nearby:['p2']};
  const wait={end:46,towerLoss:0,otherLaneLoss:17};
  const early={...wait,requestedAt:16,receipt:{at:16.015625},responseAt:16.25,
    assignedNearbyAt:16.25,otherLaneLoss:11};
  const totals=summarize([{opportunity:null},{opportunity,early,wait},
    {opportunity,early,wait:{...wait,end:42,towerLoss:500}}]);
  assert.deepEqual([totals.planned,totals.opportunities,totals.complete],[3,2,1]);
  assert.equal(totals.wait.requests,0);
  assert.equal(totals.early.assignedNearby,1);
  assert.equal(totals.early.arrivals,0);
  assert.equal(totals.equalTargetLoss,1);
  assert.deepEqual(totals.earlyMinusWait,{towerLoss:0,otherLaneLoss:-6});
});
