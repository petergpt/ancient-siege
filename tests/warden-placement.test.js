import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,snapshot} from '../game/core.js';
import {tickCombat} from '../game/combat.js';
import {heightAt,OBSTACLES,overlapsSolidCover,rayCover} from '../game/map.js';
import {chimeEndpoints,clearChimePlacement} from '../game/chime.js';

const stations={
  both:[12.566916040736892,101.73721920149117,-1.768191886644777],
  oneA:[11.127962609507776,103.00166654850327,-1.118191886644777],
  oneB:[13.648283814209332,103.25984340317446,-1.118191886644777],
};
const clear=[[-66.27827735318208,-63.20946739534242,.62],[-.37655098355808203,-63.51527332784321,-.83]];
function press(g,p,[x,z,yaw]){
  Object.assign(p,{x,z,y:heightAt(x,z),grounded:true,vx:0,vy:0,vz:0,lift:0});
  p.input={seq:(p.input.seq??0)+1,yaw,pitch:0,tool:true};g.time+=1/64;g.tick++;tickCombat(g,1/64);
}
for(const team of [0,1])for(const [layout,station] of Object.entries(stations)){
  test('team '+team+' refuses '+layout+' embedded posts, then can deploy immediately',()=>{
    const g=createGame({seed:742}),p=g.players[team*5+1];g.time=64;g.phase='live';
    const before={ready:p.toolReadyAt,draw:p.lastWeaponDraw};
    press(g,p,station);
    assert.equal(g.effects.filter(e=>e.kind==='chime').length,0);assert.equal(p.toolReadyAt,before.ready);assert.equal(p.lastWeaponDraw,before.draw);
    const notice=g.events.find(e=>e.type==='notice'&&e.actor===p.id);assert.match(notice.message,/Trip chime blocked/);
    assert(snapshot(g,p.id).events.some(e=>e.id===notice.id));assert(!snapshot(g,g.players[(1-team)*5].id).events.some(e=>e.id===notice.id));
    assert(!g.events.some(e=>e.type==='tool'&&e.actor===p.id));
    press(g,p,clear[team]);const e=g.effects.find(e=>e.kind==='chime');assert(e);assert.equal(e.ends-e.starts,25);assert.equal(p.toolReadyAt-e.starts,50);
  });
}
test('3D placement checks cover height, size, corners and surviving structures',()=>{
  const g=createGame(),tree=OBSTACLES.find(o=>o.id==='tree-67'),planks=OBSTACLES.find(o=>o.id==='mid-planks');
  const at=tree.y+.3,x=tree.x+tree.r+.04;
  assert(overlapsSolidCover(x,tree.z,at,at+.46,.055,g.structures));
  assert(!overlapsSolidCover(x+.03,tree.z,at,at+.46,.055,g.structures));
  assert(!overlapsSolidCover(tree.x,tree.z,tree.y+tree.h+.04,tree.y+tree.h+.50,.055,g.structures));
  assert(overlapsSolidCover(tree.x,tree.z,tree.y+tree.h+.02,tree.y+tree.h+.02,.035,g.structures));
  assert(!overlapsSolidCover(planks.x+planks.halfX+.04,planks.z+planks.halfZ+.04,planks.y,planks.y+.46,.055,g.structures));
  const b=OBSTACLES.find(o=>o.buildingId),building=g.structures.find(s=>s.id===b.buildingId);
  assert(overlapsSolidCover(b.x,b.z,b.y+.3,b.y+.5,.055,g.structures));building.hp=0;
  assert(!overlapsSolidCover(b.x,b.z,b.y+.3,b.y+.5,.055,g.structures));
  // Two posts on opposite sides of obstruction cannot strand a wire through solid wood.
  assert(!clearChimePlacement(planks,chimeEndpoints(planks.x,planks.z,Math.PI/2),g.structures));
  for(const name of ['tree-67','tree-42']){const o=OBSTACLES.find(v=>v.id===name);assert.equal(rayCover({x:o.x-1,y:o.y+.5,z:o.z},{x:1,y:0,z:0},2,g.structures).id,name);}
});
