// Participant cases and operator adjudication share an owner-only, transactional local store.
import { createRequire } from 'node:module';
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { mkdirSync,chmodSync,statSync,existsSync,createReadStream,unlinkSync,readFileSync,rmSync } from 'node:fs';
import { readdir,readFile } from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {userInfo} from 'node:os';
import {unsealedRecording,RECORDING_WINDOW_DAYS} from './operations.js';

const require=createRequire(import.meta.url);
const matchRE=/^[a-f0-9]{24}$/;
const seatRE=/^p(?:[0-9]|1[01])$/;
const hashRE=/^[a-f0-9]{64}$/;
const DAY=86400000;
export const RETENTION=Object.freeze({replayDays:RECORDING_WINDOW_DAYS,caseDays:90,auditDays:365});
const requireValue=(value,message)=>{if(!value)throw Error(message);return value;};
function reason(value) {
  const str=typeof value==='string'?value.normalize('NFKC').replace(/[\x00-\x1f\x7f]/g,' ').trim():'';
  requireValue(str.length>=2 && str.length<=500,'Describe the issue in 2–500 characters.');
  return str;
}
function checkMatch(id){requireValue(matchRE.test(id),'Invalid match identifier.');return id;}
const credential=s=>hashRE.test(s)?s:null;
const fingerprint=text=>createHash('sha256').update(text).digest('hex');
const seatProof=(matchId,credentialHash)=>fingerprint(matchId+'/'+credentialHash);
const competitiveResults=new Set(['detonation','double detonation','time limit','forfeit']);
const administrativeEnds=new Set(['service-shutdown','host-reset','assembly-disconnect','practice-left','Training skipped']);

function open(directory,timeout=5000) {
  mkdirSync(directory,{recursive:true,mode:0o700});
  const {DatabaseSync}=require('node:sqlite');
  const path=join(directory,'support.sqlite');
  const db=new DatabaseSync(path);
  chmodSync(path,0o600);
  try{db.exec(`PRAGMA busy_timeout=${timeout}; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS cases(
      id TEXT PRIMARY KEY, matchId TEXT NOT NULL, tick INTEGER NOT NULL, reporter TEXT NOT NULL, target TEXT NOT NULL,
      reporterHash TEXT, targetHash TEXT, dedupe TEXT NOT NULL UNIQUE, reason TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open',
      decision TEXT, appeal TEXT, disposition TEXT, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS case_match ON cases(matchId,state);
    CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
      object TEXT NOT NULL, details TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS incidents(matchId TEXT PRIMARY KEY, at INTEGER NOT NULL, sha256 TEXT NOT NULL,
      issue TEXT NOT NULL, disposition TEXT NOT NULL, note TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS match_members(matchId TEXT NOT NULL, proof TEXT NOT NULL, joined INTEGER NOT NULL,
      PRIMARY KEY(matchId,proof)) WITHOUT ROWID;
  `);}catch(error){db.close();throw error;}
  return db;
}
function atomic(db,work) {
  db.exec('BEGIN IMMEDIATE');
  try {const result=work();db.exec('COMMIT');return result;}
  catch(e){db.exec('ROLLBACK');throw e;}
}
function audit(db,actor,action,id,details={}) {
  db.prepare('INSERT INTO audit(at,actor,action,object,details) VALUES(?,?,?,?,?)').run(Date.now(),actor,action,id,JSON.stringify(details));
}

