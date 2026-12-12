import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,setInput,snapshot} from '../game/core.js';
import {tickCombat,tickReinforcements,WEAPONS} from '../game/combat.js';
import {tickField} from '../game/field.js';
import {heightAt} from '../game/map.js';
import {delayedObserverView} from './observer-harness.js';
import {nearbyInstruction} from '../client/ui.js';
import {fieldModel} from '../client/models.js';

const dt=1/64;
function match(variant='ancient-assault'){
  const g=createGame({mode:'practice',variant});
  Object.assign(g,{time:20,phase:'live',tick:1280});
  for(const p of g.players)Object.assign(p,{bot:false,protectionUntil:-1});
  return g;
}
function place(p,x,z){
  Object.assign(p,{x,z,y:heightAt(x,z),protectionUntil:-1});
}
function buy(g,p){
  p.credits=9000;
  assert(setInput(g,p.id,{seq:1,buy:['rifle']}));
  tickCombat(g,dt);
  assert.equal(p.primary?.id,'rifle');
  const gun=p.primary;
  gun.mag=6;gun.reserve=16;
  return gun;
}
const owner=(g,p)=>snapshot(g,p.id).players.find(t=>t.id===p.id);
const crests=g=>g.field.filter(f=>f.type==='crest');

test('the paid Assault primary survives two deaths without a copy, refund or refill',()=>{
  const g=match(),p=g.players[0],killer=g.players[5];
  const gun=buy(g,p);
  for(let life=0;life<2;life++){
    place(p,37,74);
    g.damage(p,1000,killer,'rifle');
    assert.equal(p.hp,0);
    assert.equal(owner(g,p).lostPrimary,undefined);
    assert.equal(g.effects.some(e=>e.kind==='drop'),false);
    assert.equal(p.primary,gun);
    assert.equal(p.lastRefund,null);
    g.time=p.respawnAt;
    tickReinforcements(g,dt);
    assert.equal(p.primary,gun);
    assert.equal(p.weapon,'rifle');
    assert.deepEqual([gun.mag,gun.reserve],[6,16]);
  }
});

test('the winning team gets the first five seconds, and nearby allies share a capped heal',()=>{
  const g=match(),[p,ally,,, ,victim,rival]=g.players;
  const gun=buy(g,p);
  place(p,37,74);place(ally,39,74);place(victim,37,74);place(rival,37,74);
  p.hp=73;ally.hp=96;rival.hp=32;
  g.damage(victim,1000,p,'rifle');
  const [crest]=crests(g);
  assert.equal(crest.expires,g.time+35);
  assert.equal(g.events.find(e=>e.entity===crest.id),undefined);
  assert.equal(crests(delayedObserverView(g)).length,0);
  const snap=snapshot(g,p.id);
  assert.equal(crests(snap).length,1);
  assert.match(nearbyInstruction(snap,owner(g,p),null,'E'),/Walk over crest/);
  assert.match(nearbyInstruction(snapshot(g,rival.id),owner(g,rival),null,'E'),/opens in 5s/);
  tickField(g,dt);assert.equal(crests(g).length,1);
  g.time+=1;tickField(g,dt);
  assert.equal(crests(g).length,0);
  assert.deepEqual([p.hp,ally.hp,rival.hp],[88,100,32]);
  assert.equal(gun.reserve,16+WEAPONS.rifle.mag);
  assert.deepEqual(owner(g,p).crestGain,{heal:15,rounds:WEAPONS.rifle.mag});
  assert.deepEqual(owner(g,ally).crestGain,{heal:4,rounds:0});
  for(const view of [snapshot(g,ally.id),delayedObserverView(g)]){
    const peer=view.players.find(x=>x.id===p.id);
    assert.equal(peer.crestGain,undefined);
    assert.equal(peer.crestReadyAt,undefined);
  }
  g.time+=2;
  assert.equal(owner(g,p).crestGain,undefined);
  assert.equal(owner(g,p).crestReadyAt,33);
});

test('a crest can be reclaimed after five seconds, with no repeated healing or expired pickups',()=>{
  const g=match(),[p,,,,,victim,rival]=g.players;
  place(victim,37,74);place(rival,37,74);rival.hp=44;
  g.damage(victim,1000,p,'rifle');
  g.time+=4;tickField(g,dt);assert.equal(rival.hp,44);
  rival.flashUntil=g.time+2;
  g.time+=1;tickField(g,dt);assert.equal(rival.hp,44);
  assert.equal(crests(snapshot(g,rival.id)).length,0);
  g.time+=1;tickField(g,dt);assert.equal(rival.hp,59);
  const next=g.players[7];place(next,37,74);
  g.damage(next,1000,p,'rifle');
  g.time+=6;tickField(g,dt);
  assert.equal(crests(g).length,1);assert.equal(rival.hp,59);
  g.time+=29;tickField(g,dt);
  assert.equal(crests(g).length,0);assert.equal(rival.hp,59);
});

test('Aegis restores the original paid kit without producing a crest',()=>{
  const g=match(),p=g.players[0],gun=buy(g,p);
  place(p,37,74);p.aegisUntil=g.time+30;
  g.damage(p,1000,g.players[5],'rifle');
  assert(p.reforming);assert.equal(crests(g).length,0);
  g.time=p.reviveAt;tickField(g,dt);
  assert.equal(p.hp,50);assert.equal(p.primary,gun);
  assert.deepEqual([gun.mag,gun.reserve],[6,16]);
});

test('regular, loadout and race retain their original paid drop rules',()=>{
  for(const variant of ['regular','loadout','tower-race']){
    const g=match(variant),p=g.players[0],gun=buy(g,p);
    place(p,37,74);g.damage(p,1000,g.players[5],'rifle');
    assert.equal(p.primary,null);
    assert(g.effects.some(e=>e.kind==='drop'&&e.gun===gun));
    assert.equal(crests(g).length,0);
  }
});

test('the crest has an independent floating cross and floor seal',()=>{
  const model=fieldModel({kind:'pickup',type:'crest'});
  const {medallion,seal}=model.userData.crest;
  assert(medallion.position.y>.8);
  assert(medallion.geometry.attributes.position.count>100);
  assert(seal.geometry.attributes.position.count>100);
});

test('a full seat cannot waste a crest, and one short reserve receives only the missing rounds',()=>{
  const g=match(),p=g.players[0],victim=g.players[5],gun=buy(g,p);
  gun.reserve=WEAPONS.rifle.reserve;
  place(p,37,74);place(victim,37,74);
  g.damage(victim,1000,p,'rifle');
  g.time++;tickField(g,dt);
  assert.equal(crests(g).length,1);
  gun.reserve-=2;tickField(g,dt);
  assert.equal(crests(g).length,0);
  assert.equal(gun.reserve,WEAPONS.rifle.reserve);
  assert.deepEqual(owner(g,p).crestGain,{heal:0,rounds:2});
  gun.reserve-=2;tickField(g,dt);
  assert.equal(gun.reserve,WEAPONS.rifle.reserve-2);
});

test('an unpaid loan is still lost and cannot turn into a retained purchase',()=>{
  const g=match(),p=g.players[0];
  p.primary={id:'smg',loan:true,mag:10,reserve:8};
  place(p,37,74);g.damage(p,1000,g.players[5],'rifle');
  assert.equal(p.primary,null);
  assert(!g.effects.some(e=>e.kind==='drop'));
});
