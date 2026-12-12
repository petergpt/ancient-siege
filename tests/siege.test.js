import test from 'node:test';
import assert from 'node:assert/strict';
import {initSiege,tickSiege,damageSiege,SIEGE_RULES} from '../game/siege.js';

function arena(){
  const s={time:0,tick:0,phase:'live',players:[],field:[],effects:[],events:[],rng:()=>.5,
    emit(type,data){this.events.push({type,...data});},
    damage(target,amount,src){if(target.kind==='player') target.hp=Math.max(0,target.hp-amount); else damageSiege(this,target,amount,src);},
    end(result){this.result=result;this.phase='ended';}};
  initSiege(s);
  return s;
}
function at(s,time){
  s.time=time;s.tick++;tickSiege(s,1/64);
}
function noWaves(s){s.nextWave=Infinity;}
function setupBreach(s,team=1){
  noWaves(s);
  const b=s.sockets[team];
  for(const x of s.structures) if(x.team===team && (x.lane==='mid' || x.tier===4)) x.hp=0;
  const creep={id:'escort'+team,kind:'creep',type:'melee',team:1-team,lane:'mid',x:b.x+2,y:b.y,z:b.z,
    hp:80,progress:0,offset:0,nextShot:1e5,watchTime:s.time};
  s.creeps.push(creep);
  const p={id:'opp'+team,team:1-team,x:b.x,y:b.y,z:b.z,hp:100,kind:'player',credits:500,input:{interact:true}};
  s.players.push(p);
  return {p,b,creep};
}

test('opening composition, fourth-wave siege priority, Horn bonus, saturation and stable serials',()=>{
  const s=arena();
  at(s,0);
  assert.equal(s.creeps.length,24);
  assert.equal(s.creeps.filter(c=>c.type==='ranged').length,6);
  at(s,30);at(s,60);
  const mid=s.creeps.filter(c=>c.team===0&&c.lane==='mid');
  for(let i=0;i<11;i++) s.creeps.push({...mid[0],id:'held'+i});
  s.hornWaves=[{top:true,mid:true,bottom:true},{}];
  at(s,90);
  assert.equal(s.creeps.filter(c=>c.team===0&&c.lane==='mid').length,24);
  assert.equal(s.creeps.filter(c=>c.team===0&&c.lane==='mid'&&c.wave===4)[0].type,'siege');
  assert.equal(s.creeps.find(c=>c.team===0&&c.lane==='top'&&c.wave===4&&c.type==='melee').maxHp,100);
  assert.equal(new Set(s.creeps.map(c=>c.id)).size,s.creeps.length);
});
test('ladder, correct-lane escort, closure timestamp, gun range, damage conversion and permanent grants',()=>{
  const s=arena();noWaves(s);
  const [one,two]=s.siegeLanes[1].mid.towers;
  const p={id:'one',kind:'player',team:0,x:one.x,z:one.z,credits:0,hp:100};
  s.players.push(p);
  const c={id:'c',kind:'creep',type:'ranged',team:0,lane:'top',x:one.x,z:one.z,hp:55};
  s.creeps=[c];
  assert.equal(damageSiege(s,one,34,p),false);
  c.lane='mid';
  assert.equal(damageSiege(s,one,34,p),true);
  assert.equal(one.hp,1189);
  c.x=two.x;c.z=two.z;
  assert.equal(damageSiege(s,two,34,p),false);
  c.hp=0;s.time=3.99;
  assert.equal(damageSiege(s,one,34,p),true);
  s.time=4;
  assert.equal(damageSiege(s,one,34,p),false);
  c.hp=55;c.x=one.x;c.z=one.z;
  p.x=one.x+25;
  assert.equal(damageSiege(s,one,34,p),false);
  p.x=one.x;
  damageSiege(s,one,5000,p);
  assert.equal(one.hp,0);assert.equal(p.credits,100);
  damageSiege(s,one,5000,p);
  assert.equal(p.credits,100);
  c.x=two.x;c.z=two.z;
  assert.equal(damageSiege(s,two,60,c),true);
});
test('plant survives loss of escort, attacker death or disconnect after arming; exact defuse beats fuse',()=>{
  const s=arena(),{b,p,creep}=setupBreach(s);
  at(s,10);assert.equal(b.channel.type,'plant');
  creep.hp=0;
  at(s,14);assert.equal(b.fuseEnd,49);
  p.hp=0;p.connected=false;
  const defender={...p,id:'def',team:b.team,hp:100,connected:true,input:{interact:true}};
  s.players.push(defender);
  at(s,44);assert.equal(b.channel.type,'defuse');
  at(s,49);assert.equal(b.fuseEnd,null);assert.equal(s.result,undefined);
  assert.equal(b.exposed,true);
});
test('positive operator damage, disconnect, death, drawing and releasing clear progress, AI damage alone permits completion',()=>{
  for(const interrupt of [{lastOperatorDamage:4},{connected:false},{hp:0},{lastWeaponDraw:4},{input:{interact:false}}]){
    const s=arena(),{b,p}=setupBreach(s);
    at(s,0);
    Object.assign(p,interrupt);
    at(s,4);
    assert.equal(b.armedAt,null);assert.equal(b.channel,null);
  }
  const s=arena(),{b,p}=setupBreach(s);
  at(s,0);p.hp=1;at(s,4);assert.equal(b.fuseEnd,39);
});
test('last legal start and double detonation resolve before time cap',()=>{
  const s=arena(),a=setupBreach(s,0),b=setupBreach(s,1);
  at(s,2361);at(s,2365);
  assert.equal(a.b.fuseEnd,2400);assert.equal(b.b.fuseEnd,2400);
  at(s,2400);
  assert.deepEqual(s.result,{winner:null,reason:'double detonation'});
  const late=arena(),{b:socket}=setupBreach(late);
  at(late,2361+1/64);assert.equal(socket.channel,null);assert.equal(socket.reason,'clock expired');
  at(late,SIEGE_RULES.timeLimit);
  assert.deepEqual(late.result,{winner:null,reason:'time limit'});
});

test('public escalation warnings fire at the three horns and a last-tick plant wins at the cap',()=>{
  const s=arena(),{b}=setupBreach(s,1);
  for(const time of [1920,2280,2340]){
    s.nextWave=time;
    for(const p of s.players)p.input.interact=false;
    at(s,time-1/64);
    assert.equal(s.events.filter(e=>e.type==='clock_warning'&&e.seconds===time).length,0);
    at(s,time);at(s,time+1/64);
    assert.equal(s.events.filter(e=>e.type==='clock_warning'&&e.seconds===time).length,1);
  }
  s.players[0].input.interact=true;b.graceEnd=2400;at(s,2361);
  assert.equal(b.channel.type,'plant');at(s,2365);assert.equal(b.fuseEnd,2400);
  at(s,2400);assert.deepEqual(s.result,{winner:0,reason:'detonation'});
});
