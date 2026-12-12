import assert from 'node:assert/strict';
import test from 'node:test';
import {readInput} from '../server/protocol.js';
import {createGame,setInput,snapshot} from '../game/core.js';
import {tickCombat} from '../game/combat.js';
import {tickSiege} from '../game/siege.js';
import {OBSTACLES,canStand,heightAt,rayCover} from '../game/map.js';
import {towerFaceVisible} from '../game/tower-window.js';
import {towerReadout} from '../client/tower-feedback.js';
import {delayedObserverView} from './observer-harness.js';

const step=1/64;
const flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function aim(p,t){return Math.atan2(t.x-p.x,-(t.z-p.z));}
function station(g,target,p) {
 for(let i=0;i<64;i++){
  const a=i*Math.PI/32,x=target.x+Math.sin(a)*8,z=target.z+Math.cos(a)*8;
  if(!canStand(x,z,.34,g.structures,p.team))continue;
  const point={x,y:heightAt(x,z),z};
  if(towerFaceVisible(g,point,target))return point;
 }
 assert.fail('No registered position with a clear view of the hull');
}
function frame(ctx,input,withSiege=false) {
 const {g,p}=ctx;
 g.tick++;g.time+=step;
 assert(setInput(g,p.id,readInput({seq:(p.input?.seq??0)+1,yaw:p.yaw,pitch:p.pitch,...input})));
 tickCombat(g,step,false);
 if(withSiege)tickSiege(g,step);
}
function fixture(team=1,{type='tower',friendly=false,seatOffset=1,variant='loadout'}={}) {
 const g=createGame({variant,mode:'practice',seed:1065037145,difficulty:'regular'});
 const p=g.players[team*5+seatOffset],targetTeam=friendly?team:1-team;
 const t=g.structures.find(b=>b.team===targetTeam&&b.lane==='bottom'&&b.type===type&&(type!=='tower'||b.tier===1));
 const ctx={g,p,t};
 for(const q of g.players)q.bot=false;
 frame(ctx,{buy:'orb'});assert.equal(p.credits,2650);assert.deepEqual(p.utility,['orb']);
 g.time=90;g.phase='live';g.combatPulse=3;tickSiege(g,0);
 const escort=g.creeps.find(c=>c.team===team&&c.lane===t.lane&&c.type==='siege');
 assert(escort);g.creeps=[];g.nextWave=Infinity;
 const at=station(g,t,p);Object.assign(p,at,{yaw:aim(at,t),pitch:.12});
 Object.assign(escort,at,{nextShot:Infinity});
 return {...ctx,escort};
}
function refresh({g,escort},enabled) {
 g.creeps=enabled?[escort]:[];tickSiege(g,0);
}
function throwOnce(ctx,modify=()=>{}) {
 const {g,p,t}=ctx,before=t.hp;
 frame(ctx,{throw:true});assert.equal(p.utility.length,0);
 const fx=g.effects.find(e=>e.owner===p.id&&e.kind==='orb');
 const start=g.tick;assert(fx);
 for(let i=1;i<=80;i++){const input=modify(i,ctx,fx);frame(ctx,input??{});}
 assert.equal(g.events.find(e=>e.type==='burst'&&e.item==='orb').tick-start,77);
 frame(ctx,{throw:true});
 assert.equal(g.events.filter(e=>e.type==='throw'&&e.actor===p.id).length,1);
 assert(g.events.every(e=>e.type!=='tower_orb_impact'));
 return {amount:before-t.hp,fx,receipt:snapshot(g,p.id).structures.find(b=>b.id===t.id).orbHit};
}
for(const team of [0,1])test('faction '+team+' hull, current escort and real fuse',()=>{
 for(const name of ['open','closed','recent loss','expired grace','arrived during fuse']){
  const c=fixture(team),{g,t}=c;
  const initial=['open','recent loss','expired grace'].includes(name);
  refresh(c,initial);
  if(name==='recent loss'||name==='expired grace'){
   const until=t.graceEnd;refresh(c,false);
   if(name==='expired grace')g.time+=3.2;
   assert.equal(until,t.graceEnd);assert(t.shieldOpen);
  }
  const out=throwOnce(c,(i,ctx)=>{if(i===55&&name==='arrived during fuse')refresh(ctx,true);});
  assert.equal(out.fx._contactBuilding,t.id,name);
  const n=name==='closed'||name==='expired grace'?0:42;
  assert.equal(out.amount,n,name);assert.equal(out.receipt.amount,n,name);
  for(const q of g.players){
   const v=snapshot(g,q.id);
   assert.equal(!!v.structures.find(b=>b.id===t.id).orbHit,q===c.p);
   assert(v.effects.every(e=>!('_contactBuilding' in e)));
  }
  const v=snapshot(g,c.p.id),me=v.players.find(o=>o.id===c.p.id),hud=towerReadout(v,me,()=>true);
  assert.match(hud.shield,n?/Your orb −42/:/Orb blocked/);
 }
});
test('direct orb has no splash on terrain, allies, barracks or a destroyed tower',()=>{
 for(const mode of ['miss','friendly','barracks','destroyed']){
  const c=fixture(1,{friendly:mode==='friendly',type:mode==='barracks'?'barracks':'tower'});
  if(mode==='miss')c.p.yaw+=.48;
  refresh(c,true);
  const out=throwOnce(c,(i,ctx)=>{if(mode==='destroyed'&&i===60)ctx.t.hp=0;});
  if(mode==='destroyed')assert.equal(c.t.hp,0);else assert.equal(out.amount,0,mode);
  if(mode==='miss')assert.equal(out.fx._contactBuilding,undefined);else assert.equal(out.fx._contactBuilding,c.t.id);
  assert.equal(out.receipt,undefined,mode);
 }
});
test('source must survive and stay in reach; concealed throws withhold owner impact text',()=>{
 for(const mode of ['dead','disconnected','range','facing away','flash','smoke']){
  const c=fixture(),{p,g,t}=c;refresh(c,true);
  const out=throwOnce(c,i=>{
   if(i!==60)return;
   if(mode==='dead')p.hp=0;
   if(mode==='disconnected')p.connected=false;
   if(mode==='range')Object.assign(p,{x:p.x+40,z:p.z+40});
   if(mode==='facing away')p.yaw+=Math.PI;
   if(mode==='flash')p.flashUntil=g.time+2;
   if(mode==='smoke')g.effects.push({id:'test-cloud',kind:'smoke',type:'smoke',team:p.team,burst:true,x:(p.x+t.x)/2,y:p.y+1.45,z:(p.z+t.z)/2,radius:4,burstAt:g.time-1,ends:g.time+4});
  });
  assert.equal(out.amount,['dead','range','disconnected'].includes(mode)?0:42,mode);
  assert.equal(out.receipt,undefined,mode);
 }
});
test('a real fourth-wave siege bolt independently removes sixty HP',()=>{
 const c=fixture();refresh(c,true);const {g,t,escort}=c;
 escort.nextShot=g.time;g.nextTargetScan=g.time;
 const h=t.hp;
 for(let i=0;i<40&&t.hp===h;i++)frame(c,{},true);
 assert.equal(t.hp,h-60);
 assert.equal(escort.targetId,t.id);assert.equal(c.p.utility.length,1);
});
test('static trunk physically intercepts an otherwise aimed orb',()=>{
 const c=fixture(),{g,p}=c;
 for(const t of g.structures.filter(b=>b.type==='tower'&&b.tier===1&&b.team!==p.team)){
  const trees=OBSTACLES.filter(o=>o.type==='tree'&&flat(o,t)>2&&flat(o,t)<10);
  for(const tree of trees){
   const d=flat(tree,t),x=tree.x+(tree.x-t.x)*2/d,z=tree.z+(tree.z-t.z)*2/d;
   if(!canStand(x,z,.34,g.structures,p.team))continue;
   const y=heightAt(x,z),yaw=aim({x,z},t);
   if(rayCover({x,y:y+1.62,z},{x:Math.sin(yaw),y:0,z:-Math.cos(yaw)},d+3,g.structures)?.id!==tree.id)continue;
   c.t=t;Object.assign(p,{x,y,z,yaw,pitch:.05});const out=throwOnce(c);
   assert(out.fx.resting);assert(flat(out.fx,tree)<.55);assert.equal(out.amount,0);assert.equal(out.receipt,undefined);return;
  }
 }
 assert.fail('No intercept tested');
});

