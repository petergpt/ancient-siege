import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,snapshot} from '../game/core.js';
import {heightAt,canStand} from '../game/map.js';
import {towerFaceVisible} from '../game/tower-window.js';
import {seatPlayer} from '../server/protocol.js';

function approach(joinAt=0) {
  const game=createGame({mode:'practice'});
  game.time=joinAt;game.phase='live';
  const p=game.players[0],tower=game.siegeLanes[1].mid.towers[0];
  const seat={playerId:p.id,ack:-1};
  seatPlayer(game,seat,true);
  for(let n=0;n<360;n++){
    const direction=n*Math.PI/180,dx=20*Math.cos(direction),dz=20*Math.sin(direction);
    const x=tower.x-dx,z=tower.z-dz;
    if(!canStand(x,z,.36,game.structures,p.team))continue;
    Object.assign(p,{x,z,y:heightAt(x,z),yaw:Math.atan2(dx,-dz)});
    if(towerFaceVisible(game,p,tower))break;
  }
  assert(towerFaceVisible(game,p,tower));
  const escort={id:'escort',type:'ranged',kind:'creep',hp:55,maxHp:55,team:p.team,lane:'mid',x:tower.x+2,y:tower.y,z:tower.z};
  game.creeps.push(escort);
  const ownerRow=(viewer=p)=>snapshot(game,viewer.id).players.find(r=>r.id===p.id);
  const hit=(time,raw=30)=>{game.time=time;game.tick=Math.round(time*64);return game.damage(tower,raw,p,'rifle');};
  return {game,p,tower,seat,escort,ownerRow,hit};
}
test('tower push announces before each window and reconciles personal damage and clipped payments',()=>{
  const {game,p,ownerRow,hit}=approach();
  game.time=180;
  assert.deepEqual(ownerRow().towerPush,{start:180,until:360,eligibleAt:183,damage:0,awarded:0,completedAt:null});
  p.credits=5980;
  assert.equal(hit(182),10);assert.equal(ownerRow().towerPush.damage,0);
  assert.equal(hit(183),10);assert.equal(ownerRow().towerPush.damage,10);
  hit(184);hit(185);hit(186);
  assert.deepEqual(ownerRow().pushReceipts,[{kind:'tower',start:180,tick:185*64,at:185,before:5980,delta:20,balance:6000}]);
  assert.equal(ownerRow().towerPush.damage,25);
  const peer=ownerRow(game.players[1]);
  assert.equal(peer.pushReceipts,undefined);assert.equal(peer.towerPush,undefined);
  hit(361);assert.equal(ownerRow().towerPush.damage,0);
  p.credits=400;
  hit(363,100);
  assert.equal(ownerRow().towerPush.awarded,50);
  assert.deepEqual(ownerRow().pushReceipts.map(r=>r.balance),[6000,450]);
  assert(!game.events.some(e=>e.type==='credits'));
});
test('late joins get notice, blocked, grace-only and unwitnessed damage do not advance the offer',()=>{
  const {game,p,tower,escort,hit,ownerRow}=approach(294);
  assert.equal(ownerRow().towerPush.eligibleAt,297);
  hit(295);assert.equal(ownerRow().towerPush.damage,0);
  p.yaw+=Math.PI;hit(298);p.yaw-=Math.PI;
  p.flashUntil=300;hit(299);
  escort.hp=0;assert.equal(hit(301),10);
  assert.equal(hit(304),0);assert.equal(ownerRow().towerPush.damage,0);
  escort.hp=55;p.flashUntil=0;
  tower.hp=24;hit(305,200);
  assert.equal(ownerRow().towerPush.damage,24);
  assert(!ownerRow().pushReceipts);
  game.time=2400;assert.equal(ownerRow().towerPush,undefined);
});
test('a lethal eligible hit pays after the existing team destruction grant',()=>{
  const {p,tower,hit,ownerRow}=approach();
  p.credits=5910;tower.hp=25;
  assert.equal(hit(190,100),25);
  assert.deepEqual(ownerRow().pushReceipts.map(r=>[r.before,r.delta,r.balance]),[[6000,0,6000]]);
  assert.equal(ownerRow().towerPush.damage,25);
});
