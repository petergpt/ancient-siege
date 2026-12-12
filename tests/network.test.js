import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import { WebSocket } from 'ws';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {PROTOCOL,applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js';
import {createSiegeServer,BUILD} from '../server/index.js';
import {review} from '../server/review.js';
import {readInput,seatPlayer} from '../server/protocol.js';
import {seatIceServers} from '../server/voice.js';
import {createHmac} from 'node:crypto';
import * as sim from '../game/core.js';

class Peer {
  constructor(url){
    this.ws=new WebSocket(url);
    this.messages=[];this.listeners=[];
    this.ws.on('message',buf=>{
      const msg=JSON.parse(buf);this.messages.push(msg);
      if(this.messages.length>100)this.messages.shift();
      for(const waiter of [...this.listeners]){
        if(waiter.match(msg)){this.listeners.splice(this.listeners.indexOf(waiter),1);waiter.resolve(msg);}
      }
    });
  }
  send(object){this.ws.send(JSON.stringify(object));}
  next(match) {
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Timeout awaiting '+match.toString())),8000);
      this.listeners.push({match,resolve:m=>{clearTimeout(timer);resolve(m);}});
    });
  }
  request(object,match){const pending=this.next(match);this.send(object);return pending;}
  join(msg){return this.request({type:'join',protocol:PROTOCOL,build:BUILD,...msg},m=>m.type==='welcome');}
  disconnect(){const end=once(this.ws,'close');this.ws.close();return end;}
}
async function fixture(t,options={}){
  const dir=await mkdtemp(path.join(process.env.TMPDIR||tmpdir(),'siege-net-'));
  const app=createSiegeServer({directory:dir,observerKey:'local-observer-test',...options});
  const {port}=await app.listen(0,'127.0.0.1'),http='http://127.0.0.1:'+port,ws='ws://127.0.0.1:'+port+'/ws';
  t.after(async()=>{await app.close();await rm(dir,{recursive:true,force:true});});
  async function peer(){const p=new Peer(ws);await once(p.ws,'open');return p;}
  return {dir,app,http,peer};
}
test('strict wire controls preserve supported discrete inputs',()=>{
  assert.equal(readInput({seq:-1}),null);
  assert.equal(readInput({seq:1,mz:Infinity}),null);
  const i=readInput({seq:1,mx:4,mz:-2,yaw:1,ping:'rotate',throw:'smoke',useItem:true,buy:['rifle','orb'],hp:1200});
  assert.equal(i.mx,1);assert.equal(i.mz,-1);assert.equal(i.ping,'rotate');assert.equal(i.throw,'smoke');
  assert.equal(i.useItem,true);assert.equal(i.hp,undefined);assert.deepEqual(i.buy,['rifle','orb']);
});
test('private peers share a simulation, retain seats, enforce host control and replay the exact round',async t=>{
  const {app,dir,http,peer}=await fixture(t);
  const a=await peer(),b=await peer();
  const first=await a.join({mode:'private',team:0,role:'scout',name:'Alpha'});
  const second=await b.join({mode:'private',room:first.room,team:1,role:'medic',name:'Bravo'});
  assert.equal(first.isHost,true);assert.equal(second.isHost,false);assert.equal(first.matchId,second.matchId);
  assert.equal(second.playerId,'p8');
  const bad=await b.request({type:'reset'},m=>m.type==='error');assert.match(bad.message,/host/);
  const updated=await a.request({type:'input',input:{seq:1,mz:1,yaw:0,buy:'rifle'}},m=>m.type==='state'&&m.state.ack===1);
  assert.equal(updated.state.players.length,10);
  a.send({type:'input',input:{seq:1,buy:'rifle'}});
  const paused=await a.request({type:'pause'},m=>m.type==='state'&&m.state.paused);
  const frozen=await b.next(m=>m.type==='state'&&m.state.paused);
  assert.equal(paused.state.tick,frozen.state.tick);
  await b.disconnect();
  const b2=await peer();const resumed=await b2.join({room:first.room,token:second.token});
  assert.equal(resumed.playerId,'p8');assert.equal(resumed.matchId,first.matchId);
  const attacker=await peer();await attacker.request({type:'join',room:first.room,token:'expired'},m=>m.type==='error');await attacker.disconnect();
  await a.request({type:'pause'},m=>m.type==='state'&&!m.state.paused);
  const nextRound=await a.request({type:'reset'},m=>m.type==='welcome'&&m.matchId!==first.matchId);
  assert.equal(nextRound.room,first.room);
  const res=await fetch(http+'/api/replays/'+first.matchId,{headers:{Authorization:'Bearer '+first.token}});
  assert.equal(res.status,200);
  const records=(await res.text()).trim().split('\n').map(r=>JSON.parse(r));
  assert.equal(records.filter(e=>e.type==='result').length,1);assert.equal(records.at(-1).data.reason,'host-reset');
  assert.equal(records.filter(e=>e.type==='input'&&e.data.input.seq===1).length,1);
  const decision=await review(path.join(dir,first.matchId+'.ndjson'));assert.equal(decision.result.reason,'host-reset');
  assert.equal((await fetch(http+'/api/replays/'+first.matchId)).status,404);
  assert.equal((await fetch(http+'/server/index.js')).status,404);
  assert.equal((await fetch(http+'/vendor/three.module.js')).status,200);
  assert.equal((await fetch(http+'/health').then(r=>r.json())).build.length,16);
  assert.ok(app.metrics().rejectedInputs>=1);
});
for(const variant of ['tower-race','ancient-assault'])test('private host reload retains control and explicit Leave passes control to a connected teammate'+(variant==='ancient-assault'?' in Ancient Assault':''),async t=>{
  const {peer}=await fixture(t);
  const host=await peer(),guest=await peer(),third=await peer();
  const first=await host.join({mode:'private',variant});
  const second=await guest.join({mode:'private',room:first.room});
  await third.join({mode:'private',room:first.room});
  await host.request({type:'pause'},m=>m.type==='state'&&m.state.paused);
  await host.disconnect();
  assert.match((await guest.request({type:'pause'},m=>m.type==='error')).message,/host/);
  const recovered=await peer();
  assert.equal((await recovered.join({room:first.room,token:first.token})).isHost,true);
  const promoted=guest.next(m=>m.type==='state'&&m.state.isHost&&!m.state.paused);
  recovered.send({type:'leave'});
  const {state}=await promoted;
  assert.equal(state.matchId,first.matchId);assert.equal(state.variant,variant);
  assert.match((await third.request({type:'reset'},m=>m.type==='error')).message,/host/);
  await guest.request({type:'pause'},m=>m.type==='state'&&m.state.paused);
  await guest.request({type:'pause'},m=>m.type==='state'&&!m.state.paused);
  const next=await guest.request({type:'reset'},m=>m.type==='welcome'&&m.matchId!==first.matchId);
  assert.equal(next.playerId,second.playerId);assert.equal(next.room,first.room);assert.equal(next.variant,variant);
});
test('first reserved private seat to return can host after the owner explicitly left alone',async t=>{
  const {peer}=await fixture(t);
  const host=await peer(),guest=await peer();
  const first=await host.join({mode:'private'}),second=await guest.join({mode:'private',room:first.room});
  await guest.disconnect();
  const closed=once(host.ws,'close');host.send({type:'leave'});await closed;
  const returning=await peer(),welcome=await returning.join({room:first.room,token:second.token});
  assert.equal(welcome.isHost,true);assert.equal(welcome.matchId,first.matchId);assert.equal(welcome.playerId,second.playerId);
});
test('full private faction replaces an explicit leaver, retaining honest gear and distinct bearer history',async t=>{
  const {peer,http,dir}=await fixture(t);
  const host=await peer(),first=await host.join({mode:'private',team:0});
  const side={mode:'private',team:0,room:first.room};
  for(let i=0;i<3;i++)await (await peer()).join(side);
  const old=await peer(),prior=await old.join({...side,name:'Former operator'});
  const self=state=>state.players.find(p=>p.id===prior.playerId);
  await old.request({type:'input',input:{seq:76,yaw:1.3}},m=>m.type==='state'&&m.state.ack===76);
  await host.request({type:'pause'},m=>m.type==='state'&&m.state.paused);
  const prev=await old.request({type:'input',input:{seq:77,buy:'pistol'}},m=>m.type==='state'&&self(m.state).armoryReceipt?.inputSeq===77);
  const owned=self(prev.state);
  await old.disconnect();
  const applicant=await peer(),request={type:'join',build:BUILD,protocol:PROTOCOL,...side};
  assert.match((await applicant.request(request,m=>m.type==='error')).message,/reserved seats/);
  const restored=await peer(),same=await restored.join({room:first.room,token:prior.token});
  assert.equal(same.playerId,prior.playerId);
  const closed=once(restored.ws,'close');restored.send({type:'leave'});await closed;
  const free=await host.next(m=>m.type==='state'&&self(m.state).bot);
  assert.equal(self(free.state).name,self(free.state).callsign);
  const stale=await applicant.request({...request,token:prior.token},m=>m.type==='error');
  assert.equal(stale.code,'SEAT_UNAVAILABLE');
  const next=await applicant.join({...side,name:'New operator'});assert.equal(next.playerId,prior.playerId);
  assert.notEqual(next.token,prior.token);assert.equal(next.matchId,first.matchId);
  const {state}=await applicant.next(m=>m.type==='state');const current=self(state);
  assert.equal(current.name,'New operator');assert.equal(current.armoryReceipt,undefined);
  for(const key of ['hp','credits','primary','sidearm','utility'])assert.deepEqual(current[key],owned[key]);
  assert(!state.events.some(e=>e.inputSeq===77));assert.equal(next.inputFloor,-1);
  const own=await applicant.request({type:'input',input:{seq:1,buy:'pistol'}},m=>m.type==='state'&&self(m.state).armoryReceipt?.inputSeq===1);
  assert.equal(self(own.state).armoryReceipt.type,'notice');
  await host.request({type:'pause'},m=>m.type==='state'&&!m.state.paused);
  await applicant.request({type:'input',input:{seq:2,yaw:.12}},m=>m.type==='state'&&m.state.ack===2);
  await host.request({type:'reset'},m=>m.type==='welcome'&&m.matchId!==first.matchId);
  const replay=token=>fetch(http+'/api/replays/'+first.matchId,{headers:{Authorization:'Bearer '+token}});
  assert.equal((await replay(prior.token)).status,200);assert.equal((await replay(next.token)).status,200);
  assert.equal((await replay('unknown')).status,404);
  const ledger=await review(path.join(dir,first.matchId+'.ndjson'),{seats:[prior.playerId]});
  const end=self(ledger.terminalSnapshots[prior.playerId]);assert.equal(end.name,'New operator');
  assert.equal(end.armoryReceipt.inputSeq,1);assert.equal(end.credits,owned.credits);
  assert.equal(ledger.inputs,2);assert.equal(end.ack,2);
});
test('concurrent private six-per-side applicants can replace the departed operator only once',async t=>{
  const {peer}=await fixture(t);
  const host=await peer(),first=await host.join({mode:'private',variant:'loadout',roster:'6v6',team:1});
  const invite={mode:'private',room:first.room,team:1};
  for(let i=0;i<4;i++)await (await peer()).join(invite);
  const departing=await peer(),old=await departing.join(invite);
  const closed=once(departing.ws,'close');departing.send({type:'leave'});await closed;

  const applicants=await Promise.all([peer(),peer()]);
  const replies=await Promise.all(applicants.map(p=>p.request(
    {type:'join',protocol:PROTOCOL,build:BUILD,...invite},m=>m.type==='welcome'||m.type==='error')));
  const admitted=replies.filter(m=>m.type==='welcome'),refused=replies.filter(m=>m.type==='error');
  assert.equal(admitted.length,1);assert.equal(refused.length,1);
  assert.match(refused[0].message,/six reserved seats/);
  assert.equal(admitted[0].matchId,old.matchId);assert.equal(admitted[0].playerId,old.playerId);
  assert.notEqual(admitted[0].token,old.token);assert.equal(admitted[0].roster,'6v6');
});
test('new private owner sees current match progress and fresh receipts without previous personal decisions',()=>{
  const g=sim.createGame({mode:'private',variant:'loadout',seed:7}),p=g.players[0];
  const data={playerId:p.id,name:'Original',ack:80};seatPlayer(g,data,true);
  const r={kind:'opening',tick:g.tick,delta:30};p._pushReceipts=[r];
  p._campDressing={at:g.time,amount:20};p._packHeal={at:g.time,life:p.deaths,amount:25};
  p._engagementReceipts=[{at:g.time,kind:'operator'}];p.gateReceipt={status:'blocked'};
  p._matchXp={xp:50,spent:1,places:new Set(),last:{reason:'watcher'},claim:{seq:80,choice:'primary'}};
  p.queuedBuy=['rifle'];p._queuedBuySeq=80;p.loanElection={status:'pending',requested:true};
  g.emit('purchase',{actor:p.id,inputSeq:80});
  seatPlayer(g,{...data,vacated:true},false);assert(p.bot&&p.connected);
  seatPlayer(g,{playerId:p.id,name:'Replacement',ack:-1},true);
  const snapshot=sim.snapshot(g,p.id),row=snapshot.players.find(x=>x.id===p.id);
  for(const key of ['armoryReceipt','pushReceipts','engagementReceipts','campDressing','packHeal','gateReceipt','loanElection'])assert.equal(row[key],undefined,key);
  assert.equal(row.matchXp.xp,50);assert.equal(row.matchXp.available,0);assert.equal(row.matchXp.last,null);assert.equal(row.matchXp.claim,null);
  assert.deepEqual(p.queuedBuy,[]);assert.equal(snapshot.events.length,0);assert.deepEqual(p._pushReceipts,[r]);
  const next={kind:'tower',delta:50};p._pushReceipts.push(next);g.emit('purchase',{actor:p.id,inputSeq:1});
  const fresh=sim.snapshot(g,p.id);assert.deepEqual(fresh.players.find(x=>x.id===p.id).pushReceipts,[next]);assert.equal(fresh.events.at(-1).inputSeq,1);
});
test('live public unranked remains reserved after Leave',async t=>{
  let game;const {peer}=await fixture(t,{sim:{...sim,createGame(opts){game=sim.createGame(opts);return game;}}});
  const room=[];for(let i=0;i<10;i++){const p=await peer();room.push({p,w:await p.join({mode:'unranked'})});}
  game.time=.1;await room[0].p.next(m=>m.type==='state'&&m.state.phase==='live');
  const departing=room[9],closed=once(departing.p.ws,'close');departing.p.send({type:'leave'});await closed;
  const outsider=await peer(),other=await outsider.join({mode:'unranked'});
  assert.notEqual(other.room,departing.w.room);
  const returning=await peer(),regained=await returning.join({room:departing.w.room,token:departing.w.token});
  assert.equal(regained.playerId,departing.w.playerId);assert.equal(regained.matchId,departing.w.matchId);
});
test('ordered role alternatives and consent keep seats, purchases and replay identity',async t=>{
  const {dir,peer,app}=await fixture(t);
  const a=await peer(),b=await peer(),c=await peer(),opp=await peer();
  const host=await a.join({mode:'private',team:0,role:'medic',name:'Alpha'});
  const matchId=host.matchId;
  const ally=await b.join({mode:'private',room:host.room,team:0,role:'medic',rolePreferences:['medic','trickster','scout']});
  assert.equal(ally.role,'trickster');
  const third=await c.join({mode:'private',room:host.room,team:0,role:'warden'});
  const enemy=await opp.join({mode:'private',room:host.room,team:1,role:'scout'});
  const state=m=>m.type==='state',pending=m=>state(m)&&m.state.roleOffer?.from===host.playerId;
  const swap=(action,value)=>({type:'roleSwap',matchId,value:{action,...value}});
  const notice=m=>m.type==='roleNotice';
  const getRole=(m,p)=>m.state.players.find(x=>x.id===p).role;
  const bought=await a.request({type:'input',matchId,input:{seq:5,buy:'rifle'}},m=>state(m)&&m.state.players.find(p=>p.id===host.playerId)?.primary?.id==='rifle');
  const gear=bought.state.players.find(p=>p.id===host.playerId);
  await a.request(swap('offer',{to:enemy.playerId}),notice);
  a.send(swap('offer',{to:ally.playerId}));
  const first=(await b.next(pending)).state.roleOffer.id;
  assert.equal((await c.next(state)).state.roleOffer,null);
  assert.equal((await opp.next(state)).state.roleOffer,null);
  await c.request(swap('accept',{id:first}),notice);
  await a.request(swap('accept',{id:first}),notice);
  const declined=await b.request(swap('decline',{id:first}),m=>state(m)&&!m.state.roleOffer);
  assert.equal(getRole(declined,ally.playerId),'trickster');
  a.send(swap('offer',{to:ally.playerId}));
  const second=(await b.next(m=>pending(m)&&m.state.roleOffer.id!==first)).state.roleOffer.id;
  await b.request(swap('accept',{id:first}),notice);
  const recovered=a.next(m=>state(m)&&getRole(m,host.playerId)==='trickster');
  const accepted=await b.request(swap('accept',{id:second}),m=>state(m)&&getRole(m,ally.playerId)==='medic');
  const newKit=(await recovered).state.players.find(p=>p.id===host.playerId);
  assert.deepEqual([newKit.name,newKit.callsign,newKit.credits,newKit.primary],[gear.name,'Cue',gear.credits,gear.primary]);
  assert.equal(accepted.state.players.find(p=>p.id===ally.playerId).name,'Patch');
  assert.equal(new Set(accepted.state.players.filter(p=>p.team===0).map(p=>p.role)).size,5);
  assert.equal(getRole(accepted,third.playerId),'warden');
  await b.disconnect();
  const again=await peer(),rejoin=await again.join({room:host.room,token:ally.token});
  assert.deepEqual([rejoin.matchId,rejoin.playerId,rejoin.role],[matchId,ally.playerId,'medic']);
  await app.close();
  const replay=await review(path.join(dir,matchId+'.ndjson'),{seats:[host.playerId,ally.playerId]});
  const saved=replay.terminalSnapshots[host.playerId].players.find(p=>p.id===host.playerId);
  assert.deepEqual([saved.role,saved.name,saved.primary.id],['trickster','Alpha','rifle']);
});

