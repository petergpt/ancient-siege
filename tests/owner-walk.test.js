import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOwnerWalk} from '../client/owner-walk.js';
import {createFireTrigger} from '../client/fire-trigger.js';
import {viewedOperator} from '../client/perspective.js';
import {createGame,setInput,stepGame,snapshot} from '../game/core.js';
import {canStand,DEFENDER_GATES,FOUNTAINS,heightAt} from '../game/map.js';

const dt=1/64,tickMs=1000*dt;
const zero={mx:0,mz:0,yaw:0,walk:false,crouch:false},forward={...zero,mz:1};
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const own=s=>s.players.find(p=>p.id==='p0');
function fixture(x=-17.75,z=14.75){
  const g=createGame({mode:'private',seed:4350}),p=g.players[0];
  for(const other of g.players)other.bot=false;
  Object.assign(g,{phase:'live',tick:5440,time:60,nextWave:99,waveNumber:2});
  Object.assign(p,{x,y:heightAt(x,z),z,yaw:0,pitch:0,vx:0,vz:0,lift:0,grounded:true});
  const state=()=>({...snapshot(g,p.id),ack:p.ack??-1,matchId:'walk-test',mode:'private',paused:false});
  const advance=(command={})=>{
    assert(setInput(g,p.id,{...zero,...command,seq:p.input.seq+1}));stepGame(g,dt);
    return state();
  };
  return {g,p,state,advance};
}
const command=(seq,sent,axes)=>({seq,sent,axes});
function initialized(s){
  const walk=createOwnerWalk();const p=own(s);
  walk.receive(s,p,0,undefined);
  assert(dist(walk.sample(s,p,0,[],zero),p)<1e-9);
  return walk;
}

test('first grounded draw accelerates immediately against the same authoritative input on a slope',()=>{
  const f=fixture(-13.5,-15.5),s=f.state(),p=own(s),walk=initialized(s);
  const input=command((p.ack??0)+1,0,forward);
  let before=p;
  for(let i=1;i<=4;i++){
    const auth=own(f.advance(forward));
    const view=walk.sample(s,p,i*tickMs,[input],forward);
    assert(dist(before,view)>0,'movement begins with the next draw');
    assert(dist(view,auth)<1e-6,'exact first accelerated authority ticks');
    assert(Math.abs(view.y-heightAt(view.x,view.z))<1e-6,'instantaneous ground at the displayed X/Z');
    before={...view};
  }
  assert(before.y!==p.y);
});

test('one receipt and repeated sampling of the same draw do not integrate movement twice',()=>{
  const f=fixture(),s=f.state(),p=own(s),walk=initialized(s);
  const pending=[command((p.ack??0)+1,0,forward)];
  const a=walk.sample(s,p,2*tickMs,pending,forward);
  const b=walk.sample(s,p,2*tickMs,pending,forward);
  assert.deepEqual(b,a);
  const fresh=f.advance(forward),q=own(fresh);
  walk.receive(fresh,q,2*tickMs,pending[0]);
  const x=walk.sample(fresh,q,2*tickMs,[],forward);
  const y=walk.sample(fresh,q,2*tickMs,[],forward);
  assert.deepEqual(x,y);
});

test('remeasured authoritative positions on opposite sides of mid-planks always present a legal capsule',()=>{
  const f=fixture(-12.1,4.7),s=f.state(),p=own(s),walk=initialized(s);
  const old=walk.sample(s,p,0,[],zero);
  f.p.z=3.5;f.p.y=heightAt(f.p.x,f.p.z);
  const correction=f.advance(zero),q=own(correction);
  assert(canStand(q.x,q.z,.34,correction.structures,q.team));
  assert(dist(old,q)>1&&dist(old,q)<2.5);
  walk.receive(correction,q,tickMs,command(q.ack,0,zero));
  let rendered;
  for(let t=1;t<=16;t++){
    rendered=walk.sample(correction,q,t*tickMs,[],zero);
    assert(canStand(rendered.x,rendered.z,.34,correction.structures,q.team),'a reconciled body entered the panel');
  }
  assert(dist(rendered,q)<.02,'settles on the authority side');
});

