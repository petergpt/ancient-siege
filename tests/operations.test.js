import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,appendFile,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {spawn,spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import WebSocket from 'ws';
import {HostOperations,liveSiege} from '../server/operations.js';
import {inspectOperations} from '../server/operations-review.js';
import {createSiegeServer,BUILD} from '../server/index.js';
import * as game from '../game/core.js';
import {PROTOCOL} from '../game/wire.js';

async function save(name,report){
  if(process.env.SIEGE_OPS_EVIDENCE)await writeFile(join(process.env.SIEGE_OPS_EVIDENCE,name+'.json'),JSON.stringify(report,null,2)+'\n');
}
const boundary=Date.UTC(2026,10,19);
async function temp(t){const dir=await mkdtemp(join(tmpdir(),'siege-ops-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}
function room(i){return {mode:'private',round:i.toString(16).padStart(24,'0'),game:{time:0,result:null},paused:false,finished:false};}
async function files(dir,r,amount=1,withReceipt=true){
  const reason={reason:'detonation',winner:1,time:405};
  const rows=[{type:'header',seq:1,tick:0,data:{matchId:r.round}},...Array.from({length:amount},(_,i)=>({type:'result',seq:i+2,tick:25000,data:reason}))];
  await writeFile(join(dir,r.round+'.ndjson'),rows.map(row=>JSON.stringify(row)).join('\n')+'\n');
  if(withReceipt)await writeFile(join(dir,r.round+'.access.json'),JSON.stringify({result:reason,finishedAt:boundary,members:['PRIVATE_HASH_MUST_STAY_LOCAL']}));
}

test('five-minute windows aggregate restart deltas, compare only the regional baseline and suppress repeat opens',async t=>{
  const dir=await temp(t),second=await temp(t);let now=boundary-1800000;
  const create=(base,region,build)=>new HostOperations(base,{region,build,now:()=>now});
  const history=create(dir,'North','old');Object.assign(history.counts,{seatSeconds:12000,drops:2});history.close([]);
  const outside=create(second,'South','other');Object.assign(outside.counts,{seatSeconds:12000,drops:80});outside.close([]);
  now=boundary-100000;
  const first=create(dir,'North','new');Object.assign(first.counts,{starts:10,startFailures:2,drops:2,seatSeconds:600,steps:300,slowSteps:3});first.close([]);
  now=boundary;
  const next=create(dir,'North','new');t.after(()=>next.close([]));Object.assign(next.counts,{starts:5,startFailures:1,drops:1,seatSeconds:300,steps:200,slowSteps:2});
  const match=room(1);next.opened(match);match.game.time=67;match.opsWave=30;next.flush([match]);
  const read=()=>inspectOperations([dir,second],{now});
  let r=await read();await save('simulated-regional-spike',r);assert.deepEqual(r.alerts.map(a=>a.kind).sort(),['disconnects','starts','steps','waves']);
  const s=r.segments.find(s=>s.build==='new');assert.equal(s.disconnects.baseline,1);assert.equal(s.disconnects.per100SeatMinutes,20);
  assert.equal(s.counts.starts,15);assert.equal(r.changes.length,4);assert.equal((await read()).changes.length,0);
  now+=310000;match.opsWave=60;next.flush([match]);r=await read();assert.equal(r.alerts.length,0);assert.equal(r.changes.filter(c=>c.state==='cleared').length,4);
  next.counts.drops=15;next.counts.seatSeconds=1;next.flush([]);r=await read();assert(!r.alerts.some(a=>a.kind==='disconnects'));
  assert.equal((await stat(join(dir,'operations.sqlite'))).mode&0o777,0o600);
});

test('wave checkpoints use emitted horns in live simulation seconds, including a missing first horn',async t=>{
  const dir=await temp(t);let now=boundary;
  const writer=new HostOperations(dir,{region:'east',build:'test',now:()=>now});t.after(()=>writer.close([]));
  const rooms=Array.from({length:8},(_,i)=>room(i+1));
  Object.assign(rooms[0],{paused:true});rooms[1].finished=true;rooms[2].mode='training';rooms[3].mode='range';rooms[4].mode='tour';rooms[5].mode='unranked';
  for(const r of rooms){writer.opened(r);r.game.time=39;}
  rooms[5].game.time=-10;rooms[6].opsWave=30;
  assert.deepEqual(rooms.map(liveSiege),[false,false,false,false,false,false,true,true]);
  writer.flush(rooms);let report=await inspectOperations([dir],{now});assert.deepEqual(report.alerts.map(a=>a.matchId),[rooms[7].round]);
  now+=300000;rooms[7].game.time=62;rooms[7].opsWave=60;writer.flush(rooms);report=await inspectOperations([dir],{now});assert.equal(report.alerts.length,0);
});

test('terminal audit verifies ledger counts and actual receipt, handles reset/grace, crash and later repair',async t=>{
  const dir=await temp(t);let now=boundary;
  const writer=new HostOperations(dir,{region:'Local',build:'test',now:()=>now});t.after(()=>writer.close([]));
  const [prior,live,dupe,missing,receipt,orphan,waiting]=Array.from({length:7},(_,i)=>room(i+1));
  for(const r of [prior,live,dupe,missing,receipt,orphan,waiting])writer.opened(r);
  for(const r of [prior,dupe,missing,receipt])writer.ended(r);
  writer.active(orphan,1,1);await files(dir,prior);await files(dir,dupe,2);await files(dir,missing,0);await files(dir,receipt,1,false);
  let report=await inspectOperations([dir],{now});assert.equal(report.auditsChecked,0);
  now+=31000;writer.flush([]);report=await inspectOperations([dir],{now});assert.equal(report.auditsChecked,4);await save('simulated-corrupt-finals',report);
  assert.deepEqual(report.alerts.map(a=>a.issues[0]).sort(),['duplicate terminal results','missing terminal receipt','missing terminal result']);
  assert(!JSON.stringify(report).includes('PRIVATE_HASH'));assert.equal((await inspectOperations([dir],{now})).changes.length,0);
  await files(dir,dupe);await files(dir,missing);await files(dir,receipt);
  now+=120000;const restarted=new HostOperations(dir,{region:'Local',build:'next',now:()=>now});t.after(()=>restarted.close([]));
  report=await inspectOperations([dir],{now});
  assert.deepEqual(report.alerts.filter(a=>a.kind==='assembly').map(a=>a.matchId).sort(),[live.round,waiting.round]);
  const interrupted=report.alerts.filter(a=>a.kind==='result');
  assert.equal(interrupted.length,1);assert.equal(interrupted[0].matchId,orphan.round);assert.equal(interrupted[0].phase,'live');
  assert.equal(report.changes.filter(c=>c.state==='cleared').length,3);
  // A fresh sample from the original authority clears suspected losses, including unfinished assembly.
  writer.flush([]);await files(dir,orphan);report=await inspectOperations([dir],{now});assert.equal(report.alerts.length,0);
  await appendFile(join(dir,prior.round+'.ndjson'),JSON.stringify({type:'result',seq:3,tick:25000,data:{reason:'detonation',winner:1,time:405}})+'\n');report=await inspectOperations([dir],{now});assert.equal(report.alerts[0].matchId,prior.round);
  now+=9*86400000;writer.flush([]);restarted.flush([]);report=await inspectOperations([dir],{now});assert.equal(report.alerts[0].matchId,prior.round);assert.equal(report.changes.length,0);
  await files(dir,prior);report=await inspectOperations([dir],{now});assert.equal(report.alerts.length,0);assert.equal(report.changes[0].state,'cleared');
});

function nextMessage(ws,kind){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{ws.off('message',read);reject(Error('Timeout waiting for '+kind));},8000);
    function read(raw){const packet=JSON.parse(raw);if(packet.type===kind){clearTimeout(timer);ws.off('message',read);resolve(packet);}}
    ws.on('message',read);
  });
}

test('an unobserved interrupted assembly survives ordinary monitor housekeeping through the recording window',async t=>{
  const dir=await temp(t);let now=boundary;
  const old=new HostOperations(dir,{region:'local',build:'old',now:()=>now});
  const abandoned=room(31);old.opened(abandoned);old.close([]);
  now+=15*86400000;
  const current=new HostOperations(dir,{region:'local',build:'current',now:()=>now});
  t.after(()=>current.close([]));current.flush([]);
  const check=await inspectOperations([dir],{now});
  assert.equal(check.alerts.find(a=>a.matchId===abandoned.round)?.kind,'assembly');
});
test('normal HTTP/WS authority records genuine allocation failures, voluntary leave, replacement, transport loss and a reset',async t=>{
  const dir=await temp(t);let fail=true;
  const service=createSiegeServer({directory:dir,sim:{...game,createGame(options){if(fail)throw Error('fixture start failure');const g=game.createGame(options);g.time=0;return g;}}});
  t.after(()=>service.close());const address=await service.listen(0,'127.0.0.1');const origin='http://127.0.0.1:'+address.port;
  async function socket(){const ws=new WebSocket(origin.replace('http','ws')+'/ws',{origin});await once(ws,'open');return ws;}
  async function request(ws,msg,kind){const pending=nextMessage(ws,kind);ws.send(JSON.stringify(msg));return pending;}
  const alloc={type:'join',mode:'private',protocol:PROTOCOL,build:BUILD};
  let ws=await socket();assert.match((await request(ws,alloc,'error')).message,/allocation failed/);
  fail=false;service.setDraining(true);assert.match((await request(ws,alloc,'error')).message,/finishing/);service.setDraining(false);
  const welcome=await request(ws,alloc,'welcome');const resume={...alloc,room:welcome.room,token:welcome.token};
  const replacement=await socket();await request(replacement,resume,'welcome');await wait(100);const dropped=once(replacement,'close');replacement.terminate();await dropped;await wait(80);
  ws=await socket();await request(ws,resume,'welcome');const reset=await request(ws,{type:'reset'},'welcome');assert.notEqual(reset.matchId,welcome.matchId);
  await nextMessage(ws,'state');const left=once(ws,'close');ws.send(JSON.stringify({type:'leave'}));await left;
  for(const path of ['/operations.sqlite','/var/replays/operations.sqlite','/api/operations'])assert.equal((await fetch(origin+path)).status,404);
  const publicHealth=await(await fetch(origin+'/health')).text();assert(!publicHealth.includes(welcome.matchId));assert(!publicHealth.includes(welcome.token));
  await service.close();const report=await inspectOperations([dir],{now:Date.now()+31000,limits:{minSteps:100000}});
  await save('real-authority-reset',report);const c=report.segments[0].counts;assert.equal(c.starts,2);assert.equal(c.startFailures,1);assert.equal(c.drops,1);assert(c.seatSeconds>0);assert(c.steps>0);assert.equal(report.auditsChecked,2);assert.equal(report.alerts.length,0);
  const output=JSON.stringify(report);assert(!output.includes(welcome.token));assert(!output.includes(welcome.room));
});

test('operator CLI returns actionable status, sparse baseline and persistent deduplication across invocations',async t=>{
  const dir=await temp(t),writer=new HostOperations(dir,{region:'East',build:'cli'});
  writer.counts.starts=4;writer.counts.startFailures=2;writer.counts.drops=4;writer.counts.seatSeconds=600;writer.close([]);
  const script=fileURLToPath(new URL('../scripts/monitor.mjs',import.meta.url));
  function run(...args){return spawnSync(process.execPath,[script,'--data',dir,'--once',...args],{encoding:'utf8'});}
  let cmd=run();assert.equal(cmd.status,0);assert.equal(JSON.parse(cmd.stdout).segments[0].disconnects.source,'insufficient regional exposure');
  const flags=['--limit','startFailures=2','--baseline','East=20'];cmd=run(...flags);assert.equal(cmd.status,2);let report=JSON.parse(cmd.stdout);
  assert.deepEqual(report.changes.map(a=>a.kind).sort(),['disconnects','starts']);assert.equal(report.alerts[0].factor,2);await save('cli-thresholds',report);
  cmd=run(...flags);assert.equal(cmd.status,2);assert.equal(JSON.parse(cmd.stdout).changes.length,0);
  cmd=run('--limit','bad=4');assert.equal(cmd.status,1);assert.match(cmd.stderr,/Invalid threshold/);
});

test('running private monitor emits one opening and one verified clearing for repaired files',async t=>{
  const dir=await temp(t),writer=new HostOperations(dir,{region:'Streaming fixture',build:'cli'});
  const script=fileURLToPath(new URL('../scripts/monitor.mjs',import.meta.url));
  const reader=spawn(process.execPath,[script,'--data',dir,'--follow','--interval','1','--limit','receiptGraceSeconds=0.001'],{stdio:['ignore','pipe','pipe']});
  const lines=[];const output=createInterface({input:reader.stdout});
  output.on('line',line=>lines.push(JSON.parse(line)));let errors='';reader.stderr.on('data',data=>errors+=data.toString());
  async function rows(n){
    const until=Date.now()+8000;
    while(lines.length<n && Date.now()<until && reader.exitCode===null)await wait(30);
    assert.equal(lines.length,n,errors);
  }
  try{
    await rows(1);assert.deepEqual(lines[0].alerts,[]);
    const round=room(11);writer.opened(round);await files(dir,round,2);writer.ended(round);
    await rows(2);assert.deepEqual(lines[1].changes.map(x=>x.state),['opened']);assert.equal(lines[1].alerts[0].resultCount,2);
    await wait(2200);assert.equal(lines.length,2);
    await files(dir,round,1);await rows(3);assert.deepEqual(lines[2].changes.map(x=>x.state),['cleared']);assert.deepEqual(lines[2].alerts,[]);
    assert(!JSON.stringify(lines).includes('PRIVATE_HASH'));await save('follow-stream',{fixture:'Private local CLI, actual duplicate terminal ledger, then repaired on disk. Three reports over continuous polling.',reports:lines});
  }finally{
    if(reader.exitCode===null&&reader.signalCode===null){const exited=once(reader,'exit');reader.kill('SIGTERM');await exited;}
    output.close();writer.close([]);
  }
});

test('observed step-rate threshold noise keeps one incident open until measurable recovery',async t=>{
  const dir=await temp(t);let now=boundary;const writer=new HostOperations(dir,{region:'step fixture',build:'cli',now:()=>now});
  t.after(()=>writer.close([]));const sequence=[];
  for(const [slowSteps,steps] of [[196,19203],[192,19204],[194,19203],[187,19203],[170,19203]]){
    now+=301000;Object.assign(writer.counts,{steps,slowSteps});writer.flush([]);
    const report=await inspectOperations([dir],{now});sequence.push({slowSteps,steps,active:report.alerts.length,changes:report.changes.map(a=>a.state)});
  }
  assert.deepEqual(sequence.map(r=>r.active),[1,1,1,1,0]);assert.deepEqual(sequence.flatMap(r=>r.changes),['opened','cleared']);
  await save('step-recovery-margin',{method:'First four cycle counts are from a live 4288 series. Last count is a controlled recovery below the 0.9% clear threshold.',sequence});
});