test('unranked holds the horn until ten human seats; assembly dropout requeues remaining players',async t=>{
  const {peer}=await fixture(t);
  const players=[];let last;
  for(let i=0;i<10;i++){const p=await peer();last=await p.join({mode:'unranked',name:'Operator '+i});players.push(p);assert.equal(last.waitingFor,9-i);}
  const live=await players[0].next(m=>m.type==='state'&&m.state.tick>=1);
  assert.ok(live.state.players.every(p=>!p.bot));assert.equal(live.state.waitingFor,0);
  const newGame=players[0].next(m=>m.type==='welcome'&&m.matchId!==last.matchId);
  await players[9].disconnect();const reset=await newGame;
  assert.equal(reset.waitingFor,1);
  const replacement=await peer();const filled=await replacement.join({mode:'unranked'});assert.equal(filled.room,reset.room);assert.equal(filled.waitingFor,0);
});

test('team text, voice signalling and report acknowledgments obey seat boundaries',async t=>{
  const {peer,dir}=await fixture(t),a=await peer(),b=await peer(),enemy=await peer();
  const host=await a.join({mode:'private'}),ally=await b.join({mode:'private',room:host.room,team:0});
  const opponent=await enemy.join({mode:'private',room:host.room,team:1});
  const inbound=b.next(m=>m.type==='voice');
  a.send({type:'voice',to:ally.playerId,data:{description:{type:'offer',sdp:'v=0'}}});
  assert.equal((await inbound).from,host.playerId);
  a.send({type:'voice',to:opponent.playerId,data:{description:{type:'offer',sdp:'v=0'}}});
  a.send({type:'chat',value:'Hold mid'});
  const message=await b.next(m=>m.type==='state'&&m.state.chat.length>0);
  assert.equal(message.state.chat[0].text,'Hold mid');
  const hidden=await enemy.next(m=>m.type==='state');
  assert.equal(hidden.state.chat.length,0);assert.ok(!enemy.messages.some(m=>m.type==='voice'));
  const r=await a.request({type:'report',value:{target:opponent.playerId,reason:'Abusive text'}},m=>m.type==='report_ack');
  assert.equal(r.matchId,host.matchId);
  const db=new DatabaseSync(path.join(dir,'support.sqlite'),{readOnly:true});
  const audit=db.prepare('SELECT target,reporter FROM cases WHERE id=?').get(r.caseId);db.close();
  assert.equal(audit.target,opponent.playerId);assert.equal(audit.reporter,host.playerId);
});
test('voice block closes direct peers, suppresses both signaling directions and persists on seat recovery',async t=>{
  const {peer}=await fixture(t),a=await peer(),b=await peer();
  const host=await a.join({mode:'private'}),ally=await b.join({mode:'private',room:host.room,team:0});
  const closed=a.next(m=>m.type==='voiceClosed');
  b.send({type:'block',value:host.playerId});assert.equal((await closed).blocked,true);
  const offer={description:{type:'offer',sdp:'v=0'}};
  for(const [p,to] of [[a,ally.playerId],[b,host.playerId]])p.send({type:'voice',to,data:offer});
  await Promise.all([a,b].map(p=>p.request({type:'echo',sent:1},m=>m.type==='echo')));
  assert.ok([a,b].every(p=>!p.messages.some(m=>m.type==='voice')));
  const departed=a.next(m=>m.type==='voiceClosed'&&m.from===ally.playerId&&!m.blocked);
  await b.disconnect();await departed;
  const recovered=await peer(),welcome=await recovered.join({room:host.room,token:ally.token});
  assert.deepEqual(welcome.blocked,[host.playerId]);
  const replaced=await peer(),again=await replaced.join({room:host.room,token:host.token});
  assert.deepEqual(again.voiceUnavailable,[ally.playerId]);
});
test('voice host configuration issues only time-limited per-seat relay credentials',()=>{
  assert.deepEqual(seatIceServers('ROOM','p0',{}),[]);
  const env={SIEGE_TURN_SECRET:'fixture-relay-secret',SIEGE_STUN_URLS:'stun:stun.example.test:3478,https://unrelated.example.test',SIEGE_TURN_URLS:'turn:relay.example.test:3478?transport=udp,turns:relay.example.test:5349'};
  const [discovery,relay]=seatIceServers('ROOM','p0',env,100000);
  assert.deepEqual(discovery.urls,['stun:stun.example.test:3478']);
  assert.equal(relay.urls.length,2);assert.equal(relay.username,'7300:ROOM:p0');
  assert.equal(relay.credential,createHmac('sha1',env.SIEGE_TURN_SECRET).update(relay.username).digest('base64'));
  assert.ok(!JSON.stringify(relay).includes(env.SIEGE_TURN_SECRET));
  assert.notDeepEqual(relay,seatIceServers('ROOM','p1',env,100000)[1]);
  assert.equal(seatIceServers('ROOM','p1',{...env,SIEGE_TURN_SECRET:''}).length,1);
});

