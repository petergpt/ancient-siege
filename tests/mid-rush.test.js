import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,stepGame,setInput,snapshot} from '../game/core.js';
import {stoppedPlanningPing,WEAPONS} from '../game/combat.js';
import {FOUNTAINS,heightAt,LANE_PATHS,canStand} from '../game/map.js';
import {projectLane} from '../game/bot-routes.js';
import {tickSiege} from '../game/siege.js';
import {nextVanguard} from '../game/vanguard.js';
import {midRush, towerRaceScore} from '../game/tower-race.js';
import {encodeState,applyStateDelta,createWireEncoder} from '../game/wire.js';
import {assignment} from '../game/squad-orders.js';
import {forwardYaw} from '../game/return-facing.js';

const dt=1/64;
const mode={mode:'practice',variant:'tower-race',singleLane:true,difficulty:'regular',seed:48295};
function fixture(team=0){
  const g=createGame(mode);
  Object.assign(g,{phase:'live',time:10,tick:640,nextWave:Infinity});
  for(const p of g.players){p.bot=false;p.protectionUntil=-1;}
  const me=g.players[team*5],rival=g.players[(1-team)*5];
  const action=input=>{
    assert(setInput(g,me.id,{seq:me.input.seq+1,...input}));
    stepGame(g);
  };
  const until=time=>{while(!g.result&&g.time<time)stepGame(g);};
  return {g,me,rival,until,action};
}

test('Mid Rush is an explicit solo option and leaves ordinary Tower Race, other variants and rooms intact',()=>{
  for(const patch of [{singleLane:'true'},{singleLane:1},{singleLane:false},{mode:'private'},
      {mode:'unranked'},{mode:'training'},{variant:'ancient-assault'},{variant:'regular'}]){
    const options={...mode,...patch},g=createGame(options);
    const view=snapshot(g,'p0');
    assert.equal(midRush(g.options),false);
    assert.equal(g.options.singleLane,undefined);
    assert.equal(view.singleLane,undefined);
    if(g.options.variant==='tower-race')assert.equal(view.towerRace.endsAt,300);
    assert.deepEqual(options,{...mode,...patch},'the caller may reuse its settings');
  }
  const g=createGame(mode);
  assert.equal(g.players.length,10);
  const view=snapshot(g,'p0');
  assert.equal(view.singleLane,true);
  assert.deepEqual(view.towerRace,{endsAt:180,towerValue:5,towers:[0,0],finishes:[0,0],totals:[0,0]});
});

test('Mid Rush solo-ready opens with a cancellable team sprint, Mid orders and no side waves',()=>{
  const g=createGame({...mode,soloOpening:true});
  const p=g.players[0];
  p.bot=false;
  const event=stoppedPlanningPing(g,p.id,{seq:1,ping:'Bottom lane'});
  assert.equal(event.lane,'mid');
  assert.equal(event.anchor,g.siegeLanes[0].mid.towers[0].id);
  assert.equal(event.label,'Mid lane');
  assert(setInput(g,p.id,{seq:2,soloReady:true,buy:'rifle'}));
  for(let i=0;i<36;i++)stepGame(g);
  assert.equal(g.time,0);
  assert.equal(g.phase,'live');
  assert.equal(p.primary.id,'rifle');
  assert.equal(g.players.filter(q=>q.fountainRun?.until===8).length,10);
  assert.equal(g.creeps.length,8);
  assert(g.creeps.every(c=>c.lane==='mid'));
  assert(g.players.some(q=>assignment(g,q)?.lane==='mid'));
  assert(setInput(g,p.id,{seq:3,fire:true,firePress:3,firePressTick:g.tick}));
  stepGame(g);
  assert.equal(p.fountainRun,undefined);
  assert.equal(p.primary.mag,WEAPONS.rifle.mag-1);
  assert(setInput(g,p.id,{seq:4,ping:'Top lane'}));
  stepGame(g);
  const call=g.events.findLast(e=>e.type==='ping'&&e.actor===p.id);
  assert.equal(call.lane,'mid');
  assert.equal(call.anchor,g.siegeLanes[1].mid.towers[0].id);
});

test('Mid Rush escorts cover the same distance to their first tower on both surveyed roads',()=>{
  const g=createGame(mode);
  const regular=createGame({...mode,singleLane:false});
  const distances=[0,1].map(team=>{
    assert.equal(regular.siegeRoutes[team].mid.spawnProgress,0,'ordinary races retain their standard launches');
    const firstTower=g.siegeLanes[team].mid.towers[0];
    return projectLane(LANE_PATHS[team].mid,firstTower).progress-g.siegeRoutes[team].mid.spawnProgress;
  });
  assert(Math.abs(distances[0]-distances[1])<1e-6);
});

