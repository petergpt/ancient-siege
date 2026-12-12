import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,stepGame,snapshot,snapshotFrame} from '../game/core.js';
import {canStand,heightAt,OBSTACLES,rayCover} from '../game/map.js';
import {WEAPONS} from '../game/combat.js';
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js';
import {smokeRayEntry,measureSmoke,smokeReach} from '../game/smoke.js';

const lane={x:-46,z:-82},target={x:-30,z:-70};
const length=e=>Math.hypot(e.toX-e.x,e.toY-e.y,e.toZ-e.z);
const shotKeys=['actor','x','y','z','toX','toY','toZ','weapon','serial','type','id','t','tick'].sort();
function place(g,p,at){
  assert.ok(canStand(at.x,at.z,.36,g.structures,p.team),'normal standing ground');
  Object.assign(p,{...at,y:heightAt(at.x,at.z),vx:0,vz:0,protectionUntil:-1});
}
function scenario({mist=false,sidestep=false,lethal=false,panel=false,third=false,weapon,richDeath=false}={}){
  const g=createGame({seed:2026}),a=g.players[0],b=g.players[5],ally=g.players[1];
  for(const p of g.players)p.bot=false;
  g.phase='live';g.time=12;g.nextWave=1e6;
  const A=panel?{x:-12.9,z:6.1}:lane,B=panel?{x:-12.9,z:3.05}:target;
  place(g,a,A);place(g,b,B);place(g,ally,{x:A.x-2,z:A.z});
  const dx=b.x-a.x,dz=b.z-a.z,range=Math.hypot(dx,dz);
  const angle={yaw:Math.atan2(dx,-dz),pitch:Math.atan2(b.y+1.18-a.y-1.62,range)};
  if(mist)g.effects.push({kind:'smoke',id:'cloud',radius:4,burst:true,burstAt:1,ends:24,x:(a.x+b.x)/2,z:(a.z+b.z)/2,y:(a.y+1.62+b.y+1.18)/2});
  if(third){
    place(g,ally,{x:-40,z:-78}); // off the firing line
    const x=(ally.x+b.x)/2,z=(ally.z+b.z)/2;
    g.effects.push({kind:'smoke',id:'side-cloud',radius:.15,burst:true,ends:24,x,z,y:(ally.y+1.62+b.y+1.35)/2});
  }
  const offset=panel ? .65 : 1.8;
  if(sidestep)place(g,b,{x:B.x+offset*dz/range,z:B.z-offset*dx/range});
  if(weapon){
    a.primary={id:weapon,mag:WEAPONS[weapon].mag,reserve:100,groundTime:20};a.slot='primary';a.weapon=weapon;
  }
  if(richDeath){
    for(const p of g.players.filter(t=>t.team===a.team)){
      if(p!==a){place(g,p,{x:A.x+.5,z:A.z+.1});b.damageFrom[p.id]=g.time;}
    }
    b.hornUntil=g.time+60;b.aegisUntil=g.time+60;b.hp=1;
    b.primary={id:'rifle',mag:7,reserve:40,groundTime:20};b.slot='primary';b.weapon='rifle';
    const x=a.x+dx*.45,z=a.z+dz*.45;
    g.creeps.push({id:'prior-creep',kind:'creep',type:'melee',team:b.team,lane:'mid',x,y:a.y+.1,z,hp:1,maxHp:80});
  }
  if(lethal)b.hp=10;
  const before=b.hp;
  setInput(g,a.id,{seq:1,fire:true,...angle});stepGame(g);
  const shot=g.events.find(e=>e.type==='shot');
  const view=(p,frame=snapshotFrame(g))=>snapshot(g,p.id,frame);
  assert.ok(shot);assert.equal(a[a.slot].mag,WEAPONS[a.weapon].mag-1);
  return {g,a,b,ally,before,shot,view};
}
const byId=(s,e)=>s.events.find(x=>x.id===e.id);
const rows=s=>s.events.filter(x=>['shot','hit','impact','shield_hit','hitmarker'].includes(x.type));
const hidden=(s,b)=>{const row=s.players.find(x=>x.id===b.id);assert.equal(row.hp,undefined);assert.equal(row.x,undefined);assert.deepEqual(s.marks,[]);};
test('same firing input through opaque smoke has identical complete scoped shot data on a hit and a miss, including after the cloud clears',()=>{
  const hit=scenario({mist:true}),miss=scenario({mist:true,sidestep:true});
  const h=hit.view(hit.a),m=miss.view(miss.a);
  assert.ok(hit.b.hp<hit.before);assert.equal(miss.b.hp,miss.before);
  assert.ok(length(hit.shot)<20&&length(miss.shot)>35,'private authority retains the two different results');
  assert.equal(hit.view(hit.b).players.find(p=>p.id===hit.b.id).hp,hit.b.hp);
  hidden(h,hit.b);hidden(m,miss.b);
  assert.deepEqual(rows(h),rows(m));
  const visible=byId(h,hit.shot);
  assert.deepEqual(Object.keys(visible).sort(),shotKeys);assert.equal(visible.actor,hit.a.id);
  assert.ok(length(visible)>5&&length(visible)<7,'the muzzle trace stops at the near side of the 4 m cloud');
  assert.equal(visible.serial,1);
  const defender=byId(hit.view(hit.b),hit.shot);
  assert.equal(defender.occluded,true);for(const key of ['actor','team','toX','toY','toZ','serial'])assert.equal(defender[key],undefined);
  hit.g.effects.length=0;hit.g.time+=1;
  assert.equal(hit.view(hit.a).players.find(p=>p.id===hit.b.id).hp,hit.b.hp,'clear visibility returns');
  assert.deepEqual(byId(hit.view(hit.a),hit.shot),visible,'a later delta cannot reveal an earlier hidden impact');
});
test('direct unobscured shots give a visible hit, exact tracer, serial and ordinary pistol report',()=>{
  const f=scenario(),v=f.view(f.a);assert.deepEqual(byId(v,f.shot),f.shot);
  assert.deepEqual(Object.keys(f.shot).sort(),shotKeys);
  const confirm=v.events.find(e=>e.type==='hit');assert.equal(confirm.target,f.b.id);assert.equal(confirm.amount,23);
  assert.equal(f.b.hp,77);assert.equal(v.players.find(p=>p.id===f.b.id).hp,77);
});
test('the same shot frame cannot leak an unseen impact to an ally or a dead teammate watching that ally',()=>{
  const f=scenario({third:true}),frame=snapshotFrame(f.g),own=f.view(f.a,frame),other=f.view(f.ally,frame);
  assert.deepEqual(byId(own,f.shot),f.shot);hidden(other,f.b);
  assert.ok(length(byId(other,f.shot))>length(f.shot)+1);
  assert.ok(!other.events.some(e=>e.type==='hit'&&e.target===f.b.id));
  const dead=f.g.players[2];dead.hp=0;dead.spectating=f.ally.id;
  const watching=f.view(dead);assert.equal(watching.observerId,f.ally.id);assert.deepEqual(byId(watching,f.shot),byId(other,f.shot));
});
test('a lethal shot through smoke preserves public elimination and exact authority positions without sending target coordinates',()=>{
  const f=scenario({mist:true,lethal:true}),v=f.view(f.a),authority=f.g.events.find(e=>e.type==='elimination'),publicKill=byId(v,authority);
  assert.equal(f.b.hp,0);assert.equal(f.a.kills,1);assert.equal(authority.x,f.b.x);
  assert.deepEqual(Object.keys(publicKill).sort(),['actor','cause','id','source','t','target','tick','type']);
  assert.equal(publicKill.actor,f.a.id);assert.equal(publicKill.target,f.b.id);
  assert.ok(!v.events.some(e=>e.type==='hit'));assert.ok(length(byId(v,f.shot))<7);
});
test('one penetrable public panel shows its true first wood impact on both hidden outcomes and withholds the impact behind it',()=>{
  const hit=scenario({panel:true}),miss=scenario({panel:true,sidestep:true});
  assert.ok(hit.b.hp<hit.before);assert.equal(miss.b.hp,miss.before);
  const h=hit.view(hit.a),m=miss.view(miss.a),panelHit=rows(h).find(e=>e.type==='impact'&&e.material==='wood');
  hidden(h,hit.b);assert.ok(panelHit);assert.ok(!rows(h).some(e=>e.type==='hit'));
  assert.deepEqual(rows(h),rows(m));
  assert.deepEqual([byId(h,hit.shot).toX,byId(h,hit.shot).toY,byId(h,hit.shot).toZ],[panelHit.x,panelHit.y,panelHit.z]);
  assert.ok(length(hit.shot)>length(byId(h,hit.shot))+.2);
});
test('an obstructing stone wall still shows its public impact and stops the shot',()=>{
  const f=scenario(),core=OBSTACLES.find(o=>o.type==='core'&&o.team===0);
  place(f.g,f.a,{x:core.x,z:core.z+3.5});
  setInput(f.g,f.a.id,{seq:2,fire:false,yaw:0,pitch:0});for(let n=0;n<28;n++)stepGame(f.g);
  setInput(f.g,f.a.id,{seq:3,fire:true,yaw:0,pitch:0});stepGame(f.g);
  const sh=f.g.events.findLast(e=>e.type==='shot'),v=f.view(f.a),impact=v.events.find(e=>e.type==='impact'&&e.material==='stone');
  assert.ok(impact);assert.deepEqual(byId(v,sh),sh);assert.deepEqual([sh.toX,sh.toY,sh.toZ],[impact.x,impact.y,impact.z]);
});
test('smoke entry selects the nearest clipped surface and handles firing inside or on the far side of cover',()=>{
  const panel=OBSTACLES.find(o=>o.material==='wood'),fx={id:'cloud',kind:'smoke',burst:true,radius:4,x:panel.x,y:panel.y+1.15,z:panel.z+1,ends:20};
  fx.limits=measureSmoke(fx,[]);const g={effects:[{...fx,z:fx.z+20},fx],time:5};
  const toward={x:0,y:0,z:-1},away={x:0,y:0,z:1};
  const d=smokeRayEntry(g,{x:fx.x,y:fx.y,z:fx.z+8},toward,12);
  assert.ok(Math.abs(d-(8-smokeReach(fx,away)))<.001);assert.equal(smokeRayEntry(g,fx,away,200),0);
  assert.equal(smokeRayEntry(g,{x:fx.x,y:fx.y,z:panel.z-.6},toward,200),Infinity);
  const blocked=rayCover({x:fx.x,y:fx.y,z:fx.z},toward,4,[]);assert.ok(blocked.distance<1);
  g.time=20;assert.equal(smokeRayEntry(g,fx,away,200),Infinity);
});

