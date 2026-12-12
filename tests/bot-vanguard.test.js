import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput} from '../game/core.js';
import {committedSquad,tickBots} from '../game/bots.js';
import {tickCombat} from '../game/combat.js';
import {tickField} from '../game/field.js';
import {vanguardDuty} from '../game/bot-vanguard.js';
import {projectLane} from '../game/bot-routes.js';
import {heightAt,canStand,LANES,laneAt} from '../game/map.js';
import {addLaneUnit} from '../game/lane-units.js';
import {issueOrder} from '../game/squad-orders.js';

const dt=1/64;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function match(){
  const g=createGame({mode:'practice',variant:'ancient-assault',seed:2,difficulty:'regular'});
  Object.assign(g,{phase:'live',time:62,tick:62*64});
  for(const p of g.players)Object.assign(p,{hp:0,bot:false,respawnAt:500});
  return g;
}
function place(g,p,{x,z}){
  assert(canStand(x,z,.38,g.structures,p.team));
  Object.assign(p,{x,z,y:heightAt(x,z),hp:100,bot:true,protectionUntil:0,grounded:true});
}
function run(g,seconds,field=false){
  for(let i=0;i<seconds*64;i++){
    g.tick++;g.time+=dt;
    tickBots(g,dt);tickCombat(g,dt,false);
    if(field)tickField(g,dt);
  }
}
function mid(g,team){
  const line=LANES.mid,own=g.siegeLanes[team].mid.towers[0];
  const progress=projectLane(line,own).progress+(team?22:-22);
  const at=d=>laneAt(line,progress+(team?-d:d));
  const leader=addLaneUnit(g,at(0),{team,lane:'mid',wave:3,index:0,type:'melee',hp:360,progress,offset:0});
  leader.vanguard=true;
  return {leader,at};
}

function clearing(angle){
  const g=match(),p=g.players[0];
  place(g,p,p);
  run(g,.5,true);
  const site=g.field.find(f=>f.id==='site-camp-medium-3-bottom');
  place(g,p,{x:site.x+Math.cos(angle)*9,z:site.z+Math.sin(angle)*9});
  Object.assign(p,{vx:0,vz:0,yaw:Math.atan2(site.x-p.x,p.z-site.z)});
  return {g,p,site};
}

test('an available wing escort collects a visible Medium camp banner on the way to Top',()=>{
  const {g,site}=clearing(1);
  run(g,10,true);
  assert.equal(site._pack.length,0);
  assert.equal(g._campBanners[0].top,2);
});

test('a hidden pack or a human teammate at the clearing keeps the escort on the road',()=>{
  for(const human of [false,true]){
    const {g,site}=clearing(human?1:5);
    if(human){
      const ally=g.players[3];
      place(g,ally,{x:site.x+9,z:site.z});
      ally.bot=false;
    }
    run(g,5,true);
    assert.equal(site._pack.length,2);
    assert(site._pack.every(c=>c.hp===c.maxHp));
  }
});

test('a real group call pulls the volunteer away from its Vanguard',()=>{
  const g=match(),{leader,at}=mid(g,0);
  const [bot,human]=g.players;
  place(g,bot,at(1));place(g,human,at(-17));
  human.bot=false;
  run(g,1);
  assert(distance(bot,leader)<6);
  assert(setInput(g,human.id,{seq:1,ping:'Group up',yaw:human.yaw}));
  run(g,4);
  assert.deepEqual(committedSquad(g,human)?.members,[bot.id]);
  assert(distance(bot,human)<6);
  assert(distance(bot,leader)>10);
});

test('a post defender prefers a visible Vanguard but cannot follow one through smoke',()=>{
  for(const hidden of [false,true]){
    const g=match(),[p,human]=g.players,tower=g.siegeLanes[0].mid.towers[0];
    place(g,p,{x:-11,z:10});p.yaw=Math.PI/4;
    place(g,human,human);human.bot=false;
    Object.assign(tower,{shieldOpen:true,graceEnd:g.time+4});
    const unit=(x,z,index)=>addLaneUnit(g,{x,z},{team:1,lane:'mid',wave:3,index,type:'melee',hp:100,progress:10,offset:0});
    unit(-7,9,1);
    const leader=unit(-10,4,0);
    leader.vanguard=true;
    if(hidden)g.effects.push({kind:'smoke',burst:true,x:leader.x,y:leader.y+1,z:leader.z,
      radius:2,resting:true,burstAt:g.time-1,ends:g.time+8});
    issueOrder(g,human,{lane:'mid'});
    tickBots(g,dt);
    assert.equal(committedSquad(g,human)?.kind,'defend');
    // The ordinary troop is to the right, the larger but farther troop left.
    assert.equal(p.input.yaw>p.yaw,hidden);
  }
});

test('a safe pickup stays available to an escort',()=>{
  const g=match(),p=g.players[0],{at}=mid(g,0);
  g.creeps=[];
  place(g,p,at(0));
  const drop=at(8);
  g.field.push({...drop,id:'safe',kind:'pickup',type:'horn',y:heightAt(drop.x,drop.z),expires:120});
  run(g,2);
  assert(distance(p,drop)<1.5);
});

for(const team of [0,1]){
  test('team '+team+' sends one healthy volunteer and releases them on a call or death',()=>{
    const g=match(),{leader,at}=mid(g,team);
    const [a,b,hurt]=g.players.slice(5*team,5*team+3);
    place(g,a,at(-10));place(g,b,at(6));place(g,hurt,at(10));
    hurt.hp=19;
    function offer(){
      return [a,b,hurt].filter(q=>vanguardDuty(g,q,false,false)===leader);
    }
    assert.deepEqual(offer(),[]);
    g.time+=.17;offer();g.time+=.17;
    assert.deepEqual(offer().map(p=>p.id),[b.id]);
    assert.equal(vanguardDuty(g,b,true,false),undefined);
    g.time+=.17;vanguardDuty(g,a,false,false);
    g.time+=.17;
    assert.equal(vanguardDuty(g,a,false,false),leader);
    a.deaths++;
    assert.equal(vanguardDuty(g,a,false,true),undefined);
    leader.hp=0;
    assert.deepEqual(offer(),[]);
  });

  test('team '+team+' wing scout reaches a lone Vanguard through ordinary movement',()=>{
    const g=match(),{leader,at}=mid(g,team);
    const p=g.players[5*team];
    place(g,p,at(-17));
    run(g,6);
    assert(distance(p,leader)<6,'the scout should wait next to the unit');
  });

  test('team '+team+' backs out when a closed tower covers a pickup',()=>{
    const g=match(),p=g.players[5*team+2],t=g.siegeLanes[1-team].mid.towers[0];
    const at=d=>{
      const f=1-d/Math.hypot(t.x,t.z);
      return {x:f*t.x,z:f*t.z};
    };
    place(g,p,at(14));
    const drop=at(10);
    g.field.push({...drop,id:'bait',kind:'pickup',type:'horn',y:heightAt(drop.x,drop.z),expires:120});
    run(g,2);
    assert(distance(p,t)>18);
    assert(distance(p,drop)>8);
  });
}
