import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,snapshot,snapshotFrame} from '../game/core.js';
import {FIELD_RULES,tickField} from '../game/field.js';
import {canStand,heightAt,FOUNTAINS} from '../game/map.js';
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js';

const step=1/64;
const offsets=[[0,2.6],[-2.2,2.1],[2.2,2.1],[0,-2.6],[-2.6,0],[2.6,0]];
function place(player,site){
 Object.assign(player,{x:site.x,z:site.z,y:heightAt(site.x,site.z),vx:0,vz:0});
}
function legalExits(game,site,team){
 return offsets.map(([dx,dz])=>({x:site.x+dx,z:site.z+dz*(site.side==='bottom'?-1:1)}))
  .filter(at=>canStand(at.x,at.z,.36,game.structures,team));
}
function setup(side){
 const game=createGame({mode:'private'}),owner=game.players[0];
 game.phase='live';game.time=4;game.tick=256;
 const origin=game.field.find(f=>f.type==='gate'&&f.side===side);
 const destination=game.field.find(f=>f.type==='gate'&&f.side!==side);
 const entry=legalExits(game,origin,owner.team).find(p=>Math.hypot(p.x-origin.x,p.z-origin.z)<=2.8);
 assert(entry);place(owner,entry);
 for(const p of game.players){p.input={};p.bot=false;}
 return {game,owner,entry,destination};
}
function advance(game,ticks=1){
 for(let i=0;i<ticks;i++){game.time+=step;game.tick++;tickField(game,step);}
}
const point=p=>({x:p.x,z:p.z});
const row=(state,p)=>state.players.find(r=>r.id===p.id);
function views(game,owner){
 const frame=snapshotFrame(game);
 return [game.players[5],owner,game.players[1]].map(viewer=>({viewer,state:snapshot(game,viewer.id,frame)}));
}
function assertPrivate(views,owner,receipt){
 for(const {viewer,state} of views){
  const projected=row(state,owner);
  if(viewer===owner){assert.deepEqual(projected.gateReceipt,receipt);continue;}
  assert(!Object.hasOwn(projected,'gateReceipt'));
  assert(!Object.hasOwn(projected,'gateUntil'));
  assert(!state.events.some(e=>e.type==='travel_blocked'&&e.actor===owner.id));
 }
}

for(const side of ['top','bottom']){
 test(side+' Gate completes at 192 ticks. Its private cooldown expires on tick 768 after arrival',()=>{
  const {game,owner,entry,destination}=setup(side);owner.input.interact=true;advance(game);
  const start=game.time,expected=start+FIELD_RULES.gateChannel;
  assert.equal(owner.fieldChannel.end,expected);
  assert.equal(destination.flareUntil,expected);
  const priming=game.events.find(e=>e.type==='gate_flare');
  assert.equal(priming.duration,3);assert.equal(priming.entity,destination.id);assert(!('actor' in priming));
  advance(game,191);assert.deepEqual(point(owner),entry);assert.equal(destination.flareUntil,expected);
  advance(game);assert.equal(game.time,expected);assert.equal(game.events.at(-1).type,'travel_arrived');
  assert.equal(destination.flareUntil,0);assert.deepEqual(point(owner),legalExits(game,destination,owner.team)[0]);
  const readyAt=expected+12;assert.equal(owner.gateUntil,readyAt);
  const peers=views(game,owner);assertPrivate(peers,owner,undefined);
  const encoder=createWireEncoder();let wire=encodeState(encoder,peers.find(v=>v.viewer===owner).state,true).state;
  assert.equal(row(wire,owner).gateUntil,readyAt);
  advance(game,767);assert.equal(owner.fieldChannel,null);assert.equal(row(snapshot(game,owner.id),owner).gateUntil,readyAt);
  advance(game);assert.equal(game.time,readyAt);assert.equal(owner.fieldChannel.start,readyAt);
  const update=encodeState(encoder,snapshot(game,owner.id));wire=applyStateDelta(wire,update.delta);
  assert(!Object.hasOwn(row(wire,owner),'gateUntil'));assert.equal(row(wire,owner).fieldChannel.end,readyAt+3);
 });

 test(side+' blocked exit reports only to the operator. Release or continued hold permits an immediate free retry',()=>{
  const {game,owner,entry,destination}=setup(side),points=legalExits(game,destination,owner.team);
  assert(points.length>0);assert(points.length<game.players.length);
  // Bodies on each legal authored exit. Both a witness at source and an exit
  // occupant would receive a spatially filtered event if it were public.
  const occupants=game.players.filter(p=>![owner,game.players[1],game.players[5]].includes(p)).slice(0,points.length);
  points.forEach((p,i)=>place(occupants[i],p));place(game.players[1],entry);place(game.players[5],entry);
  owner.input.interact=true;advance(game);advance(game,192);
  assert.deepEqual(point(owner),entry);assert(!owner.gateUntil);assert.equal(destination.flareUntil,0);
  const receipt={status:'blocked',at:game.time};
  const projected=views(game,owner);assertPrivate(projected,owner,receipt);
  const own=projected.find(v=>v.viewer===owner).state;
  const blocked=own.events.find(e=>e.type==='travel_blocked');
  assert.deepEqual(Object.keys(blocked).sort(),['actor','id','t','tick','travel','type']);
  // Retain the result when the next input/snapshot lands after a new channel already began.
  advance(game);assert.equal(owner.fieldChannel.start,receipt.at+step);assertPrivate(views(game,owner),owner,receipt);
  owner.input.interact=false;advance(game);assert.equal(destination.flareUntil,0);assert.equal(owner.fieldChannel,null);
  advance(game,321);const reconnect=encodeState(createWireEncoder(),snapshot(game,owner.id),true).state;
  assert(!reconnect.events.some(e=>e.type==='travel_blocked'));assert.deepEqual(row(reconnect,owner).gateReceipt,receipt);
  for(const p of occupants)place(p,FOUNTAINS[p.team]);
  owner.input.interact=true;advance(game);const retry=game.time,ready=retry+3;
  assert.equal(owner.fieldChannel.end,ready);assert.equal(destination.flareUntil,ready);
  advance(game,192);assert.deepEqual(point(owner),points[0]);assert.equal(owner.gateUntil,ready+12);
  assertPrivate(views(game,owner),owner,undefined);assert.equal(game.events.filter(e=>e.type==='travel_arrived').length,1);
 });
}

test('Damage and key release cancel a gate flare immediately. Death clears a historical blocked receipt',()=>{
 const {game,owner,entry,destination}=setup('top'),enemy=game.players[5];
 owner.input.interact=true;advance(game);advance(game,24);
 assert.equal(game.damage(owner,8,enemy),8);advance(game);
 assert.equal(owner.fieldChannel,null);assert.equal(destination.flareUntil,0);assert.deepEqual(point(owner),entry);
 assert(!owner.gateReceipt);assert(!owner.gateUntil);assert(!game.events.some(e=>e.type==='travel_arrived'));
 advance(game);assert.equal(owner.fieldChannel.action,'gate');owner.input.interact=false;advance(game);
 assert.equal(destination.flareUntil,0);assert.equal(owner.fieldChannel,null);
 owner.gateReceipt={status:'blocked',at:game.time-3};game.damage(owner,1000,enemy);
 assert.equal(owner.hp,0);assert(!row(snapshot(game,owner.id),owner).gateReceipt);
});
