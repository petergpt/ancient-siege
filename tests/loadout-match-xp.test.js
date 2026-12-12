import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,snapshot,snapshotFrame} from '../game/core.js';
import {tickField} from '../game/field.js';
import {heightAt,canStand} from '../game/map.js';
import {towerFaceVisible} from '../game/tower-window.js';
import {seatPlayer,readInput} from '../server/protocol.js';
import {createWireEncoder,encodeState,applyStateDelta} from '../game/wire.js';

function fixture(mode='practice',variant='loadout'){
  const g=createGame({mode,variant,seed:742});
  g.time=64;g.phase='live';
  const [p,ally]=g.players,foe=g.players[5];
  for(const actor of [p,ally,foe])seatPlayer(g,{playerId:actor.id,ack:0},true);
  const own=viewer=>snapshot(g,(viewer??p).id).players.find(row=>row.id===p.id);
  const choose=(seq,xpChoice,xpGrant)=>setInput(g,p.id,readInput({seq,xpChoice,xpGrant},variant));
  const assist=target=>{g.damage(target,15,p,'pistol');g.damage(target,100,ally,'rifle');};
  return {g,p,ally,foe,own,choose,assist};
}

test('two personal operator assists award a choice and preserve ordinary credits, ammo and health until spent',()=>{
  const {g,p,foe,ally,own,choose,assist}=fixture();
  const encoder=createWireEncoder(),before=encodeState(encoder,snapshot(g,p.id)).state;
  const primary={id:'rifle',mag:3,reserve:0};p.primary=primary;p.sidearm.reserve=50;
  const initialCredits=p.credits;
  const first=snapshot(g,p.id).players[0].matchXp;
  assert.deepEqual([first.xp,first.target,first.available],[0,50,0]);
  assist(foe);assist(g.players[6]);
  const view=applyStateDelta(before,encodeState(encoder,snapshot(g,p.id)).delta).players[0];
  assert.deepEqual([view.matchXp.xp,view.matchXp.target,view.matchXp.available,view.matchXp.last.reason,view.credits],[50,100,1,'assist',initialCredits+120]);
  assert.deepEqual([view.hp,primary.mag,primary.reserve],[100,3,0]);
  assert.ok(choose(1,'primary',1));assert.deepEqual([p.credits,p.hp,primary.mag,primary.reserve,p.sidearm.reserve],[initialCredits+120,100,3,24,50]);
  assert.equal(own().matchXp.claim.result,'filled');assert.deepEqual([own(ally).matchXp,own(foe).matchXp],[undefined,undefined]);
  for(const relation of [ally,foe])assert.ok(!JSON.stringify(own(relation)).includes('nextGrant'));
  const sameFrame=snapshotFrame(g);
  for(const viewer of [p,ally,foe])assert.deepEqual(snapshot(g,viewer.id,sameFrame).players.filter(row=>row.matchXp).map(row=>row.id),[viewer.id]);
});

test('banked choices persist through death and reconnect, cannot be spent twice, and new rounds or drills do not inherit XP',()=>{
  const {g,p,ally,foe,own,choose,assist}=fixture();
  for(const target of g.players.slice(5,10))assist(target);
  assert.deepEqual([own().matchXp.xp,own().matchXp.target,own().matchXp.available],[100,null,2]);
  choose(1,'primary',1);assert.equal(own().matchXp.claim.result,'missing');
  choose(2,'sidearm',1);assert.equal(own().matchXp.claim.result,'full');
  g.damage(p,120,foe,'rifle');assert.ok(p.hp<=0);
  p.sidearm.reserve=0;choose(3,'sidearm',1);assert.equal(own().matchXp.claim.result,'dead');
  assert.equal(own(ally).matchXp,undefined);
  seatPlayer(g,{playerId:p.id,ack:3},false);seatPlayer(g,{playerId:p.id,ack:3},true);
  assert.equal(own().matchXp.available,2);assert.equal(own().matchXp.xp,100);
  p.hp=100;p.sidearm.reserve=0;
  choose(4,'sidearm',2);assert.equal(own().matchXp.claim.result,'unearned');
  choose(5,'sidearm',1);choose(6,'sidearm',1);assert.equal(p.sidearm.reserve,15);assert.equal(own().matchXp.available,1);
  p.sidearm.reserve=57;choose(7,'sidearm',2);assert.equal(p.sidearm.reserve,60);assert.equal(own().matchXp.claim.amount,3);
  assert.equal(own().matchXp.available,0);assert.equal(choose(7,'sidearm',2),false);
  assert.equal(fixture().own().matchXp.xp,0);
  for(const mode of ['tour','range','training']){const f=fixture(mode);f.assist(f.foe);assert.equal(f.own().matchXp,undefined);}
  for(const input of [{xpChoice:'sidearm'},{xpGrant:1},{xpChoice:'rifle',xpGrant:1},{xpChoice:'primary',xpGrant:3}])assert.equal(readInput({seq:4,...input},'loadout'),null);
});