test('Mid Rush brings both vanguards down Mid and never promises a horn at the end of the clock',()=>{
  const g=createGame(mode);
  Object.assign(g,{phase:'live',time:0});
  for(let time=0;time<180;time+=30){
    g.time=time;
    tickSiege(g,0);
    const wave=g.creeps.filter(c=>c.wave===time/30+1);
    assert(wave.every(c=>c.lane==='mid'));
    assert(wave.every(c=>canStand(c.x,c.z,.26,g.structures,c.team)));
    assert.deepEqual([0,1].map(team=>wave.filter(c=>c.team===team&&c.vanguard).length),
      time===60||time===120?[1,1]:[0,0]);
    assert.equal(wave.filter(c=>c.type==='siege').length,time===90?2:0);
    g.creeps=[];
  }
  assert.deepEqual(nextVanguard(59,'tower-race',true),{lane:'mid',at:60,wave:3});
  assert.deepEqual(nextVanguard(60,'tower-race',true),{lane:'mid',at:120,wave:5});
  assert.equal(nextVanguard(120,'tower-race',true),null);
  assert.equal(nextVanguard(60,'tower-race').lane,'top');
  assert.equal(nextVanguard(60,'ancient-assault',true).lane,'top');
  g.time=180;
  tickSiege(g,0);
  assert.equal(g.waveNumber,6);
  assert.equal(g.result.time,180);
  assert.equal(g.result.winner,null);
  assert.equal(g.creeps.length,0);
});

test('Mid Rush applies escort protection, five tower points and one direct finish, with one road in the result',()=>{
  const {g,me,rival}=fixture();
  const objective=g.siegeLanes[1].mid.towers[0];
  const side=g.siegeLanes[1].bottom.towers[0];
  const wire=createWireEncoder();
  const base=encodeState(wire,snapshot(g,me.id));
  Object.assign(me,{x:objective.x-2,z:objective.z});
  assert.equal(g.damage(objective,10000,me,'rifle'),0);
  const escort={id:'escort',hp:80,team:0,type:'melee',kind:'creep',lane:'mid',x:objective.x-2,z:objective.z,y:objective.y};
  g.creeps.push(escort);
  assert.equal(g.damage(objective,10000,me,'rifle'),objective.maxHp);
  Object.assign(me,{x:side.x-2,z:side.z});
  Object.assign(escort,{x:me.x,z:me.z,y:side.y});
  assert.equal(g.damage(side,10000,me,'rifle'),0,'a Mid unit cannot open side structures');
  side.hp=0; // A stale side destruction must not count in this mode.
  g.damage(rival,999,me,'rifle');
  assert.deepEqual(towerRaceScore(g).totals,[6,0]);
  g.creeps.length=0;
  g.time=180-2*dt;
  stepGame(g);
  assert.equal(g.result,null);
  stepGame(g);
  assert.equal(g.result.winner,0);
  assert.equal(g.result.reason,'tower race');
  assert.equal(g.result.time,180);
  assert.deepEqual(g.result.towerRace.totals,[6,0]);
  const delta=encodeState(wire,snapshot(g,me.id));
  const final=applyStateDelta(base.state,delta.delta);
  assert.equal(final.singleLane,true);
  assert.deepEqual(final.result.towerRace,final.towerRace);
  const [road]=final.players.find(p=>p.id===me.id).roads;
  assert.equal(road.lane,'mid');
  assert.equal(road.damage,objective.maxHp);
  assert.equal(final.players.find(p=>p.id===me.id).roads.length,1);
  assert(g.sockets.every(s=>!s.exposed&&s.armedAt===null));
});