for(const variant of ['regular','ancient-assault'])test('an event observer has no squad seat, receives the delayed field view and cannot originate squad commands'+(variant==='ancient-assault'?' in Ancient Assault':''),async t=>{
  let offset=0;
  const {peer}=await fixture(t,{clock:()=>performance.now()+offset});
  const host=await peer(),ally=await peer(),enemy=await peer(),observer=await peer();
  const a=await host.join({mode:'private',team:0,variant}),b=await ally.join({mode:'private',team:0,room:a.room});
  await enemy.join({mode:'private',team:1,room:a.room});
  const noKey=await observer.request({type:'join',mode:'observe',build:BUILD,protocol:PROTOCOL,room:a.room},m=>m.type==='error');
  assert.match(noKey.message,/credential/);
  const start=performance.now(),eventSeat=await observer.join({mode:'observe',room:a.room,key:'local-observer-test'});
  assert.equal(eventSeat.playerId,null);
  assert.equal(eventSeat.delay,30);
  assert.equal(eventSeat.token,undefined);
  const squadSignal=ally.next(m=>m.type==='voice');
  const sdp={description:{type:'offer',sdp:'v=0'}};
  host.send({type:'voice',to:b.playerId,data:sdp});
  assert.equal((await squadSignal).from,a.playerId);
  host.send({type:'chat',value:'Regroup at our fountain'});
  const own=await host.request({type:'input',input:{seq:1,ping:'Roshan'}},m=>m.type==='state'&&m.state.events.some(e=>e.type==='ping'&&e.actor===a.playerId));
  const seenByAlly=await ally.next(m=>m.type==='state'&&m.state.chat.length>0&&m.state.events.some(e=>e.type==='ping'));
  assert.equal(seenByAlly.state.chat[0].text,'Regroup at our fountain');
  const opposite=await enemy.next(m=>m.type==='state');
  assert.ok(!opposite.state.events.some(e=>e.type==='ping'));
  assert.deepEqual(opposite.state.chat,[]);
  observer.send({type:'chat',value:'Observer annotation'});
  observer.send({type:'voice',to:b.playerId,data:sdp});
  observer.send({type:'input',input:{seq:2,ping:'Danger'}});
  await observer.request({type:'echo',sent:3},m=>m.type==='echo');
  assert.ok(!observer.messages.some(m=>m.type==='state'||m.type==='voice'));
  const allPlayers=await host.next(m=>m.type==='state'&&m.state.tick>own.state.tick+8);
  assert.ok(allPlayers.state.chat.every(m=>m.actor===a.playerId));
  assert.ok(!allPlayers.state.events.some(e=>e.label==='Danger'));
  assert.ok(!ally.messages.some(m=>m.type==='voice' && m.from!==a.playerId));
  // The clock is injectable; the network, stream pacing and scoped projections are real.
  // Sample 28 seconds after joining. Count time already spent exchanging
  // the real messages above so a busy worker cannot skip the boundary.
  offset=Math.max(0,28000-(performance.now()-start));
  await new Promise(r=>setTimeout(r,80));
  assert.ok(performance.now()-start+offset<30000);
  assert.ok(!observer.messages.some(m=>m.type==='state'));
  offset=30000;
  const delayed=await observer.next(m=>m.type==='state'&&m.state.delayed&&m.state.events.some(e=>e.type==='ping'&&e.actor===a.playerId));
  assert.equal(delayed.state.matchId,a.matchId);
  assert.equal(delayed.state.players.length,10);
  for(const site of delayed.state.sockets){
    assert(!Object.keys(site).some(key=>key.startsWith('_')));
    assert.equal(site.ancientPhase,variant==='ancient-assault'?'whole':undefined);
  }
  assert.ok(delayed.state.players.every(p=>Number.isFinite(p.x)));
  assert.equal(delayed.state.chat,undefined);
  assert.ok(!('iceServers' in delayed.state));
  assert.ok(!observer.messages.some(m=>m.type==='voice'));
});
test('disconnect interrupts an objective; reconnect preserves the living body and clears channel progress',async t=>{
  function fixtureGame(opts){
    const g=sim.createGame(opts);g.phase='live';g.time=10;g.nextWave=30;
    for (const p of g.players){p.bot=false;p.connected=false;}
    const site=g.sockets[1];site.graceEnd=110;
    for (const s of g.structures)if(s.team===1)s.hp=0;
    Object.assign(g.players[0],{x:site.x+.75,y:site.y,z:site.z});
    return g;
  }
  const {peer}=await fixture(t,{sim:{...sim,createGame:fixtureGame}});
  const a=await peer(),host=await a.join({mode:'private',team:0,role:'scout'}),b=await peer();
  await b.join({mode:'private',room:host.room,team:0,role:'medic'});
  const began=await a.request({type:'input',input:{seq:1,interact:true}},m=>m.type==='state'&&m.state.sockets[1].channel);
  assert.equal(began.state.sockets[1].channel.playerId,host.playerId);
  await a.disconnect();
  await b.next(m=>m.type==='state'&&m.state.players.find(p=>p.id===host.playerId).connected===false);
  const c=await peer();await c.join({room:host.room,token:host.token});
  const fresh=await c.next(m=>m.type==='state'&&!m.state.sockets[1].channel);
  const resumed=fresh.state.players.find(p=>p.id===host.playerId);
  assert.equal(resumed.hp,100);assert.equal(fresh.state.sockets[1].armedAt,null);assert.equal(fresh.state.ack,1);
  const restart=await c.request({type:'input',input:{seq:2,interact:true}},m=>m.type==='state'&&m.state.sockets[1].channel);
  assert.ok(restart.state.sockets[1].channel.start>began.state.sockets[1].channel.start);
});

test('reinforcement rotation starts at the current default ally and a dead squad cannot scout from its bodies',async t=>{
  let game;
  const {peer}=await fixture(t,{sim:{...sim,createGame(options){return game=sim.createGame(options);}}});
  const host=await peer(), seat=await host.join({mode:'private',team:0,role:'scout'});
  await host.request({type:'pause'},m=>m.type==='state'&&m.state.paused);
  const self=game.players.find(p=>p.id===seat.playerId), foe=game.players.find(p=>p.team!==self.team);
  self.hp=0;
  const allies=game.players.filter(p=>p.team===self.team&&p.hp>0);
  const scope=id=>m=>m.type==='state'&&m.state.observerId===id;
  await host.next(scope(allies[0].id));
  await host.request({type:'spectate'},scope(allies[1].id));
  await host.request({type:'spectate',value:foe.id},scope(allies[1].id));
  await host.request({type:'spectate',value:allies[0].id},scope(allies[0].id));
  for(const p of allies)p.hp=0;
  Object.assign(foe,{x:self.x,y:self.y,z:self.z});
  game.emit('shot',{actor:foe.id,x:foe.x,y:foe.y,z:foe.z});
  game.emit('ping',{team:self.team,actor:self.id,label:'Mid'});
  game.effects.push({id:'test-veil',team:foe.team,type:'smoke',x:self.x,z:self.z,y:self.y});
  const {state}=await host.next(scope(self.id));
  assert.equal(state.players.find(p=>p.id===foe.id).x,undefined);
  assert.ok(!state.events.some(e=>e.type==='shot'&&e.actor===foe.id));
  assert.ok(state.events.some(e=>e.type==='ping'&&e.team===self.team));
  assert.ok(!state.effects.some(e=>e.id==='test-veil'));
  assert.ok(state.creeps.every(c=>c.team===self.team));
});

