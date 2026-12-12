import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,stepGame} from '../game/core.js';
import {botBattleCry} from '../game/bot-battle-cry.js';
import {BOT_DIFFICULTIES,tickBots} from '../game/bots.js';
import {heightAt} from '../game/map.js';
import {addLaneUnit} from '../game/lane-units.js';
import {castCry,cryRules,guardImpact} from '../game/battle-cry.js';

const skill=BOT_DIFFICULTIES.regular;
const step=Math.ceil(skill.decision*64)/64;

function lane(team=0,range=28){
  const g=createGame({mode:'private',variant:'ancient-assault',difficulty:'regular',seed:41});
  Object.assign(g,{phase:'live',time:46,nextWave:60,waveNumber:2});
  const tower=g.siegeLanes[1-team].mid.towers[0];
  function at(m){
    const f=1-m/Math.hypot(tower.x,tower.z),x=f*tower.x,z=f*tower.z;
    return {x,z,y:heightAt(x,z),yaw:Math.atan2(tower.x-x,z-tower.z)};
  }
  for(const q of g.players)Object.assign(q,{bot:false,hp:0,respawnAt:120});
  const p=g.players[team*5+2],human=g.players[team*5+1];
  Object.assign(p,at(range+1),{bot:true,hp:100,protectionUntil:0,respawnAt:0});
  for(const i of [0,1])g.creeps.push({...at(range+i),id:'ally-'+i,kind:'creep',team,
    type:'melee',lane:'mid',hp:80,maxHp:80});
  const m={lane:'mid',activity:'escort'};
  function decide(claimed){
    const result=botBattleCry(g,p,m,skill,claimed);
    g.time+=step;
    return result?.kind;
  }
  const series=(n=3)=>Array.from({length:n},()=>decide()).filter(Boolean);
  return {g,p,human,tower,m,at,decide,series};
}

for(const team of [0,1]){
  test('team '+team+' escorts the actual first mid wave into range during Rush',()=>{
    // Clear other lanes after the horn to isolate this escort's timing.
    const fresh=createGame({mode:'private',variant:'ancient-assault',difficulty:'regular',seed:41});
    Object.assign(fresh,{time:0,phase:'live'});
    const escort=fresh.players[team*5+2];
    const objective=fresh.siegeLanes[1-team].mid.towers[0];
    for(const q of fresh.players)if(q!==escort)Object.assign(q,{bot:false,hp:0,respawnAt:120});
    stepGame(fresh);
    fresh.creeps=fresh.creeps.filter(c=>c.team===team && c.lane==='mid');
    let start;
    while(fresh.time<28 && !objective.shieldOpen){
      stepGame(fresh);
      if(!escort.input.cry)continue;
      assert.equal(start,undefined);
      assert.equal(escort.input.cry,'rush');
      assert.equal(escort.lastCry.count,4);
      start=fresh.time;
    }
    assert.ok(objective.shieldOpen && fresh.time>start && fresh.time<start+cryRules.waveSeconds);
  });

  test('team '+team+' spends Rush only on a reachable closed objective after a reaction interval',()=>{
    const {decide}=lane(team);
    assert.equal(decide(),undefined);
    assert.equal(decide(),undefined);
    assert.equal(decide(),'rush');
    assert.equal(decide(),undefined);
    for(const range of [18,48])assert.deepEqual(lane(team,range).series(),[]);
    const open=lane(team);
    open.tower.shieldOpen=true;
    assert.deepEqual(open.series(),[]);
    const lone=lane(team);
    lone.g.creeps.pop();
    assert.deepEqual(lone.series(),[]);
    lone.g.creeps[0].type='siege';
    assert.deepEqual(lone.series(),['rush']);
    const leader=lane(team);
    leader.g.creeps.pop();
    leader.g.creeps[0].vanguard=true;
    assert.deepEqual(leader.series(),['rush']);
    const lock=lane(team);
    lock.g.creeps[0].cryLockUntil=lock.g.time+7;
    assert.deepEqual(lock.series(),[]);
  });

  test('team '+team+' sees the tower beam and blocks an actual incoming bolt through ordinary inputs',()=>{
    const {g,p,at}=lane(team,10);
    g.creeps=[];
    const engine=addLaneUnit(g,at(10),{team,lane:'mid',wave:2,index:0,type:'siege',hp:180,progress:50,offset:0});
    let pressed=0,first;
    for(let i=0;i<100;i++){
      stepGame(g);
      if(p.input.cry){
        assert.equal(p.input.cry,'guard');
        first??=g.time;
        pressed++;
      }
    }
    assert.equal(pressed,1);
    assert.ok(first>=46+skill.reaction);
    assert.equal(p.lastCry?.blocked,1);
    assert.equal(engine.hp,engine.maxHp);
    assert.equal(p.cryReadyAt,first+cryRules.cooldown);
  });
}

test('a nearby human gets the entire wave, including the edge of a bot call',()=>{
  const {human,at,series}=lane();
  Object.assign(human,at(18),{hp:100});
  assert.deepEqual(series(8),[]);
  human.connected=false;
  assert.deepEqual(series(),['rush']);
  const other=lane();
  assert.equal(other.decide(),undefined);
  assert.equal(other.decide(),undefined);
  Object.assign(other.human,other.at(28),{hp:100});
  assert.deepEqual(other.series(),[]);
  const beam=lane(0,14);
  beam.tower.targetId=beam.g.creeps[0].id;
  Object.assign(beam.human,beam.at(14),{hp:100});
  assert.deepEqual(beam.series(),[]);
  beam.human.hp=0;
  assert.deepEqual(beam.series(),['guard']);
});

