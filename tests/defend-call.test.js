import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,setInput,snapshot,stepGame,stoppedPlanningPing} from '../game/core.js';
import {tickCombat} from '../game/combat.js';
import {tickBots} from '../game/bots.js';
import {heightAt} from '../game/map.js';
import {assignment,defenseObjective,pushObjective} from '../game/squad-orders.js';
import {readInput} from '../server/protocol.js';
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js';
import {delayedObserverView} from './observer-harness.js';

const dt=1/64;
const distance=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);
function setup(team=0,mode='private',variant='ancient-assault'){
  const g=createGame({mode,variant,seed:1041});
  Object.assign(g,{time:24,tick:1536,phase:'live',nextWave:Infinity});
  const [leader,ally]=g.players.filter(p=>p.team===team),rival=g.players.find(p=>p.team!==team);
  for(const p of [leader,ally,rival])p.bot=false;
  const send=ping=>{
    const input=readInput({seq:leader.input.seq+1,ping});
    assert(input);assert.equal(input.ping,ping);
    assert(setInput(g,leader.id,input));
    tickCombat(g,dt,false);
    return g.events.findLast(e=>e.type==='ping'&&e.actor===leader.id&&e.inputSeq===input.seq);
  };
  const order=(p=leader)=>snapshot(g,p.id).squadOrder;
  return {g,leader,ally,rival,send,order,lanes:g.siegeLanes[team]};
}
function run(g,n){for(let i=0;i<n;i++)stepGame(g);}

test('each named live defense anchors to a friendly tower after wave intelligence expires',()=>{
  for(const team of [0,1])for(const lane of ['top','mid','bottom']){
    const {g,leader,ally,rival,send,order,lanes}=setup(team);
    const tower=lanes[lane].towers[0];
    g.waveFronts=[{},{}];
    g.waveFronts[team][lane]={lane,team:1-team,x:70,z:-40,ends:g.time};
    assert.deepEqual(snapshot(g,leader.id).waveFronts,[]);
    assert.equal(defenseObjective(snapshot(g,leader.id).structures,team,lane).id,tower.id);
    const label='Defend '+lane,signal=send(label);
    assert.equal(signal.label,label);assert.equal(signal.lane,lane);
    assert.equal(signal.anchor,tower.id);assert.equal(signal.x,tower.x);assert.equal(signal.z,tower.z);
    assert(!tower.shieldOpen);
    assert.equal(order(),null,'roster waits for the bots to choose the task');
    tickBots(g,dt);
    const hold=order();
    assert.equal(hold.kind,'defend');assert.equal(hold.lane,lane);
    assert.equal(hold.actor,leader.id);assert.equal(hold.until,signal.t+20);
    assert.equal(hold.members.length,2);assert(distance(hold,tower)<.08);
    assert.deepEqual(order(ally),hold);
    assert.equal(order(rival),null);
    assert(!snapshot(g,rival.id).events.find(e=>e.id===signal.id));
    assert(snapshot(g,ally.id).events.find(e=>e.id===signal.id));
    assert(!Object.hasOwn(delayedObserverView(g),'squadOrder'));
    const pair=hold.members.map(id=>g.players.find(p=>p.id===id));
    const initial=pair.map(p=>distance(p,tower));
    run(g,64*5);
    assert.deepEqual(order().members,hold.members);
    pair.forEach((p,i)=>assert(distance(p,tower)<initial[i]-7,
      team+' '+lane+' '+p.id+' should travel towards the friendly post'));
    assert(!tower.shieldOpen);
  }
});

test('the next surviving tower, exposed barracks and remaining shielded barracks can be defended',()=>{
  for(const mode of ['practice','private','unranked']){
    const {g,send,lanes,order}=setup(1,mode);
    const {towers,racks}=lanes.bottom;
    towers[0].hp=0;
    const signal=send('Defend bottom');
    assert.equal(signal.anchor,towers[1].id);
    tickBots(g,dt);assert.equal(order().kind,'defend');
    towers[1].shieldOpen=true;assert.equal(order().kind,'defend');
    towers[1].shieldOpen=false;assert.equal(order().kind,'defend');
    towers[1].hp=0;assert.equal(order(),null);
    towers[2].hp=0;racks[1].shieldOpen=true;
    g.time+=1;
    assert.equal(send('Defend bottom').anchor,racks[1].id);
    tickBots(g,dt);assert.equal(order().kind,'defend');
    racks[1].hp=0;assert.equal(order(),null);
    g.time+=1;assert.equal(send('Defend bottom').anchor,racks[0].id);
    g.time+=1;assert.equal(send('Bottom lane').anchor,g.siegeLanes[0].bottom.towers[0].id);
  }
});

test('an explicit defense ends with its caller, accepted members, building, deadline or next call',()=>{
  for(const reason of ['death','disconnect','bot takeover','members','tower','timeout','new call']){
    const {g,leader,send,lanes,order}=setup();
    send('Defend top');tickBots(g,dt);
    const hold=order(),encoder=createWireEncoder();
    const first=encodeState(encoder,snapshot(g,leader.id)).state;
    const pair=hold.members.map(id=>g.players.find(p=>p.id===id));
    assert.equal(send('Mid lane'),undefined,'standard ping cooldown applies');
    if(reason==='death')leader.deaths++;
    if(reason==='disconnect')leader.connected=false;
    if(reason==='bot takeover')leader.bot=true;
    if(reason==='tower')lanes.top.towers[0].hp=0;
    if(reason==='timeout')g.time=hold.until;
    if(reason==='members'){
      pair[0].bot=false;
      assert.deepEqual(order().members,[pair[1].id]);
      pair[1].hp=0;
    }
    if(reason==='new call'){
      g.time+=1;send('Mid lane');tickBots(g,dt);
      assert.equal(order().kind,'push');assert.equal(order().lane,'mid');
      continue;
    }
    const after=applyStateDelta(first,encodeState(encoder,snapshot(g,leader.id)).delta);
    assert.equal(after.squadOrder,null,reason);
    for(const bot of pair)assert.equal(assignment(g,bot),null,reason);
  }
});

