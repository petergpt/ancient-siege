import test from 'node:test';
import assert from 'node:assert/strict';
import {attachTimingRecorder,defendersAt} from '../scripts/duration-instrument.mjs';

const rules={escort:16,socketReach:1.5,plant:4,fuse:35};
function fixture(){
  const b={id:'tower',kind:'structure',type:'tower',team:1,lane:'mid',tier:1,x:0,z:0,hp:100};
  const socket={id:'socket1',type:'socket',team:1,x:0,z:1,armedAt:null,channel:null};
  const p={id:'p0',kind:'player',team:0,x:0,z:1,hp:100,input:{interact:true}};
  const c={id:'c0',kind:'creep',type:'ranged',team:0,lane:'mid',wave:8,x:0,z:0,hp:50};
  const g={time:1,structures:[b],sockets:[socket],players:[p],
    creeps:[c,{...c,team:1,wave:3},{...c,lane:'bottom',wave:9},{...c,wave:10,hp:0},{...c,x:22,wave:11}],
    siegeLanes:[{},Object.fromEntries(['top','mid','bottom'].map(l=>[l,{towers:[b],racks:[{hp:100}]}]))],
    emit(type,data){return {type,...data};},
    damage(target,n,source){
      if(target.team===source.team||!target.shieldOpen)return 0;
      const amount=Math.min(n,target.hp);target.hp-=amount;
      if(target.hp===0)this.emit('structure_destroyed',{entity:target.id});
      return amount;
    }};
  return {g,b,p,c,socket};
}
test('records shield expiry and lethal HP in the correct attacking wave, seat, lane and target',()=>{
  const {g,b,p,c}=fixture(),done=attachTimingRecorder(g,rules);
  b.shieldOpen=true;g.emit('shield',{entity:b.id,open:true});
  assert.equal(g.damage(b,30,c),30);g.time=4;b.shieldOpen=false;g.emit('shield',{entity:b.id,open:false});
  assert.equal(g.damage(b,50,c),0);g.time=8;b.shieldOpen=true;g.emit('shield',{entity:b.id,open:true});
  assert.equal(g.damage(b,500,p),70);const r=done().structures[0];
  assert.equal(r.attacker,0);assert.equal(r.defender,1);assert.equal(r.hpEnd,0);
  assert.deepEqual(r.windows.map(w=>[w.start,w.end,w.closedBy]),[[1,4,'escort expired'],[8,8,'destroyed']]);
  assert.deepEqual(r.windows[0].openingWaves,['mid/8']);assert.deepEqual(r.windows[0].creep,{'mid/8/ranged':30});
  assert.deepEqual(r.windows[1].operator,{p0:70});assert.deepEqual(r.windows[1].operatorSupport,{'mid/8':70});
  assert.deepEqual(r.windows[1].lethal,{kind:'player',actor:'p0',hp:70});
});
test('base openings require one completely breached lane for the defending side',()=>{
  const {g,b}=fixture(),done=attachTimingRecorder(g,rules);b.tier=4;g.siegeLanes[1].mid.racks[0].hp=0;
  g.emit('shield',{entity:b.id,open:true});g.time=9;
  assert.deepEqual(done().structures[0].windows[0].openingWaves,['mid/8']);
});
test('keeps actor side, overlapping interruption conditions, revive and regular deploy ETAs',()=>{
  const {g,p,socket}=fixture();const def={...p,id:'p5',team:1,x:1.6};
  g.players.push(def,{...def,id:'p6',hp:0,respawnAt:80},{...def,id:'p7',hp:0,reforming:true,reviveAt:5});
  const done=attachTimingRecorder(g,rules);g.emit('plant_start',{player:p.id,team:0,socket:socket.id});
  assert.equal(defendersAt(g,socket,40).filter(p=>p.alive).length,1);
  socket.channel={type:'plant',start:1,playerId:p.id};g.time=3;p.lastOperatorDamage=2;p.lastOperatorAttacker='p5';p.x=4;
  g.emit('channel_cancel',{player:p.id,action:'plant',socket:socket.id});const [start,cancel]=done().objectives;
  assert.equal(start.fuseEnd,40);assert.deepEqual(start.defenders.map(p=>[p.id,p.returnIn,p.canReturnBeforeFuse]),[['p5',null,false],['p6',79,false],['p7',4,true]]);
  assert.equal(cancel.team,0);assert.equal(cancel.lastOperatorAttacker,'p5');
  assert.deepEqual(cancel.reasons,['operator damage','out of reach']);
});
