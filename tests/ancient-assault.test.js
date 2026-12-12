import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,snapshot,stepGame} from '../game/core.js';
import {tickSiege} from '../game/siege.js';
import {CORE_CENTERS} from '../game/map.js';
import {availableSocketAction} from '../game/socket-action.js';
import {resultBeat} from '../client/result-beat.js';
import {homeDefense} from '../client/home-defense.js';
import {matchClockRule} from '../client/clock-warning.js';
import {matchObjective,socketHint} from '../client/ui.js';

function live(variant='ancient-assault',mode='practice'){
  const game=createGame({mode,variant});
  game.phase='live';game.time=10;
  tickSiege(game,0);
  return game;
}

function open(game,team,wave){
  const site=game.sockets[team],gunner=game.players.find(p=>p.team!==team);
  for(const b of game.structures){
    if(b.team===team && (b.tier===4 || (b.type==='barracks' && b.lane==='mid')))b.hp=0;
  }
  const escort=game.creeps.find(c=>c.team!==team && c.lane==='mid' && c.type==='melee');
  Object.assign(escort,{x:site.x,z:site.z,wave});
  Object.assign(gunner,{x:CORE_CENTERS[team].x+5,z:CORE_CENTERS[team].z});
  return {site,gunner,escort};
}

test('only assault matches expose damageable cores and suppress socket interactions',()=>{
  for(const mode of ['practice','private','unranked']){
    const game=live('ancient-assault',mode);
    const {site,gunner}=open(game,1,2);
    assert.equal(site.ancientHp,330);
    assert.equal(availableSocketAction(game,site,gunner,true),null);
    assert.equal(availableSocketAction(game,site,{...gunner,team:site.team}),null);
    assert.equal(socketHint(game,site,{...gunner,x:site.x,z:site.z},'E'), '');
  }
  for(const variant of ['regular','tower-race','lane-camp','loadout']){
    const game=live(variant);
    assert.equal(game.hitAncient,undefined);
    assert(game.sockets.every(site=>site.ancientMaxHp===undefined));
  }
  for(const mode of ['training','range','tour']){
    const game=createGame({mode,variant:'ancient-assault'});
    assert.equal(game.hitAncient,undefined);
  }
});

for(const team of [0,1]){
  test('team '+team+' core needs a second physical wave and gives one opponent verdict',()=>{
    const g=live(),{site,gunner,escort}=open(g,team,6);
    const hit=()=>g.hitAncient('core-'+team,gunner,2000);
    assert.equal(hit().amount,165);assert.equal(site.ancientAwaitingWave,true);assert.equal(site.shieldOpen,false);
    assert.equal(hit(),null);
    escort.wave=7;escort.x+=17;
    assert.equal(hit(),null);
    escort.x=site.x;
    assert.equal(hit().amount,165);assert.equal(hit(),null);
    stepGame(g);stepGame(g);
    assert.equal(g.result.reason,'Ancient destroyed');assert.equal(g.result.winner,1-team);
    assert.equal(g.events.filter(e=>e.type==='result').length,1);
    for(const p of g.players){
      const view=snapshot(g,p.id);
      assert.equal(view.sockets[team].ancientPhase,'destroyed');
      assert(!Object.keys(view.sockets[team]).some(k=>k.startsWith('_')));
      assert.equal(resultBeat(view,p,[],'en').title,p.team!==team?'Victory':'Defeat');
      assert.match(resultBeat(view,p,[],'es').headline,/destruyó el Ancestro de/);
    }
  });
}

test('two last hits in the same authority tick yield exactly one draw',()=>{
  const g=live();
  for(const team of [0,1]){
    const {gunner,escort}=open(g,team,1);
    assert.equal(g.hitAncient('core-'+team,gunner,2000).amount,165);
    escort.wave=2;
    assert.equal(g.hitAncient('core-'+team,gunner,2000).amount,165);
  }
  stepGame(g);stepGame(g);
  assert.equal(g.result.winner,null);assert.equal(g.result.reason,'Both Ancients destroyed');
  assert.equal(g.events.filter(e=>e.type==='result').length,1);
  assert.match(resultBeat(g,g.players[0],[],'es').headline,/Ambos Ancestros/);
  assert.equal(resultBeat(g,g.players[0],[],'en').title,'Draw');
});

test('a breached team and a nearby attacker read distinct actions and actual core HP',()=>{
  const g=live(),{site,gunner}=open(g,1,5);
  const defender=g.players[7],key=()=> 'E';
  assert.equal(g.hitAncient('core-1',gunner,34).amount,11);
  let view=snapshot(g,gunner.id);
  assert.equal(matchObjective(view,gunner,key,'en'),'Dire Ancient 319/330 · Shoot the Ancient');
  assert.match(homeDefense(snapshot(g,defender.id),defender,'es').title,/319\/330 · Elimina la escolta/);
  assert.equal(g.hitAncient('core-1',gunner,2000).amount,154);
  view=snapshot(g,gunner.id);
  assert.equal(matchObjective(view,gunner,key,'en'),'Dire Ancient 165/330 · Escort a newer wave');
  assert.equal(homeDefense(snapshot(g,defender.id),defender,'es').title,'Ancestro de Dire 165/330 · Detén la siguiente oleada');
  assert.equal(site.ancientAwaitingWave,true);
});

test('the final assault minute allows gunfire to the deadline, even after 39:21',()=>{
  const g=live();
  Object.assign(g,{time:2399.5,variant:'ancient-assault'});
  assert.match(matchClockRule(g,'es').detail,/Destruye el Ancestro/);
  g.time=2400;tickSiege(g,0);
  assert.equal(g.result.winner,null);assert.equal(g.result.reason,'time limit');
});

test('engaging the breached enemy core takes precedence over a quiet surviving home tower',()=>{
  const g=live(),{gunner}=open(g,1,5);
  const west=g.structures.find(x=>x.team===0 && x.tier===4);
  const east=g.structures.find(x=>x.team===0 && x.tier===4 && x!==west);
  west.hp=0;
  g.hitAncient('core-1',gunner,34);
  const view=snapshot(g,gunner.id);
  const me=view.players.find(p=>p.id===gunner.id);
  assert.equal(homeDefense(view,me),null);
  assert.match(matchObjective(view,me,()=> 'E','en'),/319\/330 · Shoot the Ancient/);
  assert(homeDefense({...view,observerId:'p1'},me));
  assert(homeDefense(view,{...me,x:me.x+80}));
  const contested={...view,structures:view.structures.map(x=>x.id===east.id?{...x,shieldOpen:true}:x)};
  assert.equal(homeDefense(contested,me).target.id,east.id);
});
