// Completed private recordings are reconstructed in a worker. Each four-second chunk
// starts with a complete state so random access never requires decoding an earlier chunk.
import { createHash } from 'node:crypto';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { mkdir, mkdtemp, rename, rm, readFile, stat } from 'node:fs/promises';
import { writeFileSync, createReadStream } from 'node:fs';
import { dirname, basename, join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { review } from './replay-reader.js';
import {privatePickupId} from '../game/lane-ammo.js';
import { createWireEncoder, encodeState, applyStateDelta } from '../game/wire.js';

const INTERVAL=8, CHUNK_TICKS=256, VERSION=4;
const fingerprint=s=>({sourceBytes:s.size,sourceMtime:s.mtimeMs});
const pathFor=(file,source)=>join(dirname(file),'poses',basename(file,'.ndjson'),
  'v'+VERSION+'-'+source.sourceBytes+'-'+Math.trunc(source.sourceMtime*1000));
const round=n=>Math.round(n*1000)/1000;
const keys=s=>s.split(' ');
const playerKeys=keys('id name kind role faction team callsign kills deaths hp maxHp x y z yaw pitch vx vz crouched weapon slot scoped speed reloadUntil drawUntil lastFired lastDamaged toolReadyAt aegisUntil hornUntil flashUntil rearmUntil respawnAt grounded connected rushUntil guardUntil');
const unitKeys=keys('id kind type team lane x y z yaw hp maxHp amplified vanguard lastFired windupEnd rushUntil guardUntil');
const buildingKeys=keys('id kind type team lane tier x y z yaw radius hp maxHp shieldOpen targetId lastFired');
const siteKeys=keys('id name kind type x y z yaw team hp maxHp ends charges ownerTeam pit pendingPit active state spawnAt readyAt windup respawnAt stock amount charge radius side effect preview previewAt owner darkUntil activeUntil flareUntil progress expires windupEnd attack windupUntil');
const effectKeys=keys('id kind type team owner x y z vx vy vz yaw radius ends expires born started active start until toX toY toZ burst burstAt');
const beaconKeys=[...effectKeys,'starts'];
const socketKeys=keys('id team kind type x y z exposed shieldOpen graceEnd reason armedAt fuseEnd armedBy ancientHp ancientMaxHp ancientPhase ancientAwaitingWave');
const channelKeys=keys('actor playerId type start end ends until');
const eventKeys=keys('id type tick t actor player target weapon team x y z dx dy dz toX toY toZ material attack kind socket cause entity action fuseEnd');
const presentation=new Set(keys('shot impact hitmarker reload equip throw explosion blast flash pop plant_start defuse_start channel_cancel planted defused detonation structure_destroyed elimination field_attack boss_attack boss-defeated boss-windup camp-bolt tower_shot creep_attack burst tool horn_used aegis_claimed aegis_spent aegis_reform gate_flare'));
function select(row,fields){
  const out={};
  for(const key of fields){
    const value=row[key];
    if(typeof value==='number'){if(Number.isFinite(value))out[key]=round(value);}
    else if(typeof value==='string'||typeof value==='boolean')out[key]=value;
  }
  return out;
}
function stateAt(g,h){
  return {tick:g.tick,time:g.time,phase:g.phase,result:g.result,riverBell:g.phase==='live'&&g.riverBell?{...g.riverBell}:null,factions:h.factions||g.options.factions,
    players:g.players.map(p=>({...select(p,playerKeys),alive:p.hp>0,siegeChannel:!!p.siegeChannel,fieldChannel:!!p.fieldChannel&&!privatePickupId(p.fieldChannel.id),toolChannel:!!p.toolChannel})),
    creeps:g.creeps.map(o=>o._riverBell?{...select(o,unitKeys),bellEngine:true}:select(o,unitKeys)),structures:g.structures.map(o=>select(o,buildingKeys)),
    sockets:g.sockets.map(o=>({...select(o,socketKeys),channel:o.channel?select(o.channel,channelKeys):null})),
    field:g.field.filter(o=>!o._laneAmmo&&!o._salvage&&!o._crest&&o.type!=='dressing').map(o=>select(o,siteKeys)),effects:g.effects.map(o=>({...select(o,o.kind==='beacon'?beaconKeys:effectKeys),...(Array.isArray(o.limits)?{limits:o.limits}:{})})),
    events:g.events.filter(e=>e.t>g.time-.45 && presentation.has(e.type)).map(e=>select(e,eventKeys))};
}
async function generate(file){
  const source=await stat(file),dest=pathFor(file,fingerprint(source));
  await mkdir(dirname(dest),{recursive:true,mode:0o700});
  const stage=await mkdtemp(join(dirname(dest),'.pending-'));
  const trackHash=createHash('sha256');
  let packets=[],encoder,part=-1,count=0,total=0,maxChunkBytes=0,frames=0,firstTick,startTime,finalTime,header,roster;
  function flush(){
    if(!packets.length)return;
    const data=gzipSync('['+packets.join(',')+']',{level:4});
    writeFileSync(join(stage,part+'.json.gz'),data,{mode:0o600});
    trackHash.update(data);maxChunkBytes=Math.max(maxChunkBytes,data.length);
    total+=data.length;count++;packets=[];
  }
  try{
    const report=await review(file,{sampleEvery:INTERVAL,onSample(g,h,runtime,terminal){
      header??=h;
      if(firstTick===undefined){
        firstTick=g.tick;startTime=g.time;
        const {LIMIT,PATHS,OBSTACLES,LANDMARKS,heightAt,riverDistance}=runtime.map;
        const size=64,heights=[],river=[];
        for(let z=0;z<=size;z++)for(let x=0;x<=size;x++){
          const wx=LIMIT*(x*2/size-1),wz=LIMIT*(z*2/size-1);
          heights.push(round(heightAt(wx,wz)));river.push(Math.abs(riverDistance(wx,wz))<5?1:0);
        }
        const geometry={limit:LIMIT,size,heights,river,roads:PATHS.map(p=>({kind:p.kind,points:p.points.map(q=>[round(q.x),round(q.z)])})),
          obstacles:OBSTACLES.map(o=>select(o,keys('id buildingId type x y z r h halfX halfZ'))),
          sites:LANDMARKS.filter(o=>['pit','chasm','gate'].includes(o.kind)).map(o=>select(o,keys('kind name x z')))};
        writeFileSync(join(stage,'geometry.json.gz'),gzipSync(JSON.stringify(geometry)),{mode:0o600});
      }
      const index=Math.floor(g.tick/CHUNK_TICKS);
      if(index!==part){flush();part=index;encoder=createWireEncoder();}
      const state=stateAt(g,h);
      if(terminal){state.result=terminal;state.phase='ended';finalTime=g.time;}
      packets.push(JSON.stringify(encodeState(encoder,state)));
      roster=state.players.map(({id,team,name,role})=>({id,team,name,role}));frames++;
    }});
    flush();
    const m={version:VERSION,matchId:header.matchId,build:header.build,mapRevision:header.mapRevision,
      visualVersion:header.visualVersion??null,step:header.step,interval:INTERVAL,chunkTicks:CHUNK_TICKS,chunks:count,frames,bytes:total,maxChunkBytes,poseSha256:trackHash.digest('hex'),startTime,finalTime,finalTick:report.ticks,
      result:report.result,verifiedEvents:report.events,verifiedInputs:report.inputs,roster,sourceBytes:source.size,sourceMtime:source.mtimeMs};
    if(header.matchId!==basename(file,'.ndjson'))throw Error('Replay ID differs from file');
    writeFileSync(join(stage,'manifest.json'),JSON.stringify(m),{mode:0o600});
    const end=await stat(file);
    if(end.size!==source.size||end.mtimeMs!==source.mtimeMs)throw Error('Recording changed during review');
    try{await rename(stage,dest);}catch(e){if(!['EEXIST','ENOTEMPTY'].includes(e.code))throw e;}
    return await cached(file);
  }finally{await rm(stage,{recursive:true,force:true});}
}
async function cached(file){
  try{
    const s=await stat(file);
    const data=await readFile(join(pathFor(file,fingerprint(s)),'manifest.json'),'utf8');
    const m=JSON.parse(data);
    if(m.version!==VERSION||m.sourceBytes!==s.size||m.sourceMtime!==s.mtimeMs)throw Error('Cached replay does not match recording');
    return m;
  }catch(e){if(e.code==='ENOENT')return null;throw e;}
}
function runWorker(job){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./replay-poses.js',import.meta.url),{workerData:{replayJob:job},execArgv:[]});
    worker.once('message',message=>message.error?reject(Error(message.error)):resolve(message.value));
    worker.once('error',reject);
    worker.once('exit',code=>reject(Error('Replay worker exited before completion ('+code+')')));
  });
}
const running=new Map();
export async function preparePoses(file){
  const existing=await cached(file);
  if(existing)return existing;
  if(running.has(file))return running.get(file);
  if(running.size>=2)throw Object.assign(Error('Replay processing busy. Try again shortly.'),{status:429});
  const task=runWorker({type:'track',file}).finally(()=>running.delete(file));
  running.set(file,task);return task;
}
// Host investigations can inspect an exact authority tick between presentation samples.
export async function readExactPose(file,manifest,tick){
  if(!Number.isSafeInteger(tick)||tick<0||tick>manifest.finalTick)throw Error('Replay tick outside match');
  if(tick%manifest.interval===0||tick===manifest.finalTick)return readPose(file,manifest,tick);
  return runWorker({type:'exact',file,tick});
}
if(!isMainThread && workerData?.replayJob){
  const {type,file,tick}=workerData.replayJob;
  try{
    let value;
    if(type==='track')value=await generate(file);
    if(type==='exact'){
      await review(file,{sampleEvery:1,onSample(g,h){
        if(g.tick===tick)value=stateAt(g,h);
      }});
      if(!value)throw Error('Replay tick outside match');
    }
    parentPort.postMessage({value});
  }catch(e){parentPort.postMessage({error:e.message});}
}
export async function readPose(file,m,tick){
  const i=Math.floor(tick/m.chunkTicks);
  const packets=JSON.parse(gunzipSync(await readFile(join(pathFor(file,m),i+'.json.gz'))));
  let state=null;
  for(const p of packets){
    const next=p.type==='state'?p.state:applyStateDelta(state,p.delta);
    if(next.tick>tick)break;
    state=next;
  }
  return state;
}
export async function servePoses(file,item,res,visualVersion){
  try{
    const m=await preparePoses(file);
    if(!m)throw Error('Recording unavailable');
    if(item==='manifest'){
      const visual=await visualVersion(m.build,m.visualVersion).catch(()=>null);
      return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'private, no-store'}).end(JSON.stringify({...m,visual}));
    }
    if(item!=='geometry'&&(!/^(0|[1-9][0-9]{0,6})$/.test(item)||Number(item)>=m.chunks))return res.writeHead(404).end();
    const chunk=join(pathFor(file,m),item+'.json.gz');
    const s=await stat(chunk);
    res.writeHead(200,{'Content-Type':'application/json','Content-Encoding':'gzip','Content-Length':s.size,'Cache-Control':'private, no-store'});
    createReadStream(chunk).on('error',()=>res.destroy()).pipe(res);
  }catch(e){
    res.writeHead(e.status||503,{'Content-Type':'text/plain','Cache-Control':'no-store'}).end(e.status?e.message:'Verified replay unavailable for this recording.');
  }
}
