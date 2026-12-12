import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,snapshot} from '../game/core.js';
import {tickField,tormentorPulseLine} from '../game/field.js';
import {aimedHitSurfaceVisible,sightClear} from '../game/combat.js';
import {heightAt} from '../game/map.js';
import {createWireEncoder,encodeState,applyStateDelta} from '../game/wire.js';

const stations={
  top:{lip:[-102.1301204819277,-74.97734939759036],clear:[-96.53012048192771,-76.57734939759035],cover:[-102.29012048192772,-76.97734939759036]},
  bottom:{lip:[102.1012048192771,73.11518072289157],clear:[84.5012048192771,74.71518072289157],cover:[99.5412048192771,80.07518072289157]}
};
function facing(p,b,station,crouched=false){
  const [x,z]=station;
  Object.assign(p,{x,y:heightAt(x,z),z,crouched,yaw:Math.atan2(b.x-x,z-b.z)});
  p.pitch=Math.atan2(b.y+1.5-p.y-(crouched?1.06:1.62),Math.hypot(b.x-x,b.z-z));
}
function fixture(side){
  const g=createGame({mode:'private',seed:742});
  g.time=900;g.phase='live';g._field.tormentorSide=side;tickField(g,1/64);
  const b=g.field.find(e=>e.kind==='boss'&&e.type==='tormentor'),[p,h]=g.players;
  facing(h,b,[b.x,b.z]);facing(p,b,stations[side].lip);
  assert.equal(g.damage(b,125,h),125);
  g.time=b._pulseAt-.64;tickField(g,1/64);assert.equal(b.windup,'pulse');
  return {g,b,p,h};
}
const shell=view=>view.field.find(f=>f.type==='tormentor'&&f.kind==='boss');

for(const [side,sites] of Object.entries(stations)){
  test(side+' direct pistol and return line authorizes shell geometry and a private warning at the lip',()=>{
    const {g,b,p,h}=fixture(side);
    assert(!sightClear(g,{x:p.x,y:p.y+1.62,z:p.z},{x:b.x,y:b.y+1.35,z:b.z}));
    assert(tormentorPulseLine(g,b,p));assert(aimedHitSurfaceVisible(g,p,b));
    const first=snapshot(g,p.id),row=shell(first);assert.equal(row.shellVisible,true);
    assert.equal(first.tormentorPulseUntil,b._pulseAt);assert.equal(snapshot(g,p.id).tormentorPulseUntil,first.tormentorPulseUntil);
    for(const key of ['hp','maxHp','windup','windupEnd','_bucket','_participants','homeX','yaw'])assert(!(key in row),key);
    const site=first.field.find(f=>f.kind==='site'&&f.type==='chasm'&&f.side===side);
    assert.deepEqual([row.x,row.y,row.z],[site.x,site.y,site.z]);
    assert.equal(first.events.filter(e=>e.type==='boss-windup'&&e.attack==='pulse').length,1);
    g.time=b._pulseAt;tickField(g,1/64);
    assert.deepEqual([p.hp,h.hp],[87,87]);assert.equal(snapshot(g,p.id).tormentorPulseUntil,null);
  });
  test(side+' crouching or moving into cover cancels the threat on the next delta, with unchanged damage sharing',()=>{
    const {g,b,p,h}=fixture(side),encoder=createWireEncoder();
    const base=encodeState(encoder,snapshot(g,p.id)).state;
    facing(p,b,sites.lip,true);assert(!tormentorPulseLine(g,b,p));
    const covered=applyStateDelta(base,encodeState(encoder,snapshot(g,p.id)).delta);
    assert.equal(covered.tormentorPulseUntil,null);assert(!Number.isFinite(shell(covered).hp));
    // A solid blocker fully hides the shell even from a reticle aimed directly at it.
    facing(p,b,sites.cover,true);assert(!aimedHitSurfaceVisible(g,p,b));assert.equal(shell(snapshot(g,p.id)).shellVisible,undefined);
    assert.equal(snapshot(g,p.id).tormentorPulseUntil,null);
    g.time=b._pulseAt;tickField(g,1/64);assert.deepEqual([p.hp,h.hp],[100,75]);
  });
  test(side+' a visible boss stays fully scoped, the warning belongs only to a live exposed participant',()=>{
    const {g,b,p}=fixture(side);facing(p,b,sites.clear);
    const clear=snapshot(g,p.id);assert.equal(shell(clear).hp,b.hp);assert.equal(clear.tormentorPulseUntil,b._pulseAt);
    facing(p,b,[b.x+13,b.z]);assert.equal(snapshot(g,p.id).tormentorPulseUntil,null);
    p.hp=0;p.spectating=g.players[1].id;const spectating=snapshot(g,p.id);
    assert.equal(spectating.observerId,g.players[1].id);assert.equal(spectating.tormentorPulseUntil,null);
  });
}

test('a legitimately visible upper edge stays drawn with the reticle off it, while the crouched operator is pulse-safe',()=>{
  const {g,b,p}=fixture('bottom');
  facing(p,b,[100.5012048192771,78.84518072289157],true);
  p.pitch=Math.atan2(b.y+2.28-p.y-1.06,Math.hypot(b.x-p.x,b.z-p.z));
  assert(aimedHitSurfaceVisible(g,p,b));assert(!tormentorPulseLine(g,b,p));
  p.yaw+=.65;assert(!aimedHitSurfaceVisible(g,p,b));
  const scoped=snapshot(g,p.id);
  assert.equal(shell(scoped).shellVisible,true);assert(!Number.isFinite(shell(scoped).hp));
  assert.equal(scoped.tormentorPulseUntil,null);
});

test('the crouched physical eye controls private HP even when a taller presentation ray clears the lip',()=>{
  const {g,b,p}=fixture('bottom');
  facing(p,b,[102.0212048192771,79.59518072289157],true);
  const torso={x:b.x,y:b.y+1.35,z:b.z};
  assert(sightClear(g,{x:p.x,y:p.y+1.12,z:p.z},torso));
  assert(!sightClear(g,{x:p.x,y:p.y+1.06,z:p.z},torso));
  const scoped=shell(snapshot(g,p.id));
  assert.equal(scoped.shellVisible,true);
  assert(!Number.isFinite(scoped.hp));
});
