import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,snapshot,snapshotFrame,stepGame} from '../game/core.js';
import {tickCombat} from '../game/combat.js';
import {botBuybackEmergency,buybackRules,buybackSavings} from '../game/buyback.js';
import {FOUNTAINS} from '../game/map.js';
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js';
import {readInput,seatPlayer} from '../server/protocol.js';

const dt=1/64,variant='ancient-assault';
function fixture(team=0,options={}){
  const g=createGame({mode:'private',variant,seed:481,...options});
  Object.assign(g,{phase:'live',time:421,combatPulse:14,nextWave:Infinity});
  for(const player of g.players)player.bot=false;
  const p=g.players[team*5],ally=g.players[team*5+1],enemy=g.players[(1-team)*5];
  p.credits=6000;
  let seq=0;
  const row=(viewer=p)=>snapshot(g,viewer.id).players.find(r=>r.id===p.id);
  const send=fields=>{
    const command=readInput({seq:++seq,...fields},g.options.variant);
    assert.ok(setInput(g,p.id,command));return seq;
  };
  const press=(fields={})=>send({buyback:{death:p.deaths},...fields});
  function kill(q=p){q.protectionUntil=-1;g.damage(q,999);assert.equal(q.hp,0);return q.respawnAt;}
  const advance=until=>{while(g.time<until)stepGame(g,dt);};
  return {g,p,ally,enemy,row,send,press,kill,advance};
}

test('strict one-death wire command strips any attempt to specify a wallet, return or seat',()=>{
  assert.deepEqual(buybackRules,{cost:2400,delay:2,minSaved:3});
  const cmd={seq:1,buyback:{death:3}},parsed=readInput(cmd,variant);
  cmd.buyback.death=4;
  assert.deepEqual(parsed.buyback,{death:3});
  assert.equal(readInput(cmd,'regular').buyback,undefined);
  const {g,p}=fixture();
  for(const buyback of [true,false,null,[],1,'yes',{},...[-1,0,.5,'1',NaN,Infinity,2**53].map(death=>({death})),
    ...[{cost:0},{respawnAt:1},{actor:p.id},{team:0},{x:32}].map(extra=>({death:1,...extra}))]){
    const input={seq:1,buyback};
    assert.equal(readInput(input,variant),null);
    assert.equal(setInput(g,p.id,input),false);
  }
});

test('only a current ordinary death in a live Ancient assault can authorize a purchase',()=>{
  for(const options of [{mode:'practice'},{mode:'private'},{mode:'unranked'},{mode:'tour'},{mode:'training'},{mode:'range'},
    {variant:'regular'},{variant:'loadout'},{variant:'tower-race'},{variant:'lane-camp'}]){
    const {g,p,row,kill}=fixture(0,options);kill();
    const enabled=!options.variant&&['practice','private','unranked'].includes(options.mode);
    assert.equal(row().buybackOffer?.ready??false,enabled);
    assert.ok(setInput(g,p.id,{seq:1,buyback:{death:p.deaths}}));
    tickCombat(g,dt);
    assert.equal(!!p.buyback,enabled);
  }
  for(const block of [(g,p)=>p.connected=false,g=>g.paused=true,g=>g.phase='assembly',g=>g.result={winner:1},
    (g,p)=>p.reforming=true,(g,p)=>p.reviveAt=g.time+3,(g,p)=>p.aegisUntil=g.time+8,(g,p)=>p.respawnAt=Infinity]){
    // Conditions can change while an admitted command waits for its simulation tick.
    const {g,p,kill,press}=fixture();kill();press();block(g,p);tickCombat(g,dt);
    assert.equal(p.buyback,undefined);assert.equal(p.credits,6000);
  }
  const {g,p,row,kill,press}=fixture();p.aegisUntil=g.time+80;kill();
  assert.ok(p.reforming);assert.deepEqual(row().buybackOffer,{ready:false,reason:'aegis'});
  press();stepGame(g);assert.equal(p.buyback,undefined);assert.equal(p.credits,6000);
});

