import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame, setInput, snapshot, stepGame} from '../game/core.js';
import {isOpeningAssembly} from '../game/opening.js';
import {seatPlayer, STEP} from '../server/protocol.js';
import {availableSocketAction} from '../game/socket-action.js';
import {createWireEncoder,encodeState,applyStateDelta} from '../game/wire.js';
import {resultBeat} from '../client/result-beat.js';

const race=()=>createGame({mode:'practice',variant:'tower-race',seed:70158,difficulty:'regular'});
function active(){
  const g=race();g.phase='live';g.time=10;
  for(const p of g.players){p.protectionUntil=-1;p.bot=false;}
  return g;
}
test('Tower Race is an explicit local 5v5 mode with the ordinary assembly input gate',()=>{
  const g=race();
  assert.equal(g.players.length,10);assert(isOpeningAssembly(g));
  assert(setInput(g,'p0',{seq:1,fire:true,mz:1}));
  assert.equal(g.inputs.p0.mz,0);assert(!g.inputs.p0.fire);
  assert.deepEqual(snapshot(g,'p0').towerRace.totals,[0,0]);
});
test('Only the actual opposing operator final blow counts; a tower assist, self and repeat damage give zero',()=>{
  const g=active(),[p0,p1]=g.players,p5=g.players[5];
  const home=g.structures.find(b=>b.team===0&&b.type==='tower');
  assert.equal(g.damage(p1,200,p0),0);
  g.damage(p5,5,p0,'rifle');g.damage(p5,200,home);
  assert.equal(g.events.findLast(e=>e.type==='elimination').actor,'p0');
  assert.deepEqual(g.raceFinishes,[0,0]);
  g.damage(p1,200,p1,'orb');assert.deepEqual(g.raceFinishes,[0,0]);
  g.damage(g.players[6],200,p0,'knife');g.damage(g.players[6],200,p0,'knife');
  assert.deepEqual(g.raceFinishes,[1,0]);
});
test('Tower points require a destroyed tower and cannot be farmed with taps or repeated hits',()=>{
  const g=active(),p=g.players[0],b=g.structures.find(b=>b.team===1&&b.tier===1&&b.lane==='mid');
  p.x=b.x-2;p.z=b.z;
  const score=()=>snapshot(g,p.id).towerRace;
  const wire=createWireEncoder(),base=encodeState(wire,snapshot(g,p.id));
  assert.equal(g.damage(b,6000,p),0);assert.deepEqual(score().totals,[0,0]);
  const c={id:'escort',kind:'creep',type:'melee',lane:'mid',team:0,hp:80,x:b.x-2,y:b.y,z:b.z};
  g.creeps.push(c);
  assert.equal(g.damage(b,100,p),35);assert.deepEqual(score().totals,[0,0]);
  g.creeps.length=0;g.time+=4;
  g.damage(b,6000,p);assert.equal(b.hp,b.maxHp-35);
  g.creeps.push(c);g.damage(b,2000,c);g.damage(b,2000,c);
  assert.deepEqual(score().totals,[5,0]);assert.deepEqual(score().towers,[1,0]);
  const delta=encodeState(wire,snapshot(g,p.id));assert.deepEqual(applyStateDelta(base.state,delta.delta).towerRace,score());
});
test('The horn starts five live minutes; equal points draw, projected result persists and a new round starts cleanly',()=>{
  const g=active();g.time=300-2*STEP;g.nextWave=301;
  for(const b of g.structures)b.hp=b.maxHp;
  g.raceFinishes=[2,2];
  stepGame(g,STEP);assert(!g.result);
  stepGame(g,STEP);assert.equal(g.result.time,300);assert.equal(g.result.winner,null);
  assert.deepEqual(g.result.towerRace.totals,[2,2]);assert.equal(g.phase,'ended');
  for(const seat of ['p0','p5'])assert.deepEqual(snapshot(g,seat).towerRace,g.result.towerRace);
  const beat=resultBeat(snapshot(g,'p0'),g.players[0],[],'en');
  assert.equal(beat.title,'Draw');assert.match(beat.headline,/Radiant 2 – 2 Dire/);
  const frozen=g.tick;stepGame(g,STEP);assert.equal(g.tick,frozen);
  assert.deepEqual(snapshot(race(),'p0').towerRace.totals,[0,0]);
});
test('The race keeps both sockets closed; a winning opponent receives the proper score and outcome',()=>{
  const g=active();g.nextWave=301;g.time=300-STEP;
  for(const b of g.structures)if(b.tier===4)b.hp=0;
  g.raceFinishes=[0,3];stepGame(g,STEP);
  assert.equal(g.result.winner,1);
  assert.equal(g.sockets.some(b=>b.exposed||b.shieldOpen||b.armedAt!=null),false);
  assert.equal(availableSocketAction(g,g.sockets[1],g.players[0]),null);
  assert.equal(resultBeat(snapshot(g,'p0'),g.players[0],[],'en').title,'Defeat');
  assert.equal(resultBeat(snapshot(g,'p5'),g.players[5],[],'es').title,'Victoria');
});
test('A regular Ancient match continues beyond five minutes with its original plant and time rules',()=>{
  const g=createGame({mode:'practice',seed:70158});g.time=300-STEP;g.nextWave=301;g.phase='live';
  stepGame(g,STEP);assert.equal(g.result,null);assert.equal(g.phase,'live');
  assert.equal(snapshot(g,'p0').towerRace,undefined);
  assert.equal(availableSocketAction(g,{team:1,armedAt:null,reason:'ready'},g.players[0]),'plant');
});