test('delta reconstruction removes hidden enemies, expires old events and preserves interpolated history',()=>{
  const cache=createWireEncoder(),first={tick:2,players:[{id:'p0',x:1,primary:{mag:24}},{id:'p5',x:9,hp:100}],events:[{id:1,type:'shot'}]};
  const full=encodeState(cache,first).state;
  const baseline=JSON.parse(JSON.stringify(full));
  first.players[0].primary.mag=23;
  const second={tick:3,players:[first.players[0],{id:'p5'}],events:[{id:2,type:'reload'}]};
  const change=encodeState(cache,second).delta;
  const next=applyStateDelta(baseline,JSON.parse(JSON.stringify(change)));
  assert.deepEqual(next.players,second.players);assert.equal(baseline.players[1].x,9);
  assert.deepEqual(next.events,second.events);assert.equal(next.players[1].hp,undefined);
  assert.equal(applyStateDelta(next,change),null);
});

test('a seat resumes from its last sent delta after backpressure and can still explicitly resynchronize or rejoin',async t=>{
  const projections=new Map();
  const {peer}=await fixture(t,{sim:{...sim,snapshot(g,id,frame){
    const scoped=sim.snapshot(g,id,frame);
    projections.set(scoped.tick,JSON.parse(JSON.stringify(scoped)));
    return scoped;
  }}}),a=await peer();
  const bad=await a.request({type:'join',protocol:PROTOCOL,build:'stale',mode:'private'},m=>m.type==='error');
  assert.equal(bad.code,'BUILD_MISMATCH');
  const joined=await a.join({mode:'private',delta:true});assert.equal(joined.protocol,PROTOCOL);
  await a.next(m=>m.type==='delta'&&m.delta.seq===5);
  const pause=n=>new Promise(r=>setTimeout(r,n));
  await pause(250);assert.equal(Math.max(...a.messages.filter(m=>m.type==='delta').map(m=>m.delta.seq)),5);
  const sixth=await a.request({type:'receipt',seq:5},m=>m.type==='delta'&&m.delta.seq===6);
  assert.equal(sixth.delta.base,5);
  let latest;
  for(const m of a.messages){
    if(m.type==='state')latest=m.state;
    if(m.type==='delta')latest=applyStateDelta(latest,m.delta);
  }
  assert.equal(latest.wireSeq,6);
  const expected=projections.get(latest.tick);
  for(const field of ['players','creeps','structures','sockets','field','effects','events','time']){
    assert.deepEqual(latest[field],expected[field]);
  }
  assert.ok(latest.players.every(p=>p.team===0||p.x===undefined));
  const reset=await a.request({type:'resync'},m=>m.type==='state'&&m.state.wireSeq>6);
  assert.ok(reset.state.tick>=latest.tick);
  assert.ok(reset.state.players.every(p=>p.team===0||p.x===undefined));
  const next=await a.request({type:'receipt',seq:reset.state.wireSeq},m=>m.type==='delta'&&m.delta.base===reset.state.wireSeq);
  assert.ok(applyStateDelta(reset.state,next.delta));
  const newSocket=await peer();
  const fenced=once(a.ws,'close');const resumed=await newSocket.join({room:joined.room,token:joined.token,delta:true});
  await fenced;assert.equal(resumed.playerId,joined.playerId);
  const current=newSocket.messages.find(m=>m.type==='state')??await newSocket.next(m=>m.type==='state');
  assert.equal(current.state.wireSeq,1);
});

test('input lease clears movement, firing and interaction before an abandoned tab can finish a plant',async t=>{
  let g;
  const f=await armoryFixture(t,{sim:{...sim,createGame(o){return g=sim.createGame(o);}}});
  await f.advance(1600);
  assert.equal(g.phase,'live');assert.equal(g.time,0);
  async function confirmed(seq,values){
    const ack=f.client.next(m=>m.type==='state'&&m.state.ack===seq);
    f.input(seq,values);await f.received();await f.advance(4);await ack;
  }
  await confirmed(1,{fire:true,interact:true,mz:1});
  const p=g.players.find(p=>p.id===f.seat.playerId);
  assert.equal(p.input.interact,true);assert.equal(p.input.fire,true);assert.equal(p.input.mz,1);
  await new Promise(r=>setTimeout(r,350)); // The input lease uses real monotonic time.
  await f.advance(1);
  assert.equal(p.input.interact,undefined);assert.equal(p.input.fire,undefined);assert.equal(p.input.mz,0);
  await confirmed(2,{fire:false,mx:1});
  assert.equal(p.input.mx,1);
});

test('governed replay and case access survive a process restart',async t=>{
  const {peer,app,dir}=await fixture(t),a=await peer(),b=await peer();
  const host=await a.join({mode:'private'}),target=await b.join({mode:'private',room:host.room,team:1});
  const filed=await a.request({type:'report',value:{target:target.playerId,reason:'Match incident'}},m=>m.type==='report_ack');
  const check=await a.request({type:'supportStatus'},m=>m.type==='support_status');
  assert.equal(check.cases[0].caseId,filed.caseId);
  const {staffAction}=await import('../server/support.js');
  staffAction(dir,'decide',{caseId:filed.caseId,outcome:'upheld',reason:'Reviewed fixture incident'});
  await app.close();
  const second=createSiegeServer({directory:dir});
  try{
    const {port}=await second.listen(0,'127.0.0.1'),url='http://127.0.0.1:'+port;
    const headers={authorization:'Bearer '+host.token};
    const res=await fetch(url+'/api/replays/'+host.matchId,{headers});assert.equal(res.status,200);
    const terminal=JSON.parse((await res.text()).trim().split('\n').at(-1));assert.equal(terminal.data.reason,'service-shutdown');
    assert.ok((await review(path.join(dir,host.matchId+'.ndjson'))).ticks>=0);
    const archived=await fetch(url+'/api/support/'+host.matchId,{method:'POST',headers:{authorization:'Bearer '+target.token},body:JSON.stringify({type:'appeal',caseId:filed.caseId,reason:'Request another review'})});
    assert.equal(archived.status,200);assert.equal((await archived.json()).type,'appeal_ack');
    const outsider=await fetch(url+'/api/support/'+host.matchId,{method:'POST',headers:{authorization:'Bearer outsider'},body:JSON.stringify({type:'supportStatus'})});
    assert.deepEqual((await outsider.json()).cases,[]);
  }finally{await second.close();}
});

test('network pose precision is bounded while local prediction and authoritative hitboxes retain full precision',()=>{
  const game=sim.createGame();
  const p=game.players[1];p.x+=0.00374;p.z-=0.00281;p.yaw=0.123456789;
  const original=[p.x,p.y,p.z,p.yaw];
  const view=sim.snapshot(game,'p0').players.find(row=>row.id===p.id);
  assert.ok(Math.abs(view.x-p.x)<=.005 && Math.abs(view.z-p.z)<=.005);
  assert.ok(Math.abs(view.yaw-p.yaw)<=1/8192);
  assert.equal(sim.snapshot(game,p.id).players.find(row=>row.id===p.id).x,p.x);
  assert.deepEqual([p.x,p.y,p.z,p.yaw],original);
});

test('allocation drain preserves established matches and rejects fresh allocations until ready',async t=>{
  const {http,app,peer}=await fixture(t);
  const a=await peer(),first=await a.join({mode:'private'});
  app.setDraining(true);assert.equal((await fetch(http+'/ready')).status,503);
  const b=await peer(),failure=await b.request({type:'join',protocol:PROTOCOL,build:BUILD,mode:'practice'},m=>m.type==='error');
  assert.match(failure.message,/finishing active matches/);
  const joined=await b.join({mode:'private',room:first.room,team:1});assert.equal(joined.matchId,first.matchId);
  await b.disconnect();const c=await peer(),resumed=await c.join({room:first.room,token:joined.token});assert.equal(resumed.playerId,joined.playerId);
  app.setDraining(false);assert.equal((await fetch(http+'/ready')).status,200);
});

test('the browser handshake accepts a bare permessage-deflate offer',async t=>{
  const {http}=await fixture(t);
  // Firefox can offer the extension without client_max_window_bits.
  const ws=new WebSocket(http.replace('http://','ws://')+'/ws',{perMessageDeflate:{clientMaxWindowBits:false}});
  await once(ws,'open');
  const reply=once(ws,'message');
  ws.send(JSON.stringify({type:'join',mode:'practice',protocol:PROTOCOL,build:BUILD}));
  const [bytes]=await reply;assert.equal(JSON.parse(bytes).type,'welcome');ws.close();
});

test('operator identities travel with their faction when strongholds swap',()=>{
  const g=sim.createGame({factions:['T','CT']});
  const view=sim.snapshot(g,'p0');assert.equal(view.players[0].faction,'T');assert.equal(view.players[0].callsign,'Rook');
  assert.equal(view.players[5].faction,'CT');assert.equal(view.players[5].callsign,'Finch');
});

