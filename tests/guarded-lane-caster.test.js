import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame, setInput, snapshot, stepGame} from '../game/core.js';
import {sightClear} from '../game/combat.js';
import {heightAt} from '../game/map.js';
import {tickSiege} from '../game/siege.js';
import {measureSmoke} from '../game/smoke.js';

const dt = 1 / 64;
function place(body, x, z) {
  Object.assign(body, {x, z, y:heightAt(x,z)});
}
function fixture(screenTeam = 0) {
  const g = createGame({seed:1151414350, mode:'unranked'});
  Object.assign(g, {time:20, tick:1280, phase:'live'});
  for (const player of g.players) player.bot = false;
  tickSiege(g, 0);
  const creep = (team, index) => g.creeps.find(c => c.id === `c:${team}:mid:1:${index}`);
  const caster = creep(screenTeam, 3), screen = creep(screenTeam, 1), escort = creep(1-screenTeam, 0);
  const shooter = g.players[screenTeam === 0 ? 7 : 2];
  g.creeps = [caster,screen,escort];
  g.nextWave = Infinity;
  for (const [body,x,z,progress] of [
    [caster,-6.3373,5.0843,71.35], [screen,-7.4,2.55,72.29], [escort,3.25,-1.1,70.84]
  ]) {
    place(body,x,z);
    Object.assign(body, {progress, watchX:x, watchZ:z, watchTime:g.time, nextShot:g.time, targetId:null});
  }
  place(shooter,1.3,-.7);
  g.nextTargetScan = g.time;
  return {g,caster,screen,escort,shooter};
}
function run(g, frames, afterStep=()=>{}) {
  for (let i=0;i<frames;i++) {
    stepGame(g,dt);
    afterStep();
  }
}
function pistol({g,screen,shooter}) {
  const seq = shooter.input.seq+1;
  const dx=screen.x-shooter.x,dz=screen.z-shooter.z;
  const aim={yaw:Math.atan2(dx,-dz),pitch:Math.atan2(screen.y+.85-shooter.y-1.62,Math.hypot(dx,dz))};
  const before=screen.hp, mag=shooter.sidearm.mag;
  assert(setInput(g,shooter.id,{...aim,seq,fire:true,firePress:seq,firePressTick:g.tick,viewTime:g.time}));
  run(g,1);
  assert(setInput(g,shooter.id,{...aim,seq:seq+1,fire:false,firePress:seq}));
  assert.equal(shooter.sidearm.mag,mag-1);
  assert(screen.hp>0 && screen.hp<before);
  assert(g.events.some(e=>e.type==='hit' && e.actor===shooter.id && e.target===screen.id && e.amount===before-screen.hp));
}
function cloud(g, x, z) {
  const smoke={id:'test-smoke',type:'smoke',kind:'smoke',team:0,x,y:heightAt(x,z)+1.25,z,
    burst:true,burstAt:g.time-2,radius:4,starts:g.time-2,ends:g.time+20};
  smoke.limits=measureSmoke(smoke,g.structures);
  g.effects.push(smoke);
}
function casterRay(g, caster, target) {
  return sightClear(g,{...caster,y:caster.y+1},{...target,y:target.y+1.1});
}

test('a real pistol round on the screen redirects one cast; the following cast returns to the wave',()=>{
  const f=fixture(),{g,caster,escort,shooter}=f;
  pistol(f);
  assert.equal(caster.targetId,shooter.id);
  assert.equal(caster.windupEnd,g.time+.5);
  const hp=shooter.hp, first=g.tick, launches=new Map();
  run(g,142,()=>{
    for (const bolt of g.siegeBolts.filter(b=>b.source===caster)) {
      if(!launches.has(bolt)) launches.set(bolt,{tick:g.tick,target:bolt.target.id});
    }
  });
  const shots=[...launches.values()];
  assert.equal(shots[0].tick-first,32);
  assert.deepEqual(shots.map(s=>s.target),[shooter.id,escort.id]);
  assert.equal(hp-shooter.hp,8);
});

test('either faction can trigger the ready partner even if both face away from each other',()=>{
  for(const team of [0,1]) {
    const {g,caster,screen,shooter}=fixture(team);
    const yaw=Math.atan2(caster.x-shooter.x,shooter.z-caster.z);
    caster.yaw=yaw;shooter.input={...shooter.input,yaw:yaw+Math.PI};
    assert.equal(g.damage(screen,1,shooter,'pistol'),1);
    run(g,1);
    assert.equal(caster.targetId,shooter.id);
    assert.equal(caster.windupEnd,g.time+.5);
  }
});

test('only a fresh hostile firearm debit on a living same-lane same-wave melee qualifies',()=>{
  const cases=[
    ['friendly gun',f=>f.g.damage(f.screen,1,f.g.players[0],'pistol'),0],
    ['orb',f=>f.g.damage(f.screen,1,f.shooter,'orb'),1],
    ['knife',f=>f.g.damage(f.screen,1,f.shooter,'knife'),1],
    ['untyped damage',f=>f.g.damage(f.screen,1,f.shooter),1],
    ['zero damage',f=>f.g.damage(f.screen,0,f.shooter,'pistol'),0],
    ['lethal screen hit',f=>f.g.damage(f.screen,80,f.shooter,'pistol'),80],
    ['other wave',f=>{f.screen.wave++;return f.g.damage(f.screen,1,f.shooter,'pistol');},1],
    ['other lane',f=>{f.screen.lane='bottom';return f.g.damage(f.screen,1,f.shooter,'pistol');},1],
    ['wrong screen type',f=>{f.screen.type='siege';return f.g.damage(f.screen,1,f.shooter,'pistol');},1],
    ['gun hit on caster',f=>f.g.damage(f.caster,1,f.shooter,'pistol'),1],
    ['creep source',f=>f.g.damage(f.screen,1,f.escort,'pistol'),1],
    ['dead shooter',f=>{f.shooter.hp=0;return f.g.damage(f.screen,1,f.shooter,'pistol');},1],
    ['distant shooter',f=>{place(f.shooter,5.25,-3.1);return f.g.damage(f.screen,1,f.shooter,'pistol');},1],
    ['distant screen',f=>{place(f.screen,-13,10.5);return f.g.damage(f.screen,1,f.shooter,'pistol');},1],
    ['no screen hit',()=>0,0]
  ];
  for (const [name,apply,amount] of cases) {
    const f=fixture(),{g,caster,escort}=f;
    assert.equal(apply(f),amount,name);
    run(g,1);
    assert.equal(caster.targetId,escort.id,name);
    assert.equal(caster.windupEnd,g.time+.5,name);
  }
});

