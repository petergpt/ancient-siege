import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame, setInput, snapshot} from '../game/core.js';
import {eyeHeight, WEAPONS} from '../game/combat.js';
import {nearbyFieldAction} from '../game/equipment-interaction.js';
import {tickField} from '../game/field.js';
import {heightAt} from '../game/map.js';
import {tickSiege} from '../game/siege.js';
import {overheadFieldState} from '../client/overhead-visibility.js';

const dt=1/64;
function place(body,x,z){
  Object.assign(body,{x,z,y:heightAt(x,z)});
}
function fixture(){
  const g=createGame({mode:'practice',difficulty:'regular',seed:1416425142});
  Object.assign(g,{time:20,tick:1280,phase:'live'});
  tickSiege(g,0);
  const caster=g.creeps.find(c=>c.team===0&&c.lane==='mid'&&c.type==='ranged');
  const player=g.players[7],ally=g.players[6];
  place(caster,-9.76,8.09);
  place(player,caster.x+1,caster.z);
  player.sidearm.reserve=58;
  g.damage(caster,caster.hp,player,'pistol');
  const item=g.field.find(f=>f.name==='Lane ammo case');
  assert(item);
  return {g,caster,player,ally,item};
}
function advance(g,ticks){
  for(let n=0;n<ticks;n++){g.tick++;g.time+=dt;tickField(g,dt);}
}
function hold(g,p){
  assert(setInput(g,p.id,{seq:p.input.seq+1,interact:true}));
}
const claims=g=>g.events.filter(e=>e.type==='ammo_claimed');

test('a personal ranged finish exposes an opaque case only to participants who can see it',()=>{
  const {g,caster,player,ally,item}=fixture();
  assert.equal(item.y,heightAt(caster.x,caster.z));
  assert.equal(item.expires,g.time+20);
  assert(g.events.some(e=>e.type==='field-drop'&&e.entity===item.id));
  const [x,z]=[player.x,player.z];
  player.yaw=-Math.PI/2;
  player.pitch=Math.atan2(item.y+.16-player.y-eyeHeight(player),1);
  const state=snapshot(g,player.id),owner=state.players.find(p=>p.id===player.id);
  const row=state.field.find(r=>r.id===item.id);
  assert.deepEqual(Object.keys(row).sort(),['charge','id','kind','name','team','type','x','y','z']);
  assert(!row.id.includes(caster.id));assert.equal(row.team,-1);
  assert(!state.events.some(e=>e.type==='field-drop'&&e.entity===row.id));
  assert.equal(nearbyFieldAction(state,owner,WEAPONS)?.id,row.id);
  const eye={x,y:player.y+eyeHeight(player),z,yaw:player.yaw,pitch:player.pitch,fov:80,aspect:16/9};
  const overhead=opaque=>overheadFieldState({...state,matchId:'test'},player.id,{eye,now:0,receivedAt:0,ownView:true,opaqueAt:()=>opaque});
  assert(overhead(false).field.some(f=>f.id===row.id&&f.charge===1));
  assert(!overhead(true).field.some(f=>f.id===row.id));

  hold(g,player);advance(g,1);
  assert.equal(player.fieldChannel.id,row.id);
  place(ally,60,-60);
  assert(!JSON.stringify(snapshot(g,ally.id)).includes(row.id));
  player.flashUntil=g.time+1;
  assert(!snapshot(g,player.id).field.some(f=>f.id===row.id));
  advance(g,1);assert.equal(player.fieldChannel,null);
});

test('one 48-tick hold tops up the equipped reserve once, with no second wallet entry',()=>{
  const {g,player,ally,item}=fixture();
  place(ally,item.x,item.z+1);
  ally.sidearm.reserve=58;
  const wallet=g.players.map(p=>p.credits),creditCount=g.events.filter(e=>e.type==='credits').length;
  hold(g,player);hold(g,ally);advance(g,1);
  assert.equal(player.fieldChannel.end,ally.fieldChannel.end);
  advance(g,47);
  assert.deepEqual([ally.sidearm.reserve,player.sidearm.reserve],[58,58]);
  advance(g,1);
  assert.deepEqual([ally.sidearm.reserve,player.sidearm.reserve],[60,58]);
  assert.deepEqual(claims(g).map(e=>e.actor),[ally.id]);
  assert(!g.field.includes(item));
  for(const seat of g.players){
    const receipt=snapshot(g,seat.id).events.find(e=>e.type==='ammo_claimed');
    if(seat===ally){assert.equal(receipt.actor,ally.id);assert(!('_laneAmmo' in receipt));}
    else assert.equal(receipt,undefined);
  }
  advance(g,64);
  assert.equal(claims(g).length,1);
  assert.deepEqual(g.players.map(p=>p.credits),wallet);
  assert.equal(g.events.filter(e=>e.type==='credits').length,creditCount);
});

test('range, full reserve and expiry prevent collection, including a hold crossing the deadline',()=>{
  const {g,player,item}=fixture();
  place(player,item.x+2.05,item.z);hold(g,player);advance(g,1);
  assert.equal(player.fieldChannel,null);
  place(player,item.x+1,item.z);player.sidearm.reserve=60;advance(g,1);
  assert.equal(player.fieldChannel,null);
  g.time=item.expires-.5;player.sidearm.reserve=58;
  advance(g,1);assert.equal(player.fieldChannel.id,item.id);
  advance(g,31);
  assert.equal(g.time,item.expires);assert(!g.field.includes(item));
  assert.equal(player.fieldChannel,null);assert.equal(player.sidearm.reserve,58);assert.equal(claims(g).length,0);
});
