import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initField,tickField,damageField,onFieldDeath} from '../game/field.js';
import {LANDMARKS, FOUNTAINS, LANES, SOCKETS, canStand, laneAt} from '../game/map.js';
import {NEUTRAL_PROFILES} from '../game/neutrals.js';
import {initPlayerCombat} from '../game/combat.js';

const place=(id)=>LANDMARKS.find(e=>e.id===id);
const pos=(p,to,dx=0,dz=0)=>Object.assign(p,{x:to.x+dx,z:to.z+dz});
function fixture() {
  const players=[0,1].map(team=> {
    const p={id:'p'+team,kind:'player',team,input:{},connected:true,...FOUNTAINS[team],yaw:0,y:2};
    initPlayerCombat(p);return p;
  });
  const s={time:0,players,creeps:[],structures:[],phase:'live',effects:[],events:[],
    emit(type,data){this.events.push({type,...data,t:this.time});},
    damage(target,amount,source){
      if(target.kind==='player'){target.hp=Math.max(0,target.hp-amount);target.lastDamaged=this.time;if(!target.hp)onFieldDeath(this,target);}
      else damageField(this,target,amount,source);
    }};
  initField(s);
  return s;
}
function tick(s,time,dt=1/64) {s.time=time;tickField(s,dt);}
function advance(s,seconds) {
  const end=s.time+seconds;
  while(s.time<end-1e-8)tick(s,Math.min(end,s.time+1/64),Math.min(end-s.time,1/64));
}
const entity=(s,kind,type)=>s.field.find(e=>e.kind===kind && e.type===type);
test('Roshan damage admission, migration boundary death, contested pickup, Aegis and rearm',()=>{
  const s=fixture(),[a,b]=s.players;
  tick(s,479.99);assert.equal(entity(s,'boss','roshan'),undefined);
  tick(s,480);
  const boss=entity(s,'boss','roshan');
  assert.equal(boss.hp,7200);
  assert.equal(boss.pit,'top');
  assert.equal(damageField(s,boss,8000,a),0);
  pos(a,boss,1);pos(b,boss,-1);s.time=900;
  assert.equal(damageField(s,boss,8000,a),7200);
  tick(s,900);assert.equal(entity(s,'boss','roshan'),undefined);
  assert.equal(s._field.roshanAt,1380);
  a.input.interact=b.input.interact=true;
  tick(s,900.1);advance(s,.75);
  assert.equal(entity(s,'pickup','aegis'),undefined);
  assert.ok(a.aegisUntil>s.time);assert.ok(!b.aegisUntil);
  a.hp=0;a.input={};onFieldDeath(s,a);
  assert.ok(entity(s,'pickup','reform'));advance(s,3);
  assert.equal(a.hp,50);assert.equal(a.primary,null);assert.equal(a.slot,'sidearm');assert.equal(a.rearmUntil,s.time+2);
  tick(s,1380);assert.equal(entity(s,'boss','roshan').pit,'top');
});
test('Aegis cannot revive disconnected bearer, outside walkable terrain, or after result',()=>{
  for(const reason of ['disconnect','forbidden','result']) {
    const s=fixture(), p=s.players[0];
    p.hp=0;p.aegisUntil=120;
    if(reason==='disconnect')p.connected=false;
    if(reason==='forbidden')p.x=1e4;
    onFieldDeath(s,p);
    if(reason==='result')s.phase='ended';
    tick(s,3);
    assert.equal(p.hp,0);assert.ok(!p.aegisUntil);assert.equal(s._field.revivals.size,0);
  }
});
test('engaged Roshan defers migration, telegraphs attacks, walks home and migrates invulnerably',()=>{
  const s=fixture(),p=s.players[0];
  tick(s,898);const r=entity(s,'boss','roshan');pos(p,r,2);
  damageField(s,r,10,p);
  advance(s,2.1);
  assert.equal(r.pendingPit,'bottom');assert.equal(r.state,'engaged');
  assert.ok(s.events.some(e=>e.type==='boss-windup' && e.attack==='sweep'));
  assert.ok(p.hp<100);
  pos(p,FOUNTAINS[0]);advance(s,7);
  assert.equal(r.state,'travel');assert.equal(r.hp,7200);
  pos(p,place('pit-top'));assert.equal(damageField(s,r,200,p),0);
  advance(s,36);assert.equal(r.pit,'bottom');assert.equal(r.state,'idle');assert.ok(Math.hypot(r.x-place('pit-bottom').x,r.z-place('pit-bottom').z)<.01);
});
test('Roshan completes his committed attack when its last attacker crosses the pit apron',()=>{
  // The top pit entry line is the eye-level browser witness. At 10.98 m from
  // home its operator still stands within six metres of the advancing Roshan.
  for(const attack of ['sweep','slam']) {
    const s=fixture(), [attacker,witness]=s.players;
    tick(s,481);
    const boss=entity(s,'boss','roshan'),home={x:boss.x,z:boss.z};
    const dx=7.231914344987545,dz=3.420440747442258;
    const approach=r=>pos(attacker,home,r*dx/8,r*dz/8);
    approach(8);
    assert.ok(damageField(s,boss,34,attacker)>0);
    for(let frame=0;frame<600 && boss.windup!==attack;frame++)advance(s,1/64);
    assert.equal(boss.windup,attack);
    const wind=s.events.findLast(e=>e.type==='boss-windup'), duration=attack==='slam'?1.2:.8;
    assert.ok(Math.abs(wind.duration-duration)<1e-6);
    const facing=boss.yaw,hp=attacker.hp;
    approach(10.98);
    assert.ok(canStand(attacker.x,attacker.z,.34));
    assert.equal(damageField(s,boss,1,attacker),0);
    const range=Math.hypot(attacker.x-boss.x,attacker.z-boss.z);
    assert.ok(range>3.2 && (attack==='sweep'||range<6),attack+' range '+range);
    // The unengaged witness is in range but behind the committed swing.
    pos(witness,boss,-.5*Math.sin(facing),.5*Math.cos(facing));
    const vacated=s.time+1/64;
    advance(s,duration-1/64);
    assert.equal(boss.windup,attack);
    assert.equal(attacker.hp,hp);
    advance(s,2/64);
    assert.equal(boss.windup,'');
    const impacts=s.events.filter(e=>e.type==='boss-impact'&&e.t>wind.t);
    assert.equal(impacts.length,1);assert.equal(impacts[0].attack,attack);
    assert.ok(impacts[0].t>=wind.t+duration-1e-8 && impacts[0].t<wind.t+duration+1/64);
    assert.equal(attacker.hp,hp-(attack==='slam'?35:0));
    assert.equal(witness.hp,100-(attack==='slam'?35:0));
    assert.equal(boss.yaw,facing);
    tick(s,vacated+6-1/64);assert.equal(boss.state,'engaged');
    tick(s,vacated+6);assert.equal(boss.state,'return');
    advance(s,4);assert.equal(boss.state,'idle');assert.equal(boss.hp,boss.maxHp);
    assert.equal(s.events.filter(e=>e.type==='boss-windup'&&e.t>wind.t).length,0);
  }
});
test('Tormentor charges only from inside, splits a capped pulse and alternates sites',()=>{
  const s=fixture(),[a,b]=s.players;
  tick(s,885);assert.ok(s.events.some(e=>e.type==='chasm_priming'));
  tick(s,900);
  const tor=entity(s,'boss','tormentor');
  assert.equal(tor.pit,'bottom');assert.equal(damageField(s,tor,10,a),0);
  pos(a,tor,1);pos(b,tor,-1);damageField(s,tor,100,a);advance(s,2.01);
  assert.equal(a.hp,90);assert.equal(b.hp,90);
  damageField(s,tor,1000,a);advance(s,2.01);assert.equal(a.hp,65);
  pos(a,FOUNTAINS[0]);pos(b,FOUNTAINS[1]);advance(s,9);
  assert.equal(tor.hp,3600);assert.equal(tor._bucket,0);
  pos(a,tor);damageField(s,tor,4000,a);tick(s,s.time);
  assert.ok(entity(s,'pickup','horn'));const next=s._field.tormentorAt;
  tick(s,next);assert.equal(entity(s,'boss','tormentor').pit,'top');
});
test('Horn use and gate arrival can resolve on exactly the same wave boundary, dropped Horn keeps expiry',()=>{
  const s=fixture(),[a,b]=s.players;
  pos(a,place('gate-top'));b.hornUntil=55;
  a.input.recall=false;a.input.interact=true;b.input.useItem=false;
  tick(s,27);advance(s,1);b.input.useItem=true;tick(s,28);
  assert.ok(entity(s,'site','gate'));assert.equal(s.field.find(e=>e.id==='site-gate-bottom').flareUntil,30);
  advance(s,2);assert.deepEqual(s.hornWaves[1],{top:true,mid:true,bottom:true});
  assert.ok(Math.hypot(a.x-place('gate-bottom').x,a.z-place('gate-bottom').z)<4);
  assert.equal(a.gateUntil,42);assert.equal(b.hornUntil,0);
  b.input={};b.hornUntil=50;b.hp=0;onFieldDeath(s,b);
  let horn=entity(s,'pickup','horn');assert.equal(horn.carriedExpiry,50);
  pos(a,horn);tick(s,31);advance(s,.75);assert.equal(a.hornUntil,50);
});
test('gate and recall channels interrupt on damage, release, disconnect, occupied exit',()=>{
  const s=fixture(),[p,b]=s.players;
  pos(p,place('gate-top'));p.input.interact=true;
  tick(s,50);assert.ok(p.fieldChannel);p.lastDamaged=51;tick(s,51);assert.equal(p.fieldChannel,null);
  tick(s,52);p.connected=false;tick(s,53);assert.equal(p.fieldChannel,null);
  p.connected=true;p.input.interact=false;p.input.recall=true;tick(s,54);assert.equal(p.fieldChannel.action,'recall');
  p.input.recall=false;tick(s,55);assert.equal(p.fieldChannel,null);
  p.input.recall=true;tick(s,56);advance(s,6);assert.ok(Math.hypot(p.x-FOUNTAINS[0].x,p.z-FOUNTAINS[0].z)<4);assert.equal(p.recallUntil,152);
  pos(p,place('gate-top'));p.input={interact:true};p.gateUntil=0;
  const gate=place('gate-bottom');
  const blockers=[[0,2.6],[-2.2,2.1],[2.2,2.1],[0,-2.6],[-2.6,0],[2.6,0]].map(([dx,dz],i)=>({...b,id:'block'+i,input:{},x:gate.x+dx,z:gate.z-dz}));
  s.players.push(...blockers);tick(s,70);advance(s,3);
  assert.equal(p.x,place('gate-top').x);assert.equal(p.gateUntil,0);assert.ok(s.events.some(e=>e.type==='travel_blocked'));
});
test('camps produce one shared finite ammo drop, then delay respawn while footprint occupied',()=>{
  const s=fixture(),[p,other]=s.players,home=place('camp-medium-top');
  tick(s,60);const site=s.field.find(e=>e.id==='site-'+home.id);assert.equal(site._pack.length,2);
  pos(p,home);p.sidearm.reserve=0;
  for(const member of site._pack)damageField(s,member,5000,p);
  tick(s,60);const loot=entity(s,'pickup','ammo');assert.equal(loot.charge,2);
  p.input.interact=true;tick(s,61);advance(s,2);
  assert.equal(p.sidearm.reserve,15);assert.equal(loot.charge,1);
  pos(other,home);other.sidearm.reserve=0;other.input.interact=true;advance(s,1);
  assert.equal(other.sidearm.reserve,15);assert.ok(!entity(s,'pickup','ammo'));
  pos(other,FOUNTAINS[other.team]);
  tick(s,120);assert.equal(site.nextAt,125);
  pos(p,FOUNTAINS[0]);tick(s,125);assert.equal(site._pack.length,2);
});
test('river cycle, touched supply cap, lotus area contest and watcher decay',()=>{
  const s=fixture(),[a,b]=s.players;
  tick(s,0);const supply=s.field.find(e=>e.id==='site-bounty-top');
  pos(a,supply);tick(s,.1);assert.equal(supply.charge,1);a.sidearm.reserve=3;tick(s,.2);assert.equal(a.sidearm.reserve,18);assert.equal(supply.charge,0);
  pos(a,place('rune-top'));a.hp=60;tick(s,120);assert.equal(a.hp,80);
  tick(s,345);assert.equal(s.field.find(e=>e.id==='site-rune-top').preview,'haste');
  tick(s,360);assert.equal(a.hasteUntil,368);
  pos(a,place('lotus-top'));tick(s,361);advance(s,1);pos(b,a);advance(s,1.1);assert.equal(a.lotus,undefined);
  pos(b,FOUNTAINS[1]);advance(s,2);assert.ok(a.lotus);
  pos(a,place('watcher-top'));a.hp=80;a.input.useItem=true;tick(s,366);advance(s,2);assert.equal(a.hp,100);assert.equal(a.lotus,false);
  a.input={interact:true};pos(b,a,3);tick(s,369);advance(s,5);
  const watch=s.field.find(e=>e.id==='site-watcher-top');assert.equal(watch.owner,0);assert.ok(s.events.some(e=>e.type==='watcher_signal'));
  a.input={};b.input.interact=true;pos(b,a);tick(s,375);advance(s,2);assert.equal(watch.owner,-1);assert.equal(watch.darkUntil,407);
});
test('Wisdom shrine yields timed team-only snapshots of opposing creep segments',()=>{
  const s=fixture(),p=s.players[0];
  s.creeps=[{team:1,lane:'mid',hp:80,...LANES.mid[7]}];
  pos(p,place('shrine-top'));tick(s,420);advance(s,3);
  const e=s.events.find(e=>e.type==='shrine_snapshot');assert.equal(e.team,0);assert.equal(e.lanes.mid,7);assert.equal(e.ends-e.at,8);
  assert.equal(e.lanes.top,null);
  tick(s,e.ends);assert.equal(s._field.snapshots[0],null);
});