test('expiry clears an acknowledged orb receipt in decoded deltas and a new life cannot inherit it',async()=>{
 const {createWireEncoder,encodeState,applyStateDelta}=await import('../game/wire.js');
 const c=fixture(),{g,p,t}=c;refresh(c,true);
 const out=throwOnce(c);assert.equal(out.receipt.amount,42);
 const wire=createWireEncoder(),initial=encodeState(wire,snapshot(g,p.id)).state;
 const row=s=>s.structures.find(b=>b.id===t.id);
 assert.equal(row(initial).orbHit.amount,42);
 p.deaths++;assert.equal(row(snapshot(g,p.id)).orbHit,undefined);p.deaths--;
 p.flashUntil=g.time+1;assert.equal(row(snapshot(g,p.id)).orbHit,undefined);p.flashUntil=0;
 g.time=out.receipt.t+1.31;
 const changed=encodeState(wire,snapshot(g,p.id)),decoded=applyStateDelta(initial,changed.delta);
 assert.equal(row(decoded).orbHit,undefined);
 assert.equal(row(initial).orbHit.amount,42);
});

test('looking at sky or ground when the orb bursts withholds confirmation through a return to the tower',()=>{
 for(const pitch of [1.52,-1.52]){
  const c=fixture(),{p,g,t}=c;refresh(c,true);
  let pitchAtBurst;
  const result=throwOnce(c,i=>{
   if(i===60)return {pitch};
   if(i===78){pitchAtBurst=p.pitch;return {pitch:.12};}
  });
  assert.equal(pitchAtBurst,pitch);
  assert.equal(result.amount,42);assert.equal(result.fx._contactBuilding,t.id);
  assert.equal(result.receipt,undefined);
  const v=snapshot(g,p.id),me=v.players.find(q=>q.id===p.id);
  for(const visible of [false,true])assert.doesNotMatch(towerReadout(v,me,()=>visible)?.shield??'',/orb/i);
 }
});
test('current native camera can withhold otherwise confirmed owner orb text',()=>{
 const c=fixture(),{g,p}=c;refresh(c,true);assert.equal(throwOnce(c).amount,42);
 const v=snapshot(g,p.id),me=v.players.find(q=>q.id===p.id);
 assert.match(towerReadout(v,me,()=>true).shield,/Your orb −42/);
 assert.doesNotMatch(towerReadout(v,me,()=>false)?.shield??'',/orb/i);
});

