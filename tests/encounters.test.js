import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame, setInput, snapshot, stepGame} from '../game/core.js';
import {tickField} from '../game/field.js';
import {heightAt} from '../game/map.js';
import {tickSiege} from '../game/siege.js';
import {heroImpact} from '../game/encounters.js';
import {laneContact} from '../client/lane-contact.js';
import {createAwardFeedback} from '../client/award-feedback.js';
import {createAwardBatch, awardBatchText} from '../client/award-batch.js';
import {earnedLines} from '../client/owner-reward-readout.js';
import {receiptText} from '../client/engagement-feedback.js';
import {delayedObserverView} from './observer-harness.js';

const dt=1/64;
function place(p,x,z){
  Object.assign(p,{x,y:heightAt(x,z),z});
}
function gameAt(time,variant='regular'){
  const g=createGame({mode:'practice',variant,seed:1151414350});
  Object.assign(g,{phase:'live',tick:time*64,time});
  for(const p of g.players)p.bot=false;
  return g;
}
function aim(p,t,h=.85){
  const dx=t.x-p.x,dz=t.z-p.z;
  p.yaw=Math.atan2(dx,-dz);
  p.pitch=Math.atan2(t.y+h-p.y-1.62,Math.hypot(dx,dz));
}
function fire(g,p){
  const seq=p.input.seq+1;
  assert(setInput(g,p.id,{seq,yaw:p.yaw,pitch:p.pitch,fire:true,firePress:seq,firePressTick:g.tick,viewTime:g.time}));
  stepGame(g);
  assert(setInput(g,p.id,{seq:seq+1,yaw:p.yaw,pitch:p.pitch,fire:false,firePress:seq}));
  return g.events.find(e=>e.tick===g.tick&&e.type==='hit'&&e.actor===p.id);
}

test('a real shot and the scoped contact agree on caster protection, range and counterplay',()=>{
  for(const [scenario,expected] of [['protected',9],['flanked',24],['dead caster',24],['separated',24]]){
    const g=gameAt(20);
    tickSiege(g,0);
    const [caster,screen]=['ranged','melee'].map(type=>g.creeps.find(c=>c.type===type&&c.team===1&&c.lane==='bottom'));
    const p=g.players[0];
    g.creeps=[caster,screen];g.nextWave=Infinity;
    place(caster,39,76);place(screen,37,74);place(p,20,76);
    if(scenario==='flanked')place(p,27,76);
    if(scenario==='dead caster')caster.hp=0;
    if(scenario==='separated')place(caster,48,76);
    aim(p,screen);
    const view=snapshot(g,p.id);
    const contact=laneContact(view,p);
    assert.equal(contact.state,expected===9?'ward':'frontline',scenario);
    const hit=fire(g,p);
    assert.equal(hit?.target,screen.id,scenario);
    assert.equal(hit.amount,expected,scenario);
    assert.equal(Boolean(hit.ward),expected===9,scenario);
    assert.equal(screen.hp,80-expected,scenario);
  }
});

test('a real hero can absorb a sustained burst and waiting between hits restores opening damage',()=>{
  const g=gameAt(20);
  const p=g.players[0],foe=g.players[5];
  g.nextWave=Infinity;
  place(p,-3,-3);place(foe,3,3);
  Object.assign(p,{weapon:'rifle',slot:'primary',primary:{id:'rifle',mag:24,reserve:96}});
  for(const damage of [34,20,20,20]){
    aim(p,foe,1.07);
    assert.equal(fire(g,p)?.amount,damage);
    for(let i=0;i<10;i++)stepGame(g);
  }
  assert.equal(foe.hp,6);
  assert.equal(foe.deaths,0);
  aim(p,foe,1.07);fire(g,p);
  assert.equal(foe.deaths,1);
  assert.equal(foe._deathRecap.hits,5);
  assert(foe._deathRecap.span>=.6);
  assert.equal(heroImpact(34,'rifle','torso',.55),34);
  assert.equal(heroImpact(100,'rifle','head',5),72);
  assert.equal(heroImpact(150,'marksman','head',5),150);
});

