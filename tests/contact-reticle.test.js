import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,snapshot} from '../game/core.js';
import {tickCombat,tickReinforcements} from '../game/combat.js';
import {heightAt,rayCover} from '../game/map.js';
import {smokeRayEntry} from '../game/smoke.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function position(p,x,z){
  Object.assign(p,{x,y:heightAt(x,z),z,vx:0,vz:0});
}
function fixture(team=0,range=20){
  const g=createGame({seed:9}),p=g.players[team*5],enemy=g.players[(1-team)*5],ally=g.players[team*5+1];
  g.phase='live';g.time=40;
  for(const seat of g.players)seat.bot=false;
  position(p,-46,-82);
  position(enemy,p.x+.8*range,p.z+.6*range);
  function markAt(point,viewTime=g.time){
    const origin={x:p.x,y:p.y+1.62,z:p.z},dx=point.x-p.x,dy=point.y-origin.y,dz=point.z-p.z;
    const len=Math.hypot(dx,dy,dz),dir={x:dx/len,y:dy/len,z:dz/len};
    const yaw=Math.atan2(dx,-dz),pitch=Math.atan2(dy,Math.hypot(dx,dz));
    const cover=rayCover(origin,dir,135,g.structures),smoke=smokeRayEntry(g,origin,dir,135);
    const seq=p.input.seq+1;
    assert.ok(setInput(g,p.id,{seq,yaw,pitch,viewTime,ping:true}));
    tickCombat(g,0);
    const mark=g.events.findLast(e=>e.type==='ping'&&e.actor===p.id&&e.inputSeq===seq);
    assert.ok(mark);
    return {mark,cover,smoke,at:d=>({x:origin.x+dir.x*d,z:origin.z+dir.z*d})};
  }
  return {g,p,enemy,ally,markAt,torso:()=>({...enemy,y:enemy.y+1.14})};
}
const readPing=(g,p,id)=>snapshot(g,p.id).events.find(e=>e.type==='ping'&&e.id===id);

test('the reticle marks the same first visible body on either faction, with a fixed team-only world point',()=>{
  for(const team of [0,1])for(const range of [8,20]){
    const {g,p,enemy,ally,markAt,torso}=fixture(team,range);
    assert.ok(Number.isFinite(snapshot(g,p.id).players.find(e=>e.id===enemy.id).x));
    const {mark,cover}=markAt(torso());
    assert.ok(cover.distance>range+5);
    assert.ok(Math.abs(distance(mark,enemy)-.275)<1e-5,'marker is on the torso surface');
    assert.ok(distance(p,mark)<range);
    assert.deepEqual(Object.keys(mark).sort(),['actor','team','inputSeq','x','z','label','type','id','t','tick'].sort());
    assert.deepEqual(readPing(g,ally,mark.id),mark);
    assert.equal(readPing(g,enemy,mark.id),undefined);
    const saved={...mark};position(enemy,enemy.x+4,enemy.z+2);
    assert.deepEqual(readPing(g,ally,mark.id),saved);
  }
});

test('a closer friendly operator or wave unit stops the reticle before the distant enemy',()=>{
  for(const kind of ['operator','wave']){
    const {g,p,enemy,ally,markAt,torso}=fixture();
    const near=kind==='operator'?ally:{id:'foreground-creep',kind:'creep',type:'melee',team:enemy.team,hp:80};
    position(near,p.x+.8*5,p.z+.6*5);
    // The ray to the enemy's torso falls from eye height. A siege creep is tall enough to intercept it.
    if(kind==='wave'){near.type='siege';g.creeps.push(near);}
    const {mark}=markAt(torso());
    assert.ok(distance(near,mark)<.65&&distance(mark,p)<6);
  }
});

test('ground and penetrable cover remain opaque to Contact and independent of a hidden actor',()=>{
  for(const panel of [false,true]){
    const markers=[];
    for(const present of [false,true]){
      const {g,p,enemy,markAt}=fixture();
      let point={x:p.x+3.2,z:p.z+2.4};
      point.y=heightAt(point.x,point.z);
      if(panel){
        position(p,-12.9,6.1);position(enemy,-12.9,3.05);
        point={...enemy,y:enemy.y+1.18};
        assert.equal(snapshot(g,p.id).players.find(e=>e.id===enemy.id).x,undefined);
      }
      if(!present)position(enemy,-30,-90);
      const {mark,cover,at}=markAt(point);
      assert.equal(cover.material,panel?'wood':'ground');
      assert.ok(distance(mark,at(cover.distance))<1e-6);
      markers.push(mark);
    }
    assert.deepEqual(markers[0],markers[1]);
  }
});

