import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,snapshot,stepGame,stoppedPlanningPing} from '../game/core.js';
import {tickCombat} from '../game/combat.js';
import {tickBots} from '../game/bots.js';
import {tickSiege} from '../game/siege.js';
import {nextSiege,siegePlanView} from '../game/siege-plan.js';
import {readInput} from '../server/protocol.js';
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js';
import {delayedObserverView} from './observer-harness.js';

const dt=1/64,lanes=['top','mid','bottom'];
function fixture(mode='private',variant='ancient-assault'){
  const g=createGame({mode,variant,seed:551726});
  Object.assign(g,{phase:'live',time:60,tick:3840,waveNumber:3,nextWave:90});
  for(const p of g.players)p.bot=false;
  return g;
}
function input(g,index,ping){
  const p=g.players[index],row=readInput({seq:p.input.seq+1,ping,yaw:p.yaw});
  assert.equal(row?.ping,ping);
  assert(setInput(g,p.id,row));
}
function send(g,index,ping){
  input(g,index,ping);tickCombat(g,dt,false);
}
function deploy(g,at=90){
  g.time=at;g.tick=at*64;tickSiege(g,0);
}
function wave(g,side,n=4){
  return g.creeps.filter(c=>c.team===side&&c.wave===n);
}
function counts(g,side,n=4){
  return lanes.map(lane=>wave(g,side,n).filter(c=>c.lane===lane&&c.type==='siege').length);
}
function infantry(g,side){
  return wave(g,side).filter(c=>c.type!=='siege').map(({id,type,maxHp,amplified,bonusDamage,offset})=>
    ({id,type,maxHp,amplified,bonusDamage,offset}));
}
const rejection=g=>g.events.findLast(e=>e.type==='notice'&&e.action==='siege');

test('the next siege is addressed by horn number and closes ten seconds before launch',()=>{
  assert.deepEqual(nextSiege(0),{wave:4,at:90,closesAt:80});
  assert.deepEqual(nextSiege(90),{wave:8,at:210,closesAt:200});
  assert.deepEqual(nextSiege(1889),{wave:64,at:1890,closesAt:1880});
  assert.equal(nextSiege(1890),null);assert.equal(nextSiege(1920),null);
  for(const [time,number,reason] of [[80-dt,4,null],[80,4,'late'],[90-dt,4,'late'],[90,4,'stale'],
    [90,8,null],[90,12,'stale'],[1880-dt,64,null],[1880,64,'late'],[1920,68,'stale']]){
    const g=fixture();g.time=time;
    send(g,0,'Siege top bottom '+number);
    assert.equal(rejection(g)?.reason??null,reason);
    assert.equal(g.events.filter(e=>e.type==='siege_commit').length,reason?0:1);
  }
});

test('all six transfers on either team conserve engines, Horn infantry, barracks bonuses and serials',()=>{
  function make(){
    const g=fixture();
    for(const side of [0,1]){
      g.hornWaves[side]={top:true,bottom:true};
      for(const rack of g.siegeLanes[side].bottom.racks)rack.hp=0;
    }
    return g;
  }
  const base=make();deploy(base);
  for(const team of [0,1])for(const lane of lanes)for(const from of lanes){
    if(lane===from)continue;
    const g=make();
    send(g,team*5,'Siege '+lane+' '+from+' 4');
    const caller=g.players[team*5];
    caller.hp=0;caller.connected=false;caller.bot=true;
    deploy(g);
    assert.deepEqual(counts(g,team),lanes.map(l=>l===lane?2:l===from?0:1));
    assert.deepEqual(counts(g,1-team),[1,1,1]);
    assert.equal(wave(g,team).length,15);
    assert.equal(new Set(g.creeps.map(c=>c.id)).size,g.creeps.length);
    assert.deepEqual(infantry(g,team),infantry(base,team));
    assert.deepEqual(infantry(g,1-team),infantry(base,1-team));
    const hp=match=>wave(match,team).reduce((n,c)=>n+c.maxHp,0);
    assert.equal(hp(g),hp(base));
    const plan=siegePlanView(g).siegePlan;
    assert.equal(plan.wave,8);
    assert.deepEqual(plan.orders,[null,null]);
    assert.deepEqual(plan.launched[team],{wave:4,lane,from,at:90,applied:true});
    g.creeps=[];deploy(g,120);assert.deepEqual(counts(g,team,5),[0,0,0]);
    assert.deepEqual(siegePlanView(g).siegePlan.launched,[null,null]);
    g.creeps=[];deploy(g,210);assert.deepEqual(counts(g,team,8),[1,1,1]);
  }
});