test('reset on a seat/life discontinuity adopts the fresh seat pose without carrying motion, aim or trigger',()=>{
  const f=fixture(),s=f.state(),p=own(s),walk=initialized(s);
  const trigger=createFireTrigger();
  trigger.observe(p);trigger.present(p);trigger.press('Mouse0');
  assert(trigger.held);
  walk.sample(s,p,50,[command((p.ack??0)+1,0,forward)],{...forward,fire:true});
  f.p.hp=0;f.p.deaths++;f.p.spectating='p1';
  const dead=f.state(),r=own(dead);trigger.observe(r);
  assert(!trigger.held);assert.equal(viewedOperator(dead,r).id,'p1');
  walk.reset();
  Object.assign(f.p,{hp:100,x:-8,z:-4,y:heightAt(-8,-4),vx:0,vz:0});
  const next=f.advance(),returned=own(next);
  walk.receive(next,returned,600,undefined);
  const after=walk.sample(next,returned,600,[],zero);
  assert(dist(after,returned)<1e-9);
  assert.deepEqual(walk.sample(next,returned,600,[],zero),walk.sample(next,returned,600,[],{...zero,yaw:2,fire:true,firePress:40}));
  trigger.observe(returned);assert(!trigger.held);
  trigger.press('Mouse0');assert(!trigger.held);
  trigger.present(returned);trigger.press('Mouse0');assert(trigger.held);
});

test('a ground draw at a fraction of a tick cannot creep into the legal gap beside a rejected full wall step',()=>{
  const f=fixture(-13.2,6.2);
  let s;for(let i=0;i<88;i++)s=f.advance(forward);
  const p=own(s),w=createOwnerWalk();
  assert(Math.abs(p.vz)>4.7,'wall keeps the authority intent velocity');
  w.receive(s,p,0,command(s.ack,0,forward));
  for(let n=0;n<=30;n++){
    const v=w.sample(s,p,n*1000/60,[],forward);
    assert(dist(v,p)<1e-8,'the whole accepted move was zero');
  }
});

test('a long receipt gap caps the last known motion, and a rollback drops stale command history',()=>{
  const f=fixture(),s=f.state(),p=own(s),w=initialized(s);
  const seq=s.ack+2,held=command(seq,0,forward);
  const early=w.sample(s,p,120,[held],forward);
  const stop=w.sample(s,p,250,[held],forward);
  const later=w.sample(s,p,900,[held],forward);
  assert(dist(early,stop)>.05);assert.deepEqual(stop,later);
  const old={...s,tick:s.tick-3,time:s.time-3/64,ack:seq};
  w.receive(old,p,925,held);
  assert(dist(w.sample(old,p,945,[held],forward),p)<1e-9);
  assert(dist(w.sample(old,p,960,[held,command(seq+1,945,forward)],forward),p)>0);
});

test('a walking prediction sample cannot consume ammo, rotate the shot or create a second discharge',()=>{
  const f=fixture(),{g,p}=f,t=g.players[5],s0=f.state(),w=initialized(s0);
  Object.assign(t,{x:p.x,z:p.z-4.4,y:heightAt(p.x,p.z-4.4),hp:100,protectionUntil:-99});
  for(let i=1;i<=40;i++){
    const input=i<=20?forward:zero;
    const s=f.advance(input),a=own(s);
    w.receive(s,a,i*tickMs,command(s.ack,(i-1)*tickMs,input));
    w.sample(s,a,i*tickMs+7,[],{...input,fire:true});
  }
  const gun=p[p.slot],before=gun.mag;
  assert(!g.events.some(e=>e.type==='shot'&&e.actor===p.id));
  const t0=g.tick,press=p.input.seq+1;
  const s=f.advance({fire:true,firePress:press,firePressTick:t0});
  const shot=s.events.find(e=>e.type==='shot'&&e.actor===p.id),hit=s.events.find(e=>e.type==='hit'&&e.target===t.id);
  assert(shot&&hit&&hit.actor===p.id);
  assert.equal(shot.tick,t0+1);assert.equal(shot.x,p.x);assert.equal(shot.z,p.z);
  assert.equal(gun.mag,before-1);assert(t.hp<100);
  assert(s.players.find(v=>v.id===t.id).hp===t.hp);
  assert(snapshot(g,t.id).events.some(e=>e.id===shot.id&&e.actor===p.id));
  for(let i=1;i<=32;i++)f.advance();
  assert.equal(g.events.filter(e=>e.type==='shot'&&e.actor===p.id).length,1);
});

