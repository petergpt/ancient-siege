import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,stepGame,snapshot,snapshotFrame} from '../game/core.js';
import {WEAPONS,semiAutomatic} from '../game/firearms.js';
import {nextShotAccuracy,recoilReset} from '../game/accuracy.js';
import {stepVelocity} from '../game/fountain-run.js';
import {heightAt} from '../game/map.js';
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js';
import {createOwnerWalk,walkAxes} from '../client/owner-walk.js';
import {ownerShotSpread} from '../client/owner-shot-spread.js';
import {weaponImpulse} from '../client/weapon-action-art.js';
import {wantsFireFeedback} from '../client/fire-trigger.js';
import {firingStats} from '../client/weapon-purpose.js';
import {rangeReadout} from '../client/range-readout.js';

const dt=1/64;
const resting={grounded:true,crouched:false,scoped:true,speed:0,lastFired:0};
const sight={verticalFovDeg:78,heightCssPx:720,drawnWeapon:'rifle'};
const owner=(s,id)=>s.players.find(p=>p.id===id);
const near=(actual,expected)=>assert(Math.abs(actual-expected)<1e-8,actual+' vs '+expected);

function fixture(weapon='rifle'){
  const g=createGame({mode:'private',variant:'ancient-assault',seed:6412});
  Object.assign(g,{phase:'live',time:80,tick:5120,nextWave:Infinity});
  for(const p of g.players)p.bot=false;
  const p=g.players[0],w=WEAPONS[weapon];
  Object.assign(p,{x:-17.75,z:14.75,y:heightAt(-17.75,14.75),yaw:0,pitch:.6,
    weapon,slot:w.slot,[w.slot]:{id:weapon,mag:w.mag,reserve:w.reserve}});
  let seq=0;
  const tick=(input={})=>{
    assert(setInput(g,p.id,{seq:++seq,yaw:p.yaw,pitch:p.pitch,...input}));
    stepGame(g,dt);
  };
  const shots=()=>g.events.filter(e=>e.type==='shot'&&e.actor===p.id);
  return {g,p,w,tick,shots};
}

test('a grounded counter-strafe plants on tick five, with matching server position and stance accuracy',()=>{
  const {g,p,tick}=fixture();
  const input=mx=>({mx,mz:0,yaw:0,scope:true,walk:false,crouch:false});
  for(let n=0;n<12;n++)tick(input(1));
  assert.equal(p.speed,4.8);
  const s=snapshot(g,p.id),me=owner(s,p.id),walk=createOwnerWalk();
  walk.receive(s,me,0);
  const axes=walkAxes(input(-1));
  const pending=[{seq:me.ack+1,sent:0,axes}];
  for(let n=1;n<=9;n++){
    tick({...input(-1),fire:n===5});
    const predicted=walk.sample(s,me,n*1000*dt,pending,axes);
    near(predicted.x,p.x);near(predicted.z,p.z);
    if(n<5)assert(p.vx>0);
    if(n===5){
      assert.equal(p.speed,0);assert.equal(p.shotSerial,1);
      assert.equal(p.spread,nextShotAccuracy(resting,'rifle',0,1).spread);
      assert.equal(predicted.gaitSpeed,0);
    }
    if(n>5)assert(p.vx<0 && p.speed<=4.8);
  }
});

test('key release, diagonal turns, and airborne movement never get reversal braking',()=>{
  const stop={vx:4.8,vz:0},air={...stop},turn={...stop};
  for(let n=1;n<=8;n++){
    stepVelocity(stop,0,0,4.8,dt,true);
    if(n<8)assert(stop.vx>0);
  }
  near(stop.vx,0);
  stepVelocity(air,-4.8,0,4.8,dt,false);
  near(air.vx,4.8-(4.8/.18)*dt);
  stepVelocity(turn,-4.8/Math.SQRT2,4.8/Math.SQRT2,4.8,dt,true);
  assert(turn.vz>0);
  near(Math.hypot(turn.vx-4.8,turn.vz),4.8/.18*dt);
  for(const speed of [1.5,2.2,4.8,6.8,8.4]){
    const v={vx:speed,vz:0};
    let ticks=0;
    while(v.vx>0 && ticks++<6)stepVelocity(v,-speed,0,speed,dt,true);
    assert.equal(v.vx,0,'plant without overshooting at '+speed);
    assert(ticks<=5);
  }
});