test('completed rounds publish one final frame and can still resynchronize a returning browser',async t=>{
  const {peer}=await fixture(t),a=await peer();await a.join({mode:'training',delta:true});
  const final=await a.request({type:'skipLesson'},m=>m.type==='delta'&&m.delta.top.phase==='ended');
  a.send({type:'receipt',seq:final.delta.seq});
  const count=a.messages.length;await new Promise(r=>setTimeout(r,220));
  assert.equal(a.messages.length,count);
  const latest=await a.request({type:'resync'},m=>m.type==='state'&&m.state.phase==='ended');
  assert.equal(latest.state.result.reason,'Training skipped');
});

test('old round inputs cannot arm, move, or spend the new wallet even with a higher sequence',async t=>{
  const {app,peer}=await fixture(t),a=await peer(),before=await a.join({mode:'private'});
  const after=await a.request({type:'reset'},m=>m.type==='welcome'&&m.matchId!==before.matchId);
  a.send({type:'input',matchId:before.matchId,input:{seq:891,mz:1,interact:true,fire:true,buy:'rifle'}});
  const current=await a.request({type:'input',matchId:after.matchId,input:{seq:1,yaw:0}},m=>m.type==='state'&&m.state.ack===1);
  const p=current.state.players.find(p=>p.id===before.playerId);assert.equal(p.credits,3000);assert.equal(p.primary,null);
  assert.equal(current.state.matchId,after.matchId);assert.ok(app.metrics().rejectedInputs>=1);
});

test('stopped assembly accepts only fresh allied planning, enforces cooldown and replays every accepted same-tick decision',async t=>{
  const {app,dir,peer}=await fixture(t);
  const a=await peer(),opponent=await peer(),b=await peer();
  const host=await a.join({mode:'unranked'}),other=await opponent.join({mode:'unranked'}),ally=await b.join({mode:'unranked'});
  const before=(await a.next(m=>m.type==='state')).state.players.find(p=>p.id===host.playerId);
  const signal=(seq,ping)=>({type:'input',matchId:host.matchId,input:{seq,ping,mz:1,fire:true,tool:true,buy:'rifle',yaw:1,pitch:.2}});
  const one=await a.request(signal(1,'Top lane'),m=>m.type==='state'&&m.state.ack===1);
  const initial=one.state.events.find(e=>e.type==='ping'&&e.inputSeq===1);
  assert.equal(one.state.tick,0);assert.equal(initial.anchor,'tower-0-top-1');
  assert.equal(one.state.lanePlans[0].lane,'top');
  a.send(signal(2,'Mid lane'));a.send(signal(2,'Bottom lane'));
  await a.request({type:'echo',sent:10},m=>m.type==='echo');
  const cooled=(await b.next(m=>m.type==='state')).state;
  assert.equal(cooled.lanePlans.length,1);assert.equal(cooled.lanePlans[0].lane,'top');
  await new Promise(resolve=>setTimeout(resolve,1060));
  a.send(signal(2,'Bottom lane'));
  await a.request({type:'echo',sent:11},m=>m.type==='echo');
  const two=await a.request(signal(3,'Bottom lane'),m=>m.type==='state'&&m.state.ack===3);
  const after=two.state.players.find(p=>p.id===host.playerId);
  assert.equal(two.state.tick,0);assert.equal(two.state.waitingFor,7);
  for(const field of ['x','z','role','toolReadyAt','credits','primary','hp','lastFired'])assert.deepEqual(after[field],before[field]);
  assert.equal(two.state.lanePlans[0].lane,'bottom');
  const viewed=await opponent.next(m=>m.type==='state');
  assert.deepEqual(viewed.state.lanePlans,[]);
  assert.ok(!viewed.state.events.some(e=>e.type==='ping'));
  assert.notEqual(other.playerId,ally.playerId);
  await app.close();
  const file=path.join(dir,host.matchId+'.ndjson'),rows=(await readFile(file,'utf8')).trim().split('\n').map(JSON.parse);
  assert.deepEqual(rows.filter(r=>r.type==='planning-input').map(r=>[r.tick,r.data.input.seq]),[[0,1],[0,3]]);
  assert.deepEqual(rows.filter(r=>r.type==='event'&&r.data.type==='ping').map(r=>r.data.inputSeq),[1,3]);
  const replay=await review(file);
  assert.equal(replay.counts.ping,2);assert.equal(replay.ticks,0);
});
test('private pause admits assembly planning without moving the frozen operator or bypassing the next ping cooldown',async t=>{
  const {app,dir,peer}=await fixture(t),a=await peer(),b=await peer();
  const host=await a.join({mode:'private'});await b.join({mode:'private',room:host.room,team:0});
  const paused=(await a.request({type:'pause'},m=>m.type==='state'&&m.state.paused)).state;
  const mark=await a.request({type:'input',input:{seq:1,ping:'Roshan',fire:true,mz:1,buy:'rifle'}},m=>m.type==='state'&&m.state.ack===1);
  assert.equal(mark.state.tick,paused.tick);
  assert.equal(mark.state.events.find(e=>e.type==='ping'&&e.inputSeq===1).anchor,'site-pit-top');
  await a.request({type:'pause'},m=>m.type==='state'&&!m.state.paused);
  const early=await a.request({type:'input',input:{seq:2,ping:'Danger'}},m=>m.type==='state'&&m.state.ack===2);
  assert.ok(!early.state.events.some(e=>e.inputSeq===2));
  await app.close();assert.equal((await review(path.join(dir,host.matchId+'.ndjson'))).counts.ping,1);
});