test('one locked call per side, deterministic simultaneous priority, and no private information in the declaration',()=>{
  const g=fixture();
  input(g,1,'Siege bottom mid 4');
  input(g,0,'Siege mid top 4');
  input(g,5,'Siege top mid 4');
  tickCombat(g,dt,false);
  const orders=[{lane:'mid',from:'top'},{lane:'top',from:'mid'}];
  assert.deepEqual(siegePlanView(g).siegePlan.orders,orders);
  assert.equal(rejection(g).reason,'taken');
  for(const p of g.players){
    const view=snapshot(g,p.id);
    assert.deepEqual(view.siegePlan.orders,orders);
    assert.equal(!!rejection(view),p.id==='p1');
    assert.equal(view.events.filter(e=>e.type==='siege_commit').length,2);
    for(const e of view.events.filter(e=>e.type==='siege_commit'))
      assert.deepEqual(Object.keys(e).sort(),['at','from','id','lane','t','team','tick','type','wave']);
    assert(!view.events.some(e=>e.type==='ping'));
    assert.equal(view.squadOrder,null);
  }
  const delayed=delayedObserverView(g);
  assert(!rejection(delayed));assert.deepEqual(delayed.siegePlan.orders,orders);
  g.time+=2;
  send(g,0,'Siege top bottom 4');
  assert.equal(rejection(g).reason,'taken');
  deploy(g);assert.deepEqual(counts(g,0),[0,2,1]);assert.deepEqual(counts(g,1),[2,0,1]);
});

test('ineligible or stale commands cannot become contacts, change a future wave or spend the normal ping',()=>{
  for(const ping of ['Siege','Siege top','Siege top top 4','Siege bottom top 04','siege mid top 4','Siege mid river 4','Siege bottom mid 4 extra']){
    const g=fixture();send(g,0,ping);
    assert.equal(rejection(g).reason,'invalid',ping);
    assert.deepEqual(siegePlanView(g).siegePlan.orders,[null,null]);
    assert.equal(g.events.find(e=>e.type==='ping'),undefined);
    send(g,0,'Defend top');assert(g.events.some(e=>e.type==='ping'&&e.label==='Defend top'));
  }
  for(const [mode,variant] of [['private','regular'],['practice','tower-race'],['unranked','loadout'],['range','ancient-assault'],['tour','ancient-assault']]){
    const g=fixture(mode,variant);send(g,0,'Siege mid top 4');
    assert.equal(g._siegePlan,undefined);
    assert(!Object.hasOwn(snapshot(g,'p0'),'siegePlan'));
    assert(!g.events.some(e=>e.type==='ping'||e.type==='siege_commit'));
  }
  for(const abnormal of ['dead','bot','disconnected','paused','assembly','ended']){
    const g=fixture(),p=g.players[0];
    if(abnormal==='dead')p.hp=0;
    if(abnormal==='bot')p.bot=true;
    if(abnormal==='disconnected')p.connected=false;
    if(abnormal==='paused')g.paused=true;
    if(abnormal==='ended')g.phase='ended';
    if(abnormal==='assembly'){
      g.phase='assembly';g.time=-5;
      assert.equal(stoppedPlanningPing(g,p.id,{seq:1,ping:'Siege mid top 4'}),null);
    }
    send(g,0,'Siege mid top 4');assert(!g._siegePlan,abnormal);
  }
  const g=fixture();send(g,0,'Push bottom');send(g,0,'Siege mid top 4');
  assert.equal(rejection(g).reason,'cooldown');
  assert(!g._siegePlan);
});

