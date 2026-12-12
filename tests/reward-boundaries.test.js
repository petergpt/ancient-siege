import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,stepGame,setInput,snapshot} from '../game/core.js';
import {DEFENDER_GATES,FOUNTAINS,LANES,LANDMARKS,SOCKETS,canStand,heightAt,laneAt} from '../game/map.js';
import {sightClear} from '../game/combat.js';

const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const site=id=>LANDMARKS.find(a=>a.id===id);
const offset=(a,dx,dz)=>({x:a.x+dx,z:a.z+dz});
const pickups=(g,kind)=>g.field.filter(o=>o.kind==='pickup'&&o.type===kind&&!o.taken);
const step=(g,n)=>{for(let i=0;i<n;i++)stepGame(g);};
const chasmStairs={top:offset(site('chasm-top'),-5,7.25),bottom:offset(site('chasm-bottom'),3.25,-7.75)};
function moveFixture(p,to){
  Object.assign(p,{x:to.x,y:heightAt(to.x,to.z),z:to.z,vx:0,vz:0,vy:0,lift:0,grounded:true});
}
function send(g,p,fields){
  assert.ok(setInput(g,p.id,{seq:(p.input?.seq??0)+1,...fields}));
}
function standingNear(g,p,goal,limit=1.8){
  for(let n=0;n<=Math.ceil(limit*10);n++){
    const r=Math.min(limit,n/10),directions=n?48:1;
    for(let i=0;i<directions;i++){
      const a=i*2*Math.PI/directions,v=offset(goal,r*Math.cos(a),r*Math.sin(a));
      if(canStand(v.x,v.z,.36,g.structures,p.team))return v;
    }
  }
  throw Error('No reachable interaction point near '+JSON.stringify(goal));
}
function claim(g,p,item){
  moveFixture(p,standingNear(g,p,item));
  send(g,p,{interact:true});step(g,1);
  assert.equal(p.fieldChannel?.id,item.id,'use the real reward pickup, including at gates');
  const {start,end}=p.fieldChannel;assert.equal(end-start,.75);
  step(g,47);assert.ok(pickups(g,item.type).some(o=>o.id===item.id));
  step(g,1);assert.ok(!pickups(g,item.type).some(o=>o.id===item.id));
  send(g,p,{});return {start,end};
}
function equipped(team){
  const g=createGame({mode:'practice',seed:742}),p=g.players[team?7:2],enemy=g.players[team?2:7];
  for(const q of g.players)q.bot=false;
  send(g,p,{buy:'rifle'});step(g,1);assert.equal(p.primary?.id,'rifle');
  // Arrange the boss clock and final damage. The actual simulation creates both
  // pickups, adjudicates their 48-tick channels, and handles the later death.
  g.time=900-1/64;
  // No previous waves exist in this arranged clock. Isolate the pickup from
  // base fire for its five-second traversal observation, retaining all solids.
  g.nextWave=930;
  for(const b of g.structures)if(b.type==='tower')b.nextShot=910;
  step(g,1);
  for(const [type,item] of [['roshan','aegis'],['tormentor','horn']]){
    const boss=g.field.find(v=>v.kind==='boss'&&v.type===type);
    assert.ok(boss);
    moveFixture(p,standingNear(g,p,boss));
    assert.equal(g.damage(boss,boss.hp,p),boss.maxHp);
    const [drop]=pickups(g,item);
    assert.equal(drop.expires-g.time,20);
    const c=claim(g,p,drop);
    assert.equal(p[item+'Until'],c.end+(item==='aegis'?120:60));
  }
  return {g,p,enemy};
}

