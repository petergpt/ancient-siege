import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,snapshot,snapshotFrame} from '../game/core.js';
import {readInput,seatPlayer} from '../server/protocol.js';
import {delayedObserverView} from './observer-harness.js';

test('XP input extends only the Loadout wire command; Regular still ignores unknown fields',()=>{
  const movement={seq:17,mz:1},choice={...movement,xpChoice:'primary',xpGrant:1};
  for(const variant of [undefined,'regular','lane-camp','tower-race']){
    assert.deepEqual(readInput(choice,variant),readInput(movement,variant));
    assert.deepEqual(readInput({...choice,xpGrant:'1'},variant),readInput(movement,variant));
  }
  assert.equal(readInput(choice,'loadout').xpGrant,1);
  assert.equal(readInput({...choice,xpGrant:'1'},'loadout'),null);
});

test('six-seat-side Loadout delayed output hides both modern push records and optional equipment records',()=>{
  const game=createGame({mode:'private',variant:'loadout',roster:'6v6',seed:74});
  assert.equal(game.players.length,12);
  for(const p of game.players)seatPlayer(game,{playerId:p.id,ack:0},true);
  Object.assign(game,{time:12,phase:'live'});
  for(const p of game.players){
    p.utility.push('armor');p._armorRemaining=9;
    p._campDressing={amount:7,at:game.time};
    p._pushReceipts=[{kind:'opening',before:100,delta:100,balance:200}];
    p.fieldChannel={id:'camp-dressing-1',action:'take',start:12,end:12.75};
  }
  game.field.push({id:'camp-dressing-1',kind:'pickup',type:'dressing',x:0,y:0,z:0,expires:30});
  const frame=snapshotFrame(game);
  for(const p of game.players){
    const rows=snapshot(game,p.id,frame).players;
    for(const key of ['campDressing','armorRemaining','matchXp','pushReceipts']){
      assert.deepEqual(rows.filter(row=>row[key]!==undefined).map(row=>row.id),[p.id],key);
    }
    assert(rows.every(row=>row.id===p.id || row.fieldChannel?.id!=='camp-dressing-1'));
  }
  const delayed=delayedObserverView(game,frame);
  assert.equal(delayed.players.length,12);
  for(const key of ['camp-dressing-1','armorRemaining','packHeal','campDressing','matchXp','pushReceipts','openingPush','towerPush']){
    assert(!JSON.stringify(delayed).includes(key),key);
  }
});