test('walk, crouch, expiring haste and diagonal braking use the authoritative 64 Hz velocity changes',()=>{
  for(const axes of [{...forward,walk:true},{...forward,crouch:true},{...forward,mx:1}]){
    const f=fixture();f.p.hasteUntil=f.g.time+.125;
    const s=f.state(),p=own(s),w=initialized(s);
    const held=command(1,0,axes),released=command(2,.125*1000,zero);
    for(let tick=1;tick<=15;tick++){
      const input=tick<=8?axes:zero,pending=tick<=8?[held]:[held,released];
      const view=w.sample(s,p,tick*tickMs,pending,input),auth=own(f.advance(input));
      assert(dist(view,auth)<1e-7,'authority alignment at input/haste boundary '+tick);
    }
  }
});

test('a live opponent fountain halts the projected body at the same tick as the authority',()=>{
  const f=fixture(78.26506024096386,-62.913253012048195);
  let s=f.state(),p=own(s),w=initialized(s),previous=p,lastAllowed;
  for(let i=1;i<=40;i++){
    const axes={...forward},entry=command(i,(i-1)*tickMs,axes);
    const view=w.sample(s,p,i*tickMs,[entry],axes);
    const next=f.advance(axes),auth=own(next);
    assert(dist(view,auth)<1e-7);
    if(i>1&&dist(previous,auth)<1e-8)lastAllowed=auth;
    previous=auth;
    w.receive(next,auth,i*tickMs,entry);s=next;p=auth;
  }
  assert(lastAllowed&&Math.abs(lastAllowed.vz)<1e-8);
});

test('same-tick live receipts during a brief clock hold cannot add a movement burst after regular simulation resumes',()=>{
  const f=fixture(),s0=f.state(),w=initialized(s0),hold=160;
  const p0=own(s0);
  for(let ms=50;ms<=hold;ms+=50)w.receive(s0,p0,ms,undefined);
  const unsent=[];
  let wire=s0,previous={...p0};
  for(let i=1;i<=84;i++){
    const input=i<53?zero:forward,start=hold+(i-1)*tickMs;
    const entry=command(i,start,input);
    unsent.push(entry);
    const auth=f.advance(input),now=start+tickMs;
    if(i%3===0){
      wire=auth;
      const accepted=unsent.at(-1);unsent.length=0;
      w.receive(wire,own(wire),now,accepted);
    }
    const body=w.sample(wire,own(wire),now,unsent,input);
    assert(dist(previous,body)<=4.8*dt+.001,'a freeze overpredicted a permitted movement tick');
    assert(dist(body,own(auth))<.02,'stale clock phase still advances the camera before the authority');
    previous={...body};
  }
});

function checkGait(s, owner, axes, expectedRate, expectedTravelRate=expectedRate){
  const projected={...s,players:[owner]};
  const walk=initialized(projected);
  const pending=[command(1,0,axes)];
  const initial=structuredClone(owner);
  for(const fraction of [0,1/16,.25,.5,.75,1]){
    const at=fraction*tickMs;
    const pose=walk.sample(projected,owner,at,pending,axes);
    assert.ok(Math.abs(pose.gaitSpeed-expectedRate)<1e-8,
      'gait '+pose.gaitSpeed+' at fraction '+fraction+', expected '+expectedRate);
    assert.ok(Math.abs(dist(pose,owner)-expectedTravelRate*at/1000)<1e-8);
    assert.deepEqual(walk.sample(projected,owner,at,pending,axes),pose);
  }
  assert.deepEqual(owner,initial,'sampling and the zero-span probe leave the recipient unchanged');
}

test('gait uses the permitted whole-tick path at timber, including the contact fraction and a glancing diagonal',()=>{
  const s=fixture(-12.1,4.625).state(),p={...own(s),vx:0,vz:-4.8};
  const diagonal=4.8/Math.SQRT2;
  checkGait(s,p,forward,0);
  // A reversal does not erase the stored inward momentum on the first tick.
  checkGait(s,p,{...forward,mz:-1},0);
  checkGait(s,{...p,vx:diagonal,vz:-diagonal},{...forward,mx:1},diagonal);
  checkGait(s,{...p,vz:4.8},{...forward,mz:-1},4.8);
});

