import test from 'node:test';
import assert from 'node:assert/strict';
import {createOverheadPointer, createOverheadPress, createOverheadShotPoints, currentOverheadFrame, overheadAxes} from '../client/overhead-input.js';
import {readInput} from '../server/protocol.js';
import {createGame, setInput, stepGame} from '../game/core.js';
import {heightAt} from '../game/map.js';

const liveOwner={id:'p7',team:1,hp:100,deaths:1,slot:'primary',weapon:'smg',connected:true};
const raw={matchId:'m',observerId:'p7',phase:'live',time:87.5,tick:5600};
test('a fresh physical tap carries only the original point across receipt→actual draw and can be consumed once',()=>{
  const pending=createOverheadPress();
  const point={x:.37,y:-.64};
  pending.press('Mouse0',point,raw,liveOwner,10);
  point.x=-.9;point.y=.6;
  const next={...raw,tick:5602};
  assert.equal(pending.validate(next,liveOwner,55),true);
  const resolved=pending.take(next,liveOwner,80);
  assert.deepEqual([resolved.code,resolved.x,resolved.y],['Mouse0',.37,-.64]);
  assert.equal(pending.take(next,liveOwner,80),null);
});
test('pending screen presses cannot survive correction, darkness, a new life/weapon/POV or expiry',()=>{
  const cases=[
    [{...raw},liveOwner,50],[{...raw,tick:5599},liveOwner,50],[{...raw,paused:true},liveOwner,50],
    [raw,{...liveOwner,deaths:2},50],[raw,{...liveOwner,hp:0},50],[raw,{...liveOwner,flashUntil:90},50],
    [raw,{...liveOwner,weapon:'pistol'},50],[{...raw,observerId:'p8'},liveOwner,50],
    [{...raw,matchId:'new'},liveOwner,50],[raw,liveOwner,130.1]
  ];
  for(const [s,p,now] of cases){
    const pending=createOverheadPress();
    pending.press('Mouse0',{x:.37,y:-.64},raw,liveOwner,10);
    assert.equal(pending.take(s,p,now),null);
    assert.equal(pending.pending,false);
  }
  const pending=createOverheadPress();
  pending.press('Mouse0',{x:0,y:.5},raw,liveOwner,10);pending.clear();
  assert.equal(pending.take(raw,liveOwner,11),null);
});

test('input requires a fresh picture of this exact receipt even before another frame',()=>{
  const state={tick:123},picture={arenaState:state,arenaSubmittedAt:40};
  assert.equal(currentOverheadFrame(picture,state,10,160),true);
  assert.equal(currentOverheadFrame(picture,state,10,160.01),false);
  assert.equal(currentOverheadFrame(picture,state,0,151),false);
  assert.equal(currentOverheadFrame(picture,{...state},10,80),false);
  assert.equal(currentOverheadFrame(picture,state,90,80),false);
});

test('an acknowledged shot keeps its original off-axis point after the cursor moves and releases',()=>{
  const points=createOverheadShotPoints(),pointer=createOverheadPointer();
  const before={matchId:'m',observerId:'p7',tick:64,time:1,ack:10};
  const owner={id:'p7',lastFired:1.03125},shot={actor:'p7',type:'shot',serial:7,t:owner.lastFired};
  const state={...before,tick:68,time:1.0625,ack:13,events:[shot]};
  points.sent(10,false,pointer.point);
  const rect={left:0,top:0,width:800,height:600};
  pointer.place(560,210,rect);points.sent(11,true,pointer.point);
  points.sent(12,false,pointer.point);
  pointer.place(260,330,rect);points.sent(13,false,pointer.point);
  points.receive(before,state,owner);
  assert.equal(points.impact.time,shot.t);close(points.impact.x,.4);close(points.impact.y,.3);
  points.sent(14,false,pointer.reset());
  points.receive(state,{...state,tick:69,ack:14,time:1.078125},owner);
  assert.equal(points.impact.time,shot.t);close(points.impact.x,.4);close(points.impact.y,.3);
});

test('ambiguous automatic fire, missing sequences, foreign shots and session cuts have no overhead anchor',()=>{
  const before={matchId:'m',observerId:'p7',tick:64,time:1,ack:1};
  const owner={id:'p7',lastFired:1.03125};
  const state={...before,ack:3,tick:68,time:1.0625,events:[{actor:'p7',type:'shot',t:owner.lastFired,serial:2}]};
  for(const condition of ['ambiguous','gap','foreign','match','baseline','neutral']){
    const points=createOverheadShotPoints();
    points.sent(1,condition==='ambiguous',{x:-.4,y:.6});
    if(condition!=='gap')points.sent(2,condition!=='neutral',{x:.6,y:.2});
    points.sent(3,false,{x:0,y:0});
    const received=condition==='foreign'?{...state,events:[{...state.events[0],actor:'p2'}]}:
      condition==='match'?{...state,matchId:'fresh'}:state;
    points.receive(condition==='baseline'?null:before,received,owner);
    assert.equal(points.impact,null,condition);
  }
});

