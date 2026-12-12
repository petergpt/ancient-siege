import {test} from 'node:test';
import assert from 'node:assert/strict';
import {playFromDevice} from '../game/bot-device-play.js';
import {walkable} from '../game/bot-routes.js';
import {createGame} from '../game/core.js';

const dt=1/64;
function scene(role) {
  const g=createGame({mode:'practice',seed:70158});g.time=23;
  const p=g.players.find(p=>p.role===role && p.team===0);
  const at={x:0,z:0};
  assert(walkable(at,{x:3.3,z:0},g.structures) && walkable(at,{x:0,z:2.6},g.structures));
  Object.assign(p,at,{yaw:0,flashUntil:0,toolReadyAt:72});
  const fx={kind:role==='warden'?'chime':'echo',owner:p.id,starts:g.time-dt,ends:g.time+20,yaw:0,hp:1};
  g.effects.push(fx);
  const m={activity:'escort'};
  const input={yaw:0,mx:0,mz:.32,crouch:false,fire:true,reload:false};
  return {g,p,m,input,fx,step(pressed=false){playFromDevice(g,p,m,input,{tool:pressed},dt);}};
}
test('Warden backs across clear ground and braces behind her own live wire',()=>{
  const s=scene('warden');
  s.step(true);assert(s.input.mz<-.99);assert.equal(s.input.mx,0);
  assert(s.input.fire);assert.equal(s.input.yaw,0);
  Object.assign(s.p,s.m.devicePlay.to);s.g.time+=.7;s.step();
  assert(s.input.crouch && !s.input.mz && !s.input.mx);
  s.fx.hp=0;s.step();assert.equal(s.m.devicePlay,null);
});
test('Trickster cuts across the echo bearing with normal movement; blocked friendly path selects other side',()=>{
  const s=scene('trickster');const ally=s.g.players.find(a=>a!==s.p&&a.team===s.p.team);
  Object.assign(ally,{x:1,z:0});s.step(true);
  assert(s.input.mx<-.99);assert(Math.abs(s.input.mz)<1e-9);assert(s.input.fire);
  s.g.time+=2;s.step();assert.equal(s.m.devicePlay,null);
});
test('no device play from a failed press, old device, another owner, or an objective or flash override',()=>{
  for(const adjust of [s=>{s.g.effects.length=0},s=>{s.fx.starts-=1},s=>{s.fx.owner='p404'},
    s=>{s.m.activity='defuse'},s=>{s.p.flashUntil=s.g.time+.2},s=>{s.input.recall=true}]){
    const s=scene('warden');adjust(s);s.step(true);
    assert(!s.m.devicePlay);assert.equal(s.input.mz,.32);
  }
  const s=scene('trickster');s.step(false);assert(!s.m.devicePlay);s.step(true);
  s.p.deaths++;s.step();assert(!s.m.devicePlay);
});
test('Trickster holds main play when both sides are occupied by allies',()=>{
  const s=scene('trickster'),allies=s.g.players.filter(a=>a!==s.p&&a.team===s.p.team);
  Object.assign(allies[0],{x:1,z:0});Object.assign(allies[1],{x:-1,z:0});
  s.step(true);assert(!s.m.devicePlay);assert.equal(s.input.mz,.32);
});
