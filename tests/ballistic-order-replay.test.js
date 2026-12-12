import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createGame,setInput,stepGame,MAP_REVISION} from '../game/core.js';
import {archiveBuild,BUILD} from '../server/build.js';
import {review} from '../server/replay-reader.js';
import {STEP,seatPlayer} from '../server/protocol.js';

test('sparse shot and impact order replays exactly while an omitted, duplicated or reordered event fails review',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'siege-ballistic-order-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  archiveBuild(directory);
  const options={seed:321,mode:'private'},game=createGame(options),rows=[];
  const record=(type,data)=>rows.push({tick:game.tick,type,data});
  const matchId='b19eaf7730f1000030000001',file=join(directory,matchId+'.ndjson');
  record('header',{matchId,build:BUILD,options,step:STEP,mapRevision:MAP_REVISION});
  const slot={playerId:'p0',ack:-1,name:'Finch',connected:true};seatPlayer(game,slot,true);record('seat',slot);
  let last=0;
  while(game.time<2){
    const input={seq:game.tick+1,yaw:.78,pitch:.03,fire:game.time>=0&&game.tick%52===0};
    if(game.tick===0)input.buy='scatter';
    setInput(game,'p0',input);record('input',{playerId:'p0',input});
    stepGame(game,STEP);
    for(const e of game.events)if(e.id>last){record('event',e);last=e.id;}
  }
  record('result',{winner:null,reason:'host-reset'});
  const write=items=>writeFile(file,items.map((row,i)=>JSON.stringify({...row,seq:i+1})).join('\n')+'\n');
  await write(rows);
  const full=await review(file);
  assert.ok(full.counts.shot>=2);assert.equal(full.events,game.eventCount);assert.ok(last>full.events+750);
  const hitIndex=rows.findIndex(r=>r.type==='event'&&r.data.type==='shot');
  const at=rows[hitIndex];assert.equal(at.data.weapon,'scatter');
  const missing=rows.toSpliced(hitIndex,1);await write(missing);await assert.rejects(review(file),/Missing event/);
  const duplicate=rows.toSpliced(hitIndex,0,at);await write(duplicate);await assert.rejects(review(file),/repeated event/);
  const sameTick=rows.findIndex((r,i)=>i>0&&r.type==='event'&&rows[i-1].type==='event'&&r.tick===rows[i-1].tick);
  assert.ok(sameTick>0);
  const reordered=rows.toSpliced(sameTick-1,2,rows[sameTick],rows[sameTick-1]);await write(reordered);
  await assert.rejects(review(file),/Out-of-order/);
});