test('fallen Horn and Aegis use walkable ground at gates, pit lips, approaches and courtyards',()=>{
  const anchors=[...LANDMARKS.filter(v=>['gate','chasm','pit','rune'].includes(v.kind)),...SOCKETS];
  for(const path of Object.values(LANES))anchors.push(laneAt(path,21),laneAt([...path].reverse(),21));
  for(const site of anchors) {
    const s=fixture(),[p]=s.players;
    pos(p,site);p.hp=0;p.aegisUntil=60;p.hornUntil=42;
    onFieldDeath(s,p);
    const horn=entity(s,'pickup','horn'),mark=entity(s,'pickup','reform');
    assert.ok(mark?.bearer===p.id && horn?.carriedExpiry===42,site.id);
    for(const drop of [horn,mark]){
      assert.ok(canStand(drop.x,drop.z));assert.ok(Math.hypot(drop.x-p.x,drop.z-p.z)<=3);
    }
    tick(s,3);assert.equal(p.hp,50);assert.equal(p.rearmUntil,5);
  }
});
test('Watcher suppresses anonymous movement signals behind an active smoke volume',()=>{
  const s=fixture(),[a,b]=s.players;
  const site=s.field.find(v=>v.type==='watcher');
  pos(a,site);a.y=site.y;pos(b,site,3);b.y=site.y;a.input.interact=true;
  tick(s,5);advance(s,2);
  s.effects.push({id:'smoke',kind:'smoke',x:(site.x+b.x)/2,y:site.y+1.6,z:site.z,burstAt:7,ends:20});
  advance(s,6);
  assert.ok(!s.events.some(e=>e.type==='watcher_signal'));
  s.effects=[];advance(s,3);
  const e=s.events.find(e=>e.type==='watcher_signal');assert.equal(e.team,a.team);assert.equal(e.ends-e.t,2);
  assert.ok(!Object.hasOwn(e,'target'));
});

test('every registered clearing spawns its complete pack on valid ground at the first minute',()=>{
  const s=fixture();tick(s,60);
  for(const camp of s.field.filter(v=>v.kind==='site' && v.type==='camp')){
    const profile=NEUTRAL_PROFILES[camp.tier];
    assert.equal(camp._pack?.length,profile.packSize,camp.id);
    for(const mob of camp._pack)assert.ok(canStand(mob.x,mob.z,profile.radius),camp.id);
  }
});
