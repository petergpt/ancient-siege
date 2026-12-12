import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {handleSupport,handleArchivedSupport,staffAction,reviewLedger,retain,importLegacy,rememberSupportMember} from '../server/support.js';
import {HostOperations} from '../server/operations.js';

const MATCH='194010cafed00d017abcffee',reporterHash='a'.repeat(64),targetHash='b'.repeat(64);
async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'siege-support-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const report=(reporter=reporterHash,target=targetHash)=>handleSupport({directory,matchId:MATCH,playerId:'p0',tick:113,credentialHash:reporter,targetCredentialHash:target,
    players:[{id:'p0'},{id:'p7'}],message:{type:'report',value:{target:'p7',reason:'Repeated teammate harassment'}}});
  const participant=(credentialHash,message)=>handleArchivedSupport({directory,matchId:MATCH,credentialHash,message});
  return {directory,report,participant};
}
async function fileLedger(directory,rows,age=0){
  await writeFile(join(directory,MATCH+'.ndjson'),rows.map(x=>JSON.stringify(x)).join('\n')+'\n');
  await writeFile(join(directory,MATCH+'.access.json'),JSON.stringify({finishedAt:Date.now()-age*86400000}));
}
const header={seq:1,tick:0,type:'header',data:{matchId:MATCH,build:'fixture-v1'}};
const event={seq:2,tick:113,type:'event',data:{type:'elimination',id:1}};
const result={seq:3,tick:114,type:'result',data:{reason:'clock',winner:null}};
test('durable participant report, private status and appeal, staff outcome, and access audit',async t=>{
  const {directory,report,participant}=await fixture(t);
  const {caseId}=report();
  assert.equal(report().caseId,caseId);
  assert.equal(staffAction(directory,'list').length,1);
  assert.equal(participant('f'.repeat(64),{type:'supportStatus'}).cases.length,0);
  assert.ok(!participant(targetHash,{type:'supportStatus'}).cases[0].reporter);
  await fileLedger(directory,[header,event,result]);
  assert.deepEqual((await reviewLedger(directory,{caseId})).nearby,[event.data]);
  staffAction(directory,'decide',{caseId,outcome:'upheld',reason:'Review confirms the report.'});
  assert.throws(()=>participant(reporterHash,{type:'appeal',caseId,reason:'Wrong actor'}),/no appeal/);
  const appeal={type:'appeal',caseId,reason:'Review the rest of the interaction.'};
  assert.equal(participant(targetHash,appeal).type,'appeal_ack');
  assert.equal(participant(targetHash,appeal).caseId,caseId);
  staffAction(directory,'resolve',{caseId,outcome:'overturned',reason:'Full context reverses the decision.'});
  assert.equal(participant(targetHash,{type:'supportStatus'}).cases[0].disposition,'overturned');
  const trail=staffAction(directory,'audit').map(e=>e.action);
  for(const op of ['filed','replay_access','decision','appealed','appeal_decision'])assert.equal(trail.filter(k=>k===op).length,1);
  assert.throws(()=>staffAction(directory,'decide',{caseId,outcome:'upheld',reason:'Double decision'}),/already/);
});
test('incident disposition binds a corrupt finalized ledger to its evidence hash',async t=>{
  const {directory,report,participant}=await fixture(t);
  report();
  await fileLedger(directory,[header,event,result]);
  await assert.rejects(reviewLedger(directory,{matchId:MATCH,voidReason:'Invalid proof'}),/clean/);
  const duplicate={...result,seq:4};
  await fileLedger(directory,[header,event,result,duplicate]);
  const inspection=await reviewLedger(directory,{matchId:MATCH,voidReason:'Two terminal results after service restore'});
  assert.equal(inspection.results,2);assert.equal(inspection.terminalState,'invalid');assert.equal(inspection.adjustment.disposition,'void');
  assert.equal(participant(reporterHash,{type:'supportStatus'}).resultReview.disposition,'void');
  assert.equal(participant('e'.repeat(64),{type:'supportStatus'}).resultReview,undefined);
  assert.equal((await reviewLedger(directory,{matchId:MATCH,voidReason:'Retry same adjustment'})).adjustment.sha256,inspection.sha256);
  const actions=staffAction(directory,'audit');
  assert.equal(actions.filter(o=>o.action==='result_adjustment').length,1);
  await fileLedger(directory,[header,event]);
  assert.equal((await reviewLedger(directory,{matchId:MATCH})).adjustment.stale,true);
});

test('case ownership follows the reporter and reported participant through private seat replacements',async t=>{
  const {directory,report,participant}=await fixture(t);
  const newReporter='c'.repeat(64),newTarget='d'.repeat(64),status={type:'supportStatus'};
  const first=report().caseId;
  const vacant=report(reporterHash,null).caseId;
  const afterTargetChange=report(reporterHash,newTarget).caseId;
  const afterReporterChange=report(newReporter,newTarget).caseId;
  assert.equal(new Set([first,vacant,afterTargetChange,afterReporterChange]).size,4);
  assert.equal(report(newReporter,newTarget).caseId,afterReporterChange);
  assert.equal(staffAction(directory,'list').length,4);

  for(const [playerId,hash,cases] of [
    ['p0',reporterHash,[first,vacant,afterTargetChange]],['p0',newReporter,[afterReporterChange]],
    ['p7',targetHash,[first]],['p7',newTarget,[afterTargetChange,afterReporterChange]]
  ]){
    const live=handleSupport({directory,matchId:MATCH,playerId,credentialHash:hash,message:status});
    for(const reply of [live,participant(hash,status)])
      assert.deepEqual(new Set(reply.cases.map(c=>c.caseId)),new Set(cases));
  }
});