export function rememberSupportMember(directory,matchId,credentialHash,now=Date.now()){
  checkMatch(matchId);
  requireValue(credential(credentialHash),'A participant credential is required.');
  const db=open(directory,25);
  try{
    db.prepare('INSERT OR IGNORE INTO match_members VALUES(?,?,?)').run(matchId,seatProof(matchId,credentialHash),now);
  }finally{db.close();}
}
function publicCase(row,side,db) {
  const result={caseId:row.id,matchId:row.matchId,state:row.state,target:row.target,createdAt:row.createdAt,updatedAt:row.updatedAt};
  if(side==='staff')Object.assign(result,{reporter:row.reporter,tick:row.tick});
  else result.canAppeal=row.state==='decided' && ((side==='reporter' && row.decision==='dismissed') || (side==='target' && row.decision==='upheld'));
  if(side!=='target')result.reason=row.reason;
  if(row.decision) {
    result.decision=row.decision;
    const action=db.prepare("SELECT details FROM audit WHERE action='decision' AND object=? ORDER BY seq DESC LIMIT 1").get(row.id);
    if(action)result.decisionReason=JSON.parse(action.details).note;
  }
  if(row.appeal && side!=='reporter')result.appeal=row.appeal;
  if(row.disposition) {
    result.disposition=row.disposition;
    const action=db.prepare("SELECT details FROM audit WHERE action='appeal_decision' AND object=? ORDER BY seq DESC LIMIT 1").get(row.id);
    if(action)result.dispositionReason=JSON.parse(action.details).note;
  }
  return result;
}
function submit(db,{matchId,tick,playerId,credentialHash,targetCredentialHash,players,message}) {
  const data=message.value||message;
  requireValue(seatRE.test(data.target) && data.target!==playerId && players.some(q=>q.id===data.target),'Choose another operator in this match.');
  const note=reason(data.reason), now=Date.now();
  const targetHash=credential(targetCredentialHash);
  // The same seat can have two different people in one private match.
  // Match the stored parties so retries also find cases created by earlier builds.
  let row=db.prepare('SELECT id FROM cases WHERE matchId=? AND reporter=? AND target=? AND reporterHash=? AND targetHash IS ? AND reason=?')
    .get(matchId,playerId,data.target,credentialHash,targetHash,note);
  if(!row) {
    const id='case-'+randomUUID();
    const dedupe=fingerprint(JSON.stringify([matchId,playerId,data.target,credentialHash,targetHash,note]));
    db.prepare('INSERT INTO cases(id,matchId,tick,reporter,target,reporterHash,targetHash,dedupe,reason,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(id,matchId,tick,playerId,data.target,credentialHash,targetHash,dedupe,note,now,now);
    audit(db,'participant/'+playerId,'filed',id,{matchId,tick});
    row={id};
  }
  return {type:'report_ack',matchId,caseId:row.id};
}
function participant(db,{directory,matchId,credentialHash,message,archived}) {
  const data=message.value||message;
  // Joined sockets have a server-verified seat. Archived requests are credential-only.
  const entries=db.prepare('SELECT * FROM cases WHERE matchId=? ORDER BY updatedAt DESC').all(matchId);
  const rows=entries.flatMap(row=>{
    const side=row.reporterHash===credentialHash?'reporter':row.targetHash===credentialHash?'target':null;
    return side?[{row,side}]:[];
  });
  if(message.type==='supportStatus'){
    const response={type:'support_status',matchId,cases:rows.map(({row,side})=>publicCase(row,side,db))};
    const known=!archived || rows.length>0 || db.prepare('SELECT 1 FROM match_members WHERE matchId=? AND proof=? AND joined>=?')
      .get(matchId,seatProof(matchId,credentialHash),Date.now()-RETENTION.replayDays*DAY);
    if(known){
      const recording=unsealedRecording(directory,matchId);
      if(recording)response.recording=recording;
    }
    const incident=db.prepare('SELECT at,disposition FROM incidents WHERE matchId=?').get(matchId);
    if(incident) {
      let allowed=!archived || rows.length>0;
      if(!allowed) {
        try{allowed=JSON.parse(readFileSync(join(directory,matchId+'.access.json'),'utf8')).members?.includes(credentialHash)===true;}catch{}
      }
      if(allowed)response.resultReview=incident;
    }
    return response;
  }
  requireValue(message.type==='appeal','Unsupported support action.');
  const entry=rows.find(({row})=>row.id===data.caseId);
  requireValue(entry,'Case unavailable.');
  const {row,side}=entry;
  requireValue((side==='target' && row.decision==='upheld') || (side==='reporter' && row.decision==='dismissed'),'This decision has no appeal for your seat.');
  const note=reason(data.reason);
  if(row.state==='appealed' && row.appeal===note)return {type:'appeal_ack',matchId,caseId:row.id};
  requireValue(row.state==='decided','Case is awaiting review or its appeal is closed.');
  db.prepare("UPDATE cases SET state='appealed',appeal=?,updatedAt=? WHERE id=?").run(note,Date.now(),row.id);
  audit(db,'participant/'+side,'appealed',row.id);
  return {type:'appeal_ack',matchId,caseId:row.id};
}
function handle(args,archived){
  checkMatch(args.matchId);
  requireValue(credential(args.credentialHash),'A participant credential is required.');
  if(!archived)requireValue(seatRE.test(args.playerId),'A joined seat is required.');
  const db=open(args.directory);
  try{return atomic(db,()=>!archived && args.message.type==='report'?submit(db,args):participant(db,{...args,archived}));}
  finally{db.close();}
}
export const handleSupport=args=>handle(args,false);
export const handleArchivedSupport=args=>handle(args,true);

function owner(directory) {
  const user=userInfo();
  if(process.geteuid)requireValue(statSync(directory).uid===process.geteuid(),'Run the support tool as the match-data directory owner.');
  return 'local/'+user.username;
}
export function staffAction(directory,action,args={}) {
  const actor=owner(directory),db=open(directory);
  try{return atomic(db,()=>{
    if(action==='list') {
      const {state}=args;
      const allowed=['open','decided','appealed','closed'];
      if(state)requireValue(allowed.includes(state),'Unknown case state.');
      const rows=state?db.prepare('SELECT * FROM cases WHERE state=? ORDER BY updatedAt LIMIT 200').all(state):
        db.prepare('SELECT * FROM cases ORDER BY updatedAt DESC LIMIT 200').all();
      audit(db,actor,'queue_read',state||'all',{count:rows.length});
      return rows.map(row=>publicCase(row,'staff',db));
    }
    if(action==='metrics'){
      const totals=db.prepare("SELECT count(*) cases, count(decision) decisions, count(appeal) appeals, sum(CASE WHEN disposition='overturned' THEN 1 ELSE 0 END) overturned, count(disposition) resolvedAppeals FROM cases").get();
      const times=db.prepare("SELECT audit.at-cases.createdAt ms FROM audit JOIN cases ON cases.id=audit.object WHERE action='decision' ORDER BY ms").all();
      const percentile=q=>times.length?times[Math.ceil(times.length*q)-1].ms:null;
      const repeatSeats=db.prepare('SELECT matchId,target,count(*) reports FROM cases GROUP BY matchId,target HAVING count(*)>1 ORDER BY reports DESC LIMIT 100').all();
      audit(db,actor,'metrics_read','support');
      return {...totals,overturned:totals.overturned||0,decisionMedianMs:percentile(.5),decisionP90Ms:percentile(.9),repeatSeats};
    }
    if(action==='audit') {
      const rows=db.prepare('SELECT * FROM audit ORDER BY seq DESC LIMIT 200').all();
      audit(db,actor,'audit_read','audit',{count:rows.length});return rows;
    }
    if(action==='incidents'){
      const rows=db.prepare('SELECT * FROM incidents ORDER BY at DESC LIMIT 200').all();
      audit(db,actor,'incident_list','incidents');return rows;
    }
    const row=db.prepare('SELECT * FROM cases WHERE id=?').get(args.caseId||'');
    requireValue(row,'Unknown case.');
    if(action==='show')audit(db,actor,'case_read',row.id);
    else if(action==='decide') {
      requireValue(row.state==='open','Case already adjudicated.');
      requireValue(['upheld','dismissed'].includes(args.outcome),'Decision must be upheld or dismissed.');
      const note=reason(args.reason);
      db.prepare("UPDATE cases SET decision=?,state='decided',updatedAt=? WHERE id=?").run(args.outcome,Date.now(),row.id);
      audit(db,actor,'decision',row.id,{outcome:args.outcome,note});
    } else if(action==='resolve') {
      requireValue(row.state==='appealed','No pending appeal.');
      requireValue(['affirmed','overturned'].includes(args.outcome),'Appeal disposition must be affirmed or overturned.');
      const note=reason(args.reason);
      db.prepare("UPDATE cases SET disposition=?,state='closed',updatedAt=? WHERE id=?").run(args.outcome,Date.now(),row.id);
      audit(db,actor,'appeal_decision',row.id,{outcome:args.outcome,note});
    } else throw Error('Unknown support action.');
    return publicCase(db.prepare('SELECT * FROM cases WHERE id=?').get(row.id),'staff',db);
  });}finally{db.close();}
}

export async function scanLedger(directory,matchId,tick) {
  const file=join(directory,checkMatch(matchId)+'.ndjson');
  const src=createReadStream(file),hash=createHash('sha256');
  src.on('data',chunk=>hash.update(chunk));
  const lines=createInterface({input:src,crlfDelay:Infinity});
  let count=0,lastTick=0,results=0,terminal=false,firstIssue='',header=null,result=null;
  const nearby=[];
  for await(const line of lines) {
    count++;
    let row;
    try{row=JSON.parse(line);}catch{firstIssue||='malformed ledger row';continue;}
    if(row.seq!==count || row.tick<lastTick || terminal)firstIssue||='record order';
    lastTick=row.tick;
    if(count===1){header=row.type==='header'?row.data:null;if(header?.matchId!==matchId)firstIssue||='header mismatch';}
    if(row.type==='result'){results++;terminal=true;result=row.data;}
    if(Number.isInteger(tick) && Math.abs(row.tick-tick)<=128 && row.type==='event' && nearby.length<200)nearby.push(row.data);
  }
  const issue=firstIssue || (results!==1?'result count '+results:'');
  let terminalState='recorded';
  if(firstIssue || results>1)terminalState='invalid';
  else if(results===0)terminalState='incomplete';
  else if(administrativeEnds.has(result?.reason))terminalState='administrative-end';
  else if(competitiveResults.has(result?.reason))terminalState='competitive-result';
  return {matchId,sha256:hash.digest('hex'),records:count,results,ticks:lastTick,build:header?.build,issue,result,terminalState,nearby};
}
export async function reviewLedger(directory,{matchId,caseId,tick,voidReason}) {
  const actor=owner(directory),db=open(directory);
  try{
    if(caseId){
      const row=db.prepare('SELECT matchId,tick FROM cases WHERE id=?').get(caseId);
      requireValue(row,'Unknown case.');matchId=row.matchId;tick=row.tick;
    }
    audit(db,actor,'replay_access',checkMatch(matchId),{caseId:caseId||null,tick:tick??null});
    const scan=await scanLedger(directory,matchId,tick);
    const recording=unsealedRecording(directory,matchId);
    if(recording)scan.recording=recording;
    if(voidReason!==undefined) {
      requireValue(scan.issue,'A clean match ledger does not qualify for a corruption adjustment.');
      requireValue(existsSync(join(directory,matchId+'.access.json')),'Only finalized match receipts qualify for adjustment.');
      const note=reason(voidReason);
      atomic(db,()=>{
        const previous=db.prepare('SELECT * FROM incidents WHERE matchId=?').get(matchId);
        if(previous) {
          requireValue(previous.sha256===scan.sha256,'Ledger changed since incident review.');
          return;
        }
        db.prepare('INSERT INTO incidents(matchId,at,sha256,issue,disposition,note) VALUES(?,?,?,?,?,?)')
          .run(matchId,Date.now(),scan.sha256,scan.issue,'void',note);
        audit(db,actor,'result_adjustment',matchId,{sha256:scan.sha256,issue:scan.issue,disposition:'void',note});
      });
    }
    scan.adjustment=db.prepare('SELECT at,sha256,issue,disposition FROM incidents WHERE matchId=?').get(matchId)||null;
    if(scan.adjustment && scan.sha256!==scan.adjustment.sha256)scan.adjustment.stale=true;
    return scan;
  }finally{db.close();}
}

export async function retain(directory,{apply=false,now=Date.now()}={}) {
  const actor=owner(directory),db=open(directory);
  try{
    // The receipt appears after the append stream closes. Active or incomplete matches stay on disk.
    const held=new Set(db.prepare("SELECT DISTINCT matchId FROM cases WHERE state IN ('open','appealed') OR updatedAt>=? UNION SELECT matchId FROM incidents").all(now-RETENTION.caseDays*DAY).map(r=>r.matchId));
    const files=await readdir(directory),expired=[];
    for(const name of files){
      const m=/^([a-f0-9]{24})\.access\.json$/.exec(name);if(!m || held.has(m[1]))continue;
      const receipt=JSON.parse(await readFile(join(directory,name),'utf8'));
      if(Number.isFinite(receipt.finishedAt) && receipt.finishedAt<now-RETENTION.replayDays*DAY)expired.push(m[1]);
    }
    const cases=db.prepare("SELECT id FROM cases WHERE state IN ('closed','decided') AND updatedAt<?").all(now-RETENTION.caseDays*DAY);
    if(apply){
      atomic(db,()=>{
        // Recheck holds under the same write lock used by reports and appeals. Retain the receipt
        // until data removal succeeds, so a crash between unlinks can be recovered on retry.
        for(let i=expired.length-1;i>=0;i--){
          const id=expired[i];
          if(db.prepare("SELECT 1 FROM cases WHERE matchId=? AND (state IN ('open','appealed') OR updatedAt>=?) UNION ALL SELECT 1 FROM incidents WHERE matchId=? LIMIT 1").get(id,now-RETENTION.caseDays*DAY,id)){
            expired.splice(i,1);continue;
          }
          rmSync(join(directory,'poses',id),{recursive:true,force:true});
          for(const suffix of ['.ndjson','.access.json']){
            try{unlinkSync(join(directory,id+suffix));}catch(e){if(e.code!=='ENOENT')throw e;}
          }
        }
        for(let i=cases.length-1;i>=0;i--){
          const changed=db.prepare("DELETE FROM cases WHERE id=? AND state IN ('closed','decided') AND updatedAt<?").run(cases[i].id,now-RETENTION.caseDays*DAY).changes;
          if(!changed)cases.splice(i,1);
        }
        db.prepare('DELETE FROM audit WHERE at<?').run(now-RETENTION.auditDays*DAY);
        db.prepare('DELETE FROM match_members WHERE joined<?').run(now-RETENTION.replayDays*DAY);
      });
    }
    audit(db,actor,apply?'retention_applied':'retention_preview','retention',{replays:expired.length,cases:cases.length});
    return {applied:apply,retention:RETENTION,replays:expired,cases:cases.map(r=>r.id)};
  }finally{db.close();}
}

export async function importLegacy(directory) {
  const actor=owner(directory),db=open(directory);
  let inserted=0,skipped=0;
  try {
    const input=createReadStream(join(directory,'reports.ndjson'));
    const rl=createInterface({input,crlfDelay:Infinity});
    for await (const line of rl) {
      let r;
      try{r=JSON.parse(line);checkMatch(r.matchId);requireValue(seatRE.test(r.reporter)&&seatRE.test(r.target));reason(r.reason);}
      catch{skipped++;continue;}
      const dedupe=fingerprint(JSON.stringify([r.matchId,r.reporter,r.target,reason(r.reason)]));
      const now=Number.isFinite(r.at)?r.at:Date.now();
      inserted+=Number(db.prepare("INSERT OR IGNORE INTO cases(id,matchId,tick,reporter,target,dedupe,reason,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?,?)")
        .run('case-'+randomUUID(),r.matchId,r.tick||0,r.reporter,r.target,dedupe,reason(r.reason),now,now).changes);
    }
    audit(db,actor,'legacy_import','reports.ndjson',{inserted,skipped});return {inserted,skipped};
  }finally{db.close();}
}
