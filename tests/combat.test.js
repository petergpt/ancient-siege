import test from 'node:test';
import assert from 'node:assert/strict';
import {WEAPONS,ROLES,initCombat,tickCombat,damagePlayer,shotDamage,respawnDelay,shareCredits,sightClear} from '../game/combat.js';
import {FOUNTAINS,OBSTACLES,heightAt} from '../game/map.js';

function fixture() {
  const s={time:0,tick:0,phase:'live',players:[0,1,0].map((team,i)=>({id:'p'+i,kind:'player',team,...FOUNTAINS[team],yaw:0,pitch:0,connected:true,input:{seq:0}})),
    structures:[],effects:[],creeps:[],field:[],events:[],sightings:[{},{}],rng:()=>.01,
    emit(type,data){this.events.push({type,...data,t:this.time});},
    damage(t,n,a){const hp=t.hp;if(t.kind==='player')damagePlayer(this,t,n,a);else t.hp=Math.max(0,t.hp-n);return hp-t.hp;}
  };
  initCombat(s);
  const step=(n=1)=>{for(let j=0;j<n;j++){s.tick++;s.time+=1/64;tickCombat(s,1/64);}};
  const input=(p,action)=>{p.input={seq:p.input.seq+1,yaw:p.yaw,pitch:p.pitch,...action};step();};
  function place(p,x,z){Object.assign(p,{x,z,y:heightAt(x,z),lift:0,vx:0,vz:0,protectionUntil:-1});}
  return {s,step,input,place,[Symbol.iterator]:function*(){yield* s.players;}};
}
test('eight shared chassis, TTK bands and reinforcement boundaries',()=>{
  assert.equal(Object.keys(WEAPONS).length,8);assert.equal(ROLES.length,5);
  assert.equal(shotDamage('rifle',26)*3,102);assert.equal(shotDamage('rifle',26,'head'),100);
  assert.equal(shotDamage('rifle',26,'limb'),25);assert.equal(shotDamage('smg',28),14);
  assert.equal(shotDamage('scatter',15),4);assert.equal(shotDamage('marksman',1000,'head'),105);
  assert.deepEqual([479.99,480,1080,1680].map(respawnDelay),[9,14,19,24]);
});
test('whole basket commits, refund, empty-slot loan and timed drops',()=>{
  const f=fixture(),[p,q]=f;
  f.input(p,{buy:['rifle','smoke','flare']});assert.equal(p.credits,100);
  f.input(p,{refund:true});assert.equal(p.primary,null);assert.equal(p.credits,3000);
  f.input(p,{buy:['rifle','smoke','orb']});assert.equal(p.credits,3000);
  f.input(p,{buy:'rifle'});p.primary.mag=11;
  f.place(p,0,0);f.place(q,1,0);f.step();f.input(p,{refund:true});assert.equal(p.credits,600);
  f.s.damage(p,100,q);assert.equal(p.deaths,1);assert.equal(q.kills,1);assert.equal(q.credits,3120);
  const dropped=f.s.effects.find(x=>x.kind==='drop');assert.equal(dropped.gun.mag,11);
  f.input(q,{interact:true});assert.equal(q.primary.mag,11);
  f.step(120);f.input(q,{drop:true});const droppedAgain=f.s.effects.find(x=>x.kind==='drop');
  assert.ok(droppedAgain.ends-f.s.time<20);assert.ok(droppedAgain.ends>f.s.time+19);
  f.input(p,{buy:['smoke','marksman']});f.step(580);
  assert.equal(p.hp,100);assert.equal(p.credits,600);assert.deepEqual(p.utility,[]);assert.ok(p.loanEligible);
  f.input(p,{loan:true});assert.equal(p.primary.id,'smg');assert.equal(p.primary.reserve,28);
  const count=f.s.effects.length;f.input(p,{drop:true});assert.equal(f.s.effects.length,count);
});
test('reloading commits on completion; drawing sidearm cancels it',()=>{
  const f=fixture(),[p]=f;f.input(p,{buy:'rifle'});f.step(40);
  f.input(p,{fire:true});assert.equal(p.primary.mag,23);f.input(p,{reload:true});
  assert.equal(p.primary.reserve,96);f.step(65);f.input(p,{slot:2});
  assert.equal(p.reloadUntil,0);assert.equal(p.primary.mag,23);
  f.input(p,{slot:1});f.step(40);f.input(p,{reload:true});f.step(155);
  assert.equal(p.primary.mag,24);
});
test('one legal ray hits head, friendly body passes; refund closes on firing',()=>{
  const f=fixture(),[p,q,ally]=f;f.input(p,{buy:'rifle'});f.step(40);
  f.place(p,0,0);f.place(q,0,-6);f.place(ally,0,-3);
  const pitch=Math.atan2(q.y-p.y+.03,6);
  f.input(p,{fire:true,pitch});assert.equal(q.hp,0);assert.equal(ally.hp,100);
  assert.equal(f.s.events.filter(e=>e.type==='elimination').length,1);
});
test('capped team income, deterministic shared bounty and operator assist attribution',()=>{
  const f=fixture(),[p,q,ally]=f;
  p.credits=5950;ally.credits=2200;shareCredits(f.s,[p,ally],31,'creep');
  assert.equal(p.credits,5965);assert.equal(ally.credits,2216);
  f.s.damage(q,20,ally);f.s.damage(q,70,p);
  f.s.damage(q,10,{kind:'tower',id:'tower-0',team:0});
  assert.equal(p.kills,1);assert.equal(ally.assists,1);assert.equal(p.credits,6000);assert.equal(ally.credits,2276);
  f.s.time=29.99;f.step();assert.equal(ally.credits,2476);
});
test('smoke blocks sight as it expands, expires on time; no friendly concussion damage',()=>{
  const f=fixture(),[p,q,ally]=f;
  f.input(p,{buy:['smoke','orb']});f.place(p,0,0);f.place(q,.2,-8);f.place(ally,0,-3);
  f.input(p,{throw:'smoke',pitch:-.65});f.step(110);
  const smoke=f.s.effects.find(e=>e.kind==='smoke');assert.ok(smoke.burst);
  const a={x:smoke.x,y:smoke.y,z:smoke.z+2.5},b={...a,z:smoke.z-2.5};
  assert.equal(sightClear(f.s,a,b),false);f.input(p,{throw:'orb',pitch:-1.45});f.step(85);
  assert.equal(ally.hp,100);f.step(780);assert.ok(!f.s.effects.includes(smoke));
});
test('rifle passes one enemy creep at 60%; second creep stops the shot',()=>{
  for(const count of [1,2]) {
    const f=fixture(),[p,q]=f;f.input(p,{buy:'rifle'});f.step(40);
    // Along the river contour the lane stays level between the barrel and the target.
    f.place(p,-3,-3);f.place(q,3,3);
    p.yaw=3*Math.PI/4;
    for(let i=0;i<count;i++){
      const x=-1+i*1.5;
      f.s.creeps.push({id:'c'+i,kind:'creep',type:'melee',team:1,x,y:heightAt(x,x),z:x,hp:80});
    }
    f.input(p,{fire:true,crouch:true,pitch:Math.atan2(q.y+1.1-p.y-1.06,Math.hypot(6,6))});
    assert.equal(f.s.creeps[0].hp,46);
    assert.equal(q.hp,count===1?80:100);
  }
});
test('thin mid panel retains half damage; opaque stone blocks the same ray',()=>{
  const f=fixture(),[p,q]=f;f.input(p,{buy:'rifle'});f.step(40);
  f.place(p,-12.1,6.1);f.place(q,-12.1,2.1);
  f.input(p,{fire:true,pitch:Math.atan2(q.y+1.19-p.y-1.62,4)});
  assert.equal(q.hp,83);assert.ok(f.s.events.some(e=>e.type==='impact'&&e.material==='wood'));
  const core=OBSTACLES.find(o=>o.type==='core' && o.team===0);
  f.place(p,core.x,core.z+3.5);f.place(q,core.x,core.z-3.5);
  f.input(p,{fire:false});f.step(30);const hp=q.hp;
  f.input(p,{fire:true,pitch:Math.atan2(q.y+1.2-p.y-1.62,7)});
  assert.equal(q.hp,hp);assert.ok(f.s.events.some(e=>e.type==='impact'&&e.material==='stone'));
});
test('stop recovers aim and sprint, walk, crouch and jump use separate speeds',()=>{
  const f=fixture(),[p]=f;f.place(p,-3,-3);
  f.input(p,{mz:1,yaw:3*Math.PI/4});f.step(11);
  assert.equal(p.speed,4.8);f.input(p,{});f.step(7);assert.equal(p.speed,0);
  f.input(p,{mx:1,walk:true});f.step(11);assert.equal(p.speed,2.2);
  f.input(p,{mx:1,crouch:true});f.step(11);assert.equal(p.speed,1.5);
  f.input(p,{jump:true});assert.ok(p.lift>0&&!p.grounded);f.step(65);assert.equal(p.lift,0);
});
test('deployed tools obey mirrored cooldowns; dressing interrupts on hostile damage',()=>{
  for(const team of [0,1])for(const role of ROLES){
    const f=fixture(),[p,q]=f;p.role=role;p.team=team;q.team=1-team;
    f.place(p,-54,-60);f.place(q,1,1);p.hp=60;
    f.input(p,{tool:true,pitch:0,yaw:0});
    const ready=p.toolReadyAt;
    assert.ok(ready>=40);
    if(role==='medic') {
      assert.equal(p.toolChannel.kind,'medic');
      f.s.damage(p,1,q);f.step(130);assert.equal(p.hp,59);
      assert.equal(p.toolChannel,null);
    } else {
      assert.equal(f.s.effects.filter(e=>e.role===role).length,1);
      f.input(p,{tool:true});assert.equal(f.s.effects.filter(e=>e.role===role).length,1);
    }
    f.s.damage(p,100,q);f.step(580);assert.equal(p.toolReadyAt,ready);
  }
});
test('bounded rewind reads historical operator pose then expires',()=>{
  const f=fixture(),[p,q]=f;f.input(p,{buy:'rifle'});f.step(40);
  f.place(p,-4,-4);f.place(q,3,3);p.yaw=3*Math.PI/4;
  f.input(p,{yaw:3*Math.PI/4});f.step(12);const viewTime=f.s.time;
  const pitch=Math.atan2(q.y+1.2-p.y-1.62,Math.hypot(7,7));
  f.place(q,3,5);f.step(5);
  f.input(p,{fire:true,pitch,viewTime});assert.equal(q.hp,66);
  f.input(p,{fire:false});f.step(20);f.input(p,{fire:true,pitch,viewTime});assert.equal(q.hp,66);
});