test('unrestricted gait keeps received cadence through acceleration and braking, with the original predicted travel',()=>{
  const s=fixture().state(),p=own(s);
  checkGait(s,{...p,vx:0,vz:0},forward,0,(4.8/.18)*dt);
  checkGait(s,{...p,vx:0,vz:-4.8},zero,4.8,4.8-(4.8/.12)*dt);
  checkGait(s,{...p,vx:0,vz:-4.8},forward,4.8);
});

test('the same defender doorway limits hostile gait and admits allied gait on either side of the map',()=>{
  const s=fixture().state();
  for(const gate of DEFENDER_GATES){
    const dx=gate.alongX?0:1,dz=gate.alongX?1:0;
    const x=gate.middle.x-.5*dx,z=gate.middle.z-.5*dz;
    const p={...own(s),x,y:heightAt(x,z),z,vx:4.8*dx,vz:4.8*dz};
    const axes={...forward,yaw:Math.atan2(dx,-dz)};
    checkGait(s,{...p,team:gate.team},axes,4.8);
    checkGait(s,{...p,team:1-gate.team},axes,0);
  }
});

test('gait follows the visible living neutral torso, its tangent and escape, then clears on defeat',()=>{
  const s=fixture().state(),p={...own(s),vx:0,vz:-4.8},diag=4.8/Math.SQRT2;
  const solid={id:'hard-torso',kind:'neutral',type:'hard',x:p.x,y:heightAt(p.x,p.z-1.15),z:p.z-1.15,hp:100};
  const blocks={...s,field:[solid]};
  checkGait(blocks,p,forward,0);
  checkGait(blocks,{...p,vx:diag,vz:-diag},{...forward,mx:1},diag);
  checkGait(blocks,{...p,vz:4.8},{...forward,mz:-1},4.8);
  checkGait({...s,field:[{...solid,hp:0}]},p,forward,4.8);
});

test('the opposing fountain veto limits gait even when the short fractional displacement would fit',()=>{
  const enemy=FOUNTAINS[1],s=fixture(enemy.x,enemy.z+7.02).state();
  checkGait(s,{...own(s),team:0,vx:0,vz:-4.8},forward,0);
});

test('gait stops exactly at the frozen horizon and ignores correction, death, clock hold and reset',()=>{
  const s=fixture().state(),p={...own(s),vx:0,vz:-4.8},walk=initialized(s);
  const held=[command(1,0,forward)];
  assert.equal(walk.sample(s,p,249,held,forward).gaitSpeed,4.8);
  const stopped=walk.sample(s,p,250,held,forward);
  assert.equal(stopped.gaitSpeed,0);
  assert.deepEqual(walk.sample(s,p,900,held,forward),stopped);
  assert.equal(walk.sample({...s,paused:true},p,15,held,forward).gaitSpeed,0);
  assert.equal(walk.sample(s,{...p,hp:0},15,held,forward).gaitSpeed,0);
  const airborne=walk.sample(s,{...p,grounded:false},15,held,forward);
  assert.equal(airborne.gaitSpeed,0);
  assert.ok(dist(airborne,p)>.05,'airborne planar prediction is preserved');

  const corrected={...s,tick:s.tick+1,ack:1};
  const newOwner={...p,x:p.x+1.25,vx:0,vz:0};
  walk.receive(corrected,newOwner,tickMs,command(1,0,zero));
  const rebased=walk.sample(corrected,newOwner,tickMs,[],zero);
  assert.equal(dist(rebased,newOwner),0);assert.equal(rebased.gaitSpeed,0);
  walk.receive(corrected,p,tickMs+50,command(2,tickMs,forward));
  const clockHeld=walk.sample(corrected,p,tickMs+70,[],forward);
  assert.equal(dist(clockHeld,p),0);assert.equal(clockHeld.gaitSpeed,0);
  walk.reset(2);
  const reset=walk.sample(corrected,p,120,held,forward);
  assert.equal(dist(reset,p),0);assert.equal(reset.gaitSpeed,0);
  const rejoined={...corrected,tick:5000,ack:2};
  walk.receive(rejoined,newOwner,1000);
  const fresh=walk.sample(rejoined,newOwner,1000,held,forward);
  assert.equal(dist(fresh,newOwner),0);assert.equal(fresh.gaitSpeed,0);
});