test('future presses while alive and stale presses from an earlier death cannot spend',()=>{
  const {g,p,send,kill,advance}=fixture();
  send({buyback:{death:1}});const at=kill();stepGame(g);assert.equal(p.buyback,undefined);
  advance(at);kill();send({buyback:{death:1}});stepGame(g);
  assert.equal(p.deaths,2);assert.equal(p.buyback,undefined);assert.equal(p.credits,6000);
});

test('charge exactly at the wallet and time boundaries, evaluated on execution',()=>{
  for(const [credits,left,reason] of [[2399,5,'funds'],[2400,5-dt,'late'],[2400,5,null],[2400,5+dt,null]]){
    const {g,p,row,kill,press}=fixture();kill();p.credits=credits;p.respawnAt=g.time+left;
    assert.deepEqual(row().buybackOffer,{ready:!reason,reason});press();tickCombat(g,dt);
    assert.equal(p.credits,reason?credits:0);assert.equal(p.respawnAt,g.time+(reason?left:2));
  }
  const {g,p,row,kill,press}=fixture();kill();p.respawnAt=g.time+5;
  assert.ok(row().buybackOffer.ready);press();stepGame(g);
  assert.equal(row().buybackOffer.reason,'late');assert.equal(p.buyback,undefined);
});

test('count playable seconds through the hard match limit even if the ordinary clock runs longer',()=>{
  for(const [time,ready] of [[2395,true],[2395+dt,false],[2399,false]]){
    const {g,p,row,kill,press}=fixture();
    g.time=time;g.combatPulse=Math.floor(time/30);
    const ordinary=kill();assert.ok(ordinary>2400);
    assert.equal(buybackSavings(time,ordinary),Math.max(0,2400-time-2));
    assert.equal(row().buybackOffer.ready,ready);
    press();tickCombat(g,dt);assert.equal(!!p.buyback,ready);
  }
});

for(const team of [0,1])test('one normal fountain return preserves gear, role and cooldowns on side '+team,()=>{
  const {g,p,row,send,press,kill,advance}=fixture(team);
  send({buy:['rifle']});stepGame(g);
  const paid=p.primary,role=p.role;assert.ok(paid);paid.mag-=4;const remaining=paid.mag;
  p.toolReadyAt=450;p.cryReadyAt=435;
  const original=kill();send({deploy:'top'});stepGame(g);
  assert.equal(p.reinforcement.destination,'top');assert.equal(row().respawnAt,original);
  press({deploy:'bottom'});stepGame(g);
  const at=g.time+2;
  assert.deepEqual(row().buyback,{at:g.time,death:1,respawnAt:at});
  assert.equal(p.credits,1200);assert.equal(p.hp,0);
  assert.deepEqual(p.reinforcement,{requested:'fountain',destination:'fountain',status:'selected',respawnAt:at});
  press({deploy:'top'});stepGame(g);assert.equal(p.respawnPad,'fountain');
  advance(at-dt);assert.equal(p.hp,0);stepGame(g);
  assert.equal(g.time,at);assert.equal(p.hp,100);assert.equal(p.protectionUntil,at+2);
  assert.ok(p.fountainRun.readyUntil>at);assert.equal(p.reinforcement.status,'arrived');
  assert.ok(Math.hypot(p.x-FOUNTAINS[team].x,p.z-FOUNTAINS[team].z)<2);
  assert.equal(p.primary,paid);assert.equal(p.primary.mag,remaining);
  assert.deepEqual([p.role,p.toolReadyAt,p.cryReadyAt],[role,450,435]);
  assert.equal(row().buybackOffer,undefined);assert.equal(row().buyback.death,1);
  assert.deepEqual(g.events.filter(e=>e.type==='respawn'&&e.actor===p.id).map(e=>[e.t,e.destination]),[[at,'fountain']]);
  assert.ok(!g.events.some(e=>e.type==='arrival'));
  p.credits=6000;const next=kill();press({deploy:'mid'});stepGame(g);
  assert.equal(p.respawnAt,next);assert.equal(p.respawnPad,'mid');assert.equal(p.credits,6000);
  assert.equal(row().buybackOffer.reason,'used');
  assert.equal(g.events.filter(e=>e.type==='buyback').length,1);
  assert.equal(g.events.filter(e=>e.reason==='buyback').length,1);
});

