import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame} from '../game/core.js';
import {tickCombat,eyeHeight} from '../game/combat.js';
import {heightAt,canStand,rayCover} from '../game/map.js';

function towerShot(distance,open){
  const game=createGame({seed:742}),shooter=game.players[0];
  game.phase='live';game.time=67;
  const tower=game.structures.find(b=>b.team===1&&b.lane==='mid'&&b.tier===1);
  for(const p of game.players)p.connected=p===shooter;
  // Search the registered terrain for a standing, unobstructed firing position.
  const eye=eyeHeight(shooter);
  let station;
  for(let i=0;i<360&&!station;i++){
    const a=i*Math.PI/180,x=tower.x+distance*Math.cos(a),z=tower.z+distance*Math.sin(a);
    if(!canStand(x,z,.36,game.structures,0))continue;
    const y=heightAt(x,z),dx=tower.x-x,dy=tower.y+2.22-y-eye,dz=tower.z-z,len=Math.hypot(dx,dy,dz);
    const dir={x:dx/len,y:dy/len,z:dz/len};
    if(rayCover({x,y:y+eye,z},dir,len,game.structures)?.buildingId===tower.id)station={x,y,z,yaw:Math.atan2(dx,-dz),pitch:Math.asin(dir.y)};
  }
  assert.ok(station);Object.assign(shooter,station);shooter.input={seq:1,fire:true,firePress:1,yaw:station.yaw,pitch:station.pitch};
  tower.graceEnd=open?game.time+4:-1;
  const hp=tower.hp,mag=shooter.sidearm.mag;tickCombat(game,1/64);
  assert.equal(shooter.sidearm.mag,mag-1);assert.equal(tower.shieldOpen,open);
  assert.ok(game.events.some(e=>e.type==='shot'&&e.actor===shooter.id));assert.ok(game.events.some(e=>e.type==='impact'&&e.actor===shooter.id));
  return {damage:hp-tower.hp, feedback:game.events.filter(e=>e.target===tower.id&&['hit','shield_hit'].includes(e.type)).map(e=>({type:e.type,amount:e.amount}))};
}
test('a closed tower reports a blocked pistol round and an open tower reports the actual positive HP change',()=>{
  assert.deepEqual(towerShot(20,false),{damage:0,feedback:[{type:'shield_hit',amount:0}]});
  const result=towerShot(20,true);assert.equal(result.damage,8);assert.deepEqual(result.feedback,[{type:'hit',amount:8}]);
});
test('a bullet striking an open tower outside 24 metres consumes ammo without claiming shield contact or damage',()=>{
  assert.deepEqual(towerShot(26,true),{damage:0,feedback:[]});
});
