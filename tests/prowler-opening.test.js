import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,snapshot,snapshotFrame} from '../game/core.js';
import {tickField} from '../game/field.js';
import {tickSiege} from '../game/siege.js';
import {heightAt} from '../game/map.js';

const dt=1/64;
const siteId='site-camp-medium-3-top';
function place(body,x,z){Object.assign(body,{x,z,y:heightAt(x,z)});}
function scene(variant='lane-camp',mode='private'){
  const g=createGame({variant,mode,seed:4347,difficulty:'regular'});
  Object.assign(g,{phase:'live',time:60});
  tickField(g,dt);tickSiege(g,0);
  const site=g.field.find(f=>f.id===siteId),[far,near]=site._pack;
  const knife=g.players[7],support=g.players[6];
  place(knife,15.6367663259,-47.6145892268);
  place(support,knife.x+.45,knife.z);
  function step(n=1){for(let i=0;i<n;i++){g.tick++;g.time+=dt;tickField(g,dt);}}
  function start(){
    assert.equal(g.damage(near,35,knife,'knife'),35);
    step();
    assert.deepEqual(site._pack.map(b=>b.state),['engaged','engaged']);
    return g.tick;
  }
  return {g,site,near,far,knife,support,step,start};
}
const releases=(g,b)=>g.events.filter(e=>e.type==='camp-bolt'&&e.entity===b.id);

test('the visible opening faces its original target for 64 ticks while the companion can draw subsequent aggro',()=>{
  const {g,site,near,far,knife,support,step,start}=scene(),begin=start();
  const origin=site._pack.map(b=>[b.x,b.z]);
  const visible=snapshot(g,knife.id).field.filter(f=>f.siteId===site.id||site._pack.some(b=>b.id===f.id));
  assert.equal(visible.length,2);
  for(const f of visible){assert.equal(f.state,'engaged');assert.equal(f.windup,undefined);assert.equal(f.windupEnd,undefined);}
  step(7);assert.equal(g.damage(near,25,support,'support'),25);step(20);
  assert.equal(g.damage(far,25,support,'support'),25);step(36);
  assert.equal(g.tick,begin+63);assert.equal(knife.hp,100);assert.equal(support.hp,100);
  assert.deepEqual(site._pack.map(b=>[b.x,b.z]),origin);
  for(const b of site._pack){
    assert.equal(b._aggressor,support.id);
    assert.equal(b.yaw,Math.atan2(knife.x-b.x,b.z-knife.z));
    assert.equal(releases(g,b).length,0);
  }
  assert.doesNotMatch(JSON.stringify(snapshotFrame(g).field),/openingStrike|openingSpent|windupTarget/);
  step();assert.equal(knife.hp,88);assert.equal(support.hp,100);
  for(const b of site._pack){
    const [release]=releases(g,b);
    assert.deepEqual(Object.keys(release).sort(),['entity','id','t','tick','type','x','z']);
    assert.equal(release.tick,begin+64);
  }
  step(108);assert.equal(support.hp,100);
  step();assert.equal(support.hp,88);assert.equal(knife.hp,88);
  for(const b of site._pack){
    const [first,second]=releases(g,b);
    assert.equal(second.tick-first.tick,109);
    assert.deepEqual(Object.keys(second).sort(),Object.keys(first).sort());
  }
});

test('leaving range or sight, breaking the leash, or changing operator life cancels without a contact and re-entry needs a full draw',()=>{
  for(const why of ['range','smoke','leash','death','new life','new controller','disconnect','protection']){
    const {g,knife,near,step,start}=scene();
    const x=knife.x,z=knife.z;
    start();step(63);
    if(why==='range')place(knife,x,z+7);
    if(why==='leash')place(knife,x,z+18);
    if(why==='smoke')g.effects.push({id:'case-smoke',kind:'smoke',x:near.x,y:near.y,z:near.z,radius:4,starts:g.time-1,ends:g.time+2});
    if(why==='death')g.damage(knife,knife.hp);
    if(why==='new life')knife.deaths++;
    if(why==='new controller')knife.bot=!knife.bot;
    if(why==='disconnect')knife.connected=false;
    if(why==='protection')knife.protectionUntil=g.time+2;
    step();
    assert.equal(releases(g,near).length,0,why);
    assert.equal(near._openingSpent,undefined,why);
    place(knife,x,z);knife.hp=100;knife.connected=true;knife.protectionUntil=0;g.effects=[];
    assert.equal(g.damage(near,1,knife,'knife'),1);
    step();
    const remaining=Math.round((near._openingStrike.end-g.time)*64);
    assert(remaining===63||remaining===64,why);
    step(remaining-1);assert.equal(knife.hp,100,why);assert.equal(releases(g,near).length,0,why);
    step();assert.equal(releases(g,near).length,1,why);
  }
});

