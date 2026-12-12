// node scripts/quality/measure.mjs <cycle-id> [source-root] [previous-patterns.json]
import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {mkdir,mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {definitions,limitations,playPatterns} from './play-patterns.mjs';

const project=fileURLToPath(new URL('../../',import.meta.url));
const cycles=join(project,'var/quality/cycles');
const instrument=readFileSync(new URL('./play-patterns.mjs',import.meta.url));
export const protocol={version:1,variant:'ancient-assault',seeds:[70142,1041,1151414350],
  method:'5v5-regular-64hz-'+createHash('sha256').update(instrument).digest('hex').slice(0,16)};
const round=n=>Math.round(n*100)/100;
const percent=(n,d)=>d?round(100*n/d):null;

export function aggregate(report){
  const {version,variant,seeds,method,matches}=report;
  const expected=JSON.stringify(protocol.seeds);
  if(version!==protocol.version || variant!==protocol.variant || method!==protocol.method ||
     JSON.stringify(seeds)!==expected || JSON.stringify(matches?.map(m=>m.seed))!==expected ||
     !matches.every(m=>m.result && m.seconds===m.result.time))
    throw Error('Expected a completed patterns.json with matching version, method, variant and seeds');
  const sum=read=>matches.reduce((n,m)=>n+read(m),0);
  const total={seconds:round(sum(m=>m.seconds)),seats:sum(m=>m.lanes.seats),multipleLanes:sum(m=>m.lanes.multiple)};
  for(const [group,keys] of Object.entries({
    waves:['contacted','contested','participants','company','alone','paired','pvp'],
    towers:['windows','answered','unansweredFull','fellBeforeResponse','censoredAtEnd'],
    returns:['deaths','completed','diedAgain','censoredAtEnd'],
  }))for(const key of keys)total[group+'.'+key]=sum(m=>m[group][key]);
  if(!Object.values(total).every(n=>Number.isFinite(n)&&n>=0))throw Error('Invalid patterns counts');
  for(const [name,base] of [['waves.contested','waves.contacted'],['waves.pvp','waves.participants'],
    ['waves.paired','waves.participants'],['towers.answered','towers.windows'],['towers.unansweredFull','towers.windows']])
    total[name+'Pct']=percent(total[name],total[base]);
  // A mean of three per-game percentiles is not a pooled percentile.
  for(const key of ['medianSeconds','p90Seconds']){
    const values=matches.map(m=>m.returns[key]).filter(Number.isFinite);
    total['meanOfMatch.'+key]=values.length?round(values.reduce((a,b)=>a+b,0)/values.length):null;
  }
  return total;
}

const identity=({cycle,build,web})=>({cycle,build,web});
export function review(report,previous){
  const aggregates=aggregate(report),before=previous?aggregate(previous):null;
  const deltas=before&&Object.fromEntries(Object.entries(aggregates).map(([key,n])=>
    [key,n==null||before[key]==null?null:round(n-before[key])]));
  return {...protocol,...identity(report),aggregates,previous:previous?identity(previous):null,deltas,
    interpretation:'Current minus previous. Percent deltas are percentage points. Times average per-match completed-return statistics. Bot behavior cannot establish human enjoyment.'};
}

export async function saveCycle(base,report,summary){
  if(!/^[a-z0-9][a-z0-9_-]*$/.test(report.cycle))throw Error('Invalid cycle ID');
  const out=join(base,report.cycle);
  await mkdir(base,{recursive:true});
  await mkdir(out); // Exclusive even if two measurements race to publish.
  for(const [file,data] of [['patterns',report],['review',summary]])
    await writeFile(join(out,file+'.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
}

async function run(cycle,source=project,previousPath){
  if(!cycle || !/^[a-z0-9][a-z0-9_-]*$/.test(cycle) || process.argv.length>5)
    throw Error('Usage: measure.mjs <cycle-id> [source-root] [previous-patterns.json]');
  if(existsSync(join(cycles,cycle)))throw Error('Cycle already exists: '+cycle);
  const previous=previousPath?JSON.parse(await readFile(previousPath,'utf8')):null;
  if(previousPath)aggregate(previous);
  const root=await realpath(source);
  const load=name=>import(pathToFileURL(join(root,name)).href);
  const {BUILD,buildIdForDirectory}=await load('server/build.js');
  const game=await load('game/core.js');
  const {webManifest}=await load('server/web-release.js');
  // The release helper archives its input. Keep generated assets out of the
  // selected tree and ignore any pinned web version inherited from a host.
  await mkdir(cycles,{recursive:true});
  const scratch=await mkdtemp(join(cycles,'.web-'));
  let manifest;
  try{
    process.env.SIEGE_WEB_ARCHIVE=scratch;
    delete process.env.SIEGE_WEB_VERSION;
    manifest=await webManifest(root);
  }finally{await rm(scratch,{recursive:true,force:true});}
  if(manifest.build!==BUILD)throw Error('Web and authority builds differ');
  const matches=protocol.seeds.map(seed=>playPatterns(seed,2400,game));
  if(buildIdForDirectory(root)!==BUILD)throw Error('Source rules changed during measurement');
  const report={...protocol,cycle,build:BUILD,web:manifest.version,definitions,limitations,matches};
  const summary=review(report,previous);
  await saveCycle(cycles,report,summary);
  console.log(JSON.stringify(summary,null,2));
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  await run(...process.argv.slice(2));
