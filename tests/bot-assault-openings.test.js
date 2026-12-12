import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,stepGame,setInput,snapshot,stoppedPlanningPing} from '../game/core.js';
import {FOUNTAINS,LANES} from '../game/map.js';
import {projectLane} from '../game/bot-routes.js';
import {seatPlayer} from '../server/protocol.js';

const lanes=['top','mid','bottom'];
function match(seed,variant='ancient-assault',mode='private'){
  const g=createGame({mode,variant,seed,difficulty:'regular'});
  g.time=-.25;
  return g;
}
function advance(g,time=10){
  while(g.time<time)stepGame(g);
}
function claim(g,i){
  const p=g.players[i];
  seatPlayer(g,{playerId:p.id,ack:0},true);
  return p;
}
// Measure the road each ally actually took, away from the shared spawn.
function road(p){
  const f=FOUNTAINS[p.team];
  assert(Math.hypot(p.x-f.x,p.z-f.z)>=24);
  const candidates=lanes.filter(l=>projectLane(LANES[l],p).distance<=7);
  assert.equal(candidates.length,1,p.id+' should be clearly on one road');
  return candidates[0];
}
function rollout(g){
  advance(g);
  return [0,1].map(team=>{
    const allies=g.players.filter(p=>p.team===team && p.bot);
    return lanes.map(l=>allies.filter(p=>road(p)===l).map(p=>p.role));
  });
}

test('seeded Assault openings vary the solo and wing partners while both teams cover all roads',()=>{
  const duels=new Set();
  for(const seed of [1,2,4,12]){
    const g=match(seed),teams=rollout(g);
    for(const roads of teams){
      assert.deepEqual(roads.map(r=>r.length),[2,1,2]);
      assert(roads.some(r=>r.join('/')==='scout/medic'));
    }
    duels.add(teams.map(r=>r[1][0]).join('/'));
  }
  assert.deepEqual(duels,new Set(['quartermaster/warden','trickster/quartermaster',
    'trickster/trickster','warden/quartermaster']));
});

test('replaying an Assault seed reproduces the same opening movement',()=>{
  const run=()=>{
    const g=match(2,'ancient-assault','practice');
    advance(g);
    return g.players.map(p=>[p.id,road(p),p.x,p.z]);
  };
  assert.deepEqual(run(),run());
});

test('regular, Tower Race and loadout keep their original mirrored Quartermaster openings',()=>{
  for(const variant of ['regular','tower-race','loadout']){
    const [a,b]=rollout(match(2,variant));
    assert.deepEqual(a,[['scout','medic'],['quartermaster'],['warden','trickster']]);
    assert.deepEqual(b,[...a].reverse());
  }
});

test('a human taking the seeded solo seat can leave spawn late without losing Mid coverage',()=>{
  const g=match(2);
  claim(g,4);
  const [roads]=rollout(g);
  assert(roads.every(r=>r.length>0));
});

test('a human lane call gets its promised pair, free allies cover both other roads and a live redirect wins',()=>{
  const g=match(1,'ancient-assault','unranked'),p=claim(g,5);
  assert(stoppedPlanningPing(g,p.id,{seq:1,ping:'mid lane'}));
  const [,roads]=rollout(g);
  assert.deepEqual(roads.map(r=>r.length),[1,2,1]);
  const first=snapshot(g,p.id).squadOrder;
  assert.equal(first.actor,p.id);
  assert.equal(first.members.length,2);
  for(const id of first.members)assert.equal(road(g.players.find(q=>q.id===id)),'mid');
  assert(setInput(g,p.id,{seq:2,ping:'Push bottom'}));
  advance(g,10.5);
  const next=snapshot(g,p.id).squadOrder;
  assert.equal(next.actor,p.id);
  assert.equal(next.lane,'bottom');
  assert.equal(next.members.length,2);
});