test('an interrupted first commitment never transfers its elapsed time to a new pack aggressor',()=>{
  const {g,site,far,near,knife,support,step,start}=scene();
  start();step(62);
  assert.equal(g.damage(far,25,support,'support'),25);
  place(knife,knife.x,knife.z+9);
  step();const replacement=g.tick;
  for(const b of site._pack)assert.equal(b._openingStrike.id,support.id);
  step();assert.equal(support.hp,100);assert.equal(knife.hp,100);
  step(62);assert.equal(support.hp,100);
  step();assert.equal(support.hp,88);assert.equal(releases(g,near)[0].tick,replacement+64);
});

test('a killed prowler cannot release its strike; a full surviving camp reset restores the opening and reward',()=>{
  const {g,site,far,near,knife,step,start}=scene();
  const x=knife.x,z=knife.z;
  start();step(63);assert.equal(g.damage(near,near.maxHp,knife,'knife'),near.maxHp-35);
  step();assert.equal(knife.hp,94);assert.equal(releases(g,near).length,0);
  assert.equal(near._openingStrike,undefined);
  place(knife,x,z+25);step();assert.equal(far.state,'idle');assert.equal(far._openingSpent,undefined);
  place(knife,x,z);g.damage(far,1,knife,'knife');step(108);
  assert.equal(far._openingStrike.end,g.time+1);
  step(63);assert.equal(knife.hp,94);
  g.damage(far,far.maxHp,knife,'knife');step();
  assert.equal(releases(g,far).length,1);
  assert.equal(g.field.filter(f=>f.type==='ammo'&&f.x===site.x&&f.z===site.z&&f.charge===2).length,1);
  assert.equal(g.events.filter(e=>e.type==='camp-cleared'&&e.entity===site.id).length,1);
});

test('a melee creep can provoke a full opening through the original camp pull and loses contact when its pull expires',()=>{
  const {g,far,near,knife,step,start}=scene();
  start();step(4);
  g.damage(far,far.maxHp,knife,'knife'); // Only the remaining animal can hit this creep.
  const creep=g.creeps.find(c=>c.type==='melee'&&c.hp>0);
  place(creep,knife.x,knife.z);
  assert.equal(g.damage(near,1,creep),1);
  place(knife,knife.x,knife.z+7);
  step();assert.equal(near._openingStrike.id,creep.id);
  near._pullUntil=g.time+63*dt;
  const hp=creep.hp;
  step(64);assert.equal(creep.hp,hp);assert.equal(releases(g,near).length,0);
  assert.equal(g.damage(near,1,creep),1);
  step(64);assert.equal(creep.hp,hp);
  step();assert.equal(creep.hp,hp-6);assert.equal(releases(g,near).length,1);
});

test('the first planted swing spends its recovery on a committed-reach miss and never exceeds the five-metre camp limit',()=>{
  for(const [initial,atRelease,hits,spent] of [[2,2.33,true,true],[2,2.35,false,true],
    [4.85,4.99,true,true],[4.85,5.01,false,false]]){
    const {g,near,far,knife,support,step,start}=scene();
    place(knife,near.x,near.z+initial);
    start();
    assert(Math.abs(near._openingStrike.reach-Math.min(5,initial+.34))<1e-6);
    g.damage(far,far.hp,support,'support');
    step(63);assert.equal(knife.hp,100);
    place(knife,near.x,near.z+atRelease);step();
    assert.equal(knife.hp,hits?94:100);
    assert.equal(releases(g,near).length,hits?1:0);
    assert.equal(!!near._openingSpent,spent);
    if(spent){
      assert.equal(near._openingStrike,undefined);
      step(108);assert.equal(support.hp,100);
      step();assert.equal(support.hp,94);
    }else{
      assert.equal(near._openingStrike.id,support.id);
      assert.equal(near._openingStrike.end,g.time+1);
    }
  }
});

test('simultaneous rooms select their own northern retaliation, with immediate stock strikes on regular and Tower Race',()=>{
  const variants=['regular','lane-camp','tower-race','loadout'];
  const rooms=variants.map(variant=>scene(variant));
  for(const room of rooms)room.start();
  assert.deepEqual(rooms.map(room=>room.knife.hp),[88,100,88,100]);
  for(const room of rooms)room.step(63);
  assert.deepEqual(rooms.map(room=>room.knife.hp),[88,100,88,100]);
  for(const room of rooms)room.step();
  assert.deepEqual(rooms.map(room=>room.knife.hp),[88,88,88,88]);
});

test('drills ignore optional prowler combat even with a stale match variant',()=>{
  for(const variant of ['lane-camp','loadout']){
    for(const mode of ['range','tour','training']){
      const room=scene(variant,mode);room.start();assert.equal(room.knife.hp,88);
    }
  }
});
