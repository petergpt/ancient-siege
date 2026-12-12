import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame, snapshot} from '../game/core.js';
import {heightAt} from '../game/map.js';
import {laneBounty} from '../game/combat.js';
import {seatPlayer} from '../server/protocol.js';

function opening(mode='practice'){
  const game=createGame({mode});
  game.phase='live';
  game.time=15;
  const owner=game.players[0], ally=game.players[1], enemy=game.players[5];
  const seat={playerId:owner.id,ack:-1};
  seatPlayer(game,seat,true);
  for(const [player,z] of [[owner,3],[ally,4],[enemy,-10]]) {
    Object.assign(player,{x:0,y:heightAt(0,z),z,yaw:0,pitch:0});
  }
  function finish(id,by=owner,changes={}) {
    const target={id,kind:'creep',type:'melee',hp:10,maxHp:100,team:1,lane:'mid',x:0,y:heightAt(0,0),z:0,...changes};
    game.creeps.push(target);
    game.damage(target,10,by,'pistol');
    return target;
  }
  function view(viewer=owner){
    return snapshot(game,viewer.id).players.find(row=>row.id===owner.id).openingPush;
  }
  return {game,owner,ally,enemy,seat,finish,view};
}

test('opening push pays once after two different direct identified lane finishes',()=>{
  const {game,owner,ally,enemy,finish,view}=opening();
  const starting=owner.credits, allyStart=ally.credits;
  assert.deepEqual(view(),{count:0,until:180,awarded:0,completedAt:null});
  finish('first');
  assert.equal(view().count,1);
  game.time=17;
  finish('second');
  assert.deepEqual(view(),{count:2,until:180,awarded:100,completedAt:17});
  finish('third');
  assert.equal(owner.credits,starting+45+100);
  assert.equal(ally.credits,allyStart+45);
  assert.equal(view(ally),undefined);
  assert.equal(view(enemy),undefined);
  const payments=game.events.filter(e=>e.type==='credits' && e.actor===owner.id);
  assert.deepEqual(payments.map(e=>[e.reason,e.delta]),Array(3).fill(['Lane bounty',15]));
  assert.equal(game.events.some(e=>JSON.stringify(e).includes('openingPush')),false);
});

test('the ordinary bounty settles before a private capped, partial or zero bonus',()=>{
  for(const [balance,award] of [[5880,90],[5968,2],[5990,0],[6000,0]]){
    const {owner,finish,view}=opening();
    owner.credits=balance;
    finish('one');finish('two');
    assert.equal(view().awarded,award);
    assert.equal(view().count,2);
    assert.equal(owner.credits,6000);
  }
});

test('shares, bot occupants, hidden finishes and expired opportunities give no progress',()=>{
  const {game,owner,ally,finish,view}=opening();
  finish('shared',ally);
  owner.yaw=Math.PI;
  finish('hidden');
  owner.yaw=0;
  owner.flashUntil=game.time+1;
  finish('flashed');
  owner.flashUntil=0;
  owner.bot=true;
  finish('by-bot');
  owner.bot=false;
  game.time=179.984375;
  assert.equal(view().count,0);
  const first=finish('valid');
  laneBounty(game,[owner],first,owner);
  assert.equal(view().count,1);
  game.time=180;
  finish('too-late');
  assert.equal(view(),undefined);
  assert.equal(owner._openingPush.units.length,1);
  for(const mode of ['tour','range','training']){
    const arm=opening(mode);
    arm.finish('one');arm.finish('two');
    assert.equal(arm.view(),undefined);
    assert.equal(arm.owner._openingPush,undefined);
  }
});

test('an authenticated reconnect retains progress, while a fresh match starts empty',()=>{
  const {game,owner,ally,seat,finish,view}=opening('private');
  finish('one');
  seatPlayer(game,seat,false);
  assert.equal(view(),undefined);
  seatPlayer(game,seat,true);
  assert.equal(view().count,1);
  owner.hp=0;owner.spectating=ally.id;
  assert.equal(view(),undefined);
  owner.hp=100;
  finish('two');
  assert.equal(view().awarded,100);
  assert.equal(opening('private').view().count,0);
});
