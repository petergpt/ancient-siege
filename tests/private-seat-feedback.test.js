import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,snapshot} from '../game/core.js';
import {adjustWallet,tickCombat} from '../game/combat.js';
import {canStand,heightAt} from '../game/map.js';
import {recordOpeningFinish,recordTowerDamage} from '../game/push-contracts.js';
import {rememberWaveImpact,towerFaceVisible} from '../game/tower-window.js';
import {seatPlayer} from '../server/protocol.js';

function party(){
  const game=createGame({mode:'private',variant:'loadout',seed:1});
  const player=game.players[0],seat={playerId:player.id,ack:-1};
  function join(){seatPlayer(game,seat,true);}
  function leave(){seatPlayer(game,{...seat,vacated:true},false);}
  join();
  return {game,player,join,leave,disconnect:()=>seatPlayer(game,seat,false),
    owner:()=>snapshot(game,player.id).players.find(row=>row.id===player.id)};
}

test('a replacement inherits push progress and capped wallet but sees only their own completions',()=>{
  const {game,player,join,leave,disconnect,owner}=party();
  game.phase='live'; game.time=30;
  const finish=id=>recordOpeningFinish(game,player,{id,team:1},adjustWallet);
  finish('first');
  leave();join();
  assert.equal(owner().openingPush.count,1);
  finish('second');
  assert.equal(owner().openingPush.awarded,100);
  disconnect();join();
  assert.equal(owner().openingPush.awarded,100);
  leave();join();
  assert.equal(owner().openingPush,undefined);
  assert.equal(owner().pushReceipts,undefined);
  finish('third');
  assert.equal(player.credits,3100);

  game.time=190;
  const offer={start:180};
  recordTowerDamage(game,player,offer,15,adjustWallet);
  leave();join();
  assert.equal(owner().towerPush.damage,15);
  game.time+=4;
  recordTowerDamage(game,player,offer,10,adjustWallet);
  assert.equal(owner().towerPush.awarded,50);
  disconnect();join();
  assert.equal(owner().towerPush.awarded,50);
  leave();join();
  assert.equal(owner().towerPush,undefined);
  assert.equal(player.credits,3150);
  assert.equal(player._pushReceipts.length,2);
  game.time=365;
  assert.equal(owner().towerPush.damage,0);
});

test('a private declaration and finished return belong to their maker; an announced incoming pad stays live',()=>{
  const {game,player,join,leave,disconnect,owner}=party(),peer=game.players[2];
  player._lanePlan={actor:player.id,lane:'mid',team:player.team};
  player.spectating=peer.id;
  player.reinforcement={status:'fallback',requested:'mid',destination:'fountain'};
  disconnect();join();
  assert.equal(snapshot(game,peer.id).lanePlans.length,1);
  assert.equal(owner().reinforcement.status,'fallback');
  assert.equal(player.spectating,peer.id);
  leave();
  assert.deepEqual(snapshot(game,peer.id).lanePlans,[]);
  join();
  assert.equal(player.spectating,undefined);
  assert.equal(owner().reinforcement,undefined);
  player.hp=0;player.respawnAt=game.time+1;player.respawnPad='mid';
  const committed={status:'warned',requested:'mid',destination:'mid',respawnAt:player.respawnAt};
  player.reinforcement=committed;player._forwardReservation={lane:'mid',respawnAt:player.respawnAt,warnedAt:game.time};
  leave();join();
  assert.deepEqual(owner().reinforcement,committed);
  assert.equal(player._forwardReservation.lane,'mid');
});

test('wave witnesses and private orb receipts follow their occupant, while an in-flight orb still deals damage',()=>{
  const {game,player,join,leave,disconnect}=party();
  game.phase='live';game.time=90;game.combatPulse=3;
  const tower=game.siegeLanes[1].mid.towers[0],peer=game.players[1];
  for(let i=0;i<64;i++){
    const a=i*Math.PI/32,x=tower.x+Math.sin(a)*8,z=tower.z+Math.cos(a)*8;
    if(!canStand(x,z,.34,game.structures,player.team))continue;
    Object.assign(player,{x,y:heightAt(x,z),z,yaw:Math.atan2(tower.x-x,z-tower.z)});
    if(towerFaceVisible(game,player,tower))break;
  }
  assert(towerFaceVisible(game,player,tower));
  Object.assign(peer,{x:player.x,y:player.y,z:player.z,yaw:player.yaw});
  const escort={id:'escort',kind:'creep',type:'ranged',team:player.team,lane:'mid',hp:55,maxHp:55,x:tower.x+2,y:tower.y,z:tower.z};
  game.creeps.push(escort);
  const row=(viewer=player)=>snapshot(game,viewer.id).structures.find(b=>b.id===tower.id);
  const wave=()=>rememberWaveImpact(game,tower,escort,10);
  const arm=()=>game.effects.push({id:'orb',kind:'orb',team:player.team,owner:player.id,x:tower.x,y:tower.y,z:tower.z,
    resting:true,burst:false,burstAt:game.time,ends:game.time+.05,_contactBuilding:tower.id});
  const burst=()=>{const hp=tower.hp;tickCombat(game,1/64,false);assert.equal(tower.hp,hp-42);};
  wave();assert.equal(row().waveHit.amount,10);assert.equal(row(peer).waveHit.amount,10);
  arm();disconnect();join();burst();assert.equal(row().orbHit.amount,42);
  arm();leave();join();
  assert.equal(row().orbHit,undefined);assert.equal(row().waveHit,undefined);assert.equal(row(peer).waveHit.amount,10);
  burst();assert.equal(row().orbHit,undefined);
  wave();arm();burst();assert.equal(row().waveHit.amount,10);assert.equal(row().orbHit.amount,42);
});
