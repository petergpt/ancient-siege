import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {compileFunction} from 'node:vm';
import {tickBots} from '../game/bots.js';
import {tickReinforcements} from '../game/combat.js';
import {createGame,snapshot,snapshotFrame} from '../game/core.js';
import {privatePickupId} from '../game/lane-ammo.js';
import {canStand,heightAt} from '../game/map.js';
import {tickSiege} from '../game/siege.js';
import {createWireEncoder,encodeState,applyStateDelta} from '../game/wire.js';
import {seatPlayer} from '../server/protocol.js';
import {delayedObserverView} from './observer-harness.js';

const dt=1/64;
function place(p,x,z){ Object.assign(p,{x,z,y:heightAt(x,z)}); }
function station(g,p,tower,radius) {
  for(let i=0;i<48;i++) {
    const a=i*Math.PI/24,x=tower.x+radius*Math.cos(a),z=tower.z+radius*Math.sin(a);
    if(canStand(x,z,.36,g.structures,p.team)){ place(p,x,z);return; }
  }
  assert.fail('Expected a walkable station for '+p.id);
}
function fixture({team=0,tier=3,type='tower',mode='practice',variant,second=false}={}) {
  const g=createGame({mode,difficulty:'regular',seed:739,...(variant===undefined?{}:{variant})});
  Object.assign(g,{time:200,tick:12800,phase:'live'});
  tickSiege(g,0);
  const tower=g.structures.find(b=>b.team===team && b.type===type && b.lane==='mid' && (type==='barracks'||b.tier===tier));
  assert(tower);
  const {towers,racks}=g.siegeLanes[team].mid;
  for(const b of towers)if(type==='barracks'||b.tier<tier)b.hp=0;
  if(tier===4)for(const b of racks)b.hp=0;
  const creep=g.creeps.find(c=>c.team!==team && c.lane==='mid' && c.type==='melee');
  g.creeps=[creep];g.nextWave=Infinity;
  place(creep,tower.x+3,tower.z+2);
  const defenders=g.players.filter(p=>p.team===team),owner=defenders[0],actor=defenders[1],partner=defenders[2];
  const opponent=g.players.find(p=>p.team!==team);
  for(const p of g.players)p.hp=0;
  for(const p of [owner,opponent]){p.hp=100;seatPlayer(g,{playerId:p.id,ack:0},true);}
  actor.hp=100;station(g,actor,tower,4);station(g,owner,tower,13);
  if(second){partner.hp=100;station(g,partner,tower,6);}
  // The real siege damage path checks the matching lane and opens the shield.
  assert.equal(g.damage(tower,1,creep),1);assert.equal(tower.shieldOpen,true);
  const think=()=>tickBots(g,dt);
  const view=(p=owner,frame)=>snapshot(g,p.id,frame);
  return {g,tower,creep,owner,actor,partner,opponent,think,view};
}

const noCall=state=>state.defenseAlly==null;
function omitted(state){ assert.equal(Object.hasOwn(state,'defenseAlly'),false); }

test('a living human sees the current native allied defense assignment on either faction',()=>{
  for(const team of [0,1])for(const tier of [3,4]){
    const {g,tower,actor,think,view}=fixture({team,tier});
    // An open tower beside a bot is insufficient until the bot takes that assignment.
    assert.equal(view().defenseAlly,null);const previousCount=g.eventCount;think();
    assert.deepEqual(view().defenseAlly,{actor:actor.id,tower:tower.id});
    assert.equal(g.eventCount,previousCount);
  }
});

test('two real volunteers choose the closest to the tower with roster order as the tie break',()=>{
  const {actor,partner,tower,think,view}=fixture({second:true});think();
  const chosen=p=>({actor:p.id,tower:tower.id});
  assert.deepEqual(view().defenseAlly,chosen(actor));
  place(partner,actor.x,actor.z); // Exact equal-distance tie between the two committed defenders.
  assert.deepEqual(view().defenseAlly,chosen(actor));
  place(actor,tower.x+(actor.x-tower.x)*1.25,tower.z+(actor.z-tower.z)*1.25);
  assert.deepEqual(view().defenseAlly,chosen(partner));
  partner.hp=0;assert.deepEqual(view().defenseAlly,chosen(actor));
  actor.connected=false;assert.equal(view().defenseAlly,null);
});

test('both a visible and a concealed opponent miss the allied assignment, including delayed observer union',()=>{
  for(const team of [0,1]){
    const {g,owner,actor,opponent,think,view}=fixture({team});
    think();
    const scoped=()=>{const frame=snapshotFrame(g);assert.equal(view(owner,frame).defenseAlly.actor,actor.id);return view(opponent,frame);};
    const hidden=scoped();
    assert.equal(hidden.players.find(q=>q.id===actor.id).x,undefined);
    assert(noCall(hidden));
    place(opponent,actor.x,actor.z);
    const clear=scoped();
    assert(Number.isFinite(clear.players.find(q=>q.id===actor.id).x));assert(noCall(clear));
    assert(noCall(view(actor))); // A bot is never the participant receiving these instructions.
    omitted(delayedObserverView(g));
    assert(!g.events.some(e=>Object.hasOwn(e,'defenseAlly')));
  }
});