const close = (actual, expected) => assert.ok(Math.abs(actual-expected) < 1e-9, `expected ${expected}, got ${actual}`);
const area = {left:35,top:40,width:720,height:450};

test('a menu return and the next order use absolute CSS pixels without accumulated motion',()=>{
  const mouse=createOverheadPointer();
  assert.equal(mouse.present,false);
  mouse.place(area.left+450,area.top+180,area);
  assert.equal(mouse.present,true);
  close(mouse.point.x,.25);close(mouse.point.y,.2);
  const field={left:0,top:0,width:1024,height:640};
  mouse.place(902,39,field);
  mouse.place(618,271,field);
  close(mouse.point.x,2*618/1024-1);close(mouse.point.y,1-2*271/640);
  mouse.place(618,271,field);
  close(mouse.point.x,2*618/1024-1);close(mouse.point.y,1-2*271/640);
});

test('resizing preserves the physical pixel until it falls outside the canvas',()=>{
  const mouse=createOverheadPointer();
  mouse.place(395,265,area);
  assert.deepEqual(mouse.point,{x:0,y:0});
  mouse.project({...area,width:1440,height:900});
  assert.deepEqual(mouse.point,{x:-.5,y:.5});
  mouse.project({...area,width:300});
  assert.equal(mouse.present,false);
  mouse.project(area);
  assert.equal(mouse.present,false);
});

test('the last visible pixel can pan but leaving any edge cannot issue a corner order',()=>{
  const mouse=createOverheadPointer();
  const {left,top,width,height}=area;
  for(const [x,y] of [[left,top],[left+width-.01,top+height-.01]]){
    mouse.place(x,y,area);
    assert.equal(mouse.present,true);
    assert(Math.abs(mouse.point.x)>.99&&Math.abs(mouse.point.y)>.99);
  }
  for(const [x,y] of [[left-.01,top],[left,top-.01],[left+width,top],[left,top+height]]){
    mouse.place(left,top,area);
    mouse.place(x,y,area);
    assert.equal(mouse.present,false);
    assert.deepEqual(mouse.point,{x:0,y:0});
  }
});

test('focus loss and malformed CSS coordinates clear stale menu positions',()=>{
  const mouse=createOverheadPointer();
  for(const [x,y,rect] of [[NaN,100,area],[100,Infinity,area],[100,100,{...area,width:0}],
    [100,100,{...area,height:-1}],[100,100,{...area,top:NaN}],[100,100,null]]){
    mouse.place(100,100,area);
    mouse.place(x,y,rect);
    assert.equal(mouse.present,false);
  }
  mouse.place(100,100,area);
  mouse.reset();mouse.project(area);
  assert.equal(mouse.present,false);
  assert.deepEqual(mouse.point,{x:0,y:0});
});

test('a malformed direction or yaw yields neutral movement', () => {
  for (const args of [[NaN,1,0],[0,Infinity,0],[1,1,NaN],[1,0,-Infinity]]) {
    assert.deepEqual(overheadAxes(...args),{mx:0,mz:0});
  }
});

test('rotated axes survive real input encoding and drive the same direction and speed for every view yaw', () => {
  const game = createGame({mode:'private',seed:4350});
  Object.assign(game,{phase:'live',time:60,tick:5440,nextWave:500});
  for (const player of game.players) player.bot = false;
  const p = game.players[0];
  for (const yaw of [0,Math.PI/2,-Math.PI/2,Math.PI/4,-.279,Math.PI*3]) {
    for (const [right,forward] of [[0,0],[0,1],[1,0],[-1,0],[0,-1],[1,1],[-1,1],[1,-1],[.3,.4]]) {
      const axes = overheadAxes(right,forward,yaw);
      for (const v of [axes.mx,axes.mz]) assert.ok(Number.isFinite(v) && Math.abs(v)<=1);
      const sent = JSON.parse(JSON.stringify({seq:p.input.seq+1,yaw,...axes}));
      const input = readInput(sent);
      assert.ok(input);
      assert.equal(input.mx,sent.mx);
      assert.equal(input.mz,sent.mz);
      Object.assign(p,{x:-17.75,y:heightAt(-17.75,14.75),z:14.75,lift:0,grounded:true,vx:0,vz:0});
      assert.ok(setInput(game,p.id,input));
      assert.equal(p.input.mx,sent.mx);
      assert.equal(p.input.mz,sent.mz);
      const x = p.x, z = p.z;
      for (let tick=0;tick<13;tick++) stepGame(game);
      const norm = Math.max(1,Math.hypot(right,forward));
      close(p.vx,4.8*right/norm);
      close(p.vz,-4.8*forward/norm);
      if (right) assert.ok((p.x-x)*right>0);
      if (forward) assert.ok((p.z-z)*forward<0);
    }
  }
});