test('a later rifle or sidearm shot supersedes the personal orb amount',()=>{
 const c=fixture(),{g,p,t}=c;refresh(c,true);
 const yaw=p.yaw,{receipt}=throwOnce(c);
 assert.equal(receipt.amount,42);
 frame(c,{yaw:yaw+.55,pitch:.15,fire:true});
 frame(c,{yaw,pitch:.12});
 const view=snapshot(g,p.id),me=view.players.find(v=>v.id===p.id);
 assert(view.events.some(e=>e.type==='shot' && e.actor===p.id && e.t>receipt.t));
 assert.equal(t.hp,1158);
 assert.equal(view.structures.find(b=>b.id===t.id).orbHit.amount,42);
 assert.doesNotMatch(towerReadout(view,me,()=>true).shield,/Your orb/);
});

test('the delayed serializer preserves public burst and HP while omitting the personal and legacy receipt',()=>{
 for(const team of [0,1]){
  const c=fixture(team,{seatOffset:0}),{g,p,t}=c;refresh(c,true);
  const {receipt}=throwOnce(c);
  assert.equal(receipt.amount,42);
  const burst=g.events.find(e=>e.type==='burst' && e.actor===p.id);
  assert(burst);
  const legacy={...receipt,actor:p.id,target:t.id,id:-1,tick:g.tick};
  g.events.push(legacy);
  const observer=delayedObserverView(g);
  g.events.pop();
  assert(observer.events.some(e=>e.id===burst.id && e.type==='burst'));
  assert.equal(observer.structures.find(v=>v.id===t.id).hp,1158);
  assert.doesNotMatch(JSON.stringify(observer),/tower_orb_impact|orbHit|_contactBuilding|_towerOrbImpact/);
 }
});

test('a fresh claimant never inherits the private confirmation of an orb thrown by the preceding bot',async()=>{
 const {seatPlayer}=await import('../server/protocol.js');
 for(const claimBeforeBurst of [true,false]){
  const c=fixture(),{g,p,t}=c;refresh(c,true);p.bot=true;
  const out=throwOnce(c,i=>{
   if(i===(claimBeforeBurst?60:78))seatPlayer(g,{playerId:p.id,ack:p.ack},true);
  });
  assert.equal(out.amount,42);assert.equal(t.hp,1158);assert.equal(p.bot,false);
  assert.equal(out.receipt,undefined);
 }
});

for(const variant of ['ancient-assault','tower-race'])test(variant+' grants a 140 HP orb only on an open enemy tower',()=>{
 for(const team of [0,1])for(const open of [true,false]){
  const c=fixture(team,{variant});refresh(c,open);
  const {amount,receipt}=throwOnce(c);
  assert.equal(amount,open?140:0);
  assert.equal(receipt?.amount,amount);
  assert.doesNotMatch(JSON.stringify(delayedObserverView(c.g)),/orbHit|_contactBuilding/);
 }
 const friendly=fixture(0,{variant,friendly:true});refresh(friendly,true);
 assert.equal(throwOnce(friendly).amount,0);
 const racks=fixture(1,{variant,type:'barracks'});refresh(racks,true);
 assert.equal(throwOnce(racks).amount,0);
});
