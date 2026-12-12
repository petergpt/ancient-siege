import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame, setInput, snapshot} from '../game/core.js';
import {eyeHeight, sightClear, tickCombat} from '../game/combat.js';
import {tickField} from '../game/field.js';
import {canStand, heightAt} from '../game/map.js';

const dt=1/64;
// Standing ground from the E6380C northern clearing approach.
const longAngle={x:73.98182397334405,z:-42.67525787629358};
const secondAngle={x:87.11453845169922,z:-29.074058425903324};
const closeAngle={x:99.25597423322046,z:-17.2758895776039};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function place(player,at) {
  Object.assign(player,{x:at.x,z:at.z,y:heightAt(at.x,at.z),lift:0,vx:0,vy:0,vz:0});
}
function fixture(options={},camp='small-top') {
  const game=createGame({mode:'practice',seed:1579017325,...options});
  Object.assign(game,{phase:'live',time:60,tick:3840,combatPulse:2});
  for(const seat of game.players)seat.bot=false;
  tickField(game,dt);
  const player=game.players[7],site=game.field.find(row=>row.id==='site-camp-'+camp);
  const [frog,mate]=site._pack;
  const command=fields=>assert(setInput(game,player.id,{
    seq:player.input.seq+1,yaw:player.yaw,pitch:player.pitch,...fields
  }));
  const step=(count=1,onTick)=> {
    for(let i=0;i<count;i++) {
      game.tick++;game.time+=dt;
      tickCombat(game,dt,false);tickField(game,dt);onTick?.();
    }
  };
  command({buy:['rifle']});step();command({});step(40);
  assert.equal(player.primary.id,'rifle');
  function shoot(body) {
    const dx=body.x-player.x,dz=body.z-player.z;
    const yaw=Math.atan2(dx,-dz);
    const pitch=Math.atan2(body.y+.55-player.y-eyeHeight(player),Math.hypot(dx,dz));
    const seq=player.input.seq+1;
    command({yaw,pitch,fire:true,firePress:seq,firePressTick:game.tick});
    step();command({yaw,pitch,fire:false,firePress:seq});
    const events=game.events.filter(e=>e.tick===game.tick && e.actor===player.id);
    assert(events.some(e=>e.type==='shot' && e.weapon==='rifle'));
    return events;
  }
  return {game,player,frog,mate,step,command,shoot};
}

test('an exposed rifle hit sends only the struck frog to physical cover; a real second shot hits a trunk',()=>{
  const {game,player,frog,mate,shoot,step}=fixture();
  const start={...frog},mateStart={...mate};
  place(player,longAngle);
  assert(shoot(frog).some(e=>e.type==='hit' && e.target===frog.id && e.amount>0));
  const taggedHp=frog.hp;
  let previous={...frog};
  step(100,()=>{
    assert(distance(previous,frog)<=2.6*dt+1e-5);
    assert(canStand(frog.x,frog.z,.57,game.structures));
    previous={...frog};
  });
  assert(distance(start,frog)>3.8 && distance(start,frog)<4);
  assert.equal(distance(mateStart,mate),0);
  const received=snapshot(game,player.id).field.find(row=>row.id===frog.id);
  if(received)assert(!Object.keys(received).some(k=>k.includes('Cover') || k==='until'));
  assert.equal(sightClear(game,{x:player.x,y:player.y+eyeHeight(player),z:player.z},
    {x:frog.x,y:frog.y+.55,z:frog.z}),false);
  const second=shoot(frog);
  assert(second.some(e=>e.type==='impact' && e.material==='trunk'));
  assert(!second.some(e=>e.type==='hit' && e.target===frog.id));
  assert.equal(frog.hp,taggedHp);
  step(220);
  assert(distance(start,frog)<.05);
  assert.equal(frog.state,'idle');
  assert.equal(player.hp,100);
});

test('another firing angle exposes the sheltered frog and preserves the pack’s telegraphed close attacks',()=>{
  const {game,player,frog,mate,shoot,step}=fixture({mode:'private'});
  place(player,longAngle);shoot(frog);step(100);
  // Set up the second recorded firing position; this test checks the angle, not traversal time.
  place(player,closeAngle);
  assert(shoot(frog).some(e=>e.type==='hit' && e.target===frog.id && e.amount>0));
  assert.equal(frog.windup,'spit');
  assert.equal(frog.windupEnd,game.time+.625);
  assert.equal(mate.windupEnd,frog.windupEnd);
  step(39);assert.equal(player.hp,100);
  step();assert.equal(player.hp,92);
  const releases=game.events.filter(e=>e.type==='camp-bolt' && e.tick===game.tick);
  assert.deepEqual(releases.map(e=>e.entity).sort(),[frog.id,mate.id].sort());
  for(const release of releases)assert(!('to' in release || 'toX' in release || 'toZ' in release));
});

