import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,stepGame} from '../game/core.js';
import {sightClear} from '../game/combat.js';
import {FIELD_RULES} from '../game/field.js';
import {SIEGE_RULES} from '../game/siege.js';
import {FOUNTAINS,LANDMARKS,heightAt,canStand} from '../game/map.js';
import {walkable} from '../game/bot-routes.js';

const dt=1/64;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function scenario(team,near=false){
  const g=createGame({mode:'private',seed:739,difficulty:'regular'}),now=992.96875;
  const home=g.sockets[team],defender=g.players[team*5+2],opponent=g.players[(1-team)*5];
  Object.assign(g,{phase:'live',time:now,tick:65150,nextWave:1020,waveNumber:34});
  for(const p of g.players)Object.assign(p,{bot:false,hp:0,respawnAt:1200});
  for(const b of g.structures)if(b.team===team&&(b.tier===4||b.lane==='mid'))b.hp=0;
  Object.assign(home,{exposed:true,armedAt:now,fuseEnd:now+SIEGE_RULES.fuse,reason:'armed'});
  let from=LANDMARKS.find(s=>s.id===(team?'chasm-top':'chasm-bottom'));
  // Wait on the walkable approach, clear of the neutral's body at its center.
  from={x:from.x+(team?1:-1)*6,z:from.z};
  if(near){
    from=null;
    for(let i=0;i<48;i++){
      const angle=i*Math.PI/24,point={x:home.x+23*Math.sin(angle),z:home.z+23*Math.cos(angle)};
      if(FOUNTAINS.every(f=>distance(point,f)>8)&&walkable(home,point,g.structures,team)){from=point;break;}
    }
  }
  assert.ok(from&&canStand(from.x,from.z,.36,g.structures,team));
  Object.assign(defender,{bot:true,hp:100,x:from.x,z:from.z,y:heightAt(from.x,from.z),yaw:0,respawnAt:0,
    primary:{id:'rifle',mag:24,reserve:96},slot:'primary',weapon:'rifle',protectionUntil:0,rearmUntil:0});
  return {g,defender,home,opponent};
}
function stepFor(g,seconds,onTick){
  for(let i=0;i<Math.round(seconds/dt)&&g.phase!=='ended';i++){
    stepGame(g,dt);onTick?.();
  }
}
// The rival has a clear shot from behind the bot. An idle, unseen rival has
// no private effect on the bot's decision. A shot spends real ammo and hurts.
function placeRival({g,defender:p,opponent:q},face=false){
  for(let i=0;i<21;i++){
    const a=(i-10)*.076,x=p.x+Math.sin(a)*4,z=p.z+Math.cos(a)*4,y=heightAt(x,z);
    if(!canStand(x,z,.36,g.structures,q.team) ||
       !sightClear(g,{x,y:y+1.62,z},{x:p.x,y:p.y+1.2,z:p.z}))continue;
    Object.assign(q,{hp:100,x,z,y,yaw:Math.atan2(p.x-x,z-p.z),pitch:Math.atan2(p.y+1.2-y-1.62,4),
      respawnAt:0,protectionUntil:0,nextFire:0,drawUntil:0,rearmUntil:0});
    assert.ok(setInput(g,q.id,{seq:1,yaw:q.yaw,pitch:q.pitch}));
    if(face)p.yaw=Math.atan2(x-p.x,p.z-z);
    return;
  }
  assert.fail('No legal firing lane in fixture.');
}
function inputDigest(p){
  const {yaw,pitch,mx,mz,recall,fire}=p.input;
  return {yaw,pitch,mx,mz,recall,fire};
}

