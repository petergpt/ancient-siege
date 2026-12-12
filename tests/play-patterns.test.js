import assert from 'node:assert/strict';
import test from 'node:test';
import {patterns,playPatterns} from '../scripts/quality/play-patterns.mjs';
import {createGame,stepGame} from '../game/core.js';

const bot=(id,team,x=0)=>({id,team,x,z:0,hp:100,kind:'player'});
const creep=(team,lane='mid',wave=1,x=0)=>({team,lane,wave,x,z:0,kind:'creep'});

test('wave participation is unique per bot, lane and horn, independent of proximity',()=>{
  const a=bot('a',0),b=bot('b',0,50),c=bot('c',1);
  const {hit,summary}=patterns([a,b,c]);
  const enemy=creep(1);
  hit(0,a,enemy,15);
  hit(1,a,enemy,5);
  enemy.x=99; // Later movement cannot change earlier hit positions.
  hit(7,b,creep(1,'mid',1,18),10);
  hit(8,c,creep(0,'mid',1,36),10);
  b.x=1;
  hit(9,a,creep(1,'top'),10);
  hit(10,c,creep(0,'top',2),10);
  hit(11,b,creep(1,'mid',2),0);
  const {waves,lanes}=summary(15);
  assert.deepEqual(waves,{contacted:3,contested:1,participants:5,company:1,alone:4,paired:2,pvp:0});
  assert.equal(lanes.multiple,2);
  assert.deepEqual(lanes.bySeat[0],{id:'a',team:0,top:1,mid:1,bottom:0});
});

test('player damage can precede or follow a wave hit and does not require the opponent to shoot a creep',()=>{
  const a=bot('a',0),b=bot('b',1);
  const {hit,summary}=patterns([a,b]);
  hit(1,a,b,1);
  hit(7,a,creep(1,'mid',1,18),10);
  hit(9,a,creep(1,'mid',2,18.1),10);
  hit(10,a,creep(1,'mid',3),10);
  hit(16,b,a,1);
  hit(23,a,creep(1,'mid',4),10);
  const {waves}=summary(30);
  assert.equal(waves.pvp,2);
  assert.equal(waves.contested,0);
  assert.equal(waves.participants,4);
});

test('tower windows distinguish damage nearby, full silence, destruction and match cutoff',()=>{
  const a=bot('a',0),b=bot('b',1);
  const {hit,summary}=patterns([a,b]);
  const tower={id:'one',team:0,kind:'structure',type:'tower',x:0,z:0,hp:100};
  hit(0,creep(1),tower,10);
  hit(1,b,tower,10);
  hit(2,a,creep(1,'top',1,18.1),10);
  hit(8,a,b,1); // Response exactly on the end boundary is too late.
  hit(9,b,tower,10);
  hit(10,a,b,1);
  hit(17,b,{...tower,hp:0},10);
  hit(19,b,{...tower,id:'two'},10);
  assert.deepEqual(summary(20).towers,{windows:4,answered:1,unansweredFull:1,fellBeforeResponse:1,censoredAtEnd:1});
});

test('return clock excludes posthumous hits, repeat deaths and unfinished observations from quantiles',()=>{
  const a=bot('a',0),b=bot('b',1);
  const {hit,summary}=patterns([a,b]);
  assert.equal(summary(0).returns.medianSeconds,null);
  const die=time=>{a.hp=0;hit(time,b,a,10);};
  die(0);
  hit(3,a,b,5);
  a.hp=100;
  hit(11,a,creep(1),10);
  die(16);
  a.hp=100;
  hit(20,a,{kind:'neutral'},10);
  die(23);
  a.hp=100;
  hit(43,a,{kind:'structure',type:'ancient',team:1},5);
  die(48);
  assert.deepEqual(summary(50).returns,{deaths:4,completed:2,diedAgain:1,censoredAtEnd:1,
    medianSeconds:11,p90Seconds:20,maxSeconds:20});
});

test('fixed-step Assault reproduces its opening and counts the same deaths as an unobserved run',()=>{
  const seed=70142,until=60;
  const sample=playPatterns(seed,until);
  const control=createGame({mode:'practice',variant:'ancient-assault',difficulty:'regular',seed});
  while(control.time<until)stepGame(control);
  assert.equal(sample.returns.deaths,control.players.reduce((n,p)=>n+p.deaths,0));
  assert(sample.waves.contacted>0);
  assert.equal(sample.waves.participants,sample.lanes.bySeat.reduce((n,p)=>n+p.top+p.mid+p.bottom,0));
  assert.deepEqual(playPatterns(seed,until),sample);
  assert.throws(()=>playPatterns(-1),/seed/);
});