test('preserve an affordable queued order and settle the existing loan election in order',()=>{
  const {g,p,send,press,kill,advance}=fixture();kill();p.credits=2700;
  const seq=send({buy:['smoke'],loanChoice:{death:p.deaths,request:true}});stepGame(g);
  press();stepGame(g);
  assert.deepEqual(p.queuedBuy,['smoke']);assert.equal(p.credits,300);assert.equal(p.armoryReceipt.inputSeq,seq);
  advance(p.respawnAt);
  assert.equal(p.credits,0);assert.deepEqual(p.utility,['smoke']);assert.equal(p.armoryReceipt.inputSeq,seq);
  assert.equal(p.loanElection.status,'granted');assert.ok(p.primary?.loan);
});

test('order conflicts remain explicit, including a mixed checkout pulse and later cancellation',()=>{
  const {g,p,row,send,press,kill}=fixture();const original=kill();p.credits=2699;
  const seq=press({buy:['smoke']});stepGame(g);
  assert.equal(p.buyback,undefined);assert.deepEqual(p.queuedBuy,['smoke']);assert.equal(p.armoryReceipt.inputSeq,seq);
  assert.deepEqual(row().buybackOffer,{ready:false,reason:'order'});
  const receipt=structuredClone(p.armoryReceipt);press();stepGame(g);
  assert.equal(p.credits,2699);assert.equal(p.respawnAt,original);assert.deepEqual(p.armoryReceipt,receipt);
  send({buy:[]});stepGame(g);assert.ok(row().buybackOffer.ready);
  press();stepGame(g);assert.equal(p.credits,299);assert.ok(p.buyback);
});

test('both teams see the bounded announcement and durable history, only the owner gets the offer and spend',()=>{
  const {g,p,ally,enemy,kill,press,advance}=fixture();kill();
  const wire=createWireEncoder(),reader=id=>snapshot(g,id),find=s=>s.players.find(r=>r.id===p.id);
  let owner=encodeState(wire,reader(p.id)).state;
  const next=()=>owner=applyStateDelta(owner,encodeState(wire,reader(p.id)).delta);
  assert.ok(find(owner).buybackOffer.ready);
  assert.equal(find(reader(ally.id)).buybackOffer,undefined);
  assert.equal(find(reader(enemy.id)).buybackOffer,undefined);
  press();stepGame(g);
  const e=g.events.find(e=>e.type==='buyback');
  Object.assign(e,{balance:123,x:4,z:6,role:'private'});Object.assign(p.buyback,{balance:123,x:4});
  const frame=snapshotFrame(g),history={at:g.time,death:1,respawnAt:g.time+2};
  for(const viewer of [p,ally,enemy]){
    const state=snapshot(g,viewer.id,frame),row=find(state);
    assert.deepEqual(row.buyback,history);
    assert.deepEqual(state.events.find(ev=>ev.type==='buyback'),{
      id:e.id,t:g.time,tick:g.tick,type:'buyback',team:p.team,actor:p.id,respawnAt:g.time+2});
    assert.equal(state.events.some(ev=>ev.type==='credits'&&ev.reason==='buyback'),viewer===p);
    if(viewer===enemy)for(const key of ['x','z','hp','credits','queuedBuy','armoryReceipt','buybackOffer','reinforcement'])
      assert.ok(!(key in row),key);
  }
  assert.equal(find(next()).buybackOffer.reason,'used');
  advance(p.respawnAt);assert.equal(find(next()).buybackOffer,undefined);
  advance(g.time+5);g.end({winner:1,reason:'test'});
  const end=reader(enemy.id);assert.ok(!end.events.some(ev=>ev.type==='buyback'));assert.deepEqual(find(end).buyback,history);
});

test('spent history follows the seat through reconnect and private replacement',()=>{
  const {g,p,row,kill,press,advance}=fixture();kill();press();stepGame(g);
  const at=p.respawnAt,slot={playerId:p.id,ack:1};
  seatPlayer(g,slot,false);seatPlayer(g,{...slot,rejoining:true},true);
  assert.equal(row().buyback.respawnAt,at);
  seatPlayer(g,{...slot,vacated:true},false);seatPlayer(g,{playerId:p.id,ack:-1},true);
  advance(at);assert.equal(p.hp,100);p.credits=6000;kill();
  assert.equal(row().buybackOffer.reason,'used');press();stepGame(g);
  assert.equal(p.credits,6000);assert.equal(p.buyback.death,1);
});

