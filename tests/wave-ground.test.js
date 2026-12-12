import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,snapshotFrame} from '../game/core.js';
import {addLaneUnit} from '../game/lane-units.js';
import {heightAt} from '../game/map.js';
import {tickSiege} from '../game/siege.js';

// These two points lie on the Mid river slope. No later seek step can mask
// a bad separation while both units are committed to a cast.
function pair(secondX){
  const g=createGame({mode:'private',variant:'ancient-assault'});
  Object.assign(g,{phase:'live',time:10,nextWave:Infinity,nextTargetScan:0,creeps:[]});
  for(const team of [0,1]){
    const c=addLaneUnit(g,{x:team?secondX:-6.25,z:4.61},
      {team,lane:'mid',wave:1,index:0,type:'ranged',hp:55,progress:1,offset:0});
    c.windupEnd=g.time+.5;
  }
  return g;
}

test('both sides of a stationary wave on a slope follow the ground as they separate',()=>{
  const g=pair(-6.1),[a,b]=g.creeps;
  const start=[a.y,b.y];
  tickSiege(g,1/64);
  assert.ok(a.x < -6.25 && b.x > -6.1);
  assert.ok(a.y>start[0] && b.y<start[1]);
  for(const c of [a,b])assert.equal(c.y,heightAt(c.x,c.z));
});

test('a repeated separation reaches the next frame at the corrected height, in either iteration order',()=>{
  for(const reverse of [false,true]){
    const g=pair(-6.25);
    if(reverse)g.creeps.reverse();
    for(let i=0;i<3;i++){
      g.time+=.125;
      g.nextTargetScan=g.time;
      tickSiege(g,1/64);
      assert.equal(g.creeps.length,2);
      assert.ok(Math.abs(g.creeps[0].x-g.creeps[1].x)>.4);
      const frame=snapshotFrame(g);
      for(const c of g.creeps){
        const ground=heightAt(c.x,c.z);
        const pose=frame.creeps.find(row=>row.id===c.id);
        assert.equal(pose.y,Math.round(ground*100)/100);
        assert.equal(c.y,ground);
        assert.ok(pose.windupEnd>g.time);
      }
    }
  }
});