test('a fresh hit can wait through the final half-second of cooldown; longer gaps and an existing draw are never interrupted',()=>{
  for (const [delay,eligible] of [[24,true],[32,true],[33,false]]) {
    const {g,caster,screen,shooter,escort}=fixture();
    caster.nextShot=g.time+delay*dt;
    g.damage(screen,1,shooter,'pistol');
    run(g,delay-1); assert.equal(caster.windupEnd,undefined);
    run(g,1);assert.equal(caster.windupEnd,g.time+.5);
    assert.equal(caster.targetId,eligible?shooter.id:escort.id);
  }
  const {g,caster,screen,shooter,escort}=fixture();
  run(g,1);
  const original=caster.windupEnd;
  assert.equal(caster.targetId,escort.id);
  g.damage(screen,5,shooter,'smg');
  run(g,31);assert.equal(caster.windupEnd,original);
  run(g,1);
  assert.equal(g.siegeBolts.find(b=>b.source===caster)?.target,escort);
  run(g,72);assert.equal(caster.targetId,escort.id);
});

test('an existing player target and a pending hit do not allow a second player to steal or stack this response',()=>{
  const f=fixture(),{g,caster,screen,shooter}=f;
  const second=g.players[8];place(second,shooter.x+.8,shooter.z-.55);
  g.damage(screen,1,shooter,'pistol');g.damage(screen,1,second,'rifle');
  run(g,1);assert.equal(caster.targetId,shooter.id);
  const f2=fixture(), other=f2.g.players[8];place(other,f2.shooter.x+.8,f2.shooter.z-.55);
  f2.caster.targetId=other.id;f2.g.nextTargetScan=f2.g.time+.2;
  f2.g.damage(f2.screen,1,f2.shooter,'pistol');run(f2.g,1);
  assert.equal(f2.caster.targetId,other.id);
});

test('smoke or a solid plank prevents acquisition; an intervening cloud before readiness prevents a queued draw',()=>{
  for (const barrier of ['cloud','plank','during cooldown']) {
    const {g,caster,screen,shooter}=fixture();
    if(barrier==='plank') {
      place(caster,-12.1,5.3);place(shooter,-12.1,2.75);place(screen,-13.45,5.4);
    } else if(barrier==='cloud') cloud(g,-2.5,2.0);
    if(barrier==='during cooldown') {
      assert(casterRay(g,caster,shooter));
      caster.nextShot=g.time+.25;
      g.damage(screen,1,shooter,'pistol');cloud(g,-2.5,2.0);
    } else g.damage(screen,1,shooter,'pistol');
    assert.equal(casterRay(g,caster,shooter),false,barrier);
    run(g,barrier==='during cooldown'?16:1);
    assert.notEqual(caster.targetId,shooter.id,barrier);
  }
});

test('death or lost sight before the release prevents the locked bolt and the player debit',()=>{
  for (const interrupt of ['caster death','smoke','target death']) {
    const f=fixture(),{g,caster,shooter}=f;
    pistol(f);assert.equal(caster.targetId,shooter.id);
    const hp=shooter.hp;run(g,18);
    if(interrupt==='caster death') assert.equal(g.damage(caster,caster.hp,shooter,'pistol'),55);
    if(interrupt==='smoke') {cloud(g,-2.5,2.0);assert.equal(casterRay(g,caster,shooter),false);}
    if(interrupt==='target death') shooter.hp=0;
    run(g,44,()=>assert(!g.siegeBolts.some(b=>b.source===caster&&b.target===shooter),interrupt));
    if(interrupt!=='target death')assert.equal(shooter.hp,hp,interrupt);
  }
});

test('visible participants receive the usual windup; a hidden opponent receives neither the caster nor its assignment',()=>{
  const f=fixture(),{g,caster,shooter}=f;
  const distant=g.players[8], ally=g.players[2];place(ally,-12,14);
  // An unsighted enemy stays at ground level inside ordinary deployed smoke.
  place(distant,-17,0);
  cloud(g,distant.x,distant.z);
  pistol(f);assert.equal(caster.targetId,shooter.id);
  for(const viewer of [shooter,ally,distant]){
    const state=snapshot(g,viewer.id);
    const visible=state.creeps.find(c=>c.id===caster.id);
    if(viewer===distant) {assert.equal(visible,undefined);continue;}
    assert.equal(visible.windupEnd,caster.windupEnd);
    for(const key of ['target','targetId','attacker','_screenVolley','_screenHit','_windupPoint','_windupDamage'])assert(!Object.hasOwn(visible,key));
    assert(!state.events.some(e=>e.type.includes('screen')||e.type.includes('guard')));
  }
  run(g,32);
  const row=snapshot(g,shooter.id).effects.find(b=>b.kind==='bolt');
  assert(row);
  for(const key of ['source','target','targetId','attacker','toX','toY','toZ','ends'])assert(!Object.hasOwn(row,key));
});