test('releasing at the timber cannot restart gait after predicted momentum brakes to zero on a late packet',()=>{
  // Timber ends at z=4.26. The .34 m capsule is clear by one micrometre.
  const s=fixture(-12.1,4.600001).state(),p={...own(s),vx:0,vz:-4.8};
  const walk=initialized(s),pending=[command(1,0,forward),command(2,16,zero)];
  assert.ok(canStand(p.x,p.z,.34,s.structures,p.team));
  for(const at of [0,15,16,31,60,120,135,156,180,230,250]){
    const pose=walk.sample(s,p,at,pending,at<16?forward:zero);
    assert.equal(dist(pose,p),0,'still at the wall at '+at+' ms');
    assert.equal(pose.gaitSpeed,0,'still camera gait at '+at+' ms with a stale velocity in the packet');
  }
});

test('an accepted jump follows the 64 Hz arc between packets without exposing vertical speed to teammates',()=>{
  const f=fixture(),takeoff=f.advance({jump:true}),p=own(takeoff),w=initialized(takeoff);
  assert(p.vy>0);
  assert.equal(own(snapshot(f.g,'p1')).vy,undefined);
  let last=p;
  for(let tick=1;tick<=12;tick++){
    const actual=own(f.advance());
    const half=w.sample(takeoff,p,(tick-.5)*tickMs,[],zero);
    const full=w.sample(takeoff,p,tick*tickMs,[],zero);
    assert(Math.abs(half.y-(last.y+actual.y)/2)<1e-8,'fractional frame interpolates adjacent ticks');
    assert(Math.abs(full.y-actual.y)<1e-8,'prediction matches the next authority ticks');
    assert.equal(full.gaitSpeed,0);
    last=actual;
  }
  for(let tick=0;tick<40;tick++)last=own(f.advance());
  assert(last.grounded);
  assert.equal(last.vy,undefined);
});

test('small corrections settle independently of input travel and reset at a cut',()=>{
  const s=fixture().state(),p=own(s),w=initialized(s);
  const old={...p,x:p.x+.11};
  w.reconcile(old,p,0);
  assert(dist(w.present(p,s,p,0),old)<1e-10);
  const moved={...p,z:p.z-.12,y:heightAt(p.x,p.z-.12)};
  const next=w.present(moved,s,p,16);
  assert.deepEqual(next,w.present(moved,s,p,16));
  assert.equal(next.z,moved.z);
  assert(next.x>moved.x&&next.x<old.x);
  assert(Math.abs(next.y-heightAt(next.x,next.z))<1e-9);
  assert(dist(w.present(moved,s,p,110),moved)<.005);
  w.reset();
  assert.equal(w.present(moved,s,p,112),moved);
  w.reconcile({...p,x:p.x+1},p,120);
  assert.equal(w.present(p,s,p,120),p,'large world corrections always snap');
});

test('camera corrections cannot slide the owner through a wall',()=>{
  const s=fixture(-12.1,4.625).state(),p=own(s),w=initialized(s);
  const blocked={...p,z:p.z-.11};
  assert(canStand(p.x,p.z,.34,s.structures,p.team));
  assert(!canStand(blocked.x,blocked.z,.34,s.structures,p.team));
  w.reconcile(blocked,p,0);
  assert.equal(w.present(p,s,p,0),p);
});

test('alternating receipt error never reverses a steady first-person stride at 120 Hz',()=>{
  const s=fixture().state(),p=own(s),w=initialized(s);
  const rate=4.8,frame=1000/120;
  let previous=p,offset=0;
  const raw=(t,error)=>({...p,z:p.z-rate*t/1000+error});
  for(let i=1;i<=60;i++){
    const at=i*frame;
    if(i%6===0){
      const next=i%12===0?.028:-.028;
      const prior=w.present(raw(at,offset),s,p,at);
      w.reconcile(raw(at,offset),raw(at,next),at);
      offset=next;
      assert(dist(w.present(raw(at,offset),s,p,at),prior)<1e-8,'no camera jump on receipt');
    }
    const eye=w.present(raw(at,offset),s,p,at);
    assert(previous.z-eye.z>.02&&previous.z-eye.z<.06,'smooth forward progress between receives');
    previous=eye;
  }
});