test('a congested source or destination preserves the precise normal cap allocation',()=>{
  function staged(lane,n,call){
    const g=fixture();
    g.nextWave=0;g.waveNumber=0;deploy(g,0);
    const model=g.creeps.find(c=>c.team===0&&c.lane===lane);
    g.creeps=Array.from({length:n},(_,i)=>({...model,id:'held-'+i}));
    Object.assign(g,{waveNumber:3,nextWave:90,time:60,tick:3840});
    if(call)send(g,0,'Siege mid top 4');
    deploy(g);
    return g;
  }
  for(const [lane,n] of [['mid',19],['mid',24],['top',20],['top',24]]){
    const g=staged(lane,n,true),base=staged(lane,n,false);
    assert.deepEqual(counts(g,0),counts(base,0));
    assert.deepEqual(infantry(g,0),infantry(base,0));
    assert.equal(siegePlanView(g).siegePlan.launched[0].applied,false);
  }
  for(const [lane,n] of [['mid',18],['top',19]]){
    const g=staged(lane,n,true);
    assert.deepEqual(counts(g,0),[0,2,1]);
    assert.equal(g.creeps.filter(c=>c.team===0&&c.lane===lane).length,lane==='top'?23:24);
  }
});

test('the public launch sends one escort and one guard, without superseding human orders',()=>{
  for(const manual of [false,true]){
    const g=fixture('practice');
    for(const p of g.players)p.bot=!['p0','p5'].includes(p.id);
    send(g,0,'Siege mid top 4');
    g.time=87;
    if(manual)send(g,5,'Push bottom');
    deploy(g);tickBots(g,dt);
    const us=snapshot(g,'p0').squadOrder,them=snapshot(g,'p5').squadOrder;
    assert.equal(us.kind,'push');assert.equal(us.lane,'mid');assert.equal(us.actor,null);assert.equal(us.members.length,1);
    assert.equal(them.kind,manual?'push':'defend');assert.equal(them.lane,manual?'bottom':'mid');
    assert.equal(them.actor,manual?'p5':null);assert.equal(them.members.length,manual?2:1);
  }
});

test('replayed old lane calls keep their original wave allocation and no commitment side effects',()=>{
  for(const ping of ['Mid lane','Push mid','Defend top','Group up','Contact']){
    const g=fixture();send(g,0,ping);
    assert(!g._siegePlan);assert(g.events.some(e=>e.type==='ping'&&e.label===ping));
    deploy(g);
    assert.deepEqual(counts(g,0),[1,1,1]);
    assert.deepEqual(counts(g,1),[1,1,1]);
  }
  const g=fixture();g.nextWave=1920;g.waveNumber=64;
  deploy(g,1920);assert.deepEqual(counts(g,0,65),[1,1,1]);
});

test('exact seeded replay, delta expiry, fresh baselines and the end of the match agree',()=>{
  function run(){
    const g=fixture('unranked'),wire=createWireEncoder(),frames=[];
    let current;
    function capture(){
      const view=snapshot(g,'p5'),packet=encodeState(wire,view);
      current=packet.state??applyStateDelta(current,packet.delta);
      assert.deepEqual(current.siegePlan,view.siegePlan);
      frames.push(JSON.stringify(current));
    }
    g.time=79;capture();input(g,0,'Siege mid top 4');stepGame(g);capture();
    g.time=90-dt;stepGame(g);capture();
    assert.equal(current.siegePlan.launched[0].applied,true);
    g.time=120-dt;stepGame(g);capture();
    assert.deepEqual(current.siegePlan.launched,[null,null]);
    g.end({winner:0,reason:'test'});capture();assert.equal(current.siegePlan,null);
    return frames;
  }
  assert.deepEqual(run(),run());
});
