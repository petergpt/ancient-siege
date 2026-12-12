import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,snapshot,stepGame} from '../game/core.js';
import {canStand,heightAt,OBSTACLES} from '../game/map.js';

const dt=1/64;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function scenario(site){
  const game=createGame({mode:'private',seed:4345}),p=game.players[0];
  for(const other of game.players)other.bot=false;
  Object.assign(game,{phase:'live',time:60-dt,nextWave:Infinity});
  stepGame(game);
  const pack=game.field.find(e=>e.id===site)._pack;
  assert.equal(pack.length,2);
  function place(x,z,yaw){Object.assign(p,{x,y:heightAt(x,z),z,yaw,vx:0,vz:0,vy:0,lift:0,grounded:true});}
  function walk(yaw,command={}){
    assert(setInput(game,p.id,{seq:p.input.seq+1,mz:1,yaw,...command}));
    stepGame(game);assert(canStand(p.x,p.z,.34,game.structures,p.team));
  }
  return {game,p,pack,place,walk};
}

test('an actual standing jump clears the rounded frog under the feet; grounded approach stops at its body',()=>{
  const {game,p,pack,place,walk}=scenario('site-camp-small-top'),frog=pack[0];
  place(frog.x,frog.z+2.75,0);
  for(let i=0;i<75;i++)walk(0);
  assert(Math.abs(distance(p,frog)-.91)<1e-7);
  const ownerField=snapshot(game,p.id).field.find(e=>e.id===frog.id);
  assert.equal(ownerField.hp,frog.hp);
  place(frog.x,frog.z+2.75,0);
  let launched=false,above=0,nearCenter=false;
  for(let i=0;i<104;i++){
    const jump=!launched&&distance(p,frog)<1.5;
    if(jump)launched=true;
    walk(0,{jump});
    above=Math.max(above,p.y-frog.y);
    if(distance(p,frog)<.15){assert(p.y-frog.y>=.78);nearCenter=true;}
  }
  assert(nearCenter);assert(above>=.78);assert(p.z<frog.z-2);assert(p.grounded);
});

test('two real hard packmates leave an open corridor beside tree-1699; a flank glance preserves tree and body clearance',()=>{
  const {game,p,pack,place,walk}=scenario('site-camp-hard-2-top');
  const tree=OBSTACLES.find(o=>o.id==='tree-1699');
  const [a,b]=pack,d=distance(a,b),mid={x:(a.x+b.x)/2,z:(a.z+b.z)/2};
  assert(distance(mid,tree)<2.3);assert(d>2.3);
  const nx=(b.z-a.z)/d,nz=-(b.x-a.x)/d;
  // Follow the real gap, slightly biased towards the first packmate, as a player holding Forward would.
  const offset=.23,yaw=Math.atan2(-nx,nz);
  place(mid.x+nx*2.8+(a.x-mid.x)*offset/(d/2),mid.z+nz*2.8+(a.z-mid.z)*offset/(d/2),yaw);
  const minima=[Infinity,Infinity];let nearestTree=Infinity;
  for(let i=0;i<90;i++){
    walk(yaw);
    for(let j=0;j<2;j++){const separation=distance(p,pack[j]);minima[j]=Math.min(minima[j],separation);assert(separation>=1.15-1e-7);}
    nearestTree=Math.min(nearestTree,distance(p,tree));
    if((p.x-mid.x)*nx+(p.z-mid.z)*nz<-1.8)break;
  }
  assert(minima[0]<1.156);assert(minima[1]<1.40);assert(nearestTree<3);
  assert((p.x-mid.x)*nx+(p.z-mid.z)*nz<-1.8,'continued past the pair along its open side');
  assert(game.players[0].hp>0);
});

test('holding Forward against a living hard neutral produces no stationary operator steps; Back releases on the first tick',()=>{
  const {game,p,pack,place,walk}=scenario('site-camp-hard-2-top'),body=pack[0];
  let yaw,start;
  for(let i=0;i<64&&!start;i++){
    const angle=i*Math.PI/32;
    const at=d=>({x:body.x-Math.sin(angle)*d,z:body.z+Math.cos(angle)*d});
    if(Array.from({length:75},(_,k)=>at(k*.05)).every(v=>canStand(v.x,v.z,.34,game.structures,p.team)&&distance(v,pack[1])>1.25)){yaw=angle;start=at(2.85);}
  }
  assert(start);place(start.x,start.z,yaw);
  for(let i=0;i<60;i++)walk(yaw);
  const settledTick=game.tick,settled={x:p.x,z:p.z};assert(Math.abs(distance(p,body)-1.15)<1e-7);
  for(let i=0;i<70;i++)walk(yaw);
  assert(distance(p,settled)<1e-7);assert(Math.hypot(p.vx,p.vz)<1e-7);
  assert(!game.events.some(e=>e.type==='step'&&e.actor===p.id&&e.tick>settledTick));
  walk(yaw,{mz:-1});assert(distance(p,body)>1.15+.001);
  for(let i=0;i<24;i++)walk(yaw,{mz:-1});
  game.damage(body,body.hp,p,'controlled clear');
  for(let i=0;i<70;i++)walk(yaw);
  assert((p.x-body.x)*Math.sin(yaw)-(p.z-body.z)*Math.cos(yaw)>.3);
  assert(!snapshot(game,p.id).field.some(r=>r.id===body.id));
});
