import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,snapshot,stepGame} from '../game/core.js';
import {createOwnerWalk} from '../client/owner-walk.js';
import {onFieldDeath,tickField} from '../game/field.js';
import {FOUNTAINS,ENEMY_FOUNTAIN_RADIUS,LANDMARKS,OBSTACLES,canStand,heightAt} from '../game/map.js';
import {moveOperator,operatorRadius} from '../game/neutrals.js';

const dt=1/64,step=4.8*dt;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const walk=(p,dx,dz,team=0)=>moveOperator(p.x,p.z,dx,dz,0,false,[],team,[]);

for(const site of LANDMARKS.filter(s=>s.kind==='lotus')){
  test(site.id+' has a continuous, two-way apron on all 64 approach bearings',()=>{
    for(let i=0;i<64;i++){
      const dx=Math.cos(i*Math.PI/32),dz=Math.sin(i*Math.PI/32);
      const start={x:site.x+dx*5,z:site.z+dz*5};
      let p=start;
      for(const sign of [-1,1]){
        for(let tick=0;tick<50;tick++){
          p=walk(p,dx*step*sign,dz*step*sign,i%2);
          assert(canStand(p.x,p.z,operatorRadius),site.id+' bearing '+i);
        }
        if(sign===-1)assert(distance(p,site)<1.3,'can reach the pool from bearing '+i);
      }
      assert(distance(p,start)<1e-7,'can leave the pool at bearing '+i);
    }
  });
}

test('both mid descents and both fountain ramps permit uninterrupted travel in either direction',()=>{
  for(const [x,z,dx,dz] of [[-54.34,43.13,0,-1],[44.32,-45.63,0,1],[-78,76,1,0],[77.5,-67.5,0,1]]){
    const start={x,z};
    let p=start;
    for(const sign of [1,-1]){
      for(let tick=0;tick<48;tick++){
        const end=walk(p,dx*sign*step,dz*sign*step);
        assert(Math.abs(distance(p,end)-step)<1e-8,'blocked near '+JSON.stringify(p));
        p=end;
      }
      if(sign===1)assert(heightAt(x,z)-heightAt(p.x,p.z)>1);
    }
    assert(distance(start,p)<1e-7);
  }
});

test('a glancing approach slides along tree, tower and Ancient edges without accelerating or cutting through',()=>{
  for(const id of ['tree-1114','tower-1-mid-1','core-1']){
    const body=OBSTACLES.find(o=>o.id===id),r=body.r+operatorRadius;
    let p={x:body.x-r*.72,z:body.z-r-.5};
    assert(canStand(p.x,p.z,operatorRadius));
    let closest=Infinity;
    for(let i=0;i<Math.ceil((r+1.6)*2/step);i++){
      const end=walk(p,0,step);
      assert(canStand(end.x,end.z,operatorRadius),id);
      assert(distance(p,end)<=step+1e-8);
      closest=Math.min(closest,distance(end,body)-r);
      p=end;
    }
    assert(closest>=-1e-8&&closest<.01,id+' glances the actual surface');
    assert(p.z>body.z+r,id+' clears the far side without a sideways input');
  }
});

function fixture(team=0){
  const g=createGame({mode:'private'});
  for(const p of g.players)p.bot=false;
  Object.assign(g,{phase:'live',time:4,tick:256,nextWave:Infinity});
  return {g,p:g.players[team*5]};
}

test('predicted camera positions follow the same glancing arc between network updates',()=>{
  const {g,p}=fixture(),tree=OBSTACLES.find(o=>o.id==='tree-1114');
  const x=tree.x-(tree.r+operatorRadius)*.72,z=tree.z-.47;
  Object.assign(p,{x,z,y:heightAt(x,z),yaw:Math.PI,vz:4.8});
  const state=snapshot(g,p.id),owner=state.players.find(o=>o.id===p.id);
  const predictor=createOwnerWalk(),axes={mx:0,mz:1,yaw:p.yaw,walk:false,crouch:false};
  const pending=[{seq:1,sent:0,axes}];
  predictor.receive(state,owner,0);
  assert(setInput(g,p.id,{seq:1,...axes}));
  let previous=owner;
  for(let tick=1;tick<=12;tick++){
    const halfway=predictor.sample(state,owner,(tick-.5)*1000*dt,pending,axes);
    stepGame(g,dt);
    const end=predictor.sample(state,owner,tick*1000*dt,pending,axes);
    assert(distance(end,p)<1e-7,'prediction at tick '+tick);
    assert(distance(halfway,previous)<=step/2+1e-8);
    assert(distance(halfway,end)<=step/2+1e-8);
    assert(canStand(halfway.x,halfway.z,operatorRadius));
    previous=end;
  }
  assert(p.x<x-.1&&p.z>tree.z,'the arc clears the near face');
});

test('landing beside the river tree keeps movement live up to the steep riverbank',()=>{
  const {g,p}=fixture(),body=OBSTACLES.find(o=>o.id==='tree-1114');
  const x=body.x-(body.r+operatorRadius)*.72,z=body.z-3.6;
  Object.assign(p,{x,z,y:heightAt(x,z),yaw:Math.PI});
  assert(setInput(g,p.id,{seq:1,mz:1,yaw:Math.PI,jump:true}));
  let landed=false;
  for(let i=0;i<76;i++){
    const oldZ=p.z;
    stepGame(g,dt);
    if(i>0&&p.grounded)landed=true;
    if(landed&&oldZ<body.z+body.r+operatorRadius)assert(p.z>oldZ,'travel continues at tick '+i);
    assert(canStand(p.x,p.z,operatorRadius,g.structures,p.team));
  }
  assert(landed&&p.z>body.z+.65);
  assert(p.z<3.9,'the 1.5 metre cliff beyond the trunk remains solid');
  assert(heightAt(p.x,p.z)-heightAt(p.x,p.z+1.5)>1.4);
});

test('Aegis revival uses the same opposing fountain exclusion as live movement and permits an immediate exit',()=>{
  for(const team of [0,1]){
    const {g,p}=fixture(team),f=FOUNTAINS[1-team];
    // A correction inside the old 6–7 m annulus used to produce an immobile revival.
    Object.assign(p,{hp:0,x:f.x,z:f.z+6.5,aegisUntil:60});
    onFieldDeath(g,p);
    g.time=p.reviveAt;tickField(g,dt);
    assert.equal(p.hp,50);
    const before=distance(p,f);
    assert(before>=ENEMY_FOUNTAIN_RADIUS);
    assert(setInput(g,p.id,{seq:1,mz:1,yaw:Math.PI}));
    stepGame(g,dt);
    assert(distance(p,f)>before,'first movement step after revival');
  }
});
