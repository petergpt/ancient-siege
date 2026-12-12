import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,snapshot,snapshotFrame,stepGame} from '../game/core.js';
import {heightAt,FOUNTAINS} from '../game/map.js';
import {measureSmoke} from '../game/smoke.js';
import {createFrameInterpolator} from '../client/frame-poses.js';

const positions={caster:[-.229878,-.453023],target:[-5.126812,4.119727],
  bystander:[2.557146,8.104576],plank:[-12.653072,4.830371],cloud:[1.163634,3.825777]};
const at=([x,z],h=0)=>({x,y:heightAt(x,z)+h,z});
const bolts=s=>s.effects.filter(f=>f.kind==='bolt');
const finalKeys=new Set(['id','kind','type','team','x','y','z','launchCue']);
function qualified(row,raw){
  assert(row&&Object.keys(row).every(k=>finalKeys.has(k)));
  assert(!row.id.includes(raw.id)&&!row.id.includes(':'));
  for(const k of ['x','y','z'])assert(Number.isFinite(row[k]));
}
function optic(team=0){
  const g=createGame({seed:742});g.phase='live';g.time=90;
  const me=g.players[team*5],ally=g.players[team*5+1],enemy=g.players[(1-team)*5];
  for(const p of g.players)p.bot=false;
  const from=at(positions.caster,1.1),to=at(positions.target,.85);
  const raw={id:'bolt:c:'+team+':mid:4:4:80',type:'bolt',kind:'bolt',team,...from,
    toX:to.x,toY:to.y,toZ:to.z,start:g.time,ends:g.time+.35,until:g.time+.35,expires:g.time+.35};
  g.effects=[raw];Object.assign(me,at(positions.bystander));Object.assign(ally,at(positions.plank));Object.assign(enemy,at(positions.target));return {g,raw,me,ally,enemy};
}
function cloud(g,x,z){
  const f={id:'cloud',kind:'smoke',type:'smoke',team:0,x,y:heightAt(x,z)+1.25,z,burst:true,burstAt:g.time-2,radius:4,ends:g.time+20};
  f.limits=measureSmoke(f,g.structures);return f;
}
for(const team of [0,1]){
 test('visible spent bolts project only their current point for faction '+team,()=>{
  const {g,raw,me,ally,enemy}=optic(team),full=snapshotFrame(g);
  const current=bolts(snapshot(g,me.id,full))[0];qualified(current,raw);assert.equal(current.launchCue,'creep_shot');
  const next=bolts(snapshot(g,enemy.id,full))[0];qualified(next,raw);assert.equal(next.launchCue,'creep_shot');
  const blocked=bolts(snapshot(g,ally.id,full));assert.deepEqual(blocked,[]);
  assert.equal(full.effects[0].toX,raw.toX);assert.equal(full.effects[0].id,raw.id);
  g.time=raw.start+.16;const mid=bolts(snapshot(g,me.id))[0];qualified(mid,raw);assert.equal(mid.launchCue,undefined);
  assert.equal(mid.id,current.id);assert(mid.x!==current.x);
  Object.assign(me,FOUNTAINS[team]);assert.deepEqual(bolts(snapshot(g,me.id)),[]);Object.assign(me,at(positions.bystander));
  const back=bolts(snapshot(g,me.id))[0];assert.notEqual(back.id,mid.id);assert.equal(back.launchCue,undefined);
  g.time=raw.ends;assert(!bolts(snapshot(g,me.id)).length);assert.equal(raw.toX,full.effects[0].toX);
 });
}
test('smoke, physical cover and flashes suppress the point even for the owner’s side',()=>{
 const {g,raw,me,ally}=optic(1);g.effects.push(cloud(g,...positions.cloud));g.time+=.01;
 assert(!bolts(snapshot(g,me.id)).length);assert(!bolts(snapshot(g,ally.id)).length);
 g.effects=[raw];me.flashUntil=g.time+1;assert(!bolts(snapshot(g,me.id)).length);
 me.flashUntil=0;assert(bolts(snapshot(g,me.id)).length);g.players.filter(p=>p.team===me.team).forEach(p=>p.hp=0);
 assert(!bolts(snapshot(g,me.id)).length);assert.equal(g.effects[0],raw);
});
test('a living spectator follows the teammate eye and loses the trail on a perspective switch',()=>{
 const {g,me,ally}=optic();me.hp=0;me.spectating=ally.id;assert(!bolts(snapshot(g,me.id)).length);
 const open=g.players[2];Object.assign(open,at(positions.bystander));me.spectating=open.id;
 const a=bolts(snapshot(g,me.id))[0];assert(a);me.spectating=ally.id;assert(!bolts(snapshot(g,me.id)).length);
 me.spectating=open.id;const b=bolts(snapshot(g,me.id))[0];assert(b&&b.id!==a.id);
});
test('assembly team reassignment starts a fresh view and age limits the sound',()=>{
 const {g,me,raw}=optic();g.phase='assembly';const first=bolts(snapshot(g,me.id))[0];assert(first);
 g.time=raw.start+.15;me.team=1-me.team;const changed=bolts(snapshot(g,me.id))[0];
 assert.notEqual(first.id,changed.id);assert.equal(changed.launchCue,undefined);
 const same=bolts(snapshot(g,me.id))[0];assert.equal(same.id,changed.id);
});
for(const direction of ['emerging','disappearing']){
 test(`plank occludes the physical bolt ${direction} across its edge`,()=>{
  const {g,ally,raw}=optic();
  if(direction==='disappearing')for(const [from,to] of [['x','toX'],['y','toY'],['z','toZ']])[raw[from],raw[to]]=[raw[to],raw[from]];
  const states=[];
  for(let i=0;i<32;i++){
   g.time=raw.start+(raw.ends-raw.start)*i/32;
   const row=bolts(snapshot(g,ally.id))[0];states.push(!!row);
   if(row){qualified(row,raw);if(direction==='emerging')assert.equal(row.launchCue,undefined);}
  }
  assert.equal(states[0],direction==='disappearing');assert.equal(states.at(-1),direction==='emerging');
  assert.equal(states.slice(1).filter((v,i)=>v!==states[i]).length,1);
 });
}
test('a friendly tower never sends the location of its concealed enemy target or a flight deadline',()=>{
 const g=createGame({seed:742});g.phase='live';g.time=65;g.nextWave=300;
 for(const p of g.players){p.bot=false;p.connected=false;}
 const t=g.structures.find(b=>b.id==='tower-1-mid-1'),target=g.players[0],hidden=g.players[5],clear=g.players[1];
 const q=at([-4.357718124463156,3.0994162233961813]),length=Math.hypot(q.x-t.x,q.z-t.z);
 Object.assign(target,at([t.x+(q.x-t.x)*16.7/length,t.z+(q.z-t.z)*16.7/length]),{connected:true,protectionUntil:-1});
 Object.assign(hidden,at([21.876356472683824,-8.339653889396747]),{connected:true});
 Object.assign(clear,at([10.848552516482611,10.766942291175663]),{connected:true});
 let seen=false,heard=false,locked=false;for(let i=0;i<145&&target.hp===100;i++){
  stepGame(g);const concealed=snapshot(g,hidden.id),own=snapshot(g,target.id);
  assert(!Number.isFinite(concealed.players.find(p=>p.id===target.id).x));assert.equal(concealed.structures.find(v=>v.id===t.id).targetId,null);
  if(own.structures.find(v=>v.id===t.id).targetId===target.id)locked=true;
  for(const seat of [own,concealed,snapshot(g,clear.id)]){
   for(const f of bolts(seat)){
    const raw=g.effects.find(e=>e.kind==='bolt');qualified(f,raw);
    if(seat===own){seen=true;if(f.launchCue==='tower_shot')heard=true;}
   }
  }
 }
 assert(locked&&seen&&heard);assert.equal(target.hp,72);
});
test('sampled flights interpolate only between received points and disappear immediately in concealment',()=>{
 const f=createFrameInterpolator(),p=(id,x,extra={})=>({id,kind:'bolt',x,y:1,z:0,...extra}),shell=e=>({players:[],creeps:[],effects:e});
 const old=shell([p('visible-bolt-1',0)]),b=shell([p('visible-bolt-1',1)]);
 assert.equal(f.sample(b,old,.5).effects[0].x,.5);assert.equal(f.sample(shell([]),b,.5).effects.length,0);
 assert.equal(f.sample(shell([p('visible-bolt-2',2)]),shell([]),.01).effects[0].x,2);
 const full=p('old:flight',10,{toX:15,toY:2,toZ:0,start:10,ends:11});assert.equal(f.sample(shell([full]),shell([p('old:flight',11)]),.5).effects[0],full);
});
