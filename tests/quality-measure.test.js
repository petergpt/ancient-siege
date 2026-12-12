import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {aggregate,protocol,review,saveCycle} from '../scripts/quality/measure.mjs';
import {playPatterns} from '../scripts/quality/play-patterns.mjs';

function sample(cycle='control'){
  return {...protocol,cycle,build:'0123456789abcdef',web:'0123456789abcdefabcd',
    matches:protocol.seeds.map((seed,i)=>({
      seed,seconds:100,result:{time:100},lanes:{seats:10,multiple:7},
      waves:{contacted:8,contested:2,participants:10,company:6,alone:4,paired:3,pvp:4},
      towers:{windows:4,answered:1,unansweredFull:2,fellBeforeResponse:1,censoredAtEnd:0},
      returns:{deaths:5,completed:3,diedAgain:1,censoredAtEnd:1,medianSeconds:20+i,p90Seconds:35+i},
    }))};
}

test('review keeps counts, uses pooled fractions and labels per-match timing summaries',()=>{
  const before=sample(),trial=sample('trial');
  trial.matches[0].towers.windows+=3;
  trial.matches[0].towers.answered+=3;
  const r=review(trial,before);
  assert.equal(r.aggregates['towers.answeredPct'],40);
  assert.equal(r.deltas['towers.answeredPct'],15);
  assert.equal(r.deltas['towers.answered'],3);
  assert.equal(r.aggregates['returns.censoredAtEnd'],3);
  assert.equal(r.aggregates['meanOfMatch.medianSeconds'],21);
  assert.equal(r.previous.web,before.web);
  assert.equal(review(before).deltas,null);
  for(const m of trial.matches)Object.assign(m.returns,{completed:0,diedAgain:4,medianSeconds:null,p90Seconds:null});
  assert.equal(review(trial,before).deltas['meanOfMatch.p90Seconds'],null);
});

test('reject mixed methods, incomplete matches, changed schemas or different seed sets',()=>{
  for(const override of [{version:0},{method:'different'},{variant:'loadout'},{seeds:[70142]},
    {matches:sample().matches.reverse()},{matches:sample().matches.slice(1)}]){
    assert.throws(()=>review(sample('trial'),{...sample(),...override}),/matching/);
  }
  const interrupted=sample();
  interrupted.matches[1].result=null;
  assert.throws(()=>aggregate(interrupted),/completed/);
});

test('selected source supplies both the simulation constructor and clock',()=>{
  const selected={
    createGame(options){
      assert.equal(options.seed,77);
      assert.equal(options.variant,'ancient-assault');
      return {time:0,players:[]};
    },
    stepGame(g){g.time=3;g.result={time:g.time,reason:'selected'};},
  };
  assert.equal(playPatterns(77,2400,selected).result.reason,'selected');
});

test('exclusive publication retains the first report and rejects path traversal',async t=>{
  const base=await mkdtemp(join(tmpdir(),'quality-measure-'));
  t.after(()=>rm(base,{recursive:true,force:true}));
  const first=sample();
  await saveCycle(base,first,review(first));
  await assert.rejects(saveCycle(base,{...first,web:'changed'},{}),{code:'EEXIST'});
  await assert.rejects(saveCycle(base,sample('../other'),{}),/Invalid/);
  const read=async name=>JSON.parse(await readFile(join(base,'control',name+'.json'),'utf8'));
  assert.deepEqual(await read('patterns'),first);
  assert.deepEqual(await read('review'),review(first));
});