test('walking into the second frog’s leash during retreat interrupts cover without another shot',()=>{
  const {game,player,frog,mate,shoot,command,step}=fixture({mode:'unranked'});
  game.damage(frog,frog.hp,player,'rifle');
  place(player,secondAngle);
  assert(shoot(mate).some(e=>e.type==='hit' && e.target===mate.id));
  assert.equal(mate.state,'return');
  const home={x:mate.homeX,z:mate.homeZ};
  command({mz:1,yaw:Math.atan2(home.x-player.x,player.z-home.z)});
  let entered=0;
  for(let frame=1;frame<=140;frame++) {
    step();
    if(distance(player,home)<=15){entered=frame;break;}
  }
  assert(entered>0,'standing shooter must reach leash on normal movement during cover');
  assert(distance(player,secondAngle)>5);
  assert.equal(mate.state,'engaged');
  assert.equal(game.events.filter(e=>e.type==='shot' && e.actor===player.id).length,1);
});

test('the same northern frog stays exposed when its shelter is open to the shooter’s bearing',()=>{
  const {game,frog,player,shoot,step}=fixture();
  const home={...frog};
  place(player,{x:83,z:2});
  assert(canStand(player.x,player.z,.34,game.structures));
  assert(distance(player,frog)>24);
  for(let i=0;i<2;i++){
    assert(shoot(frog).some(e=>e.type==='hit' && e.target===frog.id));
    step(80);
    assert.equal(distance(home,frog),0);
    assert.equal(frog.state,'idle');
  }
});

test('other variants, southern clearing, close fights, smoke and non-firearm damage keep their existing behavior',()=>{
  for(const variant of ['lane-camp','loadout','tower-race']) {
    const {game,player,frog,step}=fixture({variant});
    const home={...frog};place(player,longAngle);
    assert.equal(game.damage(frog,1,player,'rifle'),1);step(100);
    assert.equal(distance(home,frog),0,variant);
    assert.equal(frog.state,'idle',variant);
  }
  for(const cause of ['unprovoked','orb','smoke','southern','close']) {
    const {game,player,frog,step}=fixture({},cause==='southern'?'small-bottom':'small-top');
    const home={...frog};place(player,cause==='close'?{x:frog.x,z:frog.z-3.3}:longAngle);
    if(cause==='smoke')game.effects.push({kind:'smoke',x:player.x,y:player.y+1.62,z:player.z,
      burst:true,radius:3,starts:game.time,ends:game.time+2});
    if(cause!=='unprovoked')assert.equal(game.damage(frog,1,player,cause==='orb'?'orb':'rifle'),1);
    step(42);
    assert.equal(distance(home,frog),0,cause);
    if(cause==='close')assert(player.hp<100);
    else assert.equal(frog.state,'idle',cause);
  }
});

const southernAngle={x:66.86709284962183,z:63.71016745197276};
for(const reaction of ['hold','strafe','smoke','loadout']) {
  test('the ranged frog counterspit respects the owner sightline and response: '+reaction,()=>{
    const {game,player,mate,shoot,step,command}=fixture({variant:reaction==='loadout'?'loadout':'regular'},'small-3-bottom');
    // The second standing position leaves an unobstructed lateral escape across the release ray.
    const start=reaction==='strafe'?{x:53.411453655218864,z:44.27960018703774}:southernAngle;
    place(player,start);
    assert.ok(distance(player,mate)>17 && distance(player,mate)<20);
    assert.ok(shoot(mate).some(e=>e.type==='hit' && e.target===mate.id));
    const windupAt=game.tick, initialYaw=mate.yaw;
    const scoped=()=>snapshot(game,player.id);
    const warning=()=>scoped().field.find(f=>f.id===mate.id);
    const released=()=>scoped().events.filter(e=>e.type==='camp-bolt' && e.entity===mate.id);
    if(reaction==='loadout'){
      assert.equal(warning().windup,undefined);step(40);
      assert.equal(player.hp,100);assert.equal(released().length,0);
      return;
    }
    assert.equal(warning().windup,'spit');
    assert.equal(warning().windupEnd,game.time+.625);
    assert.equal(warning()._counterSpit,undefined);
    step(12);
    if(reaction==='strafe')command({mx:1});
    if(reaction==='smoke')game.effects.push({kind:'smoke',burst:true,radius:3,x:player.x,y:player.y+1,z:player.z,starts:game.time,ends:game.time+3});
    step(27);
    assert.equal(player.hp,100);
    if(reaction==='smoke')assert.equal(warning()?.windup,undefined);
    else assert.equal(warning().yaw,initialYaw);
    step();assert.equal(game.tick,windupAt+40);
    assert.equal(player.hp,reaction==='hold'?96:100);
    if(reaction==='smoke')assert.equal(released().length,0);
    else {
      assert.equal(released().length,1);
      assert.deepEqual(Object.keys(released()[0]).sort(),['entity','id','t','tick','type','x','z']);
      if(reaction==='strafe')assert.ok(distance(player,start)>.55);
    }
  });
}
