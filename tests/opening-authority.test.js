import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,stepGame,snapshot} from '../game/core.js';
import {isOpeningAssembly,openingCommand} from '../game/opening.js';
import {readInput,seatPlayer,STEP} from '../server/protocol.js';

const xyz=p=>[p.x,p.y,p.z];
const kinetics=p=>[p.vx,p.vy,p.vz,p.lift,p.speed,p.grounded];
const stationary=[0,0,0,0,0,true];
function send(g,p,data){
  const input=readInput({seq:(p.input?.seq??0)+1,...data});
  assert(input);assert(setInput(g,p.id,input));return input;
}
function seat(g,i){const p=g.players[i];seatPlayer(g,{playerId:p.id,ack:0},true);return p;}

for(const [mode,owners] of [['practice',[7]],['private',[2,7]],['unranked',[0,1,2,3,4,5,6,7,8,9]]]){
  test(mode+' assembly holds all ten spawn poses through 1599, trades and lane pings survive, live movement needs fresh intent',()=>{
    const g=createGame({mode,seed:120});
    const bodies=owners.map(i=>seat(g,i)),spawns=g.players.map(xyz);
    assert.equal(g.time,-25);assert(isOpeningAssembly(g));
    for(const p of bodies)send(g,p,{mx:1,mz:1,jump:true,fire:true,tool:true,interact:true,buy:'smg',ping:'mid lane',yaw:.8,pitch:.2});
    stepGame(g,STEP);
    for(const p of bodies){
      assert.deepEqual([p.yaw,p.pitch,p.primary.id,p.credits],[.8,.2,'smg',1750]);
      assert.equal(snapshot(g,p.id).lanePlans.find(row=>row.actor===p.id)?.lane,'mid');
      send(g,p,{mx:1,mz:1,crouch:true,scope:true,fire:true,jump:true});
    }
    for(let tick=2;tick<=1599;tick++){
      stepGame(g,STEP);
      assert.deepEqual(g.players.map(xyz),spawns);
      for(const p of g.players)assert.deepEqual(kinetics(p),stationary);
    }
    assert.equal(g.time,-STEP);assert.equal(g.phase,'assembly');assert(g.players.every(p=>p.shotSerial===0));
    assert(!g.events.some(e=>['step','land','shot','horn'].includes(e.type)));
    for(const p of bodies){
      assert.equal(p.crouched,true);assert.equal(p.scoped,true);
      const seq=p.input.seq+1;
      send(g,p,{mz:1,fire:true,jump:true,firePress:seq,firePressTick:g.tick});
    }
    stepGame(g,STEP);
    assert.equal(g.time,0);assert.equal(g.tick,1600);assert.equal(g.phase,'live');assert(!isOpeningAssembly(g));
    assert.deepEqual(g.events.filter(e=>e.type==='horn').map(e=>[e.tick,e.t]),[[1600,0]]);
    for(const [j,p] of bodies.entries()){
      assert.deepEqual(xyz(p),spawns[owners[j]]);assert.deepEqual(kinetics(p),stationary);assert.equal(p.shotSerial,0);
      send(g,p,{mz:1,jump:true,fire:true,firePress:p.input.seq+1,firePressTick:g.tick});
    }
    stepGame(g,STEP);
    for(const [j,p] of bodies.entries()){
      assert.notDeepEqual(xyz(p),spawns[owners[j]]);assert(p.speed>0&&p.speed<1);assert(p.vy>0);assert(!p.grounded);assert.equal(p.shotSerial,1);
    }
  });
}

test('precise first live tick invalidates a delayed opening shot and a renewed copy; later new stamped press shoots',()=>{
  const g=createGame({mode:'practice'}),p=seat(g,7);
  g.time=-2*STEP;send(g,p,{fire:true,firePress:1,firePressTick:g.tick});stepGame(g,STEP);const lastLockedTick=g.tick;
  stepGame(g,STEP);assert.equal(g.phase,'live');assert.equal(p.shotSerial,0);
  send(g,p,{fire:true,firePress:1,firePressTick:lastLockedTick});stepGame(g,STEP);
  send(g,p,{fire:true,firePress:1,firePressTick:g.tick});stepGame(g,STEP);assert.equal(p.shotSerial,0);
  send(g,p,{fire:true,firePress:p.input.seq+1,firePressTick:g.tick});stepGame(g,STEP);assert.equal(p.shotSerial,1);
});

test('preparation accepts look, stance, slot, paid kit/refund and denies gameplay controls even in the same purchase command',()=>{
  const g=createGame({mode:'private'}),p=seat(g,0),spawn=xyz(p);
  const data={seq:1,mx:-1,mz:1,jump:true,fire:true,tool:true,roll:true,throw:'smoke',drop:true,recall:true,interact:true,useItem:true,reload:true,
    scope:true,crouch:true,pitch:.2,yaw:.9,firePress:1,firePressTick:0,buy:'smg',slot:'sidearm',ping:'top lane'};
  assert.deepEqual(openingCommand(data),{seq:1,mx:0,mz:0,yaw:.9,pitch:.2,scope:true,crouch:true,buy:'smg',slot:'sidearm',ping:'top lane',firePress:1,firePressTick:0});
  send(g,p,data);stepGame(g,STEP);assert.equal(p.slot,'sidearm');assert.equal(p.primary.id,'smg');assert.equal(p.credits,1750);
  send(g,p,{refund:true,fire:true,mz:1,jump:true});stepGame(g,STEP);assert.equal(p.primary,null);assert.equal(p.credits,3000);
  assert.deepEqual(xyz(p),spawn);assert.equal(p.shotSerial,0);assert.deepEqual(kinetics(p),stationary);
});

for(const mode of ['training','tour','range'])test(mode+' keeps its own immediate movement entry',()=>{
  const g=createGame({mode}),p=seat(g,0);assert.equal(isOpeningAssembly(g),false);
  stepGame(g,STEP);assert.equal(g.phase,'live');const start=xyz(p);
  send(g,p,{mz:1,jump:true,yaw:p.yaw,pitch:p.pitch});stepGame(g,STEP);assert.notDeepEqual(xyz(p),start);assert(p.speed>0||p.vy>0);
});

test('ordinary reinforcement after the horn retains the first live movement update',()=>{
  const g=createGame({mode:'private'}),p=seat(g,0);
  g.time=60;g.phase='live';g.damage(p,110,g.players[5]);assert.equal(p.hp,0);p.respawnAt=g.time+STEP;
  stepGame(g,STEP);assert.equal(p.hp,100);const at=xyz(p);
  send(g,p,{mz:1,jump:true});stepGame(g,STEP);assert.notDeepEqual(xyz(p),at);assert(p.lift>0&&p.speed>0);
});
