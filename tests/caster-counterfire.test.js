import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame, setInput, snapshot, stepGame} from '../game/core.js';
import {sightClear, visibleCreep} from '../game/combat.js';
import {heightAt,rayCover} from '../game/map.js';
import {tickSiege} from '../game/siege.js';
import {measureSmoke} from '../game/smoke.js';

const dt=1/64;
function place(body,x,z) {
  Object.assign(body,{x,z,y:heightAt(x,z)});
}
function fixture(options={},team=1) {
  const g=createGame({seed:1151414350,mode:'practice',variant:'ancient-assault',...options});
  Object.assign(g,{time:20,tick:1280,phase:'live'});
  for(const p of g.players)p.bot=false;
  tickSiege(g,0);
  const wave=g.creeps.filter(c=>c.team===team && c.lane==='bottom');
  const caster=wave.find(c=>c.type==='ranged'),screen=wave.find(c=>c.type==='melee');
  const shooter=g.players.find(p=>p.team!==team);
  g.creeps=[caster,screen];
  g.nextWave=Infinity;
  place(caster,39,76);
  place(screen,37,74);
  place(shooter,20,76);
  shooter.yaw=Math.PI/2;
  for(const c of g.creeps)Object.assign(c,{watchTime:g.time,watchX:c.x,watchZ:c.z,nextShot:g.time,targetId:null});
  return {g,caster,screen,shooter};
}
// Advance the authority clock while keeping unengaged fixtures on their surveyed pads.
function tick(g,n=1) {
  for(let i=0;i<n;i++){g.time+=dt;g.tick++;tickSiege(g,0);}
}
function hit(f,body=f.screen,shooter=f.shooter,weapon='pistol') {
  return f.g.damage(body,1,shooter,weapon);
}
function burst(f) {
  assert.equal(hit(f),1);
  tick(f.g);
  assert.equal(hit(f),1);
  tick(f.g);
}
function isDrawing({g,caster,shooter}) {
  return caster.targetId===shooter.id && caster.windupEnd>g.time;
}
function smokeBetween({g,caster,shooter}) {
  const x=(caster.x+shooter.x)/2,z=(caster.z+shooter.z)/2;
  const smoke={id:'test-smoke',kind:'smoke',type:'smoke',team:0,x,z,y:heightAt(x,z)+1.3,
    burst:true,burstAt:g.time-2,radius:4,starts:g.time-2,ends:g.time+20};
  smoke.limits=measureSmoke(smoke,g.structures);
  g.effects.push(smoke);
}
function pistolAt({g,shooter},target) {
  const dx=target.x-shooter.x,dz=target.z-shooter.z,seq=shooter.input.seq+1;
  const aim={yaw:Math.atan2(dx,-dz),pitch:Math.atan2(target.y+.85-shooter.y-1.62,Math.hypot(dx,dz))};
  const before=target.hp,mag=shooter.sidearm.mag;
  assert(setInput(g,shooter.id,{...aim,seq,fire:true,firePress:seq,firePressTick:g.tick,viewTime:g.time}));
  stepGame(g,dt);
  assert(setInput(g,shooter.id,{...aim,seq:seq+1,fire:false,firePress:seq}));
  assert.equal(shooter.sidearm.mag,mag-1);
  assert(g.events.some(e=>e.tick===g.tick && e.type==='hit' && e.actor===shooter.id &&
    e.target===target.id && e.amount===before-target.hp && e.amount>0));
}

test('two native pistol hits on separate trigger presses provoke a normal half-second point-locked cast',()=>{
  for(const strafe of [false,true]){
    const f=fixture(),{g,caster,shooter,screen}=f;
    pistolAt(f,screen);
    assert(!isDrawing(f));
    for(let i=0;i<20;i++)stepGame(g,dt);
    pistolAt(f,screen);
    assert(isDrawing(f));assert.equal(caster.windupEnd,g.time+.5);
    const point={x:shooter.x,z:shooter.z},hp=shooter.hp,start=g.tick;
    if(strafe)assert(setInput(g,shooter.id,{seq:shooter.input.seq+1,mx:1,yaw:shooter.yaw}));
    for(let i=0;i<31;i++){
      stepGame(g,dt);assert(!g.siegeBolts.some(b=>b.source===caster));
    }
    stepGame(g,dt);
    const bolt=g.siegeBolts.find(b=>b.source===caster);
    assert.equal(g.tick,start+32);assert(bolt);assert.equal(bolt.damage,8);
    assert.equal(bolt.point.x,point.x);assert.equal(bolt.point.z,point.z);
    while(g.time<bolt.end)stepGame(g,dt);
    assert.equal(hp-shooter.hp,strafe?0:8);
  }
});

test('both factions can answer hits on the caster or different members of the same wave',()=>{
  for(const team of [0,1])for(const second of ['caster','screen']){
    const f=fixture({},team);
    hit(f,f.caster);tick(f.g);assert(!isDrawing(f));
    hit(f,f[second]);tick(f.g);assert(isDrawing(f));
  }
});