test('the replay pose at the same instant omits the private actor and tower assignment',()=>{
  const {g,actor,tower,think,view}=fixture();think();
  assert.deepEqual(view().defenseAlly,{actor:actor.id,tower:tower.id});
  // The worker keeps its pose serializer private. Call the same function as its
  // sampled and exact-tick readers, as the observer harness does for live views.
  const source=readFileSync(new URL('../server/replay-poses.js',import.meta.url),'utf8');
  const start=source.indexOf('const round='),end=source.indexOf('async function generate(',start);
  assert(start>=0 && end>start);
  const project=compileFunction(source.slice(start,end)+'\nreturn stateAt(g,{});',['g','privatePickupId']);
  const pose=project(g,privatePickupId);omitted(pose);
  const defender=pose.players.find(p=>p.id===actor.id);
  assert(defender.alive && pose.structures.find(b=>b.id===tower.id)?.shieldOpen);
  assert(!Object.values(defender).includes(tower.id));
  assert(!Object.hasOwn(defender,'_defenseLife'));
  for(const event of pose.events)assert(!(event.actor===actor.id && event.tower===tower.id));
});

test('a dead allied spectator, disconnected seat, ended round, human defender and stale attachment cannot keep a call',()=>{
  for(const why of ['owner dies','owner disconnected','ended','paused','bot dies','bot disconnected','bot becomes human','shield closes','tower falls','decision expires','switch to defuse']){
    const {g,owner,actor,tower,think,view}=fixture();think();assert(view().defenseAlly);
    switch(why){
      case 'owner dies': owner.hp=0;owner.spectating=actor.id;assert.equal(view().observerId,actor.id);break;
      case 'owner disconnected': seatPlayer(g,{playerId:owner.id,ack:0},false);break;
      case 'ended': g.phase='ended';g.result={reason:'host-reset'};break;
      case 'paused': g.paused=true;break;
      case 'bot dies': actor.hp=0;break;
      case 'bot disconnected': actor.connected=false;break;
      case 'bot becomes human': seatPlayer(g,{playerId:actor.id,ack:0},true);break;
      case 'shield closes': tower.shieldOpen=false;break;
      case 'tower falls': tower.hp=0;break;
      case 'decision expires': g.time+=1;g.tick+=64;break;
      case 'switch to defuse':
        g.sockets[owner.team].armedAt=g.time;
        g.sockets[owner.team].fuseEnd=g.time+35;
        g.time+=.25;g.tick+=16;think();assert(tower.shieldOpen);break;
    }
    assert(noCall(view()),why);
  }
});

test('a reinforced actor cannot advertise a stale task before the next live bot decision',()=>{
  const {g,actor,opponent,tower,think,view}=fixture();think();
  const assignment={actor:actor.id,tower:tower.id};
  assert.deepEqual(view().defenseAlly,assignment);
  const death=actor.deaths;
  assert.equal(g.damage(actor,actor.hp,opponent,'rifle'),100);
  assert.equal(actor.deaths,death+1);assert.equal(view().defenseAlly,null);
  g.time=actor.respawnAt;g.tick+=Math.round((g.time-200)*64);
  tickReinforcements(g,dt);assert.equal(actor.hp,100);assert.equal(view().defenseAlly,null);
  think();assert.deepEqual(view().defenseAlly,assignment);
});

test('a human takeover and a subsequent replacement require a fresh bot decision',()=>{
  const {g,owner,actor,tower,think,view}=fixture({mode:'private'});think();
  const stamp={actor:actor.id,tower:tower.id};
  assert.deepEqual(view().defenseAlly,stamp);
  seatPlayer(g,{playerId:actor.id,ack:0,vacated:true},false);
  assert.deepEqual(view().defenseAlly,stamp);
  seatPlayer(g,{playerId:actor.id,ack:0},true);
  assert.equal(view().defenseAlly,null);
  seatPlayer(g,{playerId:actor.id,ack:0,vacated:true},false);
  assert.equal(actor.bot,true);assert.equal(actor.connected,true);
  assert.equal(view(owner).defenseAlly,null);
  g.time+=.25;g.tick+=16;think();
  assert.deepEqual(view(owner).defenseAlly,stamp);
});

test('only the ordinary Ancient modes and inner tower types qualify',()=>{
  for(const mode of ['practice','private','unranked']){
    for(const variant of [undefined,'regular']){
      const f=fixture({mode,variant});f.think();assert(f.view().defenseAlly,mode);
    }
  }
  for(const options of [
    ...['tower-race','loadout','lane-camp'].map(variant=>({variant})),
    ...['training','range','tour'].map(mode=>({mode})),
    {tier:1},{tier:2},{type:'barracks'}
  ]){
    const f=fixture(options);f.think();
    if(options.tier||options.type)assert.equal(f.view().defenseAlly,null,JSON.stringify(options));
    else omitted(f.view());
  }
});

test('wire deltas clear the previous call and can restore the same actor and tower on a later opening',()=>{
  const f=fixture();f.think();
  const encoder=createWireEncoder(),send=()=>JSON.parse(JSON.stringify(encodeState(encoder,f.view())));
  const first=send().state;
  assert.deepEqual(first.defenseAlly,{actor:f.actor.id,tower:f.tower.id});
  f.tower.shieldOpen=false;
  const closed=applyStateDelta(first,send().delta);assert.equal(closed.defenseAlly,null);
  // The escort reopens the tower via the normal damage window.
  assert.equal(f.g.damage(f.tower,1,f.creep),1);
  f.g.time+=.25;f.g.tick+=16;f.think();
  const reopened=applyStateDelta(closed,send().delta);
  assert.deepEqual(reopened.defenseAlly,first.defenseAlly);
});