test('a camp pays only nearby contributors on the winning team once, respecting both caps',()=>{
  for(const [tier,credits,heal] of [['small',90,10],['medium',150,16],['hard',240,24],['ancient',360,32]]){
    const g=gameAt(60,'ancient-assault');
    tickField(g,dt);
    const site=g.field.find(f=>f.type==='camp'&&f.tier===tier&&f._pack?.length);
    const [p,ally,far,dead,bystander,rival]=g.players;
    for(const player of [p,ally,far,dead,bystander,rival]){
      place(player,site.x+3,site.z);
      player.hp=50;
    }
    ally.credits=5995;ally.hp=98;
    const pack=[...site._pack];
    for(const contributor of [ally,far,dead,rival])g.damage(pack[0],1,contributor,'knife');
    far.x=site.x+16;
    dead.deaths++;
    const feed=createAwardFeedback(),queue=createAwardBatch();
    const read=()=>({...snapshot(g,p.id),matchId:'jungle'});
    feed.sample(read(),p.id,true);
    g.tick++;g.time+=dt;
    for(const unit of pack)g.damage(unit,unit.hp,p,'knife');
    assert.deepEqual([p.credits,p.hp,ally.credits,ally.hp],[3000+credits,50+heal,6000,100]);
    for(const outsider of [far,dead,bystander,rival]){
      assert.equal(outsider.credits,3000);assert.equal(outsider.hp,50);
      assert.equal(snapshot(g,outsider.id).players.find(v=>v.id===p.id).engagementReceipts,undefined);
    }
    const state=read();
    const receipt=state.players.find(v=>v.id===p.id).engagementReceipts.at(-1);
    assert.equal(receipt.kind,'camp');
    assert.equal(delayedObserverView(g).players.find(v=>v.id===p.id).engagementReceipts,undefined);
    assert.equal(receipt.heal,heal);
    assert.equal(receipt.delta,credits);
    assert.equal(receiptText(state,p,receipt).award,'+'+credits+' CR · +'+heal+' HP');
    assert.equal(receiptText(state,p,receipt,'es').award,'+'+credits+' CR · +'+heal+' PS');
    queue.add(feed.sample(state,p.id,true));
    const batch=queue.present();
    assert.equal(earnedLines(batch.groups,'en')[0].amount,credits);
    assert.doesNotMatch(awardBatchText(batch,state,'es').headline,/undefined/);
    assert.deepEqual(feed.sample(state,p.id,true),[]);
    assert.equal(g.damage(pack.at(-1),100,p,'knife'),0);
    assert.equal(p.credits,3000+credits);
  }
});

test('a camp answers once with an anonymous point-locked bolt that a sidestep can evade',()=>{
  for(const moved of [false,true]){
    const g=gameAt(60,'tower-race');g.nextWave=Infinity;
    tickField(g,dt);
    const site=g.field.find(f=>f.id==='site-camp-medium-top'),[mob,other]=site._pack;
    const p=g.players[0];
    place(p,-11.09,-49.52);aim(p,mob);
    assert.equal(fire(g,p)?.target,mob.id);
    const [flight]=g.siegeBolts;
    assert.equal(flight?.source,mob);
    assert.equal(flight.target,p);
    assert(flight.end-g.time>.6);
    g.damage(other,10,p,'pistol');
    assert.equal(g.siegeBolts.length,1);
    const shown=snapshot(g,p.id).effects.find(e=>e.kind==='bolt');
    assert(shown && !('target' in shown) && !('toX' in shown));
    if(moved)assert(setInput(g,p.id,{seq:p.input.seq+1,yaw:p.yaw,mx:1}));
    while(g.time<flight.end)stepGame(g);
    assert.equal(p.hp,moved?100:90);
  }
});

test('a hard camp allows passage but challenges a lingering visitor in its clearing',()=>{
  const g=gameAt(60);g.nextWave=Infinity;
  tickField(g,dt);
  const [mob]=g.field.find(f=>f.id==='site-camp-hard-2-top')._pack;
  const p=g.players[0];
  place(p,mob.x,mob.z+1.6);
  for(let i=0;i<72;i++)stepGame(g);
  assert.equal(p.hp,100);
  for(let i=0;i<20;i++)stepGame(g);
  assert.equal(mob.state,'engaged');
  assert(p.hp<100);
});

test('a wounded hero can regroup with one or several teammates after four quiet seconds',()=>{
  const g=gameAt(20);g.nextWave=Infinity;
  g.structures=[]; // Isolate recovery from mid tower fire.
  const [p,a,b]=g.players;
  place(p,-3,-3);place(a,0,0);place(b,1,1);
  const own=()=>snapshot(g,p.id).players.find(v=>v.id===p.id);
  const tick=n=>{for(let i=0;i<n;i++)stepGame(g);};
  g.damage(p,54,g.players[5],'rifle');
  tick(255);assert.equal(p.hp,46);
  tick(1);assert.equal(p.hp,51);
  assert.equal(own().rallyHeal,5);
  assert.equal(delayedObserverView(g).players.find(v=>v.id===p.id).rallyHeal,undefined);
  assert.equal(snapshot(g,a.id).players.find(v=>v.id===p.id).rallyHeal,undefined);
  tick(63);assert.equal(p.hp,51);assert.equal(own().rallyHeal,undefined);
  tick(1);assert.equal(p.hp,56);
  tick(64);assert.equal(p.hp,60);assert.equal(own().rallyHeal,4);
  tick(128);assert.equal(p.hp,60);
  g.damage(p,15,g.players[5],'rifle');
  place(a,20,20);place(b,21,21);tick(300);assert.equal(p.hp,45);
  place(a,0,0);
  p.lastFired=g.time;tick(250);assert.equal(p.hp,45);
  tick(14);assert.equal(p.hp,50);
  g.damage(p,1,g.players[5],'rifle');
  assert.equal(own().rallyHeal,undefined);
});