const boundaries=[];
for(const side of ['top','bottom']){
  const sign=side==='top'?1:-1;
  boundaries.push(
    [side+' Twin Gate',site('gate-'+side)],
    [side+' Twin Gate exit',offset(site('gate-'+side),0,2.6*sign)],
    [side+' Roshan entrance',offset(site('pit-'+side),6*sign,4*sign)],
    [side+' Tormentor stair approach',chasmStairs[side]],
    [side+' river crossing',site('rune-'+side)]
  );
}
for(const team of [0,1]){
  const name=team?'Dire':'Radiant';
  boundaries.push([name+' courtyard',SOCKETS[team]],[name+' fountain approach',FOUNTAINS[team]]);
  for(const [lane,path] of Object.entries(LANES))boundaries.push([name+' '+lane+' high-ground approach',laneAt(team?[...path].reverse():path,21)]);
}
for(const [i,gate] of DEFENDER_GATES.entries())boundaries.push(['defender passage '+i,gate.middle]);
const invalid=[
  ['north Twin Gate outer edge',0,offset(site('gate-top'),-7,-5)],
  ['south Twin Gate outer edge',1,offset(site('gate-bottom'),-7,4.5)],
  ...[[-4.25,2.5,1],[4.75,-7,0],[-1.5,5.5,1],[-4.75,-6.5,0]]
    .map(([dx,dz,team],i)=>['outer edge of defender passage '+i,team,offset(DEFENDER_GATES[i].middle,dx,dz)])
];

function verifyBoundary(t,label,team,goal,forbidden=false){
  const {g,p,enemy}=equipped(team),expiry=p.hornUntil;
  const death=forbidden?goal:standingNear(g,p,goal);
  assert.equal(canStand(death.x,death.z,.36,g.structures,p.team),!forbidden);
  moveFixture(p,death);const at=g.time;
  assert.equal(g.damage(p,p.hp,enemy),100);
  assert.equal(p.hp,0);assert.equal(p.deaths,1);assert.equal(p.aegisUntil,0);assert.equal(p.hornUntil,0);
  const [mark]=pickups(g,'reform'),horn=pickups(g,'horn')[0];
  assert.ok(mark,'a faction-valid standing point within 3 m must allow reform');
  assert.ok(horn,'death must drop the unexpired Horn');
  assert.equal(horn.carriedExpiry,expiry);assert.equal(horn.expires,expiry);assert.equal(mark.bearer,p.id);
  assert.equal(mark.expires,at+3);assert.equal(p.reviveAt,at+3);
  assert.equal(horn.x,mark.x);assert.equal(horn.z,mark.z);assert.equal(mark.y,heightAt(mark.x,mark.z));
  assert.ok(dist(mark,death)<=3+1e-9);assert.ok(canStand(mark.x,mark.z,.36,g.structures,p.team));
  if(!forbidden)assert.ok(dist(mark,death)<1e-9);
  for(const viewer of [p,enemy])assert.ok(snapshot(g,viewer.id).field.some(v=>v.id===mark.id));
  const c=claim(g,enemy,horn);assert.equal(enemy.hornUntil,expiry);
  step(g,142);assert.equal(p.hp,0);assert.equal(g.time,at+3-1/64);step(g,1);
  assert.equal(p.hp,50);assert.equal(p.weapon,'pistol');assert.equal(p.primary,null);assert.deepEqual(p.utility,[]);
  assert.equal(p.protectionUntil,0);assert.equal(p.rearmUntil,g.time+2);assert.equal(dist(p,mark),0);
  assert.equal(pickups(g,'reform').length,0);assert.equal(pickups(g,'horn').length,0);
  assert.equal(g.events.filter(e=>e.type==='aegis_revived'&&e.actor===p.id).length,1);
  t.diagnostic(JSON.stringify({boundary:label,team,holder:p.id,secondHolder:enemy.id,death:[death.x,death.z],drop:[mark.x,mark.y,mark.z],
    offset:dist(mark,death),deathAt:at,hornClaim:c,hornExpiry:expiry,revivedAt:g.time,hp:p.hp,rearmUntil:p.rearmUntil}));
}
for(const [name,goal] of boundaries)for(const team of [0,1]){
  // The opposing fountain volume forbids reform. Its bounded fallback is
  // exercised separately, outside this matrix of traversable approaches.
  if(name===(team?'Radiant':'Dire')+' fountain approach')continue;
  test((team?'Dire':'Radiant')+' bearer reforms while the opposing operator claims the Horn at '+name,t=>verifyBoundary(t,name,team,goal));
}
for(const [name,team,goal] of invalid)test('forbidden death finds the remaining walkable strip at '+name,t=>verifyBoundary(t,name,team,goal,true));