test('a physical semi-auto trigger press fires once across a server input lease release',async()=>{
  const {readInput,seatPlayer}=await import('../server/protocol.js');
  const {setInput}=await import('../game/core.js');
  const f=fixture(),[p]=f;f.s.inputs={};f.s.sockets=[];
  function receive(seq,input){
    const accepted=readInput({seq,...input});
    assert.ok(accepted);assert.ok(setInput(f.s,p.id,accepted));
    f.step();
  }
  receive(2,{fire:true,firePress:2});assert.equal(p.sidearm.mag,14);
  f.step(24);
  seatPlayer(f.s,{playerId:p.id,ack:2},true);f.step(); // The input lease neutralizes the seat.
  receive(3,{fire:true,firePress:2});assert.equal(p.sidearm.mag,14);
  receive(4,{fire:false,firePress:2});
  receive(5,{fire:true,firePress:5});assert.equal(p.sidearm.mag,13);
  f.step(16);receive(6,{fire:true,firePress:6});assert.equal(p.sidearm.mag,12);
  assert.equal(readInput({seq:7,firePress:8}),null);
  assert.equal(readInput({seq:7,firePress:-1}),null);
  assert.equal(readInput({seq:7,firePress:1.5}),null);
  // Automatic weapons retain their normal rate for the same held physical press.
  receive(8,{buy:'rifle'});f.step(37);receive(9,{fire:true,firePress:9});f.step(24);assert.ok(p.primary.mag<23);
});

