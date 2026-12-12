import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {MatchLedger} from '../server/ledger.js';
import {blank,completeness,cueReview,score,seats,studyRulesError,upgradeLegacy} from '../scripts/m3-study/score.js';

// The fixtures model facilitator entries, never observations of people.
function sheet(variant='regular',slot=1){
 const facts={schema:'m3-match-facts-2',matchId:variant+'-'+slot,build:'fixture',web:'web',mode:'private',variant,roster:'5v5',
  step:1/64,ledgerSha256:'b'.repeat(64),recordedSeats:[...seats],moments:[],resultEventAgrees:true,
  terminal:{tick:15000,reason:variant==='regular'?'detonation':'Ancient destroyed',winner:0}};
 const s=blank(facts,slot);s.kind='synthetic';
 for(const [i,p] of s.roster.entries())Object.assign(p,{human:true,code:'SYN-'+i,lane:['top','mid','bottom'][i%3],offered:true,released:true,reply:'yes'});
 for(const [i,c] of s.contests.entries())Object.assign(c,{verdict:'observed',seat:'p'+i*5,lane:'mid',tick:128,objective:'tower',action:'synthetic',footage:'fixture'});
 return s;
}
const summarize=sessions=>score(sessions,'synthetic');

test('Classic and Assault each need twelve independent slots, first invitations and wave observations',()=>{
 const classic=Array.from({length:12},(_,i)=>sheet('regular',i+1));
 const assault=Array.from({length:12},(_,i)=>sheet('ancient-assault',i+1));
 assault[0].facts.mode='unranked';
 for(const p of assault[0].roster.slice(0,4))p.reply='no';
 const partial=summarize([...classic.slice(0,6),...assault.slice(0,6)]);
 assert.equal(partial.invalid.length,0);
 for(const group of partial.cohorts){
  assert.equal(group.completed,6);assert.equal(group.wave.criterionMet,false);assert.equal(group.optIn.criterionMet,false);
 }
 const combined=summarize([...classic,...assault]);
 assert.equal(combined.cohorts.length,2);
 const [a,b]=combined.cohorts;
 assert.equal(a.variant,'regular');assert.equal(b.variant,'ancient-assault');assert.equal(b.roster,'5v5');
 assert(a.optIn.criterionMet);assert.equal(b.optIn.yes,6);assert(!b.optIn.criterionMet);assert(b.wave.criterionMet);
 assert.equal(a.prePlant.plannedReviews,24);assert.equal(a.prePlant.applicable,true);
 assert.equal(b.prePlant.applicable,false);assert.equal('plannedReviews' in b.prePlant,false);
 assert.equal(assault[0].moments.length,0);assert.equal(cueReview(assault[0],classic[0].moments[0]),null);
 assert.equal(score([...classic,...assault]).cohorts.length,0);
});

test('Only the matching terminal event qualifies, including ties and the shared time limit',()=>{
 for(const [variant,reason] of [['regular','double detonation'],['ancient-assault','Both Ancients destroyed']]){
  const s=sheet(variant);
  assert.equal(completeness(s),null);
  for(const ending of [reason,'time limit']){
   s.facts.terminal={reason:ending,tick:999,winner:null};assert.equal(completeness(s),null);
   s.facts.terminal.winner=1;assert(studyRulesError(s.facts));
  }
  for(const bad of [variant==='regular'?'Ancient destroyed':'detonation','tower race','host-reset','forfeit','practice-left']){
   s.facts.terminal={reason:bad,tick:999,winner:1};assert(studyRulesError(s.facts));
  }
 }
 const sheets=['regular','ancient-assault'].map(v=>sheet(v));
 for(const s of sheets)s.facts.terminal={reason:'time limit',winner:null,tick:1234};
 assert.equal(summarize(sheets).cohorts.length,2);
 sheets[1].facts.matchId=sheets[0].facts.matchId;
 assert.equal(summarize(sheets).invalid.length,2);
});

test('Unsupported rules and rosters never count or spoil a valid slot, even with matching draws',()=>{
 const normal=sheet(),bad=[];
 for(const change of [{variant:'tower-race'},{variant:'lane-camp'},{variant:'loadout'},{variant:'unknown'},{variant:undefined},
  {roster:'6v6'},{roster:undefined},{roster:'4v4'},{mode:'practice'},{recordedSeats:[...seats,'p10','p11']},{resultEventAgrees:false}]){
  const s=sheet();Object.assign(s.facts,change,{terminal:{reason:'time limit',tick:14000,winner:null}});bad.push(s);
 }
 const r=summarize([...bad,normal]);
 assert.equal(r.invalid.length,bad.length);assert.equal(r.cohorts.length,1);assert.equal(r.cohorts[0].completed,1);
 const short=sheet();short.facts.recordedSeats.pop();assert(completeness(short));
});

test('An old sheet can recover rules only from a matching fresh export and keeps responses',()=>{
 const s=sheet(),fresh=structuredClone(s.facts);s.schema='m3-session-1';s.facts.schema='m3-match-facts-1';
 delete s.facts.variant;delete s.facts.roster;
 const legacy=summarize([s]);assert.equal(legacy.cohorts.length,0);assert.match(legacy.invalid[0].error,/Legacy/);
 for(const key of ['matchId','build','web','ledgerSha256'])assert.throws(()=>upgradeLegacy(s,{...fresh,[key]:'c'.repeat(64)}),/identical/);
 const updated=upgradeLegacy(s,fresh);
 assert.equal(updated.schema,'m3-session-2');assert.equal(updated.roster[0].reply,'yes');assert.equal(summarize([updated]).cohorts[0].completed,1);
 assert.equal(s.facts.schema,'m3-match-facts-1');
});

test('The real ledger writer preserves 4415 rules, omitted standard roster and extra seats in the offline index',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'m3-facts-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 async function exported(id,options,n=10){
  const record=new MatchLedger(dir,{matchId:id,build:'test',visualVersion:'web',options:{mode:'private',...options},step:1/64,room:'OMIT-FROM-EXPORT'});
  for(let i=0;i<n;i++)record.record(0,'seat',{playerId:'p'+i,connected:true,name:'OMIT-FROM-EXPORT'});
  const result={winner:1,reason:'Ancient destroyed'};
  record.record(645,'event',{...result,type:'result',tick:645,t:9});await record.finish(645,result);
  const output=join(dir,id+'.json');
  execFileSync(process.execPath,[fileURLToPath(new URL('../scripts/m3-study/ledger.mjs',import.meta.url)),record.path,output]);
  const text=await readFile(output,'utf8');assert(!text.includes('OMIT-FROM-EXPORT'));return JSON.parse(text);
 }
 const standard=await exported('standard',{variant:'ancient-assault'});
 assert.equal(standard.roster,'5v5');assert.equal(standard.variant,'ancient-assault');assert.equal(studyRulesError(standard),null);
 const twelve=await exported('extra',{variant:'loadout',roster:'6v6'},12);
 assert.equal(twelve.roster,'6v6');assert.deepEqual(twelve.recordedSeats,[...seats,'p10','p11']);assert(studyRulesError(twelve));
 const old=await exported('unknown',{});assert.equal(old.variant,null);assert(studyRulesError(old));
});