test('ready Tower Race waits for its connected owner, then horns on the 36th tick and scores five live minutes',()=>{
  const options={mode:'practice',variant:'tower-race',seed:70158,difficulty:'regular',soloOpening:true};
  const g=createGame(options),p=g.players[0],start=g.players.map(p=>[p.x,p.y,p.z]);
  const offline={playerId:p.id,name:p.callsign,connected:false,ack:-1};
  assert.equal(snapshot(g,p.id).soloOpeningPending,true);
  assert.equal(g.time,-36*STEP);
  assert(setInput(g,p.id,{seq:1,soloReady:true})); // A bot cannot release a user's opening.
  assert(g.soloOpeningPending);
  seatPlayer(g,offline,false);
  assert(setInput(g,p.id,{seq:2,soloReady:true}));
  assert(g.soloOpeningPending);
  seatPlayer(g,{...offline,connected:true},true);
  assert(setInput(g,p.id,{seq:3,buy:['rifle'],mz:1,fire:true}));
  for(let i=0;i<70;i++)stepGame(g,STEP);
  assert.equal(p.credits,600);assert.equal(p.weapon,'rifle');
  assert.equal(g.time,-36*STEP);assert.equal(g.phase,'assembly');
  assert.equal(g.creeps.length,0);assert.deepEqual(g.players.map(p=>[p.x,p.y,p.z]),start);
  assert.equal(setInput(g,p.id,{seq:3,soloReady:true}),false);
  assert(setInput(g,p.id,{seq:4,soloReady:'true'}));assert(g.soloOpeningPending);
  assert(setInput(g,p.id,{seq:5,soloReady:true,mz:1,fire:true}));
  const acceptedAt=g.tick;
  for(let i=0;i<35;i++)stepGame(g,STEP);
  assert.equal(g.phase,'assembly');assert.equal(g.time,-STEP);assert.equal(p.primary.mag,24);
  stepGame(g,STEP);
  assert.deepEqual(g.events.filter(e=>e.type==='horn').map(e=>[e.tick,e.t]),[[acceptedAt+36,0]]);
  assert.equal(g.phase,'live');assert.equal(snapshot(g,p.id).soloOpeningPending,false);
  assert(g.creeps.length>0);assert.deepEqual([p.x,p.y,p.z],start[0]);
  assert(setInput(g,p.id,{seq:6,mz:1,fire:true,firePress:6,firePressTick:g.tick}));
  stepGame(g,STEP);assert.equal(p.primary.mag,23);assert.notDeepEqual([p.x,p.y,p.z],start[0]);
  for(let i=1;i<300/STEP-1;i++)stepGame(g,STEP);
  assert.equal(g.time,300-STEP);assert.equal(g.result,null);
  stepGame(g,STEP);
  assert.equal(g.result.reason,'tower race');assert.equal(g.result.time,300);
  assert.deepEqual(snapshot(g,p.id).towerRace,g.result.towerRace);
  assert.equal(g.options.soloOpening,true);
  const rematch=createGame(g.options);
  assert.equal(rematch.soloOpeningPending,true);assert.equal(rematch.time,-36*STEP);
  assert.deepEqual(rematch.raceFinishes,[0,0]);assert.equal(rematch.result,null);
});