test('an all-human team hears the call without a fabricated escort',()=>{
  const {g,leader,ally,send,order}=setup();
  for(const p of g.players)p.bot=false;
  const signal=send('Defend mid');run(g,24);
  assert.equal(signal.anchor,g.siegeLanes[leader.team].mid.towers[0].id);
  assert(snapshot(g,ally.id).events.find(e=>e.id===signal.id));
  assert.equal(order(),null);assert.equal(order(ally),null);
});

test('defense is live Assault only and never becomes a generic contact or planning ping',()=>{
  for(const [mode,variant] of [['private','regular'],['practice','loadout'],['unranked','tower-race'],['training','ancient-assault']]){
    const {g,send,order}=setup(0,mode,variant);
    assert.equal(send('Defend mid'),undefined);
    assert.equal(send('Push mid'),undefined);
    assert.equal(order(),null);
    assert(!g.events.some(e=>e.type==='ping'));
  }
  const {g,leader,send}=setup();
  g.phase='assembly';g.time=-10;
  assert.equal(stoppedPlanningPing(g,leader.id,{seq:1,ping:'Defend mid'}),null);
  assert.equal(stoppedPlanningPing(g,leader.id,{seq:2,ping:'Push mid'}),null);
  assert.equal(leader._lanePlan,undefined);
  assert.equal(send('Defend mid'),undefined);
  g.phase='live';g.time=1;g.paused=true;
  assert.equal(send('Defend mid'),undefined);
});

test('Push always selects the opposing lane even with an exposed friendly tower',()=>{
  for(const team of [0,1])for(const lane of ['top','mid','bottom']){
    const {g,leader,lanes,send,order}=setup(team);
    const friendly=lanes[lane].towers[0],enemy=g.siegeLanes[1-team][lane].towers[0];
    friendly.shieldOpen=true;
    const label='Push '+lane;
    const call=send(label);
    assert.equal(call.label,label);assert.equal(call.lane,lane);
    assert.equal(call.anchor,enemy.id);
    assert.equal(call.x,enemy.x);assert.equal(call.z,enemy.z);
    tickBots(g,dt);
    const push=order();
    assert.equal(push.kind,'push');assert.equal(push.lane,lane);
    assert.equal(push.actor,leader.id);assert.equal(push.members.length,2);
    assert(distance(push,enemy)<.08);assert.equal(push.until,g.time+30);
    g.time+=1;
    const contextual=send(lane[0].toUpperCase()+lane.slice(1)+' lane');
    assert.equal(contextual.anchor,friendly.id);
    tickBots(g,dt);
    assert.equal(order().kind,'defend');assert(distance(order(),friendly)<.08);
    friendly.shieldOpen=false;
    assert.equal(order(),null,'a contextual defense still ends when its shield closes');
    g.time+=1;
    assert.equal(send('Defend '+lane).anchor,friendly.id);
    tickBots(g,dt);
    assert.equal(order().kind,'defend');
    g.time+=1;
    assert.equal(send(label).anchor,enemy.id);
    tickBots(g,dt);
    assert.equal(order().kind,'push');
  }
});

test('the explicit push anchor follows the surviving lane, then inner towers and the Ancient',()=>{
  const {g,leader,send}=setup();
  const {towers,racks}=g.siegeLanes[1].top;
  const inners=g.structures.filter(b=>b.team===1 && b.tier===4);
  for(const objective of [...towers,...racks,...inners,g.sockets[1]]){
    const visible=pushObjective(snapshot(g,leader.id),leader.team,'top');
    assert.equal(visible.id,objective.id);
    assert.equal(send('Push top').anchor,objective.id);
    objective.hp=0;g.time++;
  }
});

test('a healthy local guard can answer alone before exposure, both teams',()=>{
  for(const team of [0,1]) for(const [health,open,count] of [[100,false,1],[29,false,2],[100,true,2]]){
    const {g,send,leader,lanes}=setup(team)
    const tower=lanes.mid.towers[0],guard=g.players.find(p=>p.team===team&&p.bot)
    Object.assign(guard,{x:tower.x+5,z:tower.z,hp:health})
    tower.shieldOpen=open
    assert.equal(send('Defend mid').anchor,tower.id)
    const group=assignment(g,guard)
    assert.equal(group.members.length,count)
    assert.equal(group.caller,leader)
    assert(group.members.some(m=>m.p===guard))
  }
})

test('an assigned inner defender walks around the base wall while keeping the caller and objective',()=>{
  const {g,leader,send,order}=setup();
  const p=g.players[3],site=g.structures.find(b=>b.id==='barracks-0-mid-melee');
  for(const a of g.players)if(a!==p && a!==leader)a.hp=0;
  for(const b of g.siegeLanes[0].mid.towers)b.hp=0;
  site.shieldOpen=true;
  Object.assign(p,{x:-62.98,z:37.5,y:heightAt(-62.98,37.5),yaw:0});
  const call=send('Defend mid');
  assert.equal(call.anchor,site.id);
  for(let i=0;i<19*64;i++){
    g.time+=dt;g.tick++;
    tickBots(g,dt);tickCombat(g,dt,false);
  }
  assert.equal(order().actor,leader.id);
  assert.equal(order().kind,'defend');
  assert.equal(order().lane,'mid');
  assert.deepEqual(order().members,[p.id]);
  assert(distance(p,site)<10,'defender should arrive at the post behind the barracks');
});