test('escort requires personally witnessing a legal tower impact at 16 metres, once per tower',()=>{
  const {g,p,ally,own}=fixture();
  const t=g.structures.find(b=>b.team===1&&b.lane==='mid'&&b.tier===1);
  const wave={id:'test-wave',kind:'creep',type:'melee',team:0,lane:'mid',x:t.x+2,z:t.z,y:t.y,hp:100};
  function position(actor,range){
    for(let i=0;i<360;i++){
      const a=Math.PI*i/180,x=t.x+range*Math.cos(a),z=t.z+range*Math.sin(a);
      if(!canStand(x,z,.36,g.structures,0))continue;
      Object.assign(actor,{x,z,y:heightAt(x,z),yaw:Math.atan2(t.x-x,z-t.z)});
      if(towerFaceVisible(g,actor,t))return;
    }
    assert.fail('no legal tower witness on registered terrain');
  }
  position(p,12);position(ally,18);g.creeps.push(wave);
  p.yaw+=Math.PI;assert.equal(g.damage(t,10,wave,'melee'),10);assert.equal(own().matchXp.xp,0);
  p.yaw-=Math.PI;p.flashUntil=g.time+3;g.damage(t,10,wave,'melee');assert.equal(own().matchXp.xp,0);
  p.flashUntil=0;g.damage(t,10,wave,'melee');assert.equal(own().matchXp.last.reason,'escort');
  g.damage(t,10,wave,'melee');assert.equal(own().matchXp.xp,25);
  assert.equal(snapshot(g,ally.id).players.find(a=>a.id===ally.id).matchXp.xp,0);
});

test('completed two-second Watcher capture awards one scouting credit at this site',()=>{
  const {g,p,own}=fixture('private');
  const w=g.field.find(f=>f.type==='watcher');
  Object.assign(p,{x:w.x+1.44,z:w.z,y:heightAt(w.x+1.44,w.z)});
  setInput(g,p.id,readInput({seq:1,interact:true}));
  function ticks(count){for(let i=0;i<count;i++){g.tick++;g.time+=1/64;tickField(g,1/64);}}
  ticks(128);assert.equal(own().matchXp.xp,0);ticks(1);assert.equal(own().matchXp.last.reason,'watcher');
  w.owner=-1;
  setInput(g,p.id,readInput({seq:2}));ticks(1);
  setInput(g,p.id,readInput({seq:3,interact:true}));ticks(129);assert.equal(own().matchXp.xp,25);
});

test('interleaved regular, loadout, race and camp rooms keep XP scoped to their own rules',()=>{
  const rooms=[fixture('practice','regular'),fixture(),fixture('practice','tower-race'),fixture('practice','lane-camp')];
  for(const f of rooms){f.p.sidearm.reserve=0;f.assist(f.foe);}
  for(const f of rooms){f.assist(f.g.players[6]);f.choose(9,'sidearm',1);}
  assert.deepEqual(rooms.map(f=>f.p.sidearm.reserve),[0,15,0,0]);
  assert.deepEqual(rooms.map(f=>f.own().matchXp?.xp),[undefined,50,undefined,undefined]);
  for(const index of [0,2,3])assert.equal(rooms[index].p._matchXp,undefined);
});

test('direct inputs outside loadout ignore valid and malformed XP extensions while admitting normal movement',()=>{
  for(const variant of ['regular','tower-race','lane-camp']){
    const plain=fixture('practice',variant),extended=fixture('practice',variant);
    plain.p.sidearm.reserve=0;extended.p.sidearm.reserve=0;
    for(const [index,fields] of [{xpChoice:'sidearm',xpGrant:1},{xpChoice:'rifle',xpGrant:42}].entries()){
      const normal={seq:12+index,mx:1,yaw:1,walk:true};
      assert.equal(setInput(plain.g,plain.p.id,normal),true);
      assert.equal(setInput(extended.g,extended.p.id,{...normal,...fields}),true);
      assert.deepEqual(extended.p.input,plain.p.input);
      assert.deepEqual(extended.own(),plain.own());
      assert.equal(extended.p._matchXp,undefined);
    }
  }
});
