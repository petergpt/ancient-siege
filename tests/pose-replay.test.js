import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createGame,stepGame,setInput,MAP_REVISION} from '../game/core.js';
import {BUILD,archiveBuild} from '../server/build.js';
import {hashToken,writeReceipt} from '../server/ledger.js';
import {STEP,seatPlayer} from '../server/protocol.js';
import {preparePoses,readPose,readExactPose} from '../server/replay-poses.js';
import {createSiegeServer} from '../server/index.js';
import {retain} from '../server/support.js';

const id='11223344556677889900aabb';
async function fixture(t,mode='practice',variant){
  const dir=await mkdtemp(join(tmpdir(),'siege-track-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  archiveBuild(dir);
  const options={seed:117,mode,...(variant?{variant}:{})},g=createGame(options),rows=[],exact=new Map();
  const add=(type,data)=>rows.push({seq:rows.length+1,tick:g.tick,type,data});
  add('header',{matchId:id,build:BUILD,options,step:STEP,mapRevision:MAP_REVISION});
  const slot={playerId:'p0',name:'Circuit',ack:-1,connected:true};seatPlayer(g,slot,true);add('seat',slot);
  let ev=0;
  while(g.tick<=520){
    const input={seq:g.tick+1,yaw:g.tick<256?.68:1.34,pitch:.04,mx:.4,mz:.85};
    setInput(g,'p0',input);add('input',{playerId:'p0',input});
    if([0,248,249,256,512,520].includes(g.tick))exact.set(g.tick,{...g.players[0]});
    stepGame(g,STEP);
    for(const e of g.events)if(e.id>ev){add('event',e);ev=e.id;}
  }
  const result={reason:'host-reset',winner:null};add('result',result);
  const file=join(dir,id+'.ndjson');await writeFile(file,rows.map(x=>JSON.stringify(x)).join('\n')+'\n');
  return {dir,file,rows,exact,result};
}
test('Ancient Assault replay poses preserve the public objective and omit private wave identities',async t=>{
  const {file}=await fixture(t,'private','ancient-assault');
  const manifest=await preparePoses(file);
  const initial=await readPose(file,manifest,0);
  assert.equal(initial.sockets.length,2);
  for(const site of initial.sockets){
    assert.equal(site.ancientHp,site.ancientMaxHp);
    assert(site.ancientHp>0);
    assert.equal(site.ancientPhase,'whole');
    assert.equal(site.ancientAwaitingWave,false);
    assert(!Object.keys(site).some(key=>key.startsWith('_')));
  }
});
test('seekable chunks reconstruct locally named authority poses across boundaries and an off-cadence terminal tick',async t=>{
  const {dir,file,exact,result}=await fixture(t);
  const [m,again]=await Promise.all([preparePoses(file),preparePoses(file)]);
  assert.deepEqual(m,again);assert.equal(m.chunks,3);assert.equal(m.frames,67);assert.equal(m.finalTick,521);
  assert.equal(m.verifiedInputs,521);assert.equal(m.roster[0].name,'Circuit');
  for(const tick of [512,248,256,0,520,248]){
    const state=await readPose(file,m,tick),p=state.players[0],raw=exact.get(tick);
    assert.equal(state.tick,tick);assert.equal(state.players.length,10);
    for(const key of ['x','y','z','yaw','pitch'])assert.ok(Math.abs(raw[key]-p[key])<=.00051);
    assert.equal(p.input,undefined);assert.equal(state.events.some(e=>e.type==='purchase'),false);
  }
  const between=await readExactPose(file,m,249);
  assert.equal(between.tick,249);assert.ok(Math.abs(between.players[0].x-exact.get(249).x)<.00051);
  assert.deepEqual((await readPose(file,m,521)).result,result);
  await rm(join(dir,'poses',id),{recursive:true});
  const rebuilt=await preparePoses(file);
  assert.match(rebuilt.poseSha256,/^[a-f0-9]{64}$/);assert.equal(rebuilt.poseSha256,m.poseSha256);
  assert.ok(rebuilt.maxChunkBytes<rebuilt.bytes);
});
test('unfinished, mismatched and corrupt archives cannot publish spectator tracks',async t=>{
  const {file,rows}=await fixture(t),save=()=>writeFile(file,rows.map(x=>JSON.stringify(x)).join('\n')+'\n');
  const final=rows.pop();await save();await assert.rejects(preparePoses(file),/No terminal result/);
  rows.push(final);const e=rows.find(r=>r.type==='event');e.data={...e.data,forged:true};await save();
  await assert.rejects(preparePoses(file),/Event mismatch/);
  rows[0].data.build='f'.repeat(16);await save();await assert.rejects(preparePoses(file),/Verified archive required/);
});
test('participant-only postmatch access survives restart, excludes live seats and expires all derived poses',async t=>{
  const {dir,file,result}=await fixture(t),service=createSiegeServer({directory:dir}),address=await service.listen(0,'127.0.0.1');
  try{
    const url='http://127.0.0.1:'+address.port+'/api/replays/'+id+'/poses/',headers={authorization:'Bearer participant'};
    for(const item of ['manifest','geometry','0'])assert.equal((await fetch(url+item,{headers})).status,404);
    await writeReceipt(dir,id,{members:[hashToken('participant')],finishedAt:Date.now()-35*86400000,result});
    for(const item of ['manifest','geometry','0']){
      assert.equal((await fetch(url+item)).status,404);
      assert.equal((await fetch(url+item,{headers:{authorization:'Bearer outsider'}})).status,404);
    }
    const response=await fetch(url+'manifest',{headers}),m=await response.json();
    assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);
    const chunk=await fetch(url+'1',{headers});assert.equal(chunk.headers.get('content-encoding'),'gzip');assert.equal((await chunk.json())[0].state.tick,256);
    assert.equal((await fetch(url+m.chunks,{headers})).status,404);
    const geo=await(await fetch(url+'geometry',{headers})).json();assert.ok(geo.roads.length>=3&&geo.obstacles.length>20);
    await retain(dir,{apply:true});await assert.rejects(stat(join(dir,'poses',id)),e=>e.code==='ENOENT');
    assert.equal((await fetch(url+'0',{headers})).status,404);
  }finally{await service.close();}
});

test('a field drill preserves its own match clock across the assembly-time jump',async t=>{
  const {file}=await fixture(t,'tour'),m=await preparePoses(file);
  const terminal=await readPose(file,m,m.finalTick);
  assert.ok(m.finalTime>0);assert.equal(m.finalTime,terminal.time);
  assert.notEqual(m.startTime+m.step*m.finalTick,m.finalTime);
});