test('bot decisions use team reports or public final defenses, never hidden actors or a human seat',()=>{
  const {g,p,enemy,kill}=fixture();kill();p.bot=true;
  const home=g.sockets.find(s=>s.team===p.team),danger=()=>botBuybackEmergency(g,p);
  for(const a of g.players)if(a.team===p.team&&a!==p)Object.assign(a,{x:0,z:0});
  Object.assign(enemy,{x:home.x,z:home.z});
  const inner=g.structures.find(s=>s.team===p.team&&s.tier===3),outer=g.structures.find(s=>s.team===p.team&&s.tier===1);
  Object.assign(outer,{shieldOpen:true,hp:1});home.exposed=true;
  assert.equal(danger(),false);
  g.waveFronts=[{},{}];const report={team:enemy.team,x:home.x,z:home.z,ends:g.time+.75};
  g.waveFronts[enemy.team].top=report;assert.equal(danger(),false);
  g.waveFronts[p.team].top={...report,ends:g.time};assert.equal(danger(),false);
  g.waveFronts[p.team].top={...report,x:home.x+40};assert.equal(danger(),false);
  g.waveFronts[p.team].top=report;assert.equal(danger(),true);
  home.exposed=false;assert.equal(danger(),false);
  Object.assign(inner,{shieldOpen:true,hp:1});assert.equal(danger(),false);
  const final=g.structures.filter(s=>s.team===p.team&&s.tier===4);
  assert.equal(final.length,2);Object.assign(final[0],{shieldOpen:true,hp:1});assert.equal(danger(),false);
  final[1].hp=0;final[0].hp=final[0].maxHp*.41;assert.equal(danger(),false);
  final[0].hp=final[0].maxHp*.4;assert.equal(danger(),true);
  final[0].shieldOpen=false;assert.equal(danger(),false);
  home.exposed=true;home.shieldOpen=true;assert.equal(danger(),true);
  const [near,returning]=g.players.slice(1,3);
  Object.assign(near,{x:home.x,z:home.z});assert.equal(danger(),true);
  Object.assign(returning,{hp:0,respawnAt:g.time+3,respawnPad:'top'});assert.equal(danger(),false);
  returning.respawnPad='fountain';assert.equal(danger(),false);
  returning.respawnAt+=dt;assert.equal(danger(),true);
  Object.assign(returning,{hp:100,x:home.x,z:home.z});assert.equal(danger(),false);
  returning.connected=false;assert.equal(danger(),true);
  p.bot=false;assert.equal(danger(),false);
  seatPlayer(g,{playerId:p.id,ack:0},false);assert.equal(danger(),false);
  seatPlayer(g,{playerId:p.id,ack:0,vacated:true},false);assert.equal(danger(),false);
});

test('an actual emergency bot tick spends once and staggers its teammate',()=>{
  const {g,p,ally,kill}=fixture();kill();kill(ally);ally.credits=6000;p.bot=ally.bot=true;
  const home=g.sockets.find(s=>s.team===p.team);
  for(const a of g.players)if(a.team===p.team)Object.assign(a,{x:0,z:0});
  Object.assign(home,{exposed:true,shieldOpen:true});g.tick=15;
  stepGame(g);assert.equal(p.credits,3600);assert.equal(p.buyback.respawnAt,g.time+2);
  Object.assign(home,{exposed:true,shieldOpen:true});assert.equal(botBuybackEmergency(g,ally),false);
  stepGame(g);assert.equal(ally.buyback,undefined);
  g.time=p.buyback.at+15-dt;ally.respawnAt=g.time+9;Object.assign(home,{exposed:true,shieldOpen:true});
  assert.equal(botBuybackEmergency(g,ally),false);g.time+=dt;
  assert.equal(botBuybackEmergency(g,ally),true);
});
