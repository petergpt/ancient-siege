import {readFile,stat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {DAY,openOperations,recordingInterruption,STALE_SECONDS,RECEIPT_GRACE_SECONDS,RECORDING_WINDOW_DAYS} from './operations.js';
import {scanLedger} from './support.js';

const WINDOW=300000;
export const thresholds=Object.freeze({startFailures:3,startFraction:0.1,disconnects:3,seatMinutes:10,baselineHours:24,
  baselineSeatMinutes:60,disconnectFactor:2,minSteps:64,overrunFraction:0.01,stepRecoveryRatio:0.9,lostTicks:64,waveGraceSeconds:5,receiptGraceSeconds:RECEIPT_GRACE_SECONDS,staleSeconds:STALE_SECONDS});
const counts=()=>({starts:0,startFailures:0,drops:0,seatSeconds:0,steps:0,slowSteps:0,lostTicks:0});
const sum=(to,values)=>{for(const key of Object.keys(to))to[key]+=values[key]||0;};
const rate=(count,denominator)=>denominator?count/denominator:null;
const actions={
  starts:'Inspect match capacity and the data volume. Drain new allocations from this host if failures continue.',
  disconnects:'Compare socket closes and seat exposure with the regional sample. Check the ingress and the affected build.',
  steps:'Inspect active process density, CPU and scheduler delays. Move new allocations to a ready host.',
  waves:'Inspect the match replay around the last emitted horn. Check wave scheduling on the pinned rules build.',
  assembly:'Check the original authority and preserve the unfinished assembly. No competitive result was expected before the horn.',
  result:'Preserve this match ledger and receipt. Hold ranked allocation, inspect with the local support CLI and verify any repair before reopening.',
  heartbeat:'Check whether the authority is running and can write its private data volume.'
};

async function fileMark(file){
  try{const s=await stat(file,{bigint:true});return [String(s.size),String(s.mtimeNs),String(s.ctimeNs)].join(':');}
  catch(error){if(error.code==='ENOENT')return 'absent';throw error;}
}
async function audit(db,dir,id){
  const ledger=join(dir,id+'.ndjson'),receipt=join(dir,id+'.access.json');
  const [logMark,receiptMark]=await Promise.all([fileMark(ledger),fileMark(receipt)]);
  const fingerprint=logMark+'/'+receiptMark;
  const cached=db.prepare('SELECT fingerprint,issue,resultCount FROM audits WHERE id=?').get(id);
  if(cached?.fingerprint===fingerprint)return {issues:JSON.parse(cached.issue),resultCount:cached.resultCount};
  const issues=[];let results=0,ending;
  if(logMark==='absent')issues.push('missing ledger');
  else{
    const report=await scanLedger(dir,id);results=report.results;ending=report.result;
    if(results===0)issues.push('missing terminal result');
    if(results>1)issues.push('duplicate terminal results');
    if(results===1 && report.issue)issues.push(report.issue);
  }
  if(receiptMark==='absent')issues.push('missing terminal receipt');
  else{
    // Access credentials never enter the operations database or printed output.
    let valid=false;
    if(Number(receiptMark.split(':')[0])<=16384){
      try{
        const data=JSON.parse(await readFile(receipt,'utf8'));
        valid=Number.isFinite(data.finishedAt) && typeof data.result?.reason==='string' && Array.isArray(data.members);
        if(valid && ending && (ending.reason!==data.result.reason || ending.winner!==data.result.winner || ending.time!==data.result.time))issues.push('ledger and receipt disagree');
      }catch(error){if(error.code && error.code!=='ENOENT')throw error;}
    }
    if(!valid)issues.push('invalid terminal receipt');
  }
  db.prepare('INSERT OR REPLACE INTO audits VALUES(?,?,?,?)').run(id,fingerprint,JSON.stringify(issues),results);
  return {issues,resultCount:results};
}
function transitions(db,alerts){
  const changes=[];db.exec('BEGIN IMMEDIATE');
  try{
    const prior=new Map(db.prepare('SELECT id,details FROM alarms').all().map(r=>[r.id,JSON.parse(r.details)]));
    for(const alarm of alerts){
      if(!prior.delete(alarm.id))changes.push({state:'opened',...alarm});
      db.prepare('INSERT OR REPLACE INTO alarms VALUES(?,?)').run(alarm.id,JSON.stringify(alarm));
    }
    for(const [id,details] of prior){db.prepare('DELETE FROM alarms WHERE id=?').run(id);changes.push({state:'cleared',...details});}
    db.exec('COMMIT');return changes;
  }catch(e){db.exec('ROLLBACK');throw e;}
}

export async function inspectOperations(directories,{now=Date.now(),limits={},baselines={}}={}){
  const config={...thresholds,...limits};
  for(const [k,v] of Object.entries(config)){
    if(!(k in thresholds)||!Number.isFinite(v)||v<=0 || ((k.endsWith('Fraction') || k==='stepRecoveryRatio') && v>1) || (k==='baselineHours' && v>168))throw Error('Invalid threshold '+k);
  }
  for(const value of Object.values(baselines))if(!Number.isFinite(value)||value<0)throw Error('Invalid regional baseline');
  const dirs=[...new Set(directories.map(dir=>resolve(dir)))];if(!dirs.length)throw Error('An operations data directory is required.');
  const stores=[],hosts=[],segments=new Map(),history=new Map(),alerts=[];
  let auditsChecked=0;
  function alert(kind,region,build,detail,subject=''){
    alerts.push({id:JSON.stringify([kind,region,build,subject]),kind,region,build,...detail,action:actions[kind]});
  }
  function segment(region,build){
    const key=JSON.stringify([region,build]);
    if(!segments.has(key))segments.set(key,{region,build,counts:counts()});
    return segments.get(key);
  }
  try{
    for(const dir of dirs){
      const db=openOperations(dir);stores.push(db);
      const local=db.prepare('SELECT * FROM hosts').all();
      const sources=new Map(local.map(h=>[h.id,h]));
      for(const h of local){
        const age=(now-h.last)/1000;
        const status=h.closed?'closed':age>config.staleSeconds?'stale':'running';
        hosts.push({instance:h.id,region:h.region,build:h.build,status,lastSample:h.last});
        if(status==='stale' && !local.some(other=>other.id!==h.id && other.started>=h.last && other.region===h.region))alert('heartbeat',h.region,h.build,{lastSample:h.last},h.id);
        if(status!=='running')continue;
        segment(h.region,h.build);
        const recent=db.prepare('SELECT waves FROM samples WHERE host=? ORDER BY at DESC,id DESC LIMIT 1').get(h.id);
        for(const w of JSON.parse(recent?.waves||'[]'))if(w.late>=config.waveGraceSeconds)alert('waves',h.region,h.build,w,w.matchId);
      }
      const rows=db.prepare('SELECT host,at,counts FROM samples WHERE at>? AND at<=?').iterate(now-WINDOW-config.baselineHours*3600000,now);
      for(const row of rows){
        const h=sources.get(row.host);if(!h)continue;
        const data=JSON.parse(row.counts);
        if(row.at>now-WINDOW)sum(segment(h.region,h.build).counts,data);
        else{
          if(!history.has(h.region))history.set(h.region,counts());
          sum(history.get(h.region),data);
        }
      }
      const finals=db.prepare("SELECT * FROM rounds WHERE ended>? OR (ended IS NULL AND opened>=?) OR id IN (SELECT id FROM audits WHERE issue<>'[]')").all(now-7*DAY,now-RECORDING_WINDOW_DAYS*DAY);
      for(const f of finals){
        const h=sources.get(f.host);if(!h)continue;
        const interruption=f.ended===null && recordingInterruption(f,h,now,config.staleSeconds,config.receiptGraceSeconds);
        if(f.ended===null && !interruption)continue;
        if(now-(f.ended??h.last)<config.receiptGraceSeconds*1000)continue;
        const {issues,resultCount}=await audit(db,dir,f.id);auditsChecked++;
        if(issues.length){
          const kind=interruption?.phase==='assembly'?'assembly':'result';
          alert(kind,h.region,h.build,{matchId:f.id,issues,resultCount,interrupted:!!interruption,...(interruption&&{phase:interruption.phase,authority:interruption.authority})},f.id);
        }
      }
    }
    const openAlarms=new Set(stores[0].prepare('SELECT id FROM alarms').all().map(row=>row.id));
    for(const section of segments.values()){
      const {region,build,counts:c}=section;
      const hist=history.get(region)||counts();
      const configured=Object.hasOwn(baselines,region);
      const base=configured?baselines[region]:hist.seatSeconds>=config.baselineSeatMinutes*60?rate(hist.drops*6000,hist.seatSeconds):null;
      const observed=rate(c.drops*6000,c.seatSeconds);
      section.disconnects={per100SeatMinutes:observed,baseline:base,source:configured?'configured':base===null?'insufficient regional exposure':'regional history',historicalSeatMinutes:hist.seatSeconds/60,historicalDisconnects:hist.drops};
      const failureRate=rate(c.startFailures,c.starts);
      if(c.startFailures>=config.startFailures && failureRate>=config.startFraction)alert('starts',region,build,{attempts:c.starts,failures:c.startFailures,fraction:failureRate});
      if(c.drops>=config.disconnects && c.seatSeconds>=config.seatMinutes*60 && base!==null && observed>=base*config.disconnectFactor)alert('disconnects',region,build,{drops:c.drops,seatMinutes:c.seatSeconds/60,observed,baseline:base,factor:base?observed/base:null});
      const priorStepAlert=openAlarms.has(JSON.stringify(['steps',region,build,'']));
      const clearBelow=config.overrunFraction*config.stepRecoveryRatio;
      const fraction=rate(c.slowSteps,c.steps);
      const overBudget=c.steps>=config.minSteps && fraction>=(priorStepAlert?clearBelow:config.overrunFraction);
      if(overBudget || c.lostTicks>=config.lostTicks)alert('steps',region,build,{steps:c.steps,slowSteps:c.slowSteps,lostTicks:c.lostTicks,
        overrunFraction:fraction,openAt:config.overrunFraction,clearBelow,withinRecoveryBand:overBudget && fraction<config.overrunFraction});
    }
    alerts.sort((a,b)=>a.id.localeCompare(b.id));
    const changes=transitions(stores[0],alerts);
    return {at:now,windowSeconds:WINDOW/1000,baselineHours:config.baselineHours,hosts,segments:[...segments.values()],auditsChecked,alerts,changes};
  }finally{for(const db of stores)db.close();}
}