test('opaque smoke always marks its first surface, including when a concealed operator moves',()=>{
  const points=[];
  for(const present of [true,false]){
    const {g,p,enemy,markAt,torso}=fixture();
    const point=torso();
    g.effects.push({id:'mid-cloud',kind:'smoke',burst:true,ends:100,radius:3,
      x:(enemy.x+p.x)/2,y:(point.y+p.y+1.62)/2,z:(enemy.z+p.z)/2});
    if(!present)position(enemy,-30,-90);
    const {mark,smoke,at}=markAt(point);
    assert.ok(smoke>6&&smoke<8);
    assert.ok(distance(mark,at(smoke))<1e-6);
    points.push(mark);
  }
  assert.deepEqual(points[0],points[1]);
});

test('an unoccluded body-hit ray still cannot select an enemy pose withheld from its shooter',()=>{
  const f=fixture(),{g,p,enemy,markAt}=f;
  // Narrow smoke covers the participant visibility sample, above the separate ray into the legs.
  g.effects.push({id:'small-cloud',kind:'smoke',burst:true,ends:100,radius:.08,
    x:(enemy.x+p.x)/2,y:(enemy.y+1.35+p.y+1.62)/2,z:(enemy.z+p.z)/2});
  assert.equal(snapshot(g,p.id).players.find(v=>v.id===enemy.id).x,undefined);
  const {mark,smoke,cover,at}=markAt({...enemy,y:enemy.y+.42});
  assert.equal(smoke,Infinity);assert.ok(cover.distance>20);
  assert.ok(distance(mark,at(cover.distance))<1e-6);
});

test('a fully flashed operator cannot probe a body under the reticle',()=>{
  const {g,p,markAt,torso}=fixture();
  p.flashUntil=g.time+1;
  const {mark,cover,at}=markAt(torso());
  assert.ok(distance(mark,at(cover.distance))<1e-6);
});

test('a crossing operator is marked at bounded press time, not its later position',()=>{
  for(const age of [.10,1]){
    const {g,p,enemy,markAt}=fixture();
    const base={...enemy},cross={x:-.6,z:.8};
    for(let i=0;i<=16;i++){
      const shift=i/32*4.8-.48;
      g.time=40+i/32;g.tick=i*2;
      position(enemy,base.x+cross.x*shift,base.z+cross.z*shift);
      tickReinforcements(g,1/32);
    }
    // The second requested timestamp predates the 150 ms cap. Its ray targets
    // where the operator was 300 ms ago, well outside the valid marker body.
    const moved=age===.10?.48:1.44;
    const historical={x:enemy.x-moved*cross.x,z:enemy.z-moved*cross.z,y:enemy.y+1.14};
    const {mark,cover,at}=markAt(historical,g.time-age);
    if(age===.10){
      assert.ok(Math.abs(distance(mark,historical)-.275)<.004);
      assert.ok(distance(mark,enemy)>.5);
    }else{
      assert.ok(distance(mark,at(cover.distance))<1e-6);
      assert.ok(p.input.viewTime>=g.time-.150001);
    }
  }
});

test('rewind cannot recover an operator that was hidden by smoke before the present clear frame',()=>{
  const {g,p,enemy,markAt,torso}=fixture();
  const target=torso();
  g.effects.push({id:'spent-cloud',kind:'smoke',burst:true,ends:41,radius:2,
    x:(enemy.x+p.x)/2,y:(target.y+p.y+1.62)/2,z:(enemy.z+p.z)/2});
  g.tick=2;tickReinforcements(g,0);
  g.effects.length=0;g.time+=.05;g.tick+=2;tickReinforcements(g,0);
  assert.ok(Number.isFinite(snapshot(g,p.id).players.find(v=>v.id===enemy.id).x));
  const {mark,cover,at}=markAt(target,g.time-.05);
  assert.ok(distance(mark,at(cover.distance))<1e-6);
});