test('the reserved wave uses the same crouch height as the arriving input',()=>{
  const {g,p,series}=lane();
  // A narrow edge of smoke intersects only the standing eye origin.
  g.effects.push({kind:'smoke',x:p.x,y:p.y+1.62,z:p.z,radius:.16,ends:g.time+10});
  p.crouched=true;
  assert.deepEqual(series(),[]);
  p.crouched=false;
  p.input.crouch=true;
  assert.deepEqual(series(),['rush']);
});

test('the human can spend the saved wave on the same tick the bot would have called',()=>{
  const {g,p,human,at}=lane();
  g.creeps=[];
  for(let i=0;i<2;i++)addLaneUnit(g,at(28+i),{team:0,lane:'mid',wave:2,index:i,type:'melee',hp:80,progress:50,offset:0});
  for(let i=0;i<2;i++){
    tickBots(g,1/64);
    g.time+=step;
  }
  Object.assign(human,at(29),{hp:100,respawnAt:0});
  assert.ok(setInput(g,human.id,{seq:1,cry:'guard'}));
  stepGame(g);
  assert.equal(p.input.cry,undefined);
  assert.equal(human.lastCry.kind,'guard');
  assert.equal(human.lastCry.count,2);
});

test('two escorts prepare one input for overlapping waves even before the authority applies locks',()=>{
  const {g,p,at}=lane(0,14);
  const other=g.players[1];
  Object.assign(other,at(15),{hp:100,bot:true});
  g.siegeLanes[1].mid.towers[0].targetId=g.creeps[0].id;
  const calls=[];
  for(let i=0;i<3;i++){
    tickBots(g,1/64);
    for(const q of [p,other])if(q.input.cry)calls.push(q.input.cry);
    g.time+=step;
  }
  assert.deepEqual(calls,['guard']);
});

test('caster reactions use the visible draw without reading the private recipient or impact point',()=>{
  function casting(){
    const scene=lane(0,14);
    const c={...scene.at(5),id:'enemy',kind:'creep',team:1,type:'ranged',hp:55,windupEnd:scene.g.time+.5};
    c.yaw+=Math.PI;
    scene.g.creeps[0].lastFired=scene.g.time;
    for(const key of ['targetId','_windupPoint','nextShot'])Object.defineProperty(c,key,{
      get(){assert.fail('read private caster '+key);}
    });
    scene.g.creeps.push(c);
    return {...scene,c};
  }
  assert.deepEqual(casting().series(),['guard']);
  for(const change of [
    s=>delete s.c.windupEnd,
    s=>s.c.yaw+=Math.PI/2,
    s=>delete s.g.creeps[0].lastFired,
    s=>s.p.yaw+=Math.PI,
    s=>s.p.flashUntil=s.g.time+1,
    s=>s.g.effects.push({...s.at(7),kind:'smoke',ends:s.g.time+10})
  ]){
    const s=casting();
    s.decide();s.decide();
    change(s);
    assert.deepEqual(s.series(),[]);
  }
});

test('a broken beam observation restarts reaction and a spent or unavailable call stays silent',()=>{
  const s=lane(0,14);
  s.tower.targetId=s.p.id;
  s.decide();s.decide();
  s.g.effects.push({...s.at(7),kind:'smoke',ends:s.g.time+10});
  assert.deepEqual(s.series(),[]);
  s.g.effects=[];
  assert.equal(s.decide(),undefined);
  assert.equal(s.decide(),undefined);
  assert.equal(s.decide(),'guard');
  for(const change of [
    s=>s.p.cryReadyAt=s.g.time+5,
    s=>s.g.options.variant='regular',
    s=>s.g.options.variant='tower-race',
    s=>s.g.options.mode='range',
    s=>s.g.phase='assembly',
    s=>s.g.paused=true,
    s=>s.p.connected=false,
    s=>s.p.hp=0
  ]){
    const scene=lane();
    change(scene);
    assert.deepEqual(scene.series(5),[]);
  }
});

function opening(team=0,range=18){
  const s=lane(team,range),{g,p,tower}=s;
  assert(castCry(g,p,'guard'));
  assert(guardImpact(g,{source:tower,target:g.creeps[0],damage:48}));
  return s;
}

for(const team of [0,1])test('team '+team+' can convert a blocked Guard after protecting the rest of the wave and reacting',()=>{
  const {g,p,decide,series}=opening(team);
  assert.deepEqual(series(),[],'wait while nearby shields are active');
  g.time+=3;
  assert.equal(decide(),undefined,'no same-tick reaction');
  assert.deepEqual(series(),['rush']);
  const recharge=p.cryReadyAt;
  assert(castCry(g,p,'rush'));
  assert.equal(p.cryReadyAt,recharge);
  assert.equal(p.lastCry.count,2);
  assert.deepEqual(series(),[]);
});

test('bots can let an earned opening pass and yield to a nearby player',()=>{
  for(const reason of ['far','arrived','alone','human','blinded','crouched','busy','expired','claimed']){
    const {g,p,human,at,decide}=opening(0,reason==='far'?42:reason==='arrived'?2:18);
    g.time+=reason==='expired'?6:3;
    if(reason==='alone')g.creeps=[];
    if(reason==='human')Object.assign(human,at(17),{hp:100});
    if(reason==='blinded')p.flashUntil=g.time+5;
    if(reason==='crouched')p.input.crouch=true;
    if(reason==='busy')p.fieldChannel={};
    const claimed=reason==='claimed'?new Set(g.creeps):undefined;
    for(let i=0;i<4;i++)assert.equal(decide(claimed),undefined,reason);
  }
});