test('continuous automatic fire keeps cadence and gives each magazine a repeatable two-sided recoil path',()=>{
  const paths=new Set();
  for(const id of ['smg','carbine','rifle','support']){
    const {tick,p,shots,w}=fixture(id);
    for(let n=0;n<400 && p.primary.mag>0;n++)tick({fire:true,scope:true});
    const sequence=shots();
    assert.equal(sequence.length,w.mag);
    const pattern=[];
    for(const [i,event] of sequence.entries()){
      const nominal=i*60/w.rpm;
      assert(Math.abs(event.t-sequence[0].t-nominal)<dt);
      const aim=nextShotAccuracy(resting,id,i,60/w.rpm);
      assert.equal(aim.nextBurst,i+1);
      assert.deepEqual(aim,nextShotAccuracy(resting,id,i,60/w.rpm));
      // The game trace, including the seeded cone, must stay inside the
      // advertised disk even while firing past the old ten-round cutoff.
      const x=event.toX-event.x,y=event.toY-event.y,z=event.toZ-event.z;
      const yaw=Math.atan2(x,-z),pitch=Math.atan2(y,Math.hypot(x,z));
      assert(Math.hypot(yaw-p.yaw-aim.yaw,pitch-p.pitch-aim.pitch)<=aim.spread+1e-8);
      pattern.push(aim.yaw);
    }
    const tail=pattern.slice(10);
    assert(Math.max(...tail)>0 && Math.min(...tail)<0);
    assert(new Set(tail).size>=7);
    paths.add(JSON.stringify(tail.slice(0,10)));
  }
  assert.equal(paths.size,4);
});

test('burst pauses recover progressively, carry through the next round and fully reset at rest',()=>{
  for(const id of ['rifle','smg','carbine','support']){
    const aim=gap=>nextShotAccuracy(resting,id,8,gap);
    const held=aim(.17),partial=aim(.26),settled=aim(recoilReset+.001);
    near(partial.pitch,held.pitch/2);near(partial.yaw,held.yaw/2);
    assert.equal(held.nextBurst,9);assert.equal(partial.nextBurst,5);
    assert.equal(settled.nextBurst,1);
    assert.equal(settled.resetSeconds,0);
    assert.equal(settled.pitch,0);assert.equal(settled.yaw,0);
  }
  const {tick,p}=fixture();
  for(let n=0;n<120 && p.shotSerial<8;n++)tick({fire:true,scope:true});
  assert.equal(p.burst,8);
  for(let n=0;n<16;n++)tick({scope:true});
  tick({fire:true,scope:true});
  const recovery=nextShotAccuracy(resting,'rifle',8,17*dt);
  assert.equal(p.burst,recovery.nextBurst);
  for(let n=0;n<21;n++)tick({scope:true});
  tick({fire:true,scope:true});
  assert.equal(p.burst,1);
});

