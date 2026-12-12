import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {openingTracker} from '../client/opening-status.js';
import {createGame,stepGame,setInput,snapshot} from '../game/core.js';
import {createWireEncoder,encodeState,applyStateDelta} from '../game/wire.js';
import {admitInput} from '../server/index.js';
import {archiveBuild,BUILD} from '../server/build.js';
import {MatchLedger} from '../server/ledger.js';
import {readInput,seatPlayer,STEP} from '../server/protocol.js';
import {review} from '../server/replay-reader.js';

const opening=-36*STEP;
const position=p=>[p.x,p.z];
const options={mode:'practice',soloOpening:true,seed:20261005,difficulty:'regular'};
function admit(game,slot,input){
  const queue=[];
  assert(admitInput(queue,readInput(input),game));
  assert(setInput(game,slot.playerId,queue[0]));
  return queue[0];
}

for(const [owner,paid] of [['p0',true],['p7',false]]){
  test((paid?'Paid rifle':'Free pistol')+' waits for its rendered owner, releases one horn and accepts fresh movement and fire at GO',async t=>{
    const game=createGame(options),p=game.players.find(x=>x.id===owner);
    const slot={playerId:owner,name:p.callsign,ack:-1,connected:true};
    const directory=await mkdtemp(join(tmpdir(),'siege-solo-ready-'));
    t.after(()=>rm(directory,{recursive:true,force:true}));
    archiveBuild(directory);
    const record=new MatchLedger(directory,{matchId:'11'.repeat(12),options,step:STEP,build:BUILD});
    const bind=connected=>{
      slot.connected=connected;
      seatPlayer(game,slot,connected);
      record.record(game.tick,'seat',{...slot});
    };
    bind(true);
    let seq=0,lastEvent=0;
    function send(data){
      const accepted=admit(game,slot,{...data,seq:++seq});
      slot.ack=seq;
      record.record(game.tick,'input',{playerId:owner,input:accepted});
    }
    function advance(steps){
      for(let i=0;i<steps;i++){
        stepGame(game,STEP);
        for(const e of game.events)if(e.id>lastEvent){record.record(game.tick,'event',e);lastEvent=e.id;}
      }
    }
    const starts=game.players.map(position);
    send({...(paid?{buy:['rifle']}:{}),mz:1,fire:true,firePress:1,firePressTick:0});
    advance(10);
    const wire=createWireEncoder();
    const scoped=()=>({...snapshot(game,owner),matchId:'test',mode:'practice'});
    const full=encodeState(wire,scoped(),true).state;
    assert.equal(full.soloOpeningPending,true);
    const tracker=openingTracker();
    assert.equal(tracker.sample(full,p,0,'B','es').label,'Preparando despliegue');
    bind(false);advance(192);bind(true);
    assert.deepEqual(game.players.map(position),starts);
    assert.equal(game.combatHistory.length,0);
    assert.equal(game.time,opening);
    assert.equal(game.creeps.length,0);
    assert.equal(p.weapon,paid?'rifle':'pistol');
    assert.equal(p.credits,paid?600:3000);
    assert.equal(game.phase,'assembly');
    const before=game.tick;
    send({soloReady:true,fire:true,firePress:seq+1,firePressTick:game.tick,mz:1});
    advance(10);
    send({soloReady:true,fire:true,firePress:seq,firePressTick:before,mz:1});
    const delta=encodeState(wire,scoped()).delta;
    const seen=applyStateDelta(full,delta);
    assert.equal(seen.soloOpeningPending,false);
    assert.equal(tracker.sample(seen,p,1000,'B','en').clock,'1');
    advance(25);
    assert.equal(game.time,-STEP);
    assert.equal(game.phase,'assembly');
    advance(1);
    assert.equal(game.phase,'live');
    assert.deepEqual(game.events.filter(e=>e.type==='horn').map(e=>[e.t,e.tick]),[[0,before+36]]);
    assert(game.creeps.length>0);
    assert.deepEqual(position(p),starts[game.players.indexOf(p)]);
    assert.equal(p.shotSerial,0);
    assert.equal(tracker.sample(scoped(),p,1500,'B','en').clock,'GO');
    assert(p.drawUntil<=game.time);
    send({mz:1,fire:true,firePress:seq+1,firePressTick:game.tick});
    advance(1);
    assert.notDeepEqual(position(p),starts[game.players.indexOf(p)]);
    assert.equal(p.shotSerial,1);
    assert.equal(p[p.slot].mag,paid?23:14);
    bind(false);advance(4);bind(true);
    assert.equal(game.soloOpeningPending,false);
    assert.equal(game.events.filter(e=>e.type==='horn').length,1);
    assert.equal(p.credits,paid?600:3000);
    await record.finish(game.tick,{winner:null,reason:'host-reset'});
    const replay=await review(record.path,{seats:[owner]});
    assert.equal(replay.events,game.eventCount);
    const restored=replay.terminalSnapshots[owner].players.find(q=>q.id===owner);
    assert.deepEqual([restored.credits,restored.weapon,restored[restored.slot].mag],[p.credits,p.weapon,p[p.slot].mag]);
  });
}
test('only a connected human with a valid new command releases its solo gate; other modes retain their own clocks',()=>{
  for(const mode of ['private','unranked','range','tour','training']){
    const g=createGame({...options,mode});
    assert.equal(g.time,-25);assert.equal(g.soloOpeningPending,false);
    assert.equal('soloOpeningPending' in snapshot(g,'p0'),false);
    seatPlayer(g,{playerId:'p0',ack:-1},true);
    admit(g,{playerId:'p0'},{seq:1,soloReady:true});
    stepGame(g,STEP);
    if(['private','unranked'].includes(mode))assert.equal(g.time,-25+STEP);
    else assert.equal(g.phase,'live');
  }
  const g=createGame(options),slot={playerId:'p0',ack:-1};
  admit(g,slot,{seq:1,soloReady:true});
  seatPlayer(g,slot,false);admit(g,slot,{seq:2,soloReady:true});
  seatPlayer(g,slot,true);
  admit(g,slot,{seq:3,soloReady:'true'});
  assert.equal(setInput(g,'p0',{seq:3,soloReady:true}),false);
  assert.equal(g.soloOpeningPending,true);
});
