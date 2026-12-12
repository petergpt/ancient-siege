import test from 'node:test';
import assert from 'node:assert/strict';
import {createClockSignals,matchClockRule} from '../client/clock-warning.js';
test('live clock warnings play once, first snapshots and late joins establish a silent baseline',()=>{
  const heard=[],sample=createClockSignals(stage=>heard.push(stage.start));
  const state=time=>({time,phase:'live',mode:'private',events:[1920,2280,2340].filter(s=>s<=time).map(seconds=>({type:'clock_warning',seconds}))});
  for(const time of [1919,1920,1920.5,2279,2280,2339,2340])sample(state(time),time===1919);
  assert.deepEqual(heard,[1920,2280,2340]);
  sample(state(2340.5),true);sample(state(2340.75),false);assert.deepEqual(heard,[1920,2280,2340]);
  const late=createClockSignals(()=>assert.fail('A late join replayed a warning'));late(state(2355),true);late(state(2356),false);
  assert.equal(matchClockRule(state(2361)).title,'Final minute');assert.equal(matchClockRule(state(2361+1/64)).title,'Plant window closed');
  assert.equal(matchClockRule({...state(2340),phase:'ended'}),null);
});