for(const team of [0,1]){
  const side=team?'Dire':'Radiant';
  test(side+' stocked far defender brakes, recalls for six seconds and completes a legal five-second defuse',()=>{
    const {g,defender:p,home}=scenario(team);
    const arm=home.armedAt,expiry=home.fuseEnd;
    assert.equal(expiry-arm,35);
    p.vx=3.2;
    let start,arrival,defuseStart,defuseEnd;
    stepFor(g,25,()=>{
      if(p.fieldChannel?.action==='recall'){
        start??=p.fieldChannel.start;
        assert.ok(p.input.recall&&!p.input.fire&&!p.input.mx&&!p.input.mz);
        assert.ok(Math.hypot(p.vx,p.vz)<=.12);
      }
      if(!arrival)arrival=g.events.find(e=>e.type==='travel_arrived'&&e.actor===p.id);
      if(!defuseStart)defuseStart=g.events.find(e=>e.type==='defuse_start'&&e.player===p.id);
      if(!defuseEnd)defuseEnd=g.events.find(e=>e.type==='defused'&&e.player===p.id);
    });
    assert.ok(start>arm+dt,'initial movement must settle');
    assert.equal(arrival.t-start,FIELD_RULES.recallChannel);
    assert.equal(p.recallUntil-arrival.t,FIELD_RULES.recallCooldown);
    assert.ok(distance(FOUNTAINS[team],arrival)<6 && defuseStart.t>arrival.t);
    assert.equal(defuseEnd.t-defuseStart.t,SIEGE_RULES.defuse);
    assert.ok(defuseEnd.t<expiry);
  });
  test(side+' can walk 23 metres and keeps its Recall for another fight',()=>{
    const {g,defender:p}=scenario(team,true);
    stepFor(g,14,()=>assert.ok(!p.input.recall));
    assert.ok(g.events.some(e=>e.type==='defused'&&e.player===p.id));
  });
  test(side+' preserves the cooldown, the enemy socket exclusion and a fuse too short for return',()=>{
    for(const gate of ['cooldown','exclusion','late']){
      const {g,defender:p,home}=scenario(team);
      if(gate==='cooldown')p.recallUntil=g.time+90;
      if(gate==='late')home.fuseEnd=g.time+10;
      if(gate==='exclusion'){
        const away=g.sockets[1-team];
        Object.assign(p,{x:away.x,z:away.z,y:heightAt(away.x,away.z)});
      }
      stepFor(g,.5,()=>assert.ok(!p.input.recall,gate));
    }
  });
  test(side+' invisible idle rival produces the same return input; an actual hit interrupts it',()=>{
    const control=scenario(team),caseWithOpponent=scenario(team);
    const {g,defender:p,opponent:q}=caseWithOpponent;
    placeRival(caseWithOpponent);
    for(let i=0;i<64;i++){
      stepGame(control.g);stepGame(g);
      assert.deepEqual(inputDigest(p),inputDigest(control.defender));
    }
    assert.equal(p.fieldChannel.action,'recall');
    const mag=q.sidearm.mag;
    assert.ok(setInput(g,q.id,{seq:2,fire:true,yaw:q.yaw,pitch:q.pitch}));
    stepGame(g);
    assert.equal(q.sidearm.mag,mag-1);
    assert.ok(p.hp<100&&p.lastOperatorAttacker===q.id,'enemy really hit the stationary defender');
    assert.equal(p.fieldChannel,null,'ordinary field authority interrupted the original six-second commitment');
    setInput(g,q.id,{seq:3,yaw:q.yaw,pitch:q.pitch});
    stepFor(g,1,()=>assert.ok(!p.input.recall,'recent damage should not trap the bot in a retry'));
    assert.ok(!g.events.some(e=>e.type==='travel_arrived'&&e.actor===p.id));
  });
  test(side+' retains its fight when the opponent is visible before the return',()=>{
    const ctx=scenario(team),{g,defender:p,opponent:q}=ctx;
    placeRival(ctx,true);
    let fired=false;
    stepFor(g,1.5,()=>{if(!fired)assert.ok(!p.input.recall);fired ||= p.input.fire;});
    assert.ok(fired&&q.hp<100,'stocked defender fought the visible rival with ordinary input');
  });
}
