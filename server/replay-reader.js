// Stream one recorded match through the exact same simulation and compare all authoritative events.
import fs from 'node:fs';
import { createInterface } from 'node:readline';
import { isDeepStrictEqual } from 'node:util';
import {replayRuntime} from './build.js';

export async function review(file, { seats = [], sampleEvery = 8, onSample } = {}) {
  const lines=createInterface({input:fs.createReadStream(file),crlfDelay:Infinity});
  let runtime, game, header, terminal, lastSeq=0, lastEventId=0, inputs=0, events=0;
  const counts={};
  for await(const line of lines){
    const row=JSON.parse(line);
    if(++lastSeq!==row.seq || terminal)throw Error('Invalid ledger order at '+row.seq);
    if(row.type==='header'){
      if(game)throw Error('Repeated replay header');
      header=row.data;runtime=await replayRuntime(header.build,file);game=runtime.createGame(header.options);continue;
    }
    if(!game || !Number.isSafeInteger(row.tick) || row.tick<game.tick)throw Error('Invalid simulation step at '+row.seq);
    while(game.tick<row.tick){
      if(game.result)throw Error('Input after match end');
      if(onSample && game.tick%sampleEvery===0)onSample(game,header,runtime);
      runtime.stepGame(game,runtime.STEP);
    }
    switch(row.type){
      case 'input': runtime.setInput(game,row.data.playerId,row.data.input);inputs++;break;
      case 'armory-refused':
        if(!runtime.refuseArmoryInput?.(game,row.data.playerId,row.data.seq,row.data.reason))throw Error('Invalid armory admission decision at '+row.seq);
        break;
      case 'planning-input':
        if(!runtime.stoppedPlanningPing(game,row.data.playerId,row.data.input))throw Error('Invalid stopped planning ping at '+row.seq);
        inputs++;break;
      case 'neutral':
      case 'seat': runtime.seatPlayer(game,row.data,row.data.connected);break;
      case 'role-swap':
        if(!runtime.exchangeRoles(game,row.data))throw Error('Invalid assembly role exchange at '+row.seq);
        break;
      case 'finish-training':
      case 'forfeit': game.end(row.data);break;
      case 'event': {
        const e=game.events.find(e=>e.id===row.data.id);
        if(!e || !isDeepStrictEqual(JSON.parse(JSON.stringify(e)),row.data))throw Error('Event mismatch '+row.data.id+' at tick '+row.tick);
        if(e.id<=lastEventId)throw Error('Out-of-order or repeated event '+e.id);
        lastEventId=e.id;events++;counts[e.type]=(counts[e.type]||0)+1;break;
      }
      case 'result': {
        if(game.result && !isDeepStrictEqual(game.result,row.data))throw Error('Mismatched result');
        if(!game.result && !['service-shutdown','host-reset','assembly-disconnect','practice-left'].includes(row.data.reason))throw Error('Simulation did not produce result');
        // Archived rules used contiguous IDs. New rules reserve private ballistic
        // order without emitting dummy records, so compare the actual count.
        const expected=game.eventCount??(game.events.at(-1)?.id??0);
        if(expected!==events)throw Error('Missing event in ledger');
        terminal=row.data;break;
      }
      default: throw Error('Unknown record '+row.type);
    }
  }
  if(!terminal)throw Error('No terminal result');
  if(onSample)onSample(game,header,runtime,terminal);
  const result = {matchId:header.matchId,build:header.build,ticks:game.tick,inputs,events,counts,result:terminal};
  if(seats.length)result.terminalSnapshots=Object.fromEntries(seats.map(id=>[id,runtime.snapshot(game,id)]));
  return result;
}
