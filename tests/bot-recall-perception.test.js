import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,stepGame,snapshot} from '../game/core.js';
import {tickBots} from '../game/bots.js';
import {canStand,heightAt} from '../game/map.js';
import {sightClear,visibleEntity} from '../game/combat.js';

const dt=1/64;
function arena(team,ally=false){
  const g=createGame({mode:'private',difficulty:'regular',seed:739});
  Object.assign(g,{time:992.96875-1.75,tick:65150-112,phase:'live',nextWave:1020});
  const p=g.players[team*5],q=g.players[ally?team*5+1:(1-team)*5],sign=team?-1:1;
  for(const q of g.players)Object.assign(q,{bot:false,hp:0,respawnAt:1200});
  for(const b of g.structures)if(b.lane==='mid'||b.tier===4||b.team!==team&&b.lane===(team?'bottom':'top'))b.hp=0;
  Object.assign(p,{x:49.980904*sign,z:-69.107081*sign,hp:100,yaw:0,primary:{id:'rifle',mag:24,reserve:96},
    slot:'primary',weapon:'rifle',utility:['smoke']});
  p.y=heightAt(p.x,p.z);
  return {g,p,q,home:g.sockets[team]};
}
function arm({g,home}){Object.assign(home,{armedAt:g.time,fuseEnd:g.time+35,exposed:true});}
function place(ctx,x,z){
  const {g,q}=ctx;assert.ok(canStand(x,z,.36,g.structures,q.team));
  Object.assign(q,{x,y:heightAt(x,z),z,hp:100});
}
function heardShot(team,radius,ally=false,lead=0){
  const ctx=arena(team,ally),{g,p,q}=ctx,a=team?0:22*Math.PI/180;
  place(ctx,p.x+radius*Math.cos(a),p.z+radius*Math.sin(a));
  assert.equal(visibleEntity(g,p,q),false);
  const yaw=Math.atan2(-Math.cos(a),Math.sin(a));
  setInput(g,p.id,{seq:1,yaw,pitch:0});
  setInput(g,q.id,{seq:1,fire:true,yaw:a-Math.PI/2,pitch:1.48});
  if(!lead)arm(ctx);
  stepGame(g);
  const view=snapshot(g,p.id),shot=view.events.find(e=>e.type==='shot');
  assert.ok(shot&&q.sidearm.mag===14&&p.hp===100);
  assert.equal(shot.actor,ally?q.id:undefined);
  p.bot=true;
  if(lead){
    // Sample normal perception before a plant. The shot is outside the recent
    // 0.4 s scan by the next decision but is still in one-second sound memory.
    tickBots(g,dt);g.time+=lead;g.tick+=Math.round(lead/dt);arm(ctx);
  }
  tickBots(g,dt);
  return {view,recall:!!p.input.recall};
}
function veil(team,radius,ticks){
  const ctx=arena(team),{g,p,q}=ctx,a=team?-.298:-.33;
  setInput(g,p.id,{seq:1,yaw:0,pitch:.36,throw:'smoke'});
  for(let i=0;i<ticks;i++)stepGame(g);
  place(ctx,p.x+Math.sin(a)*radius,p.z-Math.cos(a)*radius);
  p.yaw=a;arm(ctx);
  return ctx;
}
for(const team of [0,1]){
  const faction=team?'Dire':'Radiant';
  for(const lead of [0,.75])test(faction+' judges a hidden pistol report by the same distance band, plant lead '+lead,()=>{
    const inside=heardShot(team,20.97,false,lead),outside=heardShot(team,21.03,false,lead);
    assert.deepEqual(inside.view,outside.view,'the recipient has exactly the same information');
    assert.ok(!inside.recall&&!outside.recall);
    assert.ok(heardShot(team,21.03,true,lead).recall,'an identified teammate is a distinct report');
  });
  test(faction+' only uses an operator authorized in the participant view at a normal Veil lip',()=>{
    const station=team?36.25:17,other=team?33.25:16.75;
    const lip=veil(team,station,112),hidden=veil(team,other,112);
    const v=({g,p})=>snapshot(g,p.id);
    assert.deepEqual(v(lip),v(hidden));
    const aimLine=({g,p,q})=>sightClear(g,{x:p.x,y:p.y+1.62,z:p.z},{x:q.x,y:q.y+1.23,z:q.z});
    assert.ok(aimLine(lip)&&!aimLine(hidden));
    for(const {g,p,q} of [lip,hidden]){
      assert.ok(!visibleEntity(g,p,q));
      assert.equal(snapshot(g,p.id).players.find(s=>s.id===q.id).x,undefined);
      p.bot=true;stepGame(g);
      assert.equal(p.input.recall,true);
    }
    // Earlier in the very same real throw, the rival can still be seen. The
    // current public pose supplies a genuine reason to stay in the fight.
    const {g,p,q}=veil(team,station,40);
    assert.ok(visibleEntity(g,p,q)&&aimLine({g,p,q}));
    assert.ok(Number.isFinite(snapshot(g,p.id).players.find(s=>s.id===q.id).x));
    p.bot=true;stepGame(g);assert.equal(!!p.input.recall,false);
  });
}