for(const team of [0,1]){
  test('Mid Rush returns a paid primary and a warned, unobstructed Mid arrival for team '+team,()=>{
    const {g,me,rival,action,until}=fixture(team);
    g.siegeLanes[team].mid.towers[0].hp=0;
    action({buy:'rifle'});
    const paid=me.primary;
    paid.mag=0;paid.reserve=2;
    g.damage(me,999,rival,'rifle');
    const at=me.respawnAt;
    assert.equal(at,g.time+5);
    assert.equal(me.reinforcement.requested,'mid');
    assert.equal(me.primary,paid);
    action({deploy:'bottom',buy:'smoke'});
    assert.equal(me.respawnPad,'mid');
    until(at-1.5);
    assert.equal(me.padStatus.top,false);
    assert.equal(me.padStatus.bottom,false);
    const warning=g.events.findLast(e=>e.type==='arrival');
    assert.equal(warning.lane,'mid');
    assert.equal(warning.t,at-1.5);
    until(at);
    assert.equal(me.reinforcement.destination,'mid');
    assert.equal(me.hp,100);
    assert.equal(me.fountainRun,undefined);
    assert.deepEqual([me.x,me.z],[warning.x,warning.z]);
    assert.equal(me.yaw,forwardYaw(team,warning,g.structures));
    assert.equal(me.primary,paid);
    assert.equal(me.primary.mag,WEAPONS.rifle.mag);
    assert.equal(me.primary.reserve,WEAPONS.rifle.reserve);
    assert.equal(me.weapon,'rifle');
    assert.deepEqual(me.utility,['smoke']);
    assert.equal(me.credits,300);
  });
  test('Mid Rush redirects to the fountain on explicit choice or failure of the final Mid safety check for team '+team,()=>{
    for(const reason of ['fountain','occupied','enemy','destroyed']){
      const {g,me,rival,action,until}=fixture(team);
      g.damage(me,999,rival,'rifle');
      const at=me.respawnAt;
      const t2=g.siegeLanes[team].mid.towers[1];
      if(reason==='fountain')action({deploy:'fountain'});
      if(reason==='destroyed')t2.hp=0;
      until(at-dt);
      const warning=g.events.findLast(e=>e.type==='arrival');
      if(reason==='occupied'||reason==='enemy'){
        assert(warning);
        const blocker=reason==='occupied'?g.players[team*5+1]:rival;
        Object.assign(blocker,{x:warning.x,z:warning.z,y:heightAt(warning.x,warning.z)});
      }else assert.equal(warning,undefined);
      until(at);
      assert.equal(me.reinforcement.destination,'fountain');
      assert.equal(me.reinforcement.status,reason==='fountain'?'arrived':'fallback');
      assert(Math.hypot(me.x-FOUNTAINS[team].x,me.z-FOUNTAINS[team].z)<2);
      assert.equal(me.fountainRun.readyUntil,at+12);
    }
  });
}

test('Five simultaneous Mid requests allocate distinct safe positions or return a caller home',()=>{
  for(const team of [0,1]){
    const {g,rival,until}=fixture(team);
    const squad=g.players.filter(p=>p.team===team);
    for(const p of squad)g.damage(p,999,rival,'rifle');
    const wake=squad[0].respawnAt;
    until(wake);
    const warned=g.events.filter(e=>e.type==='arrival');
    const forward=squad.filter(p=>p.reinforcement.destination==='mid');
    assert(forward.length>=1&&forward.length<=5);
    assert.equal(warned.length,forward.length);
    for(const [i,p] of forward.entries()){
      assert(warned.some(w=>w.x===p.x&&w.z===p.z&&w.respawnAt===wake&&w.team===team));
      for(const q of forward.slice(i+1))assert(Math.hypot(p.x-q.x,p.z-q.z)>=.8);
    }
    for(const p of squad){
      assert.equal(p.hp,100);
      if(!forward.includes(p))assert.equal(p.reinforcement.destination,'fountain');
    }
  }
});

test('A recently contested Mid T2 stays unsafe for ten seconds even once all enemies leave',()=>{
  for(const team of [0,1]){
    const {g,me,rival,until}=fixture(team);
    const t2=g.siegeLanes[team].mid.towers[1];
    const at=(unit,x,z)=>Object.assign(unit,{x,z,y:heightAt(x,z)});
    at(rival,t2.x-7,t2.z);
    stepGame(g);
    const lastThreat=g.time;
    at(rival,FOUNTAINS[rival.team].x,FOUNTAINS[rival.team].z);
    g.damage(me,999,rival,'rifle');
    until(me.respawnAt);
    assert.equal(me.reinforcement.destination,'fountain');
    until(lastThreat+10);
    g.damage(me,999,rival,'rifle');
    until(me.respawnAt);
    assert.equal(me.reinforcement.destination,'mid');
  }
});

test('Mid Rush credits only pre-buzzer orders and keeps the winner at exactly three minutes',()=>{
  for(const gap of [5+dt,5,2]){
    const {g,me,rival,action,until}=fixture();
    g.time=180-gap;
    g.tick=g.time*64;
    g.damage(me,999,rival,'rifle');
    action({buy:['carbine']});
    until(180);
    assert.equal(g.result.time,180);
    assert.equal(g.result.winner,1);
    assert.equal(me.hp,gap>5?100:0);
    assert.equal(g.events.filter(e=>e.type==='respawn'&&e.actor===me.id).length,Number(gap>5));
    assert.equal(g.events.filter(e=>e.type==='purchase'&&e.actor===me.id).length,Number(gap>5));
    assert.equal(g.phase,'ended');
    const last=g.tick;
    stepGame(g);
    assert.equal(g.tick,last);
    const rematch=createGame(g.options);
    assert.equal(rematch.waveNumber,0);
    assert.deepEqual(towerRaceScore(rematch).totals,[0,0]);
    assert.equal(towerRaceScore(rematch).endsAt,180);
  }
});