test('imported cases with no historical credential stay with staff when somebody occupies the same body',async t=>{
  const {directory,participant}=await fixture(t);
  const row={matchId:MATCH,tick:20,at:1,reporter:'p0',target:'p7',reason:'Prior participant report'};
  await writeFile(join(directory,'reports.ndjson'),JSON.stringify(row)+'\n');
  assert.deepEqual(await importLegacy(directory),{inserted:1,skipped:0});
  const status={type:'supportStatus'};
  const live=handleSupport({directory,matchId:MATCH,playerId:'p7',credentialHash:targetHash,message:status});
  assert.deepEqual(live.cases,[]);
  assert.deepEqual(participant(targetHash,status).cases,[]);
  assert.equal(staffAction(directory,'list').length,1);
});
test('retention respects held reports, closed-case window and active replay files',async t=>{
  const {directory,report}=await fixture(t);
  await fileLedger(directory,[header,event,result],100);
  assert.deepEqual((await retain(directory)).replays,[MATCH]);
  const {caseId}=report();
  assert.deepEqual((await retain(directory,{apply:true})).replays,[]);
  staffAction(directory,'decide',{caseId,outcome:'dismissed',reason:'Reviewed interaction.'});
  assert.deepEqual((await retain(directory,{apply:true})).replays,[]);
  const aged=Date.now()+91*86400000;
  const preview=await retain(directory,{now:aged});assert.deepEqual(preview.cases,[caseId]);
  await stat(join(directory,MATCH+'.ndjson'));
  const applied=await retain(directory,{now:aged,apply:true});
  assert.deepEqual(applied.replays,[MATCH]);assert.deepEqual(staffAction(directory,'list'),[]);
  await assert.rejects(stat(join(directory,MATCH+'.ndjson')));
});
test('legacy reports import once with an audit record',async t=>{
  const {directory}=await fixture(t);
  await writeFile(join(directory,'reports.ndjson'),JSON.stringify({matchId:MATCH,tick:63,at:1,reporter:'p0',target:'p8',reason:'Voice incident'})+'\nINVALID\n');
  assert.deepEqual(await importLegacy(directory),{inserted:1,skipped:1});
  assert.deepEqual(await importLegacy(directory),{inserted:0,skipped:1});
  assert.equal(staffAction(directory,'list').length,1);
});

test('recording status requires a match-scoped seat and corroborated missing receipt, including retained legacy cases',async t=>{
  const {directory,report,participant}=await fixture(t);
  const since=Date.now()-120000, member='c'.repeat(64), stranger='d'.repeat(64);
  let now=since;
  const host=new HostOperations(directory,{region:'local',build:'fixture',now:()=>now});
  t.after(()=>host.close([]));
  const round={mode:'private',round:MATCH}, check=hash=>participant(hash,{type:'supportStatus'}).recording;
  host.opened(round);
  // The reporter and target are legacy case parties, independent of newer membership records.
  report();
  for(const hash of [reporterHash,targetHash])assert.equal(check(hash)?.phase,'assembly');
  assert.equal(check(member),undefined);
  rememberSupportMember(directory,MATCH,member,now);
  rememberSupportMember(directory,'e'.repeat(24),stranger,now);
  assert.equal(check(member)?.phase,'assembly');
  assert.equal(check(stranger),undefined);
  host.active(round,2,1);
  assert.deepEqual(check(member),{state:'unsealed',phase:'live',authority:'heartbeat-expired'});
  // A stalled authority's status clears when it resumes writing heartbeats.
  now=Date.now();host.flush([]);assert.equal(check(member),undefined);
  now=since;host.ended(round);host.flush([],true);
  assert.deepEqual(check(member),{state:'unsealed',phase:'finalization',authority:'closed'});
  await fileLedger(directory,[header,event,result]);
  assert.equal(check(member),undefined);
  await rm(join(directory,MATCH+'.access.json'));
  await retain(directory,{apply:true,now:Date.now()+31*86400000});
  assert.equal(check(member),undefined);
  assert.equal(check(reporterHash)?.phase,'finalization');
  await stat(join(directory,MATCH+'.ndjson'));
});

test('clean terminal causes distinguish a competitive draw from a service closure and an unfinished stream',async t=>{
  const {directory}=await fixture(t);
  for(const [reason,want] of [['time limit','competitive-result'],['double detonation','competitive-result'],['service-shutdown','administrative-end']]){
    await fileLedger(directory,[header,event,{...result,data:{reason,winner:null}}]);
    const checked=await reviewLedger(directory,{matchId:MATCH});
    assert.equal(checked.terminalState,want);assert.deepEqual(checked.result,{reason,winner:null});
  }
  await fileLedger(directory,[header,event]);await rm(join(directory,MATCH+'.access.json'));
  const partial=await reviewLedger(directory,{matchId:MATCH});
  assert.equal(partial.terminalState,'incomplete');assert.equal(partial.result,null);
  await assert.rejects(reviewLedger(directory,{matchId:MATCH,voidReason:'Partial stream'}),/Only finalized/);
});

test('an unreadable legacy operations journal preserves existing participant case access',async t=>{
  const {directory,report,participant}=await fixture(t);
  const filed=report();
  await writeFile(join(directory,'operations.sqlite'),'Damaged test journal');
  const answer=participant(reporterHash,{type:'supportStatus'});
  assert.equal(answer.cases[0].caseId,filed.caseId);
  assert.equal(answer.recording,undefined);
});