test('historical or unrequested race starts at -25 and other modes ignore the solo-ready flag',()=>{
  for(const flag of [undefined,false,'true']){
    const g=createGame({mode:'practice',variant:'tower-race',...(flag===undefined?{}:{soloOpening:flag})});
    assert.equal(g.time,-25);assert.equal('soloOpeningPending' in snapshot(g,'p0'),false);
    for(let i=0;i<1600;i++)stepGame(g,STEP);
    assert.deepEqual(g.events.filter(e=>e.type==='horn').map(e=>[e.tick,e.t]),[[1600,0]]);
  }
  for(const mode of ['private','unranked','training','range','tour']){
    const g=createGame({mode,soloOpening:true});
    assert.equal(g.time,-25);assert.equal('soloOpeningPending' in snapshot(g,'p0'),false);
  }
});

test('Race works in each matchmaking room type without leaking Ancient contracts', () => {
  for (const mode of ['practice','private','unranked']) {
    const g=createGame({mode,variant:'tower-race'});
    g.players[0].bot=false;
    const self=snapshot(g,'p0').players.find(p=>p.id==='p0');
    assert(!self.openingPush);
    assert(!self.towerPush);
    g.time=300-STEP;
    g.phase='live';
    stepGame(g,STEP);
    assert.equal(g.result.reason,'tower race');
  }
});

test('a five-second return leaves both teams able to shop through the arrival tick and sprint afterwards',()=>{
  for(const team of [0,1])for(const queue of [true,false]){
    const g=active(),p=g.players[5*team],rival=g.players[5*(1-team)];
    g.nextWave=Infinity;
    g.damage(p,100,rival,'rifle');
    const deadline=g.time+5;
    assert.equal(p.respawnAt,deadline);
    while(g.time<deadline-STEP)stepGame(g);
    assert.equal(p.hp,0);
    assert(setInput(g,p.id,{seq:1,...(queue?{buy:['carbine','smoke']}:{})}));
    stepGame(g);
    assert.equal(g.time,deadline);
    assert.equal(p.hp,100);assert.equal(p.reinforcement.destination,'fountain');
    if(!queue){
      assert.equal(p.primary,null);
      assert(setInput(g,p.id,{seq:2,buy:['carbine','smoke']}));
      stepGame(g);
    }
    assert.equal(p.primary.id,'carbine');assert.deepEqual(p.utility,['smoke']);
    assert.equal(p.credits,850);assert.deepEqual(p.queuedBuy,[]);
    assert.equal(g.events.filter(e=>e.type==='purchase'&&e.actor===p.id).length,1);
    assert.deepEqual(p.fountainRun,{readyUntil:deadline+12});
    assert(setInput(g,p.id,{seq:3,mz:1,yaw:p.yaw}));stepGame(g);
    assert.equal(p.fountainRun.until,g.time+8);
    assert(setInput(g,p.id,{seq:4,mz:1,scope:true}));stepGame(g);
    assert.equal(p.fountainRun,undefined);
  }
});

test('a late finish scores, but only a return strictly before the horn delivers the order',()=>{
  for(const time of [295-STEP,295,298]){
    const g=active(),p=g.players[0],rival=g.players[5];
    g.time=time;g.nextWave=Infinity;
    g.damage(p,100,rival,'rifle');
    assert.equal(p.respawnAt,time+5);
    assert(setInput(g,p.id,{seq:1,buy:['carbine']}));
    while(!g.result&&g.time<301)stepGame(g);
    assert.equal(g.result.time,300);
    assert.deepEqual(g.result.towerRace.finishes,[0,1]);
    assert.equal(g.result.winner,1);
    const arrives=time<295;
    assert.equal(p.hp,arrives?100:0);
    for(const type of ['respawn','purchase']){
      assert.equal(g.events.filter(e=>e.type===type&&e.actor===p.id).length,Number(arrives));
    }
  }
});