async function armoryFixture(t,options={},entry={mode:'private',team:0}){
  let now=0,serial=0;
  const {app,dir,peer}=await fixture(t,{...options,clock:()=>now});
  const client=await peer(),seat=await client.join(entry);
  function input(seq,values={},sender=client){
    sender.send({type:'input',matchId:seat.matchId,input:{seq,mx:0,mz:0,yaw:.79,pitch:0,...values}});
  }
  function received(sender=client){
    const sent=++serial;
    return sender.request({type:'echo',sent},m=>m.type==='echo'&&m.sent===sent);
  }
  async function advance(ticks){
    // Advance the normal fixed clock only after the WS echo fences the burst.
    // Each increment stays inside the host's 250ms real-time catch-up limit.
    for(let left=ticks;left>0;left-=16){
      const step=Math.min(left,16),target=app.metrics().ticks+step;
      now+=step*1000/64;
      const deadline=performance.now()+8000;
      while(app.metrics().ticks<target){
        assert.ok(performance.now()<deadline,'authority should drain the expected ticks');
        await new Promise(resolve=>setTimeout(resolve,4));
      }
    }
  }
  async function finish(){
    await app.close();
    const file=path.join(dir,seat.matchId+'.ndjson');
    const rows=(await readFile(file,'utf8')).trim().split('\n').map(JSON.parse);
    const replay=await review(file,{seats:[seat.playerId]});
    const player=replay.terminalSnapshots[seat.playerId].players.find(p=>p.id===seat.playerId);
    const inputs=rows.filter(r=>r.type==='input'&&r.data.playerId===seat.playerId);
    assert.equal(new Set(inputs.map(r=>r.tick)).size,inputs.length,'at most one input per seat per tick');
    assert.deepEqual(inputs.map(r=>r.data.input.seq),inputs.map(r=>r.data.input.seq).sort((a,b)=>a-b));
    return {rows,player,inputs:inputs.map(r=>r.data.input),events:rows.filter(r=>r.type==='event'&&r.data.actor===seat.playerId).map(r=>r.data)};
  }
  async function pausedSnapshot(){
    const packet=client.next(m=>m.type==='state');
    now+=8*1000/64;
    return (await packet).state;
  }
  return {client,seat,peer,input,received,advance,pausedSnapshot,finish};
}
test('solo pause freezes the authority, discards pending actions and resumes on a fresh press',async t=>{
  let game;
  const f=await armoryFixture(t,{sim:{...sim,createGame(options){return game=sim.createGame(options);}}},{mode:'practice',soloOpening:true});
  const owner=game.players.find(p=>p.id===f.seat.playerId);
  const pause=(paused,matchId=f.seat.matchId)=>f.client.send({type:'pause',paused,matchId});
  f.input(1,{soloReady:true,buy:'rifle'});await f.received();await f.advance(64);
  assert.equal(game.phase,'live');assert.equal(owner.weapon,'rifle');
  f.input(2,{mz:1,fire:true,firePress:2});await f.received();await f.advance(1);
  assert.equal(owner.primary.mag,23);
  const frozen={tick:game.tick,time:game.time,x:owner.x,z:owner.z,ammo:owner.primary.mag};
  f.input(3,{mx:1,fire:true,firePress:3});pause(true);await f.received();
  f.input(4,{mx:1,fire:true,firePress:4});pause(true);pause(false,'old-round');await f.received();
  for(let i=0;i<2;i++){
    const s=await f.pausedSnapshot(),p=s.players.find(p=>p.id===owner.id);
    assert.equal(s.paused,true);
    assert.deepEqual({tick:s.tick,time:s.time,x:p.x,z:p.z,ammo:p.primary.mag},frozen);
  }
  pause(false);pause(false);await f.received();await f.advance(16);
  assert.equal(owner.input.mx,0);assert.equal(owner.input.mz,0);assert(!owner.input.fire);
  assert.equal(owner.primary.mag,frozen.ammo);
  const rest=[owner.x,owner.z];
  // These retransmissions share the discarded or paused sequence. A later
  // packet renews the physical press made during the pause.
  f.input(3,{mz:1,fire:true,firePress:3});f.input(4,{mz:1,fire:true,firePress:4});
  f.input(5,{fire:true,firePress:4});await f.received();await f.advance(16);
  assert.deepEqual([owner.x,owner.z],rest);assert.equal(owner.primary.mag,frozen.ammo);
  f.input(6,{mz:1,fire:true,firePress:6});pause(false);await f.received();await f.advance(4);
  assert.equal(owner.primary.mag,frozen.ammo-1);
  assert(Math.hypot(owner.x-rest[0],owner.z-rest[1])>.01);
  const {inputs,events}=await f.finish();
  assert(!inputs.some(i=>i.seq===3||i.seq===4));
  assert.equal(events.filter(e=>e.type==='shot').length,2);
});
test('explicit local pause applies to each drill and shared rooms retain their host controls',async t=>{
  const {peer}=await fixture(t);
  for(const mode of ['training','range','tour','private','unranked']){
    const client=await peer(),seat=await client.join({mode});
    const desired=async value=>{
      client.send({type:'pause',paused:value,matchId:seat.matchId});
      await client.request({type:'echo',sent:1},m=>m.type==='echo');
      return (await client.next(m=>m.type==='state')).state.paused;
    };
    if(['private','unranked'].includes(mode)){
      assert.equal(await desired(true),false,mode);
      if(mode==='private'){
        await client.request({type:'pause'},m=>m.type==='state'&&m.state.paused);
        assert.equal(await desired(false),true);
        await client.request({type:'pause'},m=>m.type==='state'&&!m.state.paused);
      }
    }else{
      assert.equal(await desired(true),true,mode);assert.equal(await desired(true),true,mode);
      assert.equal(await desired(false),false,mode);assert.equal(await desired(false),false,mode);
    }
    await client.disconnect();
  }
});
test('reconnecting to a paused solo seat restores the frozen tick and discarded input floor',async t=>{
  let game;
  const f=await armoryFixture(t,{sim:{...sim,createGame(opts){
    const created=sim.createGame(opts);if(opts.mode==='practice')game=created;return created;
  }}},{mode:'practice',soloOpening:true});
  f.input(5,{soloReady:true});await f.received();await f.advance(64);
  const actor=game.players.find(p=>p.id===f.seat.playerId),{x,z}=actor;
  f.input(6,{mz:1,fire:true,firePress:6});
  const {state:paused}=await f.client.request({type:'pause',paused:true},m=>m.type==='state'&&m.state.paused);
  f.input(7,{mz:1,fire:true,firePress:7});await f.received();
  await f.client.disconnect();
  // A second room consumes the elapsed wall time while the solo seat is offline.
  const other=await f.peer();await other.join({mode:'range'});await f.advance(16);
  const exited=once(other.ws,'close');other.send({type:'leave'});await exited;
  const returning=await f.peer();
  const snap=returning.next(m=>m.type==='state');
  const welcome=await returning.join({room:f.seat.room,token:f.seat.token});
  assert.equal(welcome.matchId,f.seat.matchId);assert.equal(welcome.playerId,f.seat.playerId);
  assert.equal(welcome.paused,true);assert.equal(welcome.ack,5);assert.equal(welcome.inputFloor,7);
  const {state}=await snap;
  assert.equal(state.paused,true);assert.equal(state.tick,paused.tick);assert.equal(state.time,paused.time);
  returning.send({type:'pause',paused:false});
  for(const seq of [5,6,7])f.input(seq,{mz:1,fire:true,firePress:seq},returning);
  await f.received(returning);await f.advance(12);
  assert.deepEqual([actor.x,actor.z,actor.sidearm.mag],[x,z,15]);
  f.input(8,{mz:1,fire:true,firePress:8},returning);await f.received(returning);await f.advance(4);
  assert.equal(actor.sidearm.mag,14);assert(Math.hypot(actor.x-x,actor.z-z)>.01);
  const {inputs}=await f.finish();assert.deepEqual(inputs.map(i=>i.seq),[5,8]);
});
test('disconnected live solo pause expires after forty minutes and frees its room',async t=>{
  const minute=60000;
  let wall=Date.now();
  t.mock.method(Date,'now',()=>wall);
  const {peer,app,dir,http}=await fixture(t);
  const client=await peer(),seat=await client.join({mode:'practice',soloOpening:true});
  await client.request({type:'input',input:{seq:1,soloReady:true}},m=>m.type==='state'&&m.state.phase==='live');
  const {state:frozen}=await client.request({type:'pause',paused:true},m=>m.type==='state'&&m.state.paused);
  await client.disconnect();
  // Run the real 4 ms server timer against wall-clock jumps, leaving simulation time alone.
  const sweep=()=>new Promise(resolve=>setTimeout(resolve,20));
  await sweep();assert.equal(app.metrics().clients,0);
  wall+=39*minute;await sweep();
  const returning=await peer(),snapshot=returning.next(m=>m.type==='state');
  const restored=await returning.join({room:seat.room,token:seat.token});
  assert.equal(restored.matchId,seat.matchId);assert.equal(restored.playerId,seat.playerId);
  const {state}=await snapshot;assert.equal(state.paused,true);assert.equal(state.tick,frozen.tick);
  const receipt=path.join(dir,seat.matchId+'.access.json');
  wall+=45*minute;await sweep();
  await assert.rejects(readFile(receipt),{code:'ENOENT'});
  const unpaused=await peer();const drill=await unpaused.join({mode:'training'});
  await unpaused.disconnect();
  await returning.disconnect();await sweep();
  assert.equal(app.metrics().clients,0);
  wall+=39*minute-1;await sweep();
  await assert.rejects(readFile(receipt),{code:'ENOENT'});
  wall+=minute+1;
  const deadline=performance.now()+3000;
  let sealed;
  while(!sealed){
    await sweep();
    try{sealed=JSON.parse(await readFile(receipt,'utf8'));}
    catch(e){if(e.code!=='ENOENT'||performance.now()>deadline)throw e;}
  }
  assert.equal(sealed.finishedAt,wall);assert.equal(sealed.result.reason,'practice-left');
  const ledger=(await readFile(path.join(dir,seat.matchId+'.ndjson'),'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(ledger.at(-1).type,'result');assert.equal(ledger.at(-1).tick,frozen.tick);
  const late=await peer();
  const denied=await late.request({type:'join',protocol:PROTOCOL,build:BUILD,room:seat.room,token:seat.token},m=>m.type==='error');
  assert.equal(denied.code,'SEAT_UNAVAILABLE');await late.disconnect();
  const archived=await fetch(http+'/api/replays/'+seat.matchId,{headers:{Authorization:'Bearer '+seat.token}});
  assert.equal(archived.status,200);assert.deepEqual((await archived.text()).trim().split('\n').map(JSON.parse),ledger);
  assert.equal(app.metrics().rooms,1,'the unpaused training room keeps its ordinary post-finish grace');
  assert.equal(JSON.parse(await readFile(path.join(dir,drill.matchId+'.access.json'),'utf8')).result.reason,'practice-left');
  wall+=5*minute+1;await sweep();assert.equal(app.metrics().rooms,0);
});
test('legacy automatic fire held across a solo pause needs a release and new press',async t=>{
  let game;
  const f=await armoryFixture(t,{sim:{...sim,createGame(o){return game=sim.createGame(o);}}},
    {mode:'practice',soloOpening:true});
  const owner=game.players.find(p=>p.id===f.seat.playerId);
  f.input(1,{soloReady:true,buy:'rifle'});await f.received();await f.advance(64);
  f.input(2,{fire:true});await f.received();await f.advance(1);
  assert.equal(owner.primary.mag,23);
  await f.client.request({type:'pause',paused:true},m=>m.type==='state'&&m.state.paused);
  await f.client.request({type:'pause',paused:false},m=>m.type==='state'&&!m.state.paused);
  f.input(3,{fire:true});await f.received();await f.advance(24);
  assert.equal(owner.primary.mag,23);
  f.input(4,{fire:false});await f.received();await f.advance(1);
  f.input(5,{fire:true});await f.received();await f.advance(1);
  assert.equal(owner.primary.mag,22);
  const {events}=await f.finish();assert.equal(events.filter(e=>e.type==='shot').length,2);
});
test('full input buffer admits one physical refund after identical renewals and ignores its resend',async t=>{
  const f=await armoryFixture(t);
  f.input(1,{buy:['smoke','flare']});await f.received();await f.advance(1);
  for(let seq=2;seq<28;seq++)f.input(seq);
  f.input(28,{refund:true});f.input(28,{refund:true});
  await f.received();await f.advance(12);
  f.input(28,{refund:true});await f.received();await f.advance(1);
  const {inputs,player,events}=await f.finish();
  assert.equal(inputs.length,13);
  assert.equal(inputs.at(-1).seq,28);
  assert.equal(inputs.filter(i=>i.refund).length,1);
  assert.equal(events.filter(e=>e.type==='refund').length,1);
  assert.deepEqual(player.armoryReceipt,{revision:2,type:'refund',items:['smoke','flare'],cost:500,delta:500,balance:3000});
  assert.deepEqual(player.utility,[]);
});
test('all-command saturation explicitly refuses the newest request once, retains all earlier commands and rejects replay after reconnect',async t=>{
  const f=await armoryFixture(t);
  f.input(1,{buy:['smoke','flare']});
  for(let seq=2;seq<=12;seq++)f.input(seq,{refund:true});
  const refused=f.client.next(m=>m.type==='armoryDecision');
  f.input(13,{refund:true});f.input(13,{refund:true});
  const denial=await refused;
  assert.deepEqual([denial.matchId,denial.seq,denial.status,denial.reason],[f.seat.matchId,13,'refused','full']);
  assert.match(denial.message,/queue full/i);
  await f.received();await f.advance(12);await f.client.disconnect();
  const again=await f.peer(),restored=await again.join({room:f.seat.room,token:f.seat.token});
  assert.equal(restored.ack,12);assert.equal(restored.inputFloor,13);
  f.input(13,{refund:true},again);await f.received(again);await f.advance(1);
  const {rows,events,inputs,player}=await f.finish();
  assert.deepEqual(inputs.map(i=>i.seq),Array.from({length:12},(_,i)=>i+1));
  assert.deepEqual(rows.filter(r=>r.type==='armory-refused').map(r=>r.data),[{playerId:f.seat.playerId,seq:13,reason:'full'}]);
  assert.equal(events.filter(e=>e.type==='refund').length,1);
  assert.equal(events.filter(e=>e.type==='notice'&&e.reason==='full').length,1);
  assert.equal(player.credits,3000);
});
test('expired ingress lease records one truthful refusal without spending or accepting an expired sequence on retry',async t=>{
  const f=await armoryFixture(t);f.input(20,{buy:'rifle'});await f.received();
  await new Promise(resolve=>setTimeout(resolve,325));
  const refused=f.client.next(m=>m.type==='armoryDecision');
  await f.advance(1);const denial=await refused;
  assert.equal(denial.seq,20);assert.equal(denial.reason,'expired');assert.match(denial.message,/expired/);
  f.input(20,{buy:'rifle'});await f.received();await f.advance(2);
  const {player,events,inputs}=await f.finish();
  assert.equal(inputs.length,0);assert.equal(player.primary,null);assert.equal(player.credits,3000);
  assert.equal(player.armoryReceipt.inputSeq,20);assert.equal(events.filter(e=>e.reason==='expired').length,1);
});
test('command admission preserves firing and using utility before later refunds through two full buffers',async t=>{
  const f=await armoryFixture(t);
  await f.advance(1600); // Play through the normal assembly horn.
  let seq=0;
  async function burst(action){
    f.input(++seq,{buy:['smoke']});await f.received();await f.advance(1);
    for(let i=0;i<18;i++)f.input(++seq);
    f.input(++seq,action);f.input(++seq,{refund:true});
    await f.received();await f.advance(12);
  }
  await burst({fire:true});
  // Own smoke from the first purchase; make the second basket a distinct item.
  f.input(++seq,{buy:['flare']});await f.received();await f.advance(1);
  for(let i=0;i<18;i++)f.input(++seq);
  f.input(++seq,{throw:'flare'});f.input(++seq,{refund:true});await f.received();await f.advance(12);
  const {events,player,inputs}=await f.finish();
  assert.deepEqual(inputs.filter(i=>i.fire||i.throw||i.refund).map(i=>i.fire?'fire':i.throw||'refund'),['fire','refund','flare','refund']);
  assert.ok(events.some(e=>e.type==='shot'));assert.ok(events.some(e=>e.type==='throw'&&e.item==='flare'));
  assert.deepEqual(events.filter(e=>e.action==='armory'&&e.type==='notice').map(e=>e.message),['Refund unavailable after firing','Refund unavailable after using Flare']);
  assert.deepEqual(player.utility,['smoke']);assert.equal(events.filter(e=>e.type==='refund').length,0);
});
test('an entirely distinct movement and aim backlog refuses an armory command without rewriting the path',async t=>{
  const f=await armoryFixture(t);
  await f.advance(1600); // Movement must be live before these twelve distinct inputs enter the buffer.
  for(let seq=1;seq<=12;seq++)f.input(seq,{mx:seq%2?1:-1,yaw:seq*.01});
  const denied=f.client.next(m=>m.type==='armoryDecision');
  f.input(13,{buy:'rifle'});assert.equal((await denied).reason,'full');
  await f.received();await f.advance(12);
  const {inputs,player}=await f.finish();
  assert.equal(inputs.length,12);assert.equal(player.primary,null);
  assert.deepEqual(inputs.map(i=>[i.mx,i.yaw]),Array.from({length:12},(_,i)=>[(i+1)%2?1:-1,(i+1)*.01]));
});
test('replacing an active socket refuses its unapplied purchase once and resumes the same wallet',async t=>{
  const f=await armoryFixture(t);f.input(14,{buy:['smoke','flare']});await f.received();
  const again=await f.peer(),welcome=await again.join({room:f.seat.room,token:f.seat.token});
  assert.equal(welcome.playerId,f.seat.playerId);assert.equal(welcome.inputFloor,14);assert.equal(welcome.ack,-1);
  f.input(14,{buy:['smoke','flare']},again);await f.received(again);await f.advance(1);
  const {events,inputs,player}=await f.finish();
  assert.equal(inputs.length,0);assert.equal(player.credits,3000);assert.deepEqual(player.utility,[]);
  assert.deepEqual(events.filter(e=>e.action==='armory').map(e=>[e.inputSeq,e.reason]),[[14,'interrupted']]);
});

test('a delayed observer retains gate flares and arrivals while personal timers and blocked receipts stay with each traveler',async t=>{
  const {tickField}=await import('../game/field.js');
  const {heightAt,canStand}=await import('../game/map.js');
  let game,offset=0;
  const {peer}=await fixture(t,{clock:()=>performance.now()+offset,sim:{...sim,createGame(options){return game=sim.createGame(options);}}});
  const host=await peer(),rival=await peer(),observer=await peer();
  const a=await host.join({mode:'private',team:0,role:'scout'});
  const b=await rival.join({mode:'private',team:1,role:'scout',room:a.room});
  const guest=await observer.join({mode:'observe',room:a.room,key:'local-observer-test'});
  assert.equal(guest.delay,30);assert.equal(guest.matchId,a.matchId);
  assert.equal(a.playerId,'p0');assert.equal(b.playerId,'p5');

  game.phase='live';game.time=4;game.nextWave=10000;
  for(const p of game.players){p.bot=false;p.input={};}
  const top=game.field.find(f=>f.type==='gate'&&f.side==='top'),bottom=game.field.find(f=>f.type==='gate'&&f.side==='bottom');
  const owner=game.players[0],other=game.players[5];
  function placeAt(p,gate,dx,dz){
    const x=gate.x+dx,z=gate.z+dz;Object.assign(p,{x,z,y:heightAt(x,z),vx:0,vz:0});
  }
  function fieldTicks(n){for(let i=0;i<n;i++){game.tick++;game.time+=1/64;tickField(game,1/64);}}
  // Stage two actual field outcomes in one live room, one for each of the
  // seats the delayed observer uses to build its omniscient view.
  placeAt(other,top,0,2.6);other.input.interact=true;fieldTicks(193);
  const arrival=game.events.find(e=>e.type==='travel_arrived'&&e.actor===other.id);
  assert(arrival);other.input.interact=false;
  const free=[[0,2.6],[-2.2,2.1],[2.2,2.1],[0,-2.6],[-2.6,0],[2.6,0]]
    .filter(([dx,dz])=>canStand(top.x+dx,top.z+dz,.36,game.structures,owner.team));
  const fillers=game.players.filter(p=>p!==owner&&p!==other);
  free.forEach(([dx,dz],i)=>placeAt(fillers[i],top,dx,dz));
  placeAt(owner,bottom,0,-2.6);owner.input.interact=true;fieldTicks(193);owner.input.interact=false;
  const blockage=game.events.at(-1);assert.equal(blockage.type,'travel_blocked');assert.equal(blockage.travel,'gate');
  const flare=game.events.filter(e=>e.type==='gate_flare').at(-1);
  // Existing recall reports follow their previous observer visibility.
  const recall=game.emit('travel_blocked',{actor:owner.id});
  const ownSnapshot=(peer,id,field)=>peer.next(m=>m.type==='state'&&m.state.players.find(p=>p.id===id)?.[field]);
  const [one,two]=await Promise.all([ownSnapshot(host,owner.id,'gateReceipt'),ownSnapshot(rival,other.id,'gateUntil')]);
  assert.equal(one.state.players.find(p=>p.id===owner.id).gateReceipt.at,blockage.t);
  assert.equal(two.state.players.find(p=>p.id===other.id).gateUntil,arrival.t+12);
  assert(!one.state.players.find(p=>p.id===other.id).gateUntil);
  assert(!two.state.players.find(p=>p.id===owner.id).gateReceipt);
  await new Promise(resolve=>setTimeout(resolve,240));
  assert(!observer.messages.some(m=>m.type==='state'));
  const delivered=observer.next(m=>m.type==='state'&&m.state.events.some(e=>e.id===recall.id));
  offset=30100;
  const {state}=await delivered;assert.equal(state.matchId,a.matchId);assert(state.delayed);
  assert(state.players.every(p=>!Object.hasOwn(p,'gateUntil')&&!Object.hasOwn(p,'gateReceipt')));
  assert(!state.events.some(e=>e.id===blockage.id));
  assert(state.events.some(e=>e.id===arrival.id));assert(state.events.some(e=>e.id===flare.id));
});

test('personal satchel hold is visible to each owner and absent in the same delayed observer frame',async t=>{
  const {heightAt}=await import('../game/map.js');
  let game,offset=0;
  const {peer}=await fixture(t,{clock:()=>performance.now()+offset,sim:{...sim,createGame(options){return game=sim.createGame(options);}}});
  const host=await peer(),rival=await peer(),observer=await peer();
  const a=await host.join({mode:'private',team:0,role:'scout'});
  const b=await rival.join({mode:'private',team:1,role:'scout',room:a.room});
  await observer.join({mode:'observe',room:a.room,key:'local-observer-test'});
  Object.assign(game,{phase:'live',time:12,nextWave:Infinity});
  game.players.forEach(p=>{p.bot=false;});
  for(const [team,id] of [[0,a.playerId],[1,b.playerId]]){
    const p=game.players.find(p=>p.id===id),x=team?-2:0,z=team?-2:0,y=heightAt(x,z);
    Object.assign(p,{x,y,z,vx:0,vz:0,primary:{id:'rifle',mag:23,reserve:90,groundTime:20}});
    game.effects.push({id:'satchel-'+team,kind:'satchel',x,y,z,team,owner:id,ends:24,_used:[],_visits:{}});
  }
  function hold(peer,id){
    return peer.request({type:'input',input:{seq:1,interact:true}},
      m=>m.type==='state'&&m.state.players.some(r=>r.id===id&&r.equipmentInteraction?.status==='holding'));
  }
  const [one,two]=await Promise.all([hold(host,a.playerId),hold(rival,b.playerId)]);
  const earliest=Math.max(one.state.time,two.state.time);
  for(const [msg,me,other] of [[one,a,b],[two,b,a]]){
    const own=msg.state.players.find(p=>p.id===me.playerId).equipmentInteraction;
    assert.equal(own.amount,6);assert.equal(own.end-own.start,.75);
    assert(!msg.state.players.find(p=>p.id===other.playerId).equipmentInteraction);
  }
  await new Promise(resolve=>setTimeout(resolve,175));
  const observed=observer.next(m=>m.type==='state'&&m.state.delayed&&m.state.time>=earliest&&m.state.time<earliest+.25);
  offset=30000;
  const {state}=await observed;
  assert.equal(state.matchId,a.matchId);
  assert.equal(state.effects.filter(e=>e.kind==='satchel').length,2);
  assert(state.players.every(p=>!Object.hasOwn(p,'equipmentInteraction')));
  assert(state.effects.every(e=>!Object.hasOwn(e,'_visits')&&!Object.hasOwn(e,'_used')));
});

test('paid primary replacement and accepted order identity stay private during return and reconnect',async t=>{
  let game,offset=0;
  const {peer}=await fixture(t,{clock:()=>performance.now()+offset,sim:{...sim,createGame(options){return game=sim.createGame(options);}}});
  const host=await peer(),rival=await peer(),observer=await peer();
  const a=await host.join({mode:'private',team:0,role:'scout'});
  const b=await rival.join({mode:'private',team:1,role:'scout',room:a.room});
  await observer.join({mode:'observe',room:a.room,key:'local-observer-test'});
  for(const p of game.players)p.bot=false;
  const ownerRow=(s,id)=>s.players.find(p=>p.id===id);
  for(const id of [a.playerId,b.playerId]){
    // The second peer may have inherited a bot's already-paid assembly rifle.
    Object.assign(game.players.find(p=>p.id===id),{credits:6000,primary:null,slot:'sidearm',weapon:'pistol'});
  }
  async function send(p,id,seq,actions){
    return p.request({type:'input',input:{seq,...actions}},m=>m.type==='state'&&ownerRow(m.state,id).armoryReceipt?.inputSeq===seq);
  }
  const purchases=await Promise.all([send(host,a.playerId,1,{buy:'smg'}),send(rival,b.playerId,1,{buy:'smg'})]);
  for(const [i,m] of purchases.entries())assert.equal(ownerRow(m.state,i?b.playerId:a.playerId).armoryReceipt.type,'purchase');
  Object.assign(game,{phase:'live',time:64,combatPulse:2,nextWave:Infinity});
  for(const id of [a.playerId,b.playerId]){
    const p=game.players.find(op=>op.id===id);p.protectionUntil=-999;
    game.damage(p,1000);assert.equal(p.deaths,1);
  }
  const actions={buy:'flare',loanChoice:{death:1,request:true}};
  const pair=await Promise.all([send(host,a.playerId,2,actions),send(rival,b.playerId,2,actions)]);
  for(const [i,{state}] of pair.entries()){
    const me=i?b:a,other=i?a:b;
    const own=ownerRow(state,me.playerId),rivalRow=ownerRow(state,other.playerId);
    assert.deepEqual(own.lostPrimary,{id:'smg',death:1});
    assert.equal(own.armoryReceipt.type,'queued');assert.equal(own.loanElection.inputSeq,2);
    for(const k of ['armoryReceipt','loanElection','lostPrimary'])assert(!Object.hasOwn(rivalRow,k));
  }
  await host.disconnect();
  const reconnected=await peer();
  const welcome=await reconnected.join({mode:'private',room:a.room,token:a.token});
  assert.equal(welcome.playerId,a.playerId);
  const restored=await reconnected.next(m=>m.type==='state'&&ownerRow(m.state,a.playerId).armoryReceipt?.inputSeq===2);
  assert.deepEqual(ownerRow(restored.state,a.playerId).lostPrimary,{id:'smg',death:1});
  reconnected.send({type:'input',input:{seq:2,...actions}});
  const earliest=Math.max(pair[0].state.time,pair[1].state.time);
  await new Promise(resolve=>setTimeout(resolve,180));
  const show=observer.next(m=>m.type==='state'&&m.state.delayed&&m.state.time>=earliest&&m.state.time<earliest+.35);
  offset=30000;
  const delayed=await show;
  for(const p of delayed.state.players)for(const k of ['armoryReceipt','loanElection','lostPrimary'])assert(!Object.hasOwn(p,k));
  const paid=reconnected.next(m=>m.type==='state'&&ownerRow(m.state,a.playerId).armoryReceipt?.type==='purchase');
  for(const id of [a.playerId,b.playerId])game.players.find(p=>p.id===id).respawnAt=game.time+1/64;
  const own=ownerRow((await paid).state,a.playerId);
  assert.equal(own.armoryReceipt.inputSeq,2);assert.equal(own.lostPrimary,undefined);assert.deepEqual(own.utility,['flare']);
  assert.equal(game.events.filter(e=>e.type==='purchase'&&e.items.includes('flare')&&e.actor===a.playerId).length,1);
});

test('a refused armory input is correlated only on its submitting socket and participant projection',async t=>{
  let offset=0;
  const {peer,app,dir}=await fixture(t,{clock:()=>performance.now()+offset});
  const host=await peer(),ally=await peer(),rival=await peer(),observer=await peer();
  const a=await host.join({mode:'private',team:0,role:'scout'});
  await ally.join({mode:'private',team:0,role:'warden',room:a.room});
  await rival.join({mode:'private',team:1,role:'scout',room:a.room});
  await observer.join({mode:'observe',room:a.room,key:'local-observer-test'});
  await host.request({type:'pause'},m=>m.type==='state'&&m.state.paused);
  const seq=1107,decision=await host.request({type:'input',input:{seq,buy:'smg'}},m=>m.type==='armoryDecision');
  assert.deepEqual([decision.matchId,decision.seq,decision.status,decision.reason],[a.matchId,seq,'refused','paused']);
  const resumed=await host.request({type:'pause'},m=>m.type==='state'&&!m.state.paused);
  const tick=resumed.state.tick+1;
  const actual=await Promise.all([host,ally,rival].map(p=>p.next(m=>m.type==='state'&&m.state.tick>=tick)));
  const seenAt=Math.max(...actual.map(m=>m.state.tick));
  await new Promise(resolve=>setTimeout(resolve,170));
  const delayed=observer.next(m=>m.type==='state'&&m.state.delayed&&m.state.tick>=seenAt&&m.state.tick<seenAt+40);
  offset=30000;
  const frames=[...actual,await delayed];
  const metrics=frames.map(({state},i)=>({
    perspective:['owner','ally','opponent','delayed observer'][i],tick:state.tick,
    events:state.events.filter(e=>e.type==='notice'&&e.action==='armory'&&e.inputSeq===seq&&e.actor===a.playerId).length,
    receipt:state.players.find(p=>p.id===a.playerId).armoryReceipt?.inputSeq===seq,
    messages:[host,ally,rival,observer][i].messages.filter(m=>m.type==='armoryDecision'&&m.seq===seq).length
  }));
  t.diagnostic(JSON.stringify(metrics));
  assert.deepEqual(metrics.map(m=>[m.events,m.receipt,m.messages]),[[1,true,1],[0,false,0],[0,false,0],[0,false,0]]);
  await app.close();
  const ledger=await readFile(path.join(dir,a.matchId+'.ndjson'),'utf8');
  const records=ledger.trim().split('\n').map(JSON.parse);
  assert.deepEqual(records.filter(r=>r.type==='armory-refused').map(r=>r.data),[{playerId:a.playerId,seq,reason:'paused'}]);
  assert.equal(records.filter(r=>r.type==='event'&&r.data.type==='notice'&&r.data.inputSeq===seq).length,1);
  assert.equal((await review(path.join(dir,a.matchId+'.ndjson'))).matchId,a.matchId);
});

test('Buyback binds an input to the admitting round and death before it can wait in the host queue',async t=>{
  let game;
  const f=await armoryFixture(t,{sim:{...sim,createGame(options){return game=sim.createGame(options);}}},
    {mode:'practice',variant:'ancient-assault',soloOpening:true});
  const p=game.players.find(p=>p.id===f.seat.playerId),matchId=f.seat.matchId;
  f.input(1,{soloReady:true});await f.received();await f.advance(64);
  Object.assign(game,{time:421,combatPulse:14,nextWave:Infinity});
  Object.assign(p,{credits:2700,protectionUntil:-1});
  const action={buyback:{death:1}};
  // Fence the press on the socket while still alive. The death happens
  // before the next execution step, so a check at execution alone fails.
  f.input(2,action);await f.received();game.damage(p,999);await f.advance(1);
  assert.equal(p.deaths,1);assert.equal(p.buyback,undefined);
  f.client.send({type:'input',input:{seq:3,...action}});
  f.client.send({type:'input',matchId:'prior-round',input:{seq:4,...action}});
  f.input(5,{buyback:{death:2}});
  await f.received();await f.advance(4);assert.equal(p.credits,2700);assert.equal(p.buyback,undefined);
  const paused=f.client.next(m=>m.type==='armoryDecision'&&m.seq===6);
  f.client.send({type:'pause',matchId,paused:true});f.input(6,action);
  assert.equal((await paused).reason,'paused');
  f.client.send({type:'pause',matchId,paused:false});f.input(6,action);
  const expired=f.client.next(m=>m.type==='armoryDecision'&&m.seq===7);
  f.client.send({type:'input',matchId,seenWire:0,input:{seq:7,...action}});
  assert.equal((await expired).reason,'expired');
  await f.received();await f.advance(4);assert.equal(p.credits,2700);assert.equal(p.buyback,undefined);
  const result=f.client.next(m=>m.type==='state'&&m.state.ack>=11);
  f.input(8,{buy:['smoke'],deploy:'top'});f.input(9,action);f.input(9,action);f.input(10,action);f.input(11,{deploy:'top'});
  await f.received();await f.advance(8);
  const state=(await result).state,owner=state.players.find(q=>q.id===p.id);
  assert.equal(owner.credits,300);assert.equal(owner.buyback.death,1);
  assert.equal(owner.reinforcement.destination,'fountain');
  assert.equal(state.events.filter(e=>e.type==='buyback').length,1);
  await f.advance(128);assert.equal(p.hp,100);assert.equal(p.credits,0);
  assert.deepEqual(p.utility,['smoke']);assert.equal(p.armoryReceipt.inputSeq,8);
});
