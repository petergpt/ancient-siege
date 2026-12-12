// Export a small postmatch factual index. No inputs, chat, names, invite codes,
// credentials or microphone data leave the retained ledger.
import {createReadStream} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createInterface} from 'node:readline';
const [source,dest]=process.argv.slice(2);
if(!source||!dest)throw Error('Usage: node scripts/m3-study/ledger.mjs finished-match.ndjson facts.json');
const stream=createReadStream(source),sha=createHash('sha256'),seats=new Set(),moments=[];
stream.on('data',chunk=>sha.update(chunk));
let header,terminal,gameResult,previous=0;
const keep=new Set(['wave','shield','structure_destroyed','boss-defeated','plant_start','planted','defused','detonation','travel_arrived','result']);
for await(const line of createInterface({input:stream,crlfDelay:Infinity})){
 const r=JSON.parse(line),d=r.data;if(r.seq!==previous+1)throw Error('Ledger sequence gap');previous=r.seq;
 if(r.type==='header')header=d;
 // Keep the two extra seats in 6v6. Dropping p10 and p11 would disguise a
 // twelve-seat recording as a ten-seat recording after export.
 if(r.type==='seat'&&d.connected&&/^p\d+$/.test(d.playerId))seats.add(d.playerId);
 if(r.type==='result'){if(terminal)throw Error('Duplicate terminal record');terminal={tick:r.tick,reason:d.reason,winner:d.winner};}
 if(r.type==='event'&&keep.has(d.type)){
  const fields=['id','type','t','tick','lane','entity','team','defender','tier','socket','wave','open','player','actor','travel'];
  moments.push(Object.fromEntries(fields.filter(k=>d[k]!=null).map(k=>[k,d[k]])));
  if(d.type==='result')gameResult={tick:d.tick,reason:d.reason,winner:d.winner};
 }
}
if(!header||!terminal)throw Error('Requires a finished local match ledger');
// startRound in server/index.js writes roster only for 6v6. An absent
// variant, however, cannot identify a ruleset on a historical recording.
const options=header.options??{};
const facts={schema:'m3-match-facts-2',matchId:header.matchId,build:header.build,web:header.visualVersion,map:header.mapRevision,mode:options.mode,
 variant:typeof options.variant==='string'?options.variant:null,roster:Object.hasOwn(options,'roster')?options.roster:'5v5',
 step:header.step,ledgerSha256:sha.digest('hex'),recordedSeats:[...seats].sort((a,b)=>Number(a.slice(1))-Number(b.slice(1))),terminal,
 resultEventAgrees:gameResult!=null&&gameResult.reason===terminal.reason&&gameResult.winner===terminal.winner&&gameResult.tick===terminal.tick,moments};
await writeFile(dest,JSON.stringify(facts,null,2)+'\n');console.log(facts.matchId,moments.length,'public review anchors');
