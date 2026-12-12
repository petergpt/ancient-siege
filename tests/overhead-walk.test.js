import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createGame,setInput,stepGame} from '../game/core.js';
import {heightAt,canStand} from '../game/map.js';
import {createOverheadWalk,planOverheadWalk} from '../client/overhead-walk.js';
import {overheadAxes} from '../client/overhead-input.js';
import {overheadGround,createOverheadFollow,positionOverhead} from '../client/overhead-view.js';
import {overheadMouseOrders,overheadWheelZoom} from '../client/overhead-look.js';
import {addOverheadAllies} from '../client/overhead-visibility.js';
import {bindingDefaults} from '../client/weapon-controls.js';
import {createRouteArt} from '../client/overhead-route-art.js';

const position=(x,z)=>({x,z,y:heightAt(x,z)});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const hero={...position(-17.75,14.75),id:'p0',kind:'player',hp:100,team:0,deaths:0,yaw:0};
const frame={matchId:'a',observerId:'p0',phase:'live',tick:42,time:1,players:[hero],structures:[],effects:[],field:[],creeps:[]};

test('an overhead order drives real standing movement around a live neutral and brakes at the destination',()=>{
  const game=createGame({mode:'private',seed:303});
  for(const p of game.players)p.bot=false;
  Object.assign(game,{phase:'live',time:1,tick:64,nextWave:500,matchId:'real',observerId:'p0'});
  const p=game.players[0];
  Object.assign(p,hero,{grounded:true,lift:0,vx:0,vz:0});
  const e={...position(-15.75,12.75),kind:'neutral',type:'small',hp:65};
  const goal=position(-13.75,10.75),walk=createOverheadWalk();
  const state={...frame,structures:game.structures,field:[e]};
  assert.ok(walk.order(state,p,goal));
  assert.ok(walk.route.length>1);
  assert.ok(distance(walk.destination,goal)<.25);
  let nearest=Infinity;
  for(let n=0;n<140;n++){
    state.time=game.time;
    const drive=walk.steer(state,p);
    const yaw=drive?Math.atan2(drive.mx,drive.mz):p.yaw;
    const axes=drive?overheadAxes(drive.mx,drive.mz,yaw):{mx:0,mz:0};
    assert.ok(setInput(game,p.id,{...axes,yaw,seq:n+1}));
    stepGame(game);stepGame(game);
    nearest=Math.min(nearest,distance(p,e));
    assert.ok(canStand(p.x,p.z,.34,game.structures,p.team));
  }
  assert.ok(nearest>.9,'the route respects camp collision');
  assert.ok(distance(p,goal)<.3,'arrived without oscillation');
  assert.equal(walk.destination,null);
});

test('orders do not cross camera, life, state or focus boundaries and stop retrying a blocked route',()=>{
  const walk=createOverheadWalk(),goal=position(-16,13);
  for(const [s,p] of [[{paused:true},{}],[{phase:'assembly'},{}],[{matchId:'b'},{}],[{observerId:'p1'},{}],
    [{},{deaths:1}],[{},{team:1}],[{},{connected:false}],[{},{hp:0}],[{},{flashUntil:2}]]){
    assert.ok(walk.order(frame,hero,goal));
    assert.equal(walk.steer({...frame,...s},{...hero,...p}),null);
    assert.equal(walk.destination,null);
  }
  assert.ok(walk.order(frame,hero,goal));
  for(let time=1;time<5;time+=.1)walk.steer({...frame,time},hero);
  assert.equal(walk.destination,null);
  assert.deepEqual(planOverheadWalk(hero,{x:NaN,z:0},frame,0),[]);
  assert.deepEqual(planOverheadWalk(hero,{x:100,z:70},frame,0),[]);
  assert.ok(walk.order(frame,hero,goal));walk.cancel();
  assert.equal(walk.steer(frame,hero),null);
});

test('ground picks stay registered while zooming and panning, and a jump cannot lift the follow camera',()=>{
  const cam=new T.PerspectiveCamera(40,1,.1,180);
  for(const zoom of [.74,1,1.52]){
    positionOverhead(cam,hero,1.6,{x:1,z:1},zoom);
    const ground=position(-16,13),ndc=new T.Vector3(ground.x,ground.y,ground.z).project(cam);
    assert.ok(distance(overheadGround(cam,ndc.x,ndc.y),ground)<.002);
  }
  assert.equal(overheadGround(cam,2,1),null);
  const follow=createOverheadFollow();
  follow.follow(cam,hero,1.6,null,1,.03);const before=cam.position.clone();
  follow.follow(cam,{...hero,y:hero.y+2},1.6,null,1,.03);
  assert.deepEqual(cam.position,before);
  follow.follow(cam,{...hero,x:hero.x+1},1.6,null,1,.03);
  assert.ok(cam.position.x>before.x&&cam.position.x<before.x+1);
});

test('allied bodies stay in view over terrain during countdown and live play without copying hostile or private rows',()=>{
  const ally={...hero,id:'p1',x:hero.x+2,scoped:true};
  const enemy={...ally,id:'p5',team:1};
  const wave={...ally,id:'wave',kind:'creep',type:'ranged',windupEnd:1.1,maxHp:120};
  for(const phase of ['assembly','live']){
    const source={...frame,phase,players:[hero,ally,enemy],creeps:[wave]};
    const drawn={...frame,players:[hero],creeps:[]};
    addOverheadAllies(drawn,source,source,null,100,90,()=>true);
    assert.deepEqual(drawn.players.map(p=>p.id),['p0','p1']);
    assert.ok(!('scoped' in drawn.players[1]));
    assert.equal(drawn.creeps[0].maxHp,120);
    assert.ok(!('windupEnd' in drawn.creeps[0]));
    const hidden={...frame,players:[hero],creeps:[]};
    addOverheadAllies(hidden,source,source,null,999,90,()=>true);
    addOverheadAllies(hidden,source,source,null,100,90,()=>false);
    assert.equal(hidden.players.length,1);
  }
});

test('explicit mouse and wheel remaps take priority, and movement decals never overwrite play depth',()=>{
  assert.ok(overheadMouseOrders(bindingDefaults));assert.ok(overheadWheelZoom(bindingDefaults));
  assert.ok(!overheadMouseOrders({fire:['Mouse2','KeyK']}));assert.ok(!overheadWheelZoom({useItem:'WheelDown'}));
  const scene=new T.Scene(),art=createRouteArt(scene);
  art.update(hero,[position(-16,13)],1,false);
  assert.ok(scene.children[0].visible);assert.ok(!scene.children[0].material.depthWrite);
  assert.ok(scene.children[0].geometry.drawRange.count>100);
  art.update(null);assert.ok(!scene.children[0].visible);art.dispose();assert.equal(scene.children.length,0);
});