test('all eight pellets retain identical public IDs through smoke and on a real splintering panel for opposite concealed outcomes',()=>{
  for(const options of [{mist:true},{panel:true}]){
    const hit=scenario({...options,weapon:'scatter'}),miss=scenario({...options,weapon:'scatter',sidestep:true});
    const h=hit.view(hit.a),m=miss.view(miss.a);hidden(h,hit.b);hidden(m,miss.b);
    assert.ok(hit.b.hp<hit.before);assert.equal(miss.b.hp,miss.before);
    assert.deepEqual(rows(h),rows(m));assert.equal(byId(h,hit.shot).id,769);
    const wood=rows(h).filter(e=>e.material==='wood');
    assert.deepEqual(wood.map(e=>e.id),options.panel?Array.from({length:8},(_,i)=>33+i*96):[]);
    for(const f of [hit,miss]){
      const marker=f.g.emit('clock_warning',{seconds:120});
      assert.equal(marker.id,770);assert.equal(f.g.eventCount,f.g.events.length);
      assert.equal(new Set(f.g.events.map(e=>e.id)).size,f.g.eventCount);
      assert.deepEqual(f.g.events.map(e=>e.id),f.g.events.map(e=>e.id).toSorted((a,b)=>a-b));
    }
  }
});
test('a pierced creep, five nearby bounty shares, four assists, a lethal operator, two carried rewards and weapon drop fit one pellet',()=>{
  const f=scenario({weapon:'rifle',richDeath:true});
  const records=f.g.events.filter(e=>e.id<f.shot.id);
  assert.equal(f.b.hp,0);assert.equal(f.shot.id,97);
  assert.equal(records.filter(e=>e.type==='credits'&&e.reason==='Lane bounty').length,5);
  assert.equal(records.filter(e=>e.type==='credits'&&e.reason==='assist').length,4);
  assert.equal(records.filter(e=>e.type==='credits'&&e.reason==='elimination').length,1);
  for(const k of ['elimination','aegis_spent','equip'])assert.ok(records.some(e=>e.type===k),k);
  for(const k of ['horn','reform'])assert.ok(records.some(e=>e.type==='field-drop'&&e.item===k),k);
  assert.ok(f.g.effects.some(e=>e.kind==='drop'&&e.gun.id==='rifle'));
  assert.ok(records.length>=17&&records.at(-1).id<32,'the two target resolutions fit before the first possible material marker');
  assert.equal(f.g.eventCount,f.g.events.length);
});
test('full snapshots, late or duplicated deltas and a fresh encoder agree on the original sparse shot and next new event',()=>{
  const f=scenario({mist:true}),v=f.view(f.a),encoder=createWireEncoder(),initial=encodeState(encoder,v).state;
  const sh=byId(initial,f.shot);assert.equal(sh.id,97);
  const marker=f.g.emit('clock_warning',{seconds:120});
  f.g.effects.length=0;f.g.time+=.4;
  const fresh=f.view(f.a),packet=encodeState(encoder,fresh),next=applyStateDelta(initial,packet.delta);
  assert.deepEqual(byId(next,f.shot),sh);assert.deepEqual(byId(next,marker),marker);
  assert.deepEqual(next.events.filter(e=>e.id>sh.id),[marker]);
  assert.equal(applyStateDelta(next,packet.delta),null,'out-of-order or repeated baseline is rejected');
  assert.deepEqual(encodeState(createWireEncoder(),fresh).state.events,next.events,'fresh member reconstruction uses the same emission-time identities');
  f.g.time+=5.1;const expired=encodeState(encoder,f.view(f.a));
  assert.deepEqual(applyStateDelta(next,expired.delta).events,[]);
});