test('only distinct same-attacker damaging gun ticks in the range and time windows qualify',()=>{
  for(const [name,alter] of [
    ['same tick',f=>{hit(f);hit(f);}],
    ['single tick',f=>hit(f)],
    ['different operators',f=>{hit(f);tick(f.g);const other=f.g.players.find(p=>p.team===f.shooter.team && p!==f.shooter);place(other,20,76);hit(f,f.screen,other);}],
    ['stale hit',f=>{hit(f);tick(f.g,81);hit(f);}],
    ['new life',f=>{hit(f);tick(f.g);f.shooter.deaths++;hit(f);}],
    ['controller changed',f=>{hit(f);tick(f.g);f.shooter.bot=true;hit(f);}],
    ['knife damage',f=>{hit(f);tick(f.g);hit(f,f.screen,f.shooter,'knife');}],
    ['second hit no damage',f=>{hit(f);tick(f.g);assert.equal(f.g.damage(f.screen,0,f.shooter,'pistol'),0);}],
    ['detached wave',f=>{f.screen.wave++;burst(f);}],
    ['different lane',f=>{f.screen.lane='mid';burst(f);}],
    ['too far from caster',f=>{place(f.screen,30.9,76);burst(f);}],
    ['distant shooter',f=>{place(f.shooter,8.99,76);burst(f);}],
    ['caster outside distant shooter view',f=>{
      place(f.shooter,9,76);f.shooter.yaw=-Math.PI/2;
      assert(!visibleCreep(f.g,f.shooter,f.caster));
      assert(sightClear(f.g,{...f.caster,y:f.caster.y+1},{...f.shooter,y:f.shooter.y+1.1}));
      burst(f);
    }],
    ['disconnected',f=>{f.shooter.connected=false;burst(f);}],
    ['blinded',f=>{f.shooter.flashUntil=f.g.time+2;burst(f);}],
    ['smoke',f=>{smokeBetween(f);burst(f);}],
    ['shooter off lane',f=>{
      place(f.shooter,40,59);
      assert(visibleCreep(f.g,f.shooter,f.caster));
      assert(sightClear(f.g,{...f.caster,y:f.caster.y+1},{...f.shooter,y:f.shooter.y+1.1}));
      burst(f);
    }]
  ]){
    const f=fixture();alter(f);tick(f.g);assert(!isDrawing(f),name);
  }
  const far=fixture();place(far.shooter,9,76);
  hit(far);tick(far.g,80);hit(far);tick(far.g);assert(isDrawing(far),'30m and 1.25 seconds inclusive');
  const near=fixture();place(near.shooter,27,76);
  hit(near,near.caster);tick(near.g);hit(near,near.caster);tick(near.g);
  assert(!near.caster._counterfireDraw,'12m is ordinary targeting range');
});

test('distant casts protect waves in all competitive variants and stay out of drills',()=>{
  for(const mode of ['practice','private','unranked']){
    for(const variant of [undefined,'regular','ancient-assault','tower-race','loadout','lane-camp']){
      const f=fixture({mode,variant});burst(f);assert(isDrawing(f),mode+' '+variant);
    }
  }
  for(const mode of ['training','range','tour']){
    const f=fixture({mode});burst(f);
    assert(!isDrawing(f),mode);
    assert.equal(f.caster._waveGunners,undefined);
  }
});

test('sustained farming draws repeated casts at normal cadence, and a fresh burst can provoke another',()=>{
  const f=fixture(),{g,caster}=f;burst(f);assert(isDrawing(f));
  let releases=0,last=caster.lastFired;
  for(let i=0;i<224;i++){
    if(i%16===0)hit(f,f.caster);
    tick(g);
    if(caster.lastFired!==last){last=caster.lastFired;releases++;}
  }
  assert.equal(releases,2);
  tick(g,104);hit(f);tick(g);assert(!isDrawing(f));
  hit(f);tick(g);assert(isDrawing(f));
});

test('a wave fight already in its draw releases at its original time and target',()=>{
  const f=fixture(),{g,caster,shooter}=f;
  const other={...f.screen,id:'test-opposing-escort',team:shooter.team};
  place(other,36,76);
  g.creeps.push(other);g.nextTargetScan=g.time;tick(g);
  const end=caster.windupEnd;
  assert.equal(caster.targetId,other.id);assert.equal(end,g.time+.5);
  burst(f);assert.equal(caster.targetId,other.id);assert.equal(caster.windupEnd,end);
  while(g.time<end)tick(g);
  assert.equal(g.siegeBolts.find(b=>b.source===caster)?.target,other);
});

test('a caster still cooling down revalidates the same visible shooter before starting its draw',()=>{
  for(const prevent of ['none','smoke','new life','rebind','flash','out of range']){
    const f=fixture(),{g,caster,shooter}=f;caster.nextShot=g.time+16*dt;
    burst(f);assert(!isDrawing(f));
    if(prevent==='smoke')smokeBetween(f);
    if(prevent==='new life')shooter.deaths++;
    if(prevent==='rebind')shooter.bot=true;
    if(prevent==='flash')shooter.flashUntil=g.time+2;
    if(prevent==='out of range')place(shooter,8.99,76);
    tick(g,14);assert.equal(isDrawing(f),prevent==='none',prevent);
  }
});

