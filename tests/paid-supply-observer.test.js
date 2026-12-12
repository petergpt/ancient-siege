import test from 'node:test';
import assert from 'node:assert/strict';
import {delayedObserverView} from './observer-harness.js';
import {seatPlayer} from '../server/protocol.js';
import * as sim from '../game/core.js';
import {tickCombat} from '../game/combat.js';
import {heightAt} from '../game/map.js';

for (const seat of [0,5,10,11]) {
  test('paid supply use at p'+seat+' stays private on the delayed view',()=>{
    const game = sim.createGame({variant:'loadout',mode:'practice',seed:1515314530,...(seat>=10?{roster:'6v6'}:{})});
    Object.assign(game,{phase:'live',time:1,combatPulse:0});
    const owner = game.players[seat];
    const press = cmd => {
      assert(sim.setInput(game,owner.id,{seq:owner.input.seq+1,...cmd}));
      game.tick++;
      game.time+=1/64;
      tickCombat(game,1/64);
    };
    press({buy:['armor','medpack']});
    Object.assign(owner,{x:-52,z:-62,y:heightAt(-52,-62),hp:86,protectionUntil:-1});
    assert.equal(game.damage(owner,4,{kind:'neutral',team:-1}),2);
    for(let i=0;i<128;i++)press({});
    press({throw:'medpack'});
    const frame = sim.snapshotFrame(game);
    const mine = sim.snapshot(game,owner.id,frame).players.find(p=>p.id===owner.id);
    assert.equal(mine.armorRemaining,18);
    assert.equal(mine.packHeal,16);
    const delayed = delayedObserverView(game,frame);
    const row = delayed.players.find(p=>p.id===owner.id);
    assert.equal(row.hp,100);
    assert.equal('armorRemaining' in row,false);
    assert.equal('packHeal' in row,false);
    assert(!game.events.some(e=>'packHeal' in e || 'armorRemaining' in e));
    for(const other of game.players.filter(p=>p!==owner)) {
      const peer = sim.snapshot(game,other.id,frame).players.find(p=>p.id===owner.id);
      assert.equal('armorRemaining' in peer,false);
      assert.equal('packHeal' in peer,false);
    }
    // This fixture's inputs drove the original bot. A new human inherits
    // its equipment, but the previous controller's short heal receipt ends.
    const slot={playerId:owner.id,ack:owner.input.seq};
    seatPlayer(game,slot,true);
    const view=()=>sim.snapshot(game,owner.id).players.find(p=>p.id===owner.id);
    assert.equal(view().armorRemaining,18);
    assert.equal(view().packHeal,undefined);
  });
}

test('resuming the same human seat retains the original heal until it expires',()=>{
  const game=sim.createGame({variant:'loadout',mode:'practice'});
  Object.assign(game,{phase:'live',time:1,combatPulse:0});
  const owner=game.players[5],slot={playerId:owner.id,ack:0};
  seatPlayer(game,slot,true);
  function press(input){
    assert(sim.setInput(game,owner.id,{seq:++slot.ack,...input}));
    game.tick++;game.time+=1/64;tickCombat(game,1/64);
  }
  press({buy:'medpack'});
  Object.assign(owner,{x:-52,z:-62,y:heightAt(-52,-62),hp:94,lastDamaged:-5});
  press({throw:'medpack'});
  const mine=()=>sim.snapshot(game,owner.id).players.find(p=>p.id===owner.id);
  assert.equal(mine().packHeal,6);
  seatPlayer(game,slot,false);seatPlayer(game,slot,true);
  assert.equal(mine().packHeal,6);
  game.time+=1.5;
  assert.equal(mine().packHeal,undefined);
});