test('the same raised shot clears flooded camp creatures and strikes the ancient profile',()=>{
  for(const type of ['small','ancient']){
    const f=fixture(),[p]=f;f.input(p,{buy:'rifle'});f.step(40);f.place(p,-3,-3);
    const mob={id:'n1',kind:'neutral',type,team:-1,x:3,y:heightAt(3,3),z:3,hp:340};
    f.s.field.push(mob);
    f.input(p,{fire:true,yaw:3*Math.PI/4,pitch:Math.atan2(mob.y+1.5-p.y-1.62,Math.hypot(6,6))});
    assert.equal(mob.hp,type==='small'?340:306);
  }
});

test('refund records the restored basket, actual wallet delta and separate refusal reasons',()=>{
  const f=fixture(),[p]=f;
  const buy=()=>f.input(p,{buy:['smoke','flare']});
  const refund=()=>f.input(p,{refund:true});
  refund();assert.match(p.armoryReceipt.message,/No recent purchase/);
  buy();assert.equal(p.credits,2500);assert.deepEqual(p.utility,['smoke','flare']);
  refund();assert.equal(p.credits,3000);assert.deepEqual(p.utility,[]);
  assert.deepEqual(p.armoryReceipt,{revision:3,type:'refund',items:['smoke','flare'],cost:500,delta:500,balance:3000});
  refund();assert.match(p.armoryReceipt.message,/already refunded/);assert.equal(p.credits,3000);
  assert.equal(f.s.events.filter(e=>e.type==='credits'&&e.reason==='refund').length,1);
  buy();f.step(640);refund();assert.match(p.armoryReceipt.message,/10-second window/);
  assert.equal(p.credits,2500);assert.deepEqual(p.utility,['smoke','flare']);
  f.input(p,{throw:'smoke'});f.input(p,{buy:['smoke']});f.input(p,{throw:'smoke'});
  refund();assert.match(p.armoryReceipt.message,/after using Veil smoke/);
  assert.deepEqual(p.utility,['flare']);assert.equal(p.credits,2200);
  f.input(p,{buy:['smoke']});p.credits=5950;refund();
  assert.equal(p.armoryReceipt.delta,50);assert.equal(p.armoryReceipt.cost,300);assert.equal(p.credits,6000);
  assert.deepEqual(p.utility,['flare']);
});

test('refund is eligible at precisely ten seconds and free range refunds have a receipt',()=>{
  const f=fixture(),[p]=f;
  f.input(p,{buy:'smoke'});f.step(639);f.input(p,{refund:true});
  assert.equal(p.armoryReceipt.type,'refund');assert.equal(p.credits,3000);
  f.s.options={mode:'range'};f.input(p,{buy:'rifle'});f.input(p,{refund:true});
  assert.equal(p.armoryReceipt.delta,0);assert.equal(p.armoryReceipt.cost,0);assert.equal(p.primary,null);
});