test('interrupted or concealed sources cannot release a pending long bolt',()=>{
  for(const kind of ['caster killed','target killed','target rebinds','target disconnects','new smoke']){
    const f=fixture(),{g,caster,shooter}=f;burst(f);assert(isDrawing(f));
    tick(g,16);
    if(kind==='caster killed')g.damage(caster,caster.hp,shooter,'pistol');
    if(kind==='target killed')shooter.hp=0;
    if(kind==='target rebinds')shooter.bot=true;
    if(kind==='target disconnects')shooter.connected=false;
    if(kind==='new smoke')smokeBetween(f);
    const hp=shooter.hp;tick(g,16);
    assert(!g.siegeBolts.some(b=>b.source===caster),kind);tick(g,64);
    assert.equal(shooter.hp,hp,kind);
  }
});

test('only the same living owner sees an admitted distant draw, and the bolt stays anonymous',()=>{
  const f=fixture(),{g,caster,shooter}=f;burst(f);assert(isDrawing(f));
  const near=snapshot(g,shooter.id),row=near.creeps.find(c=>c.id===caster.id);
  assert.equal(row?.windupEnd,caster.windupEnd);
  assert.equal(row.counterDraw,true);
  const remote=g.players.find(p=>p.team===shooter.team && p!==shooter);
  assert(!snapshot(g,remote.id).creeps.some(c=>c.id===caster.id));
  assert(!Object.keys(row).some(k=>k.startsWith('_') || ['target','targetId','attacker','shooter'].includes(k)));
  assert(!g.events.some(e=>/counterfire|screen|reprisal/i.test(e.type)));
  tick(g,32);
  const effect=snapshot(g,shooter.id).effects.find(e=>e.kind==='bolt');
  assert(effect);assert(!Object.keys(effect).some(k=>['source','target','shooter','attacker','toX','toY','toZ','ends'].includes(k)));
});


test('same-frame smoke, flash, death, controller change and competing ears withdraw the directional warning',()=>{
  for(const reason of ['smoke','flash','death','new life','controller','near ally','release']){
    const f=fixture(),{g,caster,shooter}=f;
    burst(f);assert(isDrawing(f));
    assert.equal(snapshot(g,shooter.id).creeps.find(c=>c.id===caster.id)?.counterDraw,true);
    let ear=shooter;
    if(reason==='smoke')smokeBetween(f);
    if(reason==='flash')shooter.flashUntil=g.time+1;
    if(reason==='death')shooter.hp=0;
    if(reason==='new life')shooter.deaths++;
    if(reason==='controller')shooter.bot=true;
    if(reason==='near ally'){
      ear=g.players.find(p=>p.team===shooter.team && p!==shooter);
      place(ear,shooter.x,shooter.z);ear.yaw=shooter.yaw;
      assert.equal(snapshot(g,ear.id).creeps.find(c=>c.id===caster.id)?.windupEnd,caster.windupEnd);
    }
    if(reason==='release')tick(g,32);
    assert.equal(snapshot(g,ear.id).creeps.find(c=>c.id===caster.id)?.counterDraw,undefined,reason);
  }
});


test('moving behind a registered trunk during an Assault draw withdraws the warning and prevents the shot',()=>{
  const f=fixture(), {g,caster,shooter}=f;
  place(shooter,13,67.2);
  const yaw=Math.atan2(caster.x-shooter.x,shooter.z-caster.z);
  shooter.yaw=yaw;
  hit(f,f.caster);tick(g);hit(f,f.caster);tick(g);
  assert(isDrawing(f));
  assert.equal(snapshot(g,shooter.id).creeps.find(c=>c.id===caster.id)?.counterDraw,true);
  assert(setInput(g,shooter.id,{seq:shooter.input.seq+1,mx:-1,yaw}));
  const hp=shooter.hp;
  let firstObstruction,privateWarningAtCover;
  for(let i=0;i<32;i++){
    stepGame(g,dt);
    const eye={x:caster.x,y:caster.y+1,z:caster.z};
    const d={x:shooter.x-eye.x,y:shooter.y+1.1-eye.y,z:shooter.z-eye.z};
    const len=Math.hypot(d.x,d.y,d.z);
    const cover=rayCover(eye,{x:d.x/len,y:d.y/len,z:d.z/len},len-.4,g.structures);
    if(cover?.material==='trunk' && !firstObstruction){
      firstObstruction=cover.id;
    }
    const cue=snapshot(g,shooter.id).creeps.find(c=>c.id===caster.id)?.counterDraw;
    if(i<31 && !cue)privateWarningAtCover=true;
  }
  assert.equal(firstObstruction,'tree-320');
  assert.ok(privateWarningAtCover);
  assert(!g.siegeBolts.some(b=>b.source===caster));
  for(let i=0;i<80;i++)stepGame(g,dt);
  assert.equal(shooter.hp,hp);
});