for(const [team,side] of [[0,'top'],[1,'bottom']]){
  test('a real pistol finishes the '+side+' chasm stair bearer and the revived sidearm can fire during rearm',t=>{
    const {g,p,enemy}=equipped(team),stairs=chasmStairs[side];
    moveFixture(p,stairs);
    const grade=Math.hypot(heightAt(p.x+.35,p.z)-heightAt(p.x-.35,p.z),heightAt(p.x,p.z+.35)-heightAt(p.x,p.z-.35))/.7;
    assert.ok(grade>.8,'fixture must be on the registered incline');
    const target={x:p.x,z:p.z,y:p.y+1.1};
    let firingPoint;
    for(let i=0;i<32&&!firingPoint;i++){
      const a=i*Math.PI/16,v=offset(p,2.8*Math.cos(a),2.8*Math.sin(a));
      if(canStand(v.x,v.z,.36,g.structures,enemy.team)&&sightClear(g,{...v,y:heightAt(v.x,v.z)+1.62},target))firingPoint=v;
    }
    assert.ok(firingPoint);moveFixture(enemy,firingPoint);
    // Isolate the finishing shot with a one-HP bearer. Input resolves the ray,
    // weapon drop, death, ground marker and subsequent sidearm through the game.
    g.damage(p,p.hp-1,enemy);
    send(g,enemy,{fire:true,yaw:Math.atan2(p.x-enemy.x,enemy.z-p.z),pitch:Math.atan2(target.y-enemy.y-1.62,dist(p,enemy))});
    step(g,1);send(g,enemy,{});
    assert.equal(p.hp,0);
    assert.ok(g.events.some(e=>e.type==='shot'&&e.actor===enemy.id&&e.weapon==='pistol'));
    assert.ok(g.events.some(e=>e.type==='elimination'&&e.target===p.id&&e.actor===enemy.id));
    assert.equal(g.effects.filter(e=>e.kind==='drop'&&e.weapon==='rifle').length,1);
    const at=g.time,mark=pickups(g,'reform')[0];
    assert.deepEqual([mark.x,mark.z],[p.x,p.z]);
    step(g,192);assert.equal(p.hp,50);assert.equal(g.time,p.rearmUntil-2);
    const mag=p.sidearm.mag;
    send(g,p,{fire:true,yaw:Math.atan2(enemy.x-p.x,p.z-enemy.z),pitch:Math.atan2(enemy.y+1.1-p.y-1.62,dist(p,enemy))});
    step(g,1);
    assert.equal(p.sidearm.mag,mag-1);assert.ok(g.time<p.rearmUntil);
    const firedAt=g.time;
    send(g,p,{interact:true});step(g,1);assert.equal(p.fieldChannel,null);assert.equal(p.hornUntil,0);
    g.damage(p,100,enemy);assert.equal(p.reforming,false);assert.equal(pickups(g,'reform').length,0);
    assert.ok(g.effects.filter(e=>e.kind==='drop'&&e.weapon==='rifle').length<=1);
    t.diagnostic(JSON.stringify({boundary:side+' chasm stair firearm',team,grade,deathAt:at,revivedAt:at+3,sidearmFiredAt:firedAt}));
  });
  test('no legal point within 3 m of the opposing fountain sends the '+side+' Aegis bearer through normal respawn',()=>{
    const {g,p,enemy}=equipped(team);
    moveFixture(p,FOUNTAINS[enemy.team]);g.damage(p,p.hp,enemy);
    const due=p.respawnAt;
    assert.equal(p.aegisUntil,0);assert.ok(!p.reforming);assert.equal(pickups(g,'reform').length,0);
    step(g,192);assert.equal(p.hp,0);
    while(g.time<due)step(g,1);
    assert.equal(p.hp,100);assert.ok(dist(p,FOUNTAINS[p.team])<4);
  });
}
