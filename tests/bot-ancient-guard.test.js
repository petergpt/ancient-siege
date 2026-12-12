import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput} from '../game/core.js';
import {tickCombat} from '../game/combat.js';
import {ancientGuard} from '../game/bot-ancient-guard.js';
import {assignment} from '../game/squad-orders.js';
import {walkable} from '../game/bot-routes.js';

function breach(team=0){
  const g=createGame({mode:'practice',variant:'ancient-assault',seed:52});
  Object.assign(g,{phase:'live',time:700,tick:44800});
  const home=g.sockets[team];
  Object.assign(home,{exposed:true,shieldOpen:true});
  const lane=g.siegeLanes[team].mid;
  for(const b of [...lane.towers,...lane.racks,...g.structures.filter(s=>s.team===team&&s.tier===4)])b.hp=0;
  const allies=g.players.filter(p=>p.team===team);
  const guards=()=>allies.filter(p=>ancientGuard(g,p,home));
  return {g,home,allies,guards};
}

test('one nearby armed bot protects the breached Ancient and yields the watch on death',()=>{
  for(const side of [0,1]){
    const {g,home,allies,guards}=breach(side);
    assert.equal(guards().length,1);
    const [first]=guards();
    const route=ancientGuard(g,first,home);
    assert.equal(route.activity,'defend');
    assert(walkable(first,route.goal,g.structures,first.team));
    assert.equal(route.watch.lane,'mid');
    first.hp=0;
    const relief=guards();
    assert.equal(relief.length,1);
    assert.notEqual(relief[0],first);
    for(const a of allies)a.bot=false;
    assert.equal(guards().length,0);
  }
});

test('a hidden wave never triggers a rotation; a fresh team report can, then the watch expires',()=>{
  const {g,home,guards}=breach();
  home.shieldOpen=false;
  const marker={lane:'mid',team:1,x:home.x+8,z:home.z-8,ends:g.time+.75};
  g.creeps.push({...marker,kind:'creep',hp:80});
  assert.equal(guards().length,0);
  g.waveFronts=[{mid:marker},{}];
  assert.equal(guards().length,1);
  g.time+=1;
  assert.equal(guards().length,1);
  g.time+=2.1;
  assert.equal(guards().length,0);
});

test('the automatic Ancient watch will not take a human volunteer or call a full team home',()=>{
  const {g,allies,guards}=breach();
  const [caller]=allies;
  caller.bot=false;
  assert(setInput(g,caller.id,{seq:1,ping:'Defend mid'}));
  tickCombat(g,1/64,false);
  const ordered=allies.filter(p=>assignment(g,p)?.caller===caller);
  assert(ordered.length>0);
  assert.equal(guards().length,0,'no third guard when the commander already has volunteers');
});
