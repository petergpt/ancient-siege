import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,snapshot,stepGame} from '../game/core.js';
import {respawnDelay,sightClear,tickReinforcements} from '../game/combat.js';
import {FOUNTAINS,canStand,heightAt} from '../game/map.js';

const dt=1/64;
function fixture(team=0,start=60){
  const g=createGame({mode:'private',seed:70142});g.time=start;g.phase='live';g.nextWave=Infinity;
  const seat=g.players[team*5],ally=g.players[team*5+1],enemy=g.players[(1-team)*5];
  for(const p of g.players){p.bot=false;if(p.team!==team){p.hp=0;p.respawnAt=Infinity;}}
  const step=()=>stepGame(g,dt);
  const to=time=>{while(g.time<time)step();};
  let seq=0;
  const select=(p,lane)=>{assert.ok(setInput(g,p.id,{seq:++seq,deploy:lane}));step();};
  const kill=p=>{g.damage(p,1000);assert.equal(p.hp,0);};
  const move=(p,at)=>Object.assign(p,{x:at.x,z:at.z,y:heightAt(at.x,at.z),vx:0,vz:0});
  const warnings=()=>g.events.filter(e=>e.type==='arrival');
  const spawns=()=>g.events.filter(e=>e.type==='respawn');
  kill(seat);
  return {g,seat,ally,enemy,select,kill,step,to,move,warnings,spawns,at:seat.respawnAt,cutoff:seat.respawnAt-1.5};
}
const samePoint=(p,q)=>assert.deepEqual([p.x,p.z],[q.x,q.z]);
for(const team of [0,1])for(const lane of ['top','mid','bottom']){
  test('full warning and bound capsule on registered '+lane+' pad for team '+team,()=>{
    const f=fixture(team);f.to(f.cutoff-dt);f.select(f.seat,lane);const [cue]=f.warnings();
    assert.equal(cue.t,f.cutoff);assert.equal(cue.respawnAt,f.at);assert.equal(cue.team,team);assert.equal(cue.lane,lane);
    assert.equal(f.seat.reinforcement.status,'warned');assert.ok(canStand(cue.x,cue.z,.36,f.g.structures,team));
    assert.equal(snapshot(f.g,f.seat.id).players.find(p=>p.id===f.seat.id).reinforcement.status,'warned');
    for(const viewer of [f.ally,f.enemy])assert.ok(!Object.hasOwn(snapshot(f.g,viewer.id).players.find(p=>p.id===f.seat.id),'reinforcement'));
    f.to(f.at-dt);assert.equal(f.seat.hp,0);assert.equal(f.seat.respawnAt,f.at);
    f.step();const [spawn]=f.spawns();assert.equal(spawn.tick-cue.tick,96);assert.equal(spawn.t,f.at);
    assert.equal(f.warnings().length,1);samePoint(f.seat,cue);assert.equal(spawn.destination,lane);
    assert.equal(f.seat.reinforcement.status,'arrived');assert.equal(f.seat.protectionUntil< f.at,true);
  });
}
test('after cutoff, first selection returns to fountain with the original death clock',()=>{
  for(const lateTick of [1,95,96]){
    const f=fixture();f.to(f.cutoff+(lateTick-1)*dt);f.select(f.seat,'mid');
    if(lateTick<96){assert.equal(f.seat.reinforcement.status,'late');assert.equal(f.seat.reinforcement.destination,'fountain');}
    f.to(f.at);assert.equal(f.warnings().length,0);assert.equal(f.spawns()[0].t,f.at);
    assert.equal(f.spawns()[0].destination,'fountain');assert.equal(f.seat.reinforcement.reason,'late');
    assert.ok(Math.hypot(f.seat.x-FOUNTAINS[0].x,f.seat.z-FOUNTAINS[0].z)<2);assert.equal(f.seat.protectionUntil,f.at+2);
  }
});
test('early switch warns final lane; late switch retains the warned spot; explicit fountain cancels it',()=>{
  for(const cancel of [false,true]){
    const f=fixture();f.select(f.seat,'mid');f.to(f.cutoff-dt);f.select(f.seat,'top');
    const [cue]=f.warnings();assert.equal(cue.lane,'top');
    f.to(f.at-2*dt);f.select(f.seat,cancel?'fountain':'bottom');
    assert.equal(f.seat.reinforcement.destination,cancel?'fountain':'top');
    if(!cancel)assert.equal(f.seat.reinforcement.status,'late');
    f.to(f.at);assert.equal(f.spawns()[0].destination,cancel?'fountain':'top');assert.equal(f.warnings().length,1);
    if(!cancel)samePoint(f.seat,cue);
  }
});
test('reserved capsule cannot move when a teammate vacates a different pad position',()=>{
  const f=fixture(),other=fixture();other.select(other.seat,'top');other.to(other.cutoff);const primary=other.warnings()[0];
  f.move(f.ally,primary);f.select(f.seat,'top');f.to(f.cutoff);
  const [cue]=f.warnings();assert.ok(Math.hypot(cue.x-primary.x,cue.z-primary.z)>=.8);
  f.move(f.ally,FOUNTAINS[0]);f.to(f.at);samePoint(f.seat,cue);
});
test('occupied warned capsule falls back even though another capsule is free',()=>{
  for(const blocker of ['operator','creep']){
    const f=fixture();f.select(f.seat,'mid');f.to(f.at-dt);const [cue]=f.warnings();
    if(blocker==='operator')f.move(f.ally,cue);
    else f.g.creeps.push({id:'at-final-check',kind:'creep',team:0,type:'melee',hp:100,...cue});
    // The blocker is in the post-world-step occupancy snapshot.
    f.g.time=f.at;f.g.tick++;tickReinforcements(f.g,dt);
    assert.equal(f.spawns()[0].destination,'fountain');assert.equal(f.seat.reinforcement.reason,'blocked');
    assert.equal(f.seat.reinforcement.warnedAt,f.cutoff);
  }
});
test('simultaneous applicants reserve distinct legal capsules or return home',()=>{
  const f=fixture();const operators=f.g.players.filter(p=>p.team===0);
  for(const p of operators){if(p!==f.seat)f.kill(p);assert.ok(setInput(f.g,p.id,{seq:1,deploy:'top'}));}
  f.to(f.cutoff);const cues=f.warnings();assert.ok(cues.length>=2);
  for(const [i,a] of cues.entries())for(const b of cues.slice(i+1))assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>.8);
  f.to(f.at);assert.equal(f.spawns().length,5);
  const forward=f.spawns().filter(e=>e.destination==='top');
  assert.equal(forward.length,cues.length);for(let i=0;i<forward.length;i++)samePoint(forward[i],cues[i]);
});
test('single-tick hostile entry at 24m starts the complete ten-second exclusion; availability after lock cannot give a short warning',()=>{
  const f=fixture(1,480),t=f.g.structures.find(t=>t.team===1&&t.lane==='top'&&t.tier===2);
  f.select(f.seat,'top');f.to(f.cutoff-10+dt);
  const at=f.g.time;assert.notEqual(f.g.tick%16,0);
  Object.assign(f.enemy,{hp:100,respawnAt:0});f.move(f.enemy,{x:t.x+24,z:t.z});
  tickReinforcements(f.g,dt);f.enemy.hp=0;f.enemy.respawnAt=Infinity;
  assert.equal(f.g.combatPadSafety[t.id],at);
  f.to(f.cutoff);assert.equal(f.seat.reinforcement.status,'unavailable');f.to(f.at);
  assert.equal(f.spawns()[0].destination,'fountain');assert.equal(f.warnings().length,0);
});
test('the lane tier-one destroyed by a bolt on the arrival tick resolves before placement',()=>{
  const f=fixture();f.select(f.seat,'bottom');f.to(f.at-dt);assert.equal(f.warnings().length,1);
  const t=f.g.structures.find(t=>t.team===0&&t.lane==='bottom'&&t.tier===1);
  t.hp=1;t.shieldOpen=true;t.graceEnd=f.at+2;
  const attacker={id:'hostile-wave',kind:'creep',type:'melee',lane:'bottom',team:1,x:t.x,z:t.z};
  f.g.siegeBolts.push({target:t,source:attacker,point:{x:t.x,z:t.z},damage:99,end:f.at});
  f.step();assert.equal(t.hp,0);
  const loss=f.g.events.find(e=>e.type==='structure_destroyed'&&e.entity===t.id);
  assert.ok(loss.id<f.spawns()[0].id);assert.equal(f.seat.reinforcement.reason,'blocked');assert.equal(f.spawns()[0].destination,'fountain');
});
test('final standing tier-two, hostile wave radius and direct enemy sight each prevent warned placement',()=>{
  for(const threat of ['tier-two','wave','sight']){
    const f=fixture();f.select(f.seat,'top');f.to(f.at-dt);const [cue]=f.warnings();
    const tower=f.g.structures.find(t=>t.team===0&&t.lane==='top'&&t.tier===2);
    if(threat==='tier-two')tower.hp=0;
    if(threat==='wave')f.g.creeps.push({id:'hostile',team:1,hp:100,x:tower.x+23,z:tower.z,kind:'creep'});
    if(threat==='sight'){
      let point;
      for(let radius=25;radius<=50&&!point;radius+=2)for(let i=0;i<72;i++){
        const x=tower.x+radius*Math.sin(i*Math.PI/36),z=tower.z+radius*Math.cos(i*Math.PI/36);
        if(canStand(x,z,.36,f.g.structures,1)&&sightClear(f.g,{x,z,y:heightAt(x,z)+1.62},{x:cue.x,z:cue.z,y:cue.y+1.6})){point={x,z};break;}
      }
      assert.ok(point,'registered observer sight line beyond exclusion radius');
      f.enemy.hp=100;f.enemy.respawnAt=0;f.move(f.enemy,point);
    }
    f.g.time=f.at;f.g.tick++;tickReinforcements(f.g,dt);
    assert.equal(f.seat.reinforcement.reason,'blocked',threat);assert.equal(f.spawns()[0].destination,'fountain');
    assert.ok(!JSON.stringify(f.seat.reinforcement).includes(f.enemy.id));
  }
});
test('locked reinforcement durations remain intact across 8, 18 and 28-minute boundaries',()=>{
  for(const start of [479,1079,1679,1680]){
    const f=fixture(0,start);assert.equal(f.at-start,respawnDelay(start));
    f.select(f.seat,'bottom');f.to(f.at);
    assert.equal(f.spawns()[0].t,f.at);assert.equal(f.warnings()[0].t,f.at-1.5);
  }
});