test('only the active shooter receives a recoil index, even when the entire shot history falls off the wire',()=>{
  const {g,p,tick}=fixture();
  const encoder=createWireEncoder();
  const before=encodeState(encoder,snapshot(g,p.id)).state;
  assert.equal(owner(before,p.id).shotBurst,0);
  for(let n=0;n<145 && p.shotSerial<14;n++)tick({fire:true,scope:true});
  assert.equal(p.burst,14);
  for(let n=0;n<110;n++)g.emit('clock',{});
  const frame=snapshotFrame(g);
  const after=applyStateDelta(before,encodeState(encoder,snapshot(g,p.id,frame)).delta);
  assert(!after.events.some(e=>e.type==='shot'));
  const self=owner(after,p.id);
  assert.equal(self.shotBurst,14);
  const expected=nextShotAccuracy(p,p.weapon,p.burst,p.lastFired+60/WEAPONS.rifle.rpm);
  const readout=ownerShotSpread(after,p.id,sight);
  assert.equal(readout.recoil.yawRad,expected.yaw);
  assert.equal(readout.recoil.pitchRad,expected.pitch);
  assert.equal(ownerShotSpread(after,p.id,{...sight,drawnWeapon:'pistol'}),null);
  assert.equal(ownerShotSpread({...after,paused:true},p.id,sight),null);
  for(const q of [g.players[1],g.players[5]]){
    assert.equal(owner(snapshot(g,q.id,frame),p.id).shotBurst,undefined);
    assert.equal(ownerShotSpread(after,q.id,sight),null);
  }
  // A legacy snapshot cannot infer an exact recoil from a missing chain.
  delete self.shotBurst;
  assert.equal(ownerShotSpread(after,p.id,sight).recoil,null);
  tick({slot:2});
  assert.equal(owner(snapshot(g,p.id),p.id).shotBurst,0);
  tick({slot:3});
  assert.equal(owner(snapshot(g,p.id),p.id).shotBurst,undefined);
});

test('weapon comparisons, predicted trigger feedback and accepted shots agree for all eight firearms',()=>{
  for(const [id,gun] of Object.entries(WEAPONS)){
    const {tick,p}=fixture(id);
    const semi=semiAutomatic(id);
    for(let n=0;n<50;n++)tick({fire:true});
    assert.equal(p.shotSerial===1,semi);
    assert.equal(wantsFireFeedback(id,true,false),!semi);
    assert.equal(wantsFireFeedback(id,false,true),true);
    const en=firingStats(id,false),es=firingStats(id,true);
    assert.equal(en.mode,semi?'Semi':'Auto');
    assert.equal(en.cadence,gun.rpm+' rpm');assert.equal(es.cadence,gun.rpm+' dpm');
    assert.equal(en.range,gun.range+' m');assert.match(es.description,semi?/Semiautomática/:/Automática/);
  }
  assert.equal(firingStats('orb',false),null);
  assert(weaponImpulse('smg')<weaponImpulse('carbine'));
  assert(weaponImpulse('carbine')<weaponImpulse('rifle'));
  assert(weaponImpulse('heavy')>weaponImpulse('pistol'));
  assert(weaponImpulse('scatter')>weaponImpulse('rifle'));
});

test('the sight and bilingual range show the first legal follow-up, including semi-auto cooldown',()=>{
  for(const id of ['heavy','marksman']){
    const {g,p,w,tick}=fixture(id);
    tick({fire:true,scope:true});
    const s=snapshot(g,p.id),me=owner(s,p.id);
    const sightAt=ownerShotSpread(s,p.id,{...sight,drawnWeapon:id});
    const ticks=Math.ceil(64*60/w.rpm);
    const aim=nextShotAccuracy(p,id,p.burst,p.lastFired+ticks*dt);
    assert.equal(sightAt.recoil.pitchRad,aim.pitch);
    const en=rangeReadout(me,w,{},s.time),es=rangeReadout(me,w,{},s.time,true);
    assert.match(en,/Next recoil /);
    assert.match(es,/m daño pleno · .* cabeza\n0,0 m\/s/);
    if(id==='heavy'){
      assert(aim.pitch>0 && aim.pitch<.004);
      assert.match(en,/Next recoil 0\.06° up .*reset in 320 ms/);
      assert.match(es,/Retroceso 0,06° arriba .*estable en 320 ms/);
    }else{
      assert.equal(aim.pitch,0);
      assert.match(en,/Accuracy settled\nNext recoil 0\.00° up$/);
    }
    for(let i=1;i<ticks;i++)tick({scope:true});
    tick({scope:true,fire:true});
    assert.equal(p.shotSerial,2);
    assert.equal(p.burst,aim.nextBurst);
  }
});
