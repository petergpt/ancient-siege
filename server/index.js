import {midRush} from '../game/tower-race.js';
import {currentBuybackDeath} from '../game/buyback.js';
import http from 'node:http';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { randomBytes } from 'node:crypto';
import {handleSupport,handleArchivedSupport,rememberSupportMember} from './support.js';
import {HostOperations,fullSiege,liveSiege} from './operations.js';
import { WebSocketServer, WebSocket } from 'ws';
import { createGame, stepGame, snapshot, snapshotFrame, setInput, stoppedPlanningPing, refuseArmoryInput, isArmoryAdmissionNotice, isPersonalCredit, RULESET, MAP_REVISION } from '../game/core.js';
import {PROTOCOL,createWireEncoder,encodeState} from '../game/wire.js';
import {privatePickupId,laneDropEvent} from '../game/lane-ammo.js';
import {admitInput,armoryInput,redundantRenewal} from './input-queue.js';
export {admitInput};
import {markPicture,pictureStatus} from './input-age.js';
import {setMapPace,waitForMapBeat} from './map-pace.js';
import { serveGameFile } from './static.js';
import { servePoses } from './replay-poses.js';
import {seatIceServers} from './voice.js';
import { visualVersionFor, webManifest } from './web-release.js';
import { MatchLedger, hashToken, writeReceipt, authorizedReplayFile, serveArchivedReplay } from './ledger.js';
import { STEP, token, seed, readInput, seatPlayer, localModes, safeLabel, chooseSeat, exchangeRoles } from './protocol.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const defaultDirectory = process.env.SIEGE_DATA_DIR || join(root,'var','replays');
export {BUILD} from './build.js';
import {BUILD,archiveBuild} from './build.js';
const cadence = STEP * 1000;
const MAX_TICKS_PER_PUMP = 8;
const soloPauseModes=new Set(['practice','training','range','tour','duel']);
const MAX_ROOMS = 48;
const send = (ws,data) => {
  if (ws?.readyState !== WebSocket.OPEN || ws.bufferedAmount > 1_000_000) return 0;
  const payload = JSON.stringify(data);
  ws.send(payload);
  return Buffer.byteLength(payload);
};
const error = (ws,message) => send(ws,{type:'error',message});
const cleanCode = value => typeof value === 'string' ? value.toUpperCase().trim().slice(0,12) : '';
const sample = (values,point) => values.length ? +[...values].sort((a,b)=>a-b)[Math.min(values.length-1,Math.floor(values.length*point))].toFixed(3) : 0;

export function createSiegeServer({directory=defaultDirectory, observerKey=process.env.SIEGE_OBSERVER_KEY, sim={createGame,stepGame,snapshot,setInput}, clock=performance.now.bind(performance)}={}) {
  archiveBuild(directory);
  let visualVersion=null;
  // The browser may retain this graph across a deployment with identical game rules.
  const presentation=webManifest(root).then(m=>{visualVersion=m.version;}).catch(()=>{});
  const region=process.env.SIEGE_REGION||'Local';
  const operations=new HostOperations(directory,{region,build:BUILD});
  let nextFaction=seed()%2;
  const rooms = new Map(), completed = new Map(), sockets = new Map(), pendingReceipts=new Set();
  const stats = {ticks:0, deadlineMisses:0, overduePumps:0,maxDebtMs:0, rejectedInputs:0, staleBuilds:0, reconnects:0, connections:0, bytesOut:0};
  const timings = [], broadcasts = [];
  let closedWireBytes=0,draining=false;
  function metrics() {
    const wireBytes=[...sockets.keys()].map(ws=>ws._socket?.bytesWritten??0);
    return {...stats,draining,wireBytesOut:closedWireBytes+wireBytes.reduce((sum,n)=>sum+n,0),activeClientWireP95Bytes:sample(wireBytes,.95), rooms:rooms.size, clients:sockets.size, tickP99ms:sample(timings,.99),snapshotP99ms:sample(broadcasts,.99),rssBytes:process.memoryUsage().rss};
  }
  const server = http.createServer(async (req,res) => {
    let path;
    try {path=new URL(req.url,'http://localhost').pathname;} catch{return res.writeHead(400).end();}
    if(path==='/ready')return res.writeHead(draining?503:200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({ready:!draining,build:BUILD,region}));
    if (path === '/health') return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({status:'ok',protocol:PROTOCOL,region,build:BUILD,...metrics()}));
    if(path==='/game/release.js')return res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'}).end('export const BUILD='+JSON.stringify(BUILD)+';\n');
    if (/^\/api\/support\/[a-f0-9]{24}$/.test(path)){
      if(req.method!=='POST')return res.writeHead(405).end();
      const [scheme,secret]=(req.headers.authorization||'').split(' ');
      if(scheme!=='Bearer'||!secret||secret.length>128)return res.writeHead(401).end();
      const chunks=[];let length=0;
      try{
        for await(const chunk of req){length+=chunk.length;if(length>4096)return res.writeHead(413).end();chunks.push(chunk);}
        const message=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if(!['supportStatus','appeal'].includes(message.type))return res.writeHead(400).end();
        const reply=handleArchivedSupport({directory,matchId:path.split('/').at(-1),credentialHash:hashToken(secret),message});
        return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(reply));
      }catch(e){return res.writeHead(400).end(e.message);}
    }
    if (path.startsWith('/api/replays/')) {
      const parts=/^\/api\/replays\/([a-f0-9]{24})(?:\/poses\/(manifest|geometry|0|[1-9][0-9]{0,6}))?$/.exec(path);
      const auth=(req.headers.authorization||'').split(' ');
      if(!parts||req.method!=='GET'||auth[0]!=='Bearer'||!auth[1]||auth[1].length>128)return res.writeHead(404).end();
      const [,id,item]=parts,member=hashToken(auth[1]),recorded=completed.get(id);
      if(recorded){
        if(!recorded.members.has(member))return res.writeHead(404).end();
        await recorded.ledger.closed;
        if(recorded.ledger.error)return res.writeHead(503).end('Recording unavailable');
        if(!item)return recorded.ledger.serve(res);
      }
      const file=recorded?recorded.ledger.path:await authorizedReplayFile(directory,id,member);
      if(!file)return res.writeHead(404).end();
      if(item)return servePoses(file,item,res,(build,preferred)=>visualVersionFor(root,build,preferred));
      return serveArchivedReplay(file,id,res);
    }
    void serveGameFile(req,res,root,path);
  });
  const websocket = new WebSocketServer({noServer:true,maxPayload:8192,perMessageDeflate:{threshold:1024,zlibDeflateOptions:{level:1},concurrencyLimit:8,serverMaxWindowBits:12}});
  server.on('upgrade',(req,socket,head) => {
    let originHost;
    try { originHost = req.headers.origin && new URL(req.headers.origin).host; } catch {socket.destroy();return;}
    if (req.url !== '/ws' || (originHost && originHost !== req.headers.host)) {socket.destroy();return;}
    websocket.handleUpgrade(req,socket,head,ws=>websocket.emit('connection',ws));
  });

  function startRound(room) {
    room.round = randomBytes(12).toString('hex');
    room.options = {mode:room.mode,variant:room.variant,...(room.singleLane?{singleLane:true}:{}),...(room.roster==='6v6'?{roster:room.roster}:{}),seed:seed(),difficulty:room.difficulty,factions:room.factions,...(room.soloOpening?{soloOpening:true}:{})};
    room.game = sim.createGame(room.options);
    room.record = new MatchLedger(directory,{matchId:room.round,room:room.code,build:BUILD,visualVersion,options:room.options,step:STEP,
      ruleset:RULESET,mapRevision:MAP_REVISION,reference:'7.42',geometry:MAP_REVISION.startsWith('dota-')?'registered source terrain and original models':'original test battlefield',factions:room.factions});
    room.membersRevision=0;room.timeline=[];room.chat=[];room.chatSerial=0;room.lastEvent=0; room.paused=false; room.delay=[]; room.finished=false; room.endedAt=0;
    room.replayMembers=new Set(); room.votes=new Set();
    room.nextRoleOffer=0;room.pingTimes=new Map();
    operations.opened(room);
    for (const slot of room.slots.values()) {
      setMapPace(room,slot,false);
      slot.wire=createWireEncoder();slot.wireAck=0;slot.freshAt=null;slot.queue=[];slot.ack=-1;slot.received=-1;slot.armoryFloor=-1;
      delete slot.pauseInputFloor;delete slot.awaitFireRelease;
      slot.roleOffer=null;slot.lastManualPing=slot.lastFrozenPing=-Infinity;
      if(!slot.customName)slot.name=room.game.players.find(p=>p.id===slot.playerId).callsign;
      bindSeat(room,slot,!!slot.ws);
    }
  }

  function bindSeat(room,slot,connected,vacated=false,rejoining=false) {
    const transition={playerId:slot.playerId,name:slot.name,connected,ack:slot.ack,...(vacated?{vacated:true}:{}),...(rejoining?{rejoining:true}:{})};
    room.membersRevision++;seatPlayer(room.game,transition,connected);
    const member=hashToken(slot.token);
    if(!room.finished && fullSiege(room.mode) && slot.supportRound!==room.round){
      try{rememberSupportMember(directory,room.round,member);slot.supportRound=room.round;}
      catch(error){console.error('Participant support membership unavailable',error.code||error.name);}
    }
    room.replayMembers.add(member);
    room.record.record(room.game.tick,'seat',transition);
  }

  function newRoom(mode,difficulty,soloOpening,variant,roster,singleLane) {
    if (rooms.size >= MAX_ROOMS) return null;
    let code;
    do {code=randomBytes(4).toString('hex').slice(0,6).toUpperCase();} while(rooms.has(code));
    const flip=mode==='unranked'?nextFaction:0;
    if(mode==='unranked')nextFaction=1-nextFaction;
    const room = {code, mode, variant, roster, singleLane, soloOpening:mode==='practice'&&soloOpening===true, difficulty:['recruit','regular','veteran'].includes(difficulty)?difficulty:'regular', factions:flip?['T','CT']:['CT','T'], slots:new Map(),observers:new Set(),host:null};
    startRound(room);rooms.set(code,room);
    return room;
  }

  function finish(room,result) {
    if(room.finished)return;
    // Leaving can cancel a channel between simulation ticks, just before reset.
    captureEvents(room);
    room.finished=true;room.endedAt=Date.now();
    for(const slot of room.slots.values())setMapPace(room,slot,false);
    operations.ended(room);
    const members=[...room.replayMembers],matchId=room.round,finishedAt=room.endedAt;
    const pushAwards=room.game.players.flatMap(p=>(p._pushReceipts??[]).map(r=>({playerId:p.id,...r})));
    room.receipt=room.record.finish(room.game.tick,result).then(()=>writeReceipt(directory,matchId,{members,result,finishedAt,...(pushAwards.length?{pushAwards}:{})})).catch(e=>console.error('Match receipt write failed',e.message));
    const writing=room.receipt;pendingReceipts.add(writing);void writing.finally(()=>pendingReceipts.delete(writing));
    completed.set(room.round,{ledger:room.record,members:new Set(room.replayMembers),finishedAt:room.endedAt});
  }
  function refuseCommand(room,slot,seq,reason){
    if(room.finished)return;
    const record={playerId:slot.playerId,seq,reason};
    room.record.record(room.game.tick,'armory-refused',record);
    refuseArmoryInput(room.game,slot.playerId,seq,reason);captureEvents(room);
    const receipt=room.game.players.find(p=>p.id===slot.playerId).armoryReceipt;
    send(slot.ws,{type:'armoryDecision',matchId:room.round,seq,status:'refused',reason,message:receipt.message});
  }
  function clearCommands(room,slot,reason){
    setMapPace(room,slot,false);
    for(const input of slot.queue)if(armoryInput(input))refuseCommand(room,slot,input.seq,reason);
    slot.queue=[];
  }
  function expireCommands(room,slot){
    if(slot.freshAt==null)return;
    clearCommands(room,slot,'expired');slot.freshAt=null;
    // An accepted dressing is a timed action. Silence releases the held
    // controls, but does not issue a cancellation on either player's behalf.
    const keep=['practice','private','unranked'].includes(room.mode)&&room.game.phase==='live'&&!room.paused&&slot.ws&&
      room.game.players.find(p=>p.id===slot.playerId)?.toolChannel?.kind==='medic';
    const hold=keep?{keepDressing:true}:{};
    seatPlayer(room.game,keep?{...slot,...hold}:slot,!!slot.ws);
    room.record.record(room.game.tick,'neutral',{playerId:slot.playerId,name:slot.name,ack:slot.ack,connected:!!slot.ws,...hold});
  }
  function captureEvents(room) {
    for(const event of room.game.events) if(event.id>room.lastEvent) {
      room.record.record(room.game.tick,'event',event);
      room.lastEvent=event.id;
      if(event.type==='wave')room.opsWave=event.t;
      if(event.type==='ping'&&event.inputSeq!==undefined){
        const at=clock(),sender=room.slots.get(event.actor);
        if(sender)sender.lastManualPing=at;
        room.pingTimes.set(event.id,at);
        for(const [id,t] of room.pingTimes)if(at-t>5000)room.pingTimes.delete(id);
      }
      if(['result','planted','defused','detonation','structure_destroyed','boss-defeated','clock_warning'].includes(event.type)){
        const entry={};for(const key of ['type','id','tick','t','socket','entity','team','lane','tier','winner','reason','boss','seconds'])if(event[key]!==undefined)entry[key]=event[key];
        room.timeline.push(entry);
        if(room.timeline.length>128)room.timeline.shift();
      }
    }
  }
  const waitingFor = room => room.mode==='unranked' && room.game.time<0 ? room.game.players.length-[...room.slots.values()].filter(s=>s.ws).length : 0;
  const envelope = (room,s) => ({build:BUILD,protocol:PROTOCOL,region,matchId:room.round,room:room.code,mode:room.mode,variant:room.variant,roster:room.roster,...(room.singleLane?{singleLane:true}:{}),isHost:!!s&&room.host===s.playerId,waitingFor:waitingFor(room),paused:room.paused,ack:s?.ack??-1,factions:room.factions});
  function welcome(room,slot) {
    const p=room.game.players.find(p=>p.id===slot.playerId);
    const unavailable=[...room.slots.values()].filter(other=>other.blocked?.has(p.id)).map(other=>other.playerId);
    send(slot.ws,{type:'welcome',inputFloor:Math.max(slot.ack,slot.armoryFloor??-1,slot.pauseInputFloor??-1),playerId:p.id,role:p.role,token:slot.token,blocked:[...(slot.blocked||[])],voiceUnavailable:unavailable,iceServers:seatIceServers(room.code,p.id),...envelope(room,slot)});
  }
  function closeVoicePeers(room,id){
    const team=room.game.players.find(p=>p.id===id)?.team;
    for(const p of room.game.players)if(p.team===team && p.id!==id)send(room.slots.get(p.id)?.ws,{type:'voiceClosed',from:id});
  }
  const finalVersion=room=>room.round+'/'+room.chatSerial+'/'+room.membersRevision;
  function canPublish(slot){
    if(slot.ws?.readyState!==WebSocket.OPEN||slot.ws.bufferedAmount>48*1024)return false;
    // A stalled decoder may never acknowledge its missing base. Let a requested
    // replacement through the receipt window, still respecting socket pressure
    // and the interval between full replies. Zero denotes an untagged request.
    if(slot.wire.repair!==undefined)return performance.now()>=(slot.wire.nextRepairAt??0);
    return !slot.delta||slot.wire.serial-slot.wireAck<5;
  }
  function publish(room, slot, frame) {
    // Suppressed snapshots never reach the encoder. The last sent baseline remains valid.
    if(!canPublish(slot))return;
    const scoped=sim.snapshot(room.game,slot.playerId,frame);
    const team=room.game.players.find(p=>p.id===slot.playerId).team;
    const state={...scoped,timeline:room.timeline,chat:room.chat.filter(m=>m.team===team&&!slot.blocked?.has(m.actor)),...envelope(room,slot)};
    if(room.mode==='practice'&&room.variant==='ancient-assault')state.planning=!!slot.planning;
    if(state.phase==='ended'&&room.game._ancientPlays)state.ancientPlays=room.game._ancientPlays;
    if(room.pingTimes.size){
      const now=clock();
      state.events=state.events.filter(e=>e.type!=='ping'||e.inputSeq===undefined||(!slot.blocked?.has(e.actor)&&now-(room.pingTimes.get(e.id)??-Infinity)<4000));
    }
    // A blocked teammate cannot put a rendezvous prompt on this seat's HUD.
    // Keep the actual treatment status, which describes gameplay.
    if(slot.blocked?.size)state.players=state.players.map(row=>{
      const care=row.support?.care;
      if(!care||care.kind==='treating'||!slot.blocked.has(care.peer))return row;
      const {care:removed,...support}=row.support;
      return {...row,support};
    });
    if(state.squadOrder?.actor && slot.blocked?.has(state.squadOrder.actor))state.squadOrder=null;
    if(state.rallyReport && slot.blocked?.has(state.rallyReport.actor))state.rallyReport=null;
    if(state.squadCall && slot.blocked?.size){
      const call=state.squadCall;
      const allowed=id=>!slot.blocked.has(id);
      state.squadCall=allowed(call.actor)?{...call,joined:call.joined.filter(allowed),declined:call.declined.filter(allowed)}:null;
    }
    if(slot.blocked?.size)state.lanePlans=state.lanePlans?.filter(plan=>!slot.blocked.has(plan.actor));
    if(room.mode==='private'||room.mode==='unranked')state.roleOffer=room.game.phase==='assembly'?slot.roleOffer??null:null;
    const repair=slot.wire.repair;
    if(repair!==undefined)slot.wireAck=slot.wire.serial;
    const message=slot.delta?encodeState(slot.wire,state,repair!==undefined):{type:'state',state};
    // Echo only on the new full picture. A normal baseline already in the
    // socket queue must not restart a route after the browser has stalled.
    if(repair)message.repair=repair;
    const bytes=send(slot.ws,message);stats.bytesOut+=bytes;
    if(bytes&&repair!==undefined){
      slot.wire.repair=undefined;
      slot.wire.nextRepairAt=performance.now()+350;
    }
    if(bytes&&slot.delta)markPicture(slot.wire,performance.now());
    if(bytes && room.finished)slot.finalSent=finalVersion(room);
  }
  function observerState(room,frame) {
    const a=sim.snapshot(room.game,room.game.players[0].id,frame), b=sim.snapshot(room.game,room.game.players.find(p=>p.team===1).id,frame);
    const players=[...a.players.filter(p=>p.team===0),...b.players.filter(p=>p.team===1)].map(p=>{
      // The two snapshots that seed the public observer each include a
      // private owner. Strip their treatment plans and support receipts.
      if(p.support){const {support,...rest}=p;p=rest;}
      if(privatePickupId(p.fieldChannel?.id)){const {fieldChannel,...rest}=p;p=rest;}
      if(!p.gateReceipt&&p.gateUntil===undefined&&!p.armoryReceipt&&!p.equipmentInteraction&&!p.equipmentInteractHeld&&!p.lostPrimary&&!p.loanElection&&!p.openingPush&&!p.towerPush&&!p.pushReceipts&&
         p.cryReadyAt===undefined&&p.cryCount===undefined&&p.rushShieldCost===undefined&&!p.lastGuard&&!p.lastCry&&!p.matchXp&&p.tradeValue===undefined&&!p.reservedBuy&&p.armorRemaining===undefined&&p.packHeal===undefined&&!p.campDressing&&!p.rallyHeal&&!p.lanePerk&&!p.crestGain&&!p.crestReadyAt&&!p.engagementReceipts)return p;
      const {gateReceipt,gateUntil,armoryReceipt,equipmentInteraction,equipmentInteractHeld,lostPrimary,loanElection,openingPush,towerPush,pushReceipts,cryReadyAt,cryCount,rushShieldCost,lastGuard,lastCry,matchXp,tradeValue,reservedBuy,armorRemaining,packHeal,campDressing,rallyHeal,lanePerk,crestGain,crestReadyAt,engagementReceipts,...observed}=p;return observed;
    });
    const {defenseAlly,squadOrder,squadCall,rallyReport,counterRoute,counterReports,siegeDetails,fieldAid,campBanners,...publicState}=a;
    if(publicState.vanguardHire?.reserved!==undefined){
      const {reserved,...order}=publicState.vanguardHire;publicState.vanguardHire=order;
    }
    return {...publicState,creeps:frame.creeps,structures:frame.buildings,effects:room.game.effects.map(f=>Object.fromEntries(Object.entries(f).filter(([k,v])=>!k.startsWith('_') && ['boolean','string','number'].includes(typeof v)))),players,
      field:room.game.field.filter(f=>!f._laneAmmo&&!f._salvage&&!f._crest&&f.type!=='dressing').map(f=>Object.fromEntries(Object.entries(f).filter(([k,v])=>!k.startsWith('_') && ['number','string','boolean'].includes(typeof v)))),
      events:room.game.events.slice(-96).filter(e=>!isPersonalCredit(e)&&!(e.type==='ping'&&e.siegeWave)&&e.type!=='field_aid'&&e.type!=='field_aid_heal'&&e.reason!=='field aid'&&e.type!=='battle_cry'&&e.type!=='guard_block'&&e.type!=='signature'&&e.type!=='gear_claimed'&&e.type!=='camp_dressed'&&e.type!=='tower_orb_impact'&&!laneDropEvent(e)&&!e._laneAmmo&&!isArmoryAdmissionNotice(e)&&!(e.type==='notice'&&e.action==='siege')&&(e.type!=='travel_blocked'||e.travel!=='gate')),sockets:frame.sockets};
  }
  function broadcast(room,iteration=null,advanced=1) {
    // Stagger seats around the 50ms cycle so full rooms don't serialize every client in one simulation step.
    const due=id=>iteration===null || (iteration*20+id*6)%64<20*advanced;
    // Avoid building every creep and structure row while all receivers are stalled.
    const slots=[...room.slots.values()].filter(s=>due(Number(s.playerId.slice(1))) && (!room.finished||s.finalSent!==finalVersion(room)) && canPublish(s));
    if(!slots.length && !(room.observers.size && due(5)))return;
    const start=clock();
    const frame=snapshotFrame(room.game);for(const s of slots)publish(room,s,frame);
    if(room.observers.size && due(5)){
      const now=clock(),latest=room.delay.at(-1);
      if(!latest || room.game.tick-latest.tick>=8 || room.finished && !latest.finished){
        const state={...observerState(room,frame),...envelope(room,null),delayed:true};
        room.delay.push({tick:room.game.tick,wall:now,payload:JSON.stringify({type:'state',state}),finished:room.finished});
      }
      while(room.delay.length>1 && room.delay[1].wall<=now-30000)room.delay.shift();
      const prior=room.delay[0];
      if(prior.wall<=now-30000)for(const ws of room.observers){
        if(ws.readyState===WebSocket.OPEN && ws.bufferedAmount<48*1024 && ws.observedFrame!==prior){
          ws.observedFrame=prior;ws.send(prior.payload);stats.bytesOut+=Buffer.byteLength(prior.payload);
        }
      }
    }
    broadcasts.push(clock()-start); if(broadcasts.length>1024) broadcasts.shift();
  }
  function joinRoom(ws,msg) {
    if(msg.protocol!==PROTOCOL || msg.build!==BUILD){stats.staleBuilds++;return send(ws,{type:'error',code:'BUILD_MISMATCH',message:'The match build changed. Refresh this tab to load the current battlefield.'});}
    if(sockets.get(ws))return error(ws,'Already joined a match.');
    const mode=msg.mode??'practice', code=cleanCode(msg.room);
    let room=code?rooms.get(code):null;
    if(msg.token) {
      const slot=room && [...room.slots.values()].find(s=>s.token===msg.token);
      if(!slot)return send(ws,{type:'error',code:'SEAT_UNAVAILABLE',message:'The reserved seat could not be recovered.'});
      stats.reconnects++;const old=slot.ws;
      if(old) {closeVoicePeers(room,slot.playerId);sockets.set(old,null);old.close(4001,'Session resumed elsewhere');}
      clearCommands(room,slot,'interrupted');
      slot.ws=ws;slot.paceSolo=false;slot.delta=msg.delta===true;slot.wire=createWireEncoder();slot.wireAck=0;slot.freshAt=null;slot.disconnectedAt=null;slot.queue=[];slot.received=Math.max(slot.ack,slot.pauseInputFloor??-1);
      if(room.mode==='private')room.host??=slot.playerId;
      bindSeat(room,slot,true,false,true);room.votes.clear();
      sockets.set(ws,{room,slot});welcome(room,slot);publish(room,slot);return;
    }
    if(mode==='observe'){
      if(!room || !observerKey || msg.key!==observerKey) return error(ws,'Observer access requires the event credential and room code.');
      room.observers.add(ws);sockets.set(ws,{room});send(ws,{type:'welcome',playerId:null,delay:30,...envelope(room,null)});return;
    }
    if(!localModes.has(mode)&&mode!=='unranked')return error(ws,'Select practice, a private lobby, or unranked.');
    if(code && (!room || room.mode!=='private' || mode!=='private'))return error(ws,'Private lobby code was not found.');
    // A room code identifies the host's immutable rules, including on an invite
    // opened without a variant query. A fresh queue is partitioned by rules.
    const variant=room?.variant??msg.variant??'regular';
    const roster=room?.roster??msg.roster??'5v5';
    if(!['regular','tower-race','loadout','lane-camp','ancient-assault'].includes(variant) ||
       (variant!=='regular' && !fullSiege(mode)))return error(ws,'Choose a supported game mode.');
    if(roster!=='5v5' && !(roster==='6v6' && variant==='loadout' && ['practice','private'].includes(mode)))
      return error(ws,'Six per side is available in solo or private Loadout & loot.');
    if(mode==='unranked')room=[...rooms.values()].find(r=>r.mode===mode && r.variant===variant &&
      r.roster===roster && r.game.time<0 && !r.finished && r.slots.size<r.game.players.length);
    if(!room && draining)return error(ws,'This host is finishing active matches. Choose an available region to deploy.');
    if(!room){
      const monitored=fullSiege(mode);
      if(monitored)operations.counts.starts++;
      try{room=newRoom(mode,msg.difficulty,msg.soloOpening,variant,roster,midRush({mode,variant,singleLane:msg.singleLane}));}
      catch(e){
        console.error('Match allocation failed',e.code||e.name);
        if(monitored)operations.counts.startFailures++;
        return error(ws,'Match allocation failed. Retry deployment.');
      }
      if(!room){
        if(monitored)operations.counts.startFailures++;
        return error(ws,'All match instances are busy.');
      }
    }
    if(room.finished)return error(ws,'This match has finished.');
    const available=room.game.players.filter(p=>!room.slots.has(p.id));
    if(!available.length)return error(ws,'All seats are reserved.');
    const team=room.mode==='unranked'?room.slots.size%2:(msg.team===1?1:0);
    if (mode==='private' && (msg.team===0||msg.team===1) && !available.some(p=>p.team===team)) return error(ws,'This side has '+(room.roster==='6v6'?'six':'five')+' reserved seats.');
    const p=chooseSeat(available,team,msg.role,msg.rolePreferences);
    const customName=safeLabel(msg.name);
    const slot={playerId:p.id, token:token(), customName, name:customName||p.callsign, delta:msg.delta===true,wire:createWireEncoder(),wireAck:0,freshAt:null,ack:-1, received:-1, armoryFloor:-1, ws,queue:[],disconnectedAt:null};
    room.slots.set(p.id,slot);
    room.host??=p.id;
    sockets.set(ws,{room,slot});
    bindSeat(room,slot,true);welcome(room,slot);broadcast(room);
  }
  function clearRoleOffer(room,offer){
    if(!offer)return;
    for(const id of [offer.from,offer.to]){
      const s=room.slots.get(id);
      if(s?.roleOffer===offer)s.roleOffer=null;
    }
  }
  function roleSwap(room,slot,msg){
    const notice=message=>send(slot.ws,{type:'roleNotice',message});
    if(msg.matchId!==room.round||room.game.phase!=='assembly'||room.finished||!['private','unranked'].includes(room.mode))
      return notice('Role swaps are available during squad assembly.');
    const {action,to,id}=msg.value??{};
    if(action==='offer'){
      const other=room.slots.get(to),self=room.game.players.find(p=>p.id===slot.playerId);
      if(!other?.ws||other===slot||!room.game.players.some(p=>p.id===to&&p.team===self.team)||slot.blocked?.has(to)||other.blocked?.has(slot.playerId))
        return notice('Choose a connected teammate.');
      if(slot.roleOffer||other.roleOffer)return notice('A role offer is already open.');
      slot.roleOffer=other.roleOffer={id:++room.nextRoleOffer,from:slot.playerId,to};
    }else{
      const offer=slot.roleOffer;
      if(!offer||id!==offer.id)return notice('This role offer is no longer active.');
      const incoming=slot.playerId===offer.to;
      if(!(incoming?(action==='accept'||action==='decline'):action==='cancel'))return notice('Only the invited teammate can accept or decline.');
      if(action==='accept'){
        const sender=room.slots.get(offer.from);
        const change={from:offer.from,to:offer.to,fromUsesCallsign:!sender.customName,toUsesCallsign:!slot.customName};
        if(!exchangeRoles(room.game,change))return notice('This role exchange is no longer available.');
        for(const s of [sender,slot])s.name=room.game.players.find(p=>p.id===s.playerId).name;
        room.record.record(room.game.tick,'role-swap',change);
      }
      clearRoleOffer(room,offer);
    }
    broadcast(room);
  }
  function message(ws,msg){
    if(ws.readyState!==WebSocket.OPEN || !msg || typeof msg!=='object')return;
    if(msg.type==='join')return joinRoom(ws,msg);
    if(msg.type==='echo')return send(ws,{type:'echo',sent:msg.sent,now:Date.now()});
    const session=sockets.get(ws); if(!session?.slot)return;
    const {room,slot}=session;
    if(msg.type==='roleSwap')return roleSwap(room,slot,msg);
    if(msg.type==='receipt'){
      if(slot.delta && Number.isSafeInteger(msg.seq) && msg.seq>=slot.wireAck && msg.seq<=slot.wire.serial)slot.wireAck=msg.seq;
      return;
    }
    if(msg.type==='resync'){
      // Keep only the latest request on this connection and round. A second
      // interruption inside the cooldown used to wait for a browser retry.
      // Ordinary broadcasts deliver the deferred reply, including after finish.
      slot.wire.repair=Number.isSafeInteger(msg.repair)&&msg.repair>0?msg.repair:0;
      slot.finalSent=null;publish(room,slot);return;
    }
    if(msg.type==='input'){
      if(msg.matchId!==undefined && msg.matchId!==room.round){stats.rejectedInputs++;return;}
      const input=readInput(msg.input,room.game.options?.variant);
      if(!input || input.firePressTick>room.game.tick || input.seq<=slot.received || room.finished || (armoryInput(input) && input.seq<=slot.armoryFloor)){stats.rejectedInputs++;return;}
      // A legacy press received while dead can still be queued at return.
      if(input.fire && input.firePressTick===undefined && room.game.players.find(p=>p.id===slot.playerId)?.hp<=0)
        input.firePressTick=room.game.tick;
      if(armoryInput(input))slot.armoryFloor=input.seq;
      const picture=pictureStatus(slot.wire,msg.seenWire,performance.now());
      if(picture==='expired'||picture==='paused'){
        // A late release still ends the current hold immediately. Never
        // refresh its lease or apply movement, aim or queued actions.
        slot.received=input.seq;expireCommands(room,slot);
        if(armoryInput(input))refuseCommand(room,slot,input.seq,picture);
        if(picture==='expired'&&!slot.wire.late){
          slot.wire.late=true;
          send(ws,{type:'inputExpired'});
        }
        return;
      }
      if(slot.wire.late){slot.wire.late=false;send(ws,{type:'inputCurrent'});}
      if(Number.isFinite(input.viewTime))input.viewTime=Math.max(room.game.time-.15,Math.min(room.game.time,input.viewTime));
      if(room.paused || waitingFor(room)){
        clearCommands(room,slot,'paused');slot.received=input.seq;
        if(room.paused && soloPauseModes.has(room.mode)){
          slot.pauseInputFloor=input.seq;
          slot.awaitFireRelease=!!input.fire;
        }
        if(armoryInput(input))refuseCommand(room,slot,input.seq,'paused');
        if(room.game.phase!=='assembly'||!input.ping)return;
        const now=clock();
        if(now-(slot.lastManualPing??-Infinity)<1000)return;
        const command={seq:input.seq,ping:input.ping,yaw:input.yaw,pitch:input.pitch};
        if(stoppedPlanningPing(room.game,slot.playerId,command)){
          slot.ack=input.seq;slot.lastFrozenPing=now;
          room.record.record(room.game.tick,'planning-input',{playerId:slot.playerId,input:command});
          captureEvents(room);broadcast(room);
        }
        return;
      }
      // The solo browser can put the simulation on hold during a picture
      // repair. Keep publishing so the browser can catch up. Never bank time
      // or let a queued action survive the hold. Shared rooms ignore this.
      if(room.mode==='practice'&&slot.delta&&typeof msg.repairing==='boolean'){
        slot.paceSolo=true;
        if(msg.repairing){
          slot.received=input.seq;expireCommands(room,slot);
          return;
        }
      }
      // Bind a purchase to this round and an already fallen seat before
      // queueing. A buffered pre-death press must never buy time later.
      if(input.hireVanguard&&msg.matchId!==room.round)delete input.hireVanguard;
      if(input.buyback&&(msg.matchId!==room.round||
          !currentBuybackDeath(room.game,room.game.players.find(p=>p.id===slot.playerId),input.buyback)))
        delete input.buyback;
      // A held trigger can renew with a new packet number but its old press stamp.
      if(slot.pauseInputFloor!==undefined){
        const oldPress=input.firePress===undefined?slot.awaitFireRelease:input.firePress<=slot.pauseInputFloor;
        if(input.fire && oldPress)delete input.fire;
        else slot.awaitFireRelease=false;
      }
      if(input.ping&&clock()-(slot.lastFrozenPing??-Infinity)<1000)delete input.ping;
      // The browser still renews at full rate. Merge only adjacent, identical
      // stationary renewals so a map order never waits behind idle packets.
      if(slot.planning&&slot.queue.length&&redundantRenewal(slot.queue.at(-1),input))slot.queue.pop();
      if(!admitInput(slot.queue,input,room.game)){
        stats.rejectedInputs++;
        if(armoryInput(input)){slot.received=input.seq;refuseCommand(room,slot,input.seq,'full');}
        return;
      }
      setMapPace(room,slot,msg.planOnMap===true&&msg.matchId===room.round&&picture==='current');
      slot.freshAt=performance.now();slot.received=input.seq;return;
    }
    if(msg.type==='pause'||msg.type==='reset'){
      const setPause=msg.type==='pause' && msg.paused!==undefined;
      if(msg.type==='pause' && msg.matchId!==undefined && msg.matchId!==room.round)return;
      if(setPause && (!soloPauseModes.has(room.mode) || typeof msg.paused!=='boolean' || room.finished))return;
      if(room.mode==='unranked' || room.host!==slot.playerId)return error(ws,'Only the private host can control the match.');
      if(msg.type==='reset'){
        finish(room,{winner:null,reason:'host-reset'});startRound(room);
        for(const s of room.slots.values())if(s.ws)welcome(room,s);
      }else{
        const paused=setPause?msg.paused:!room.paused;
        if(room.paused===paused)return;
        room.paused=paused;
        for(const s of room.slots.values())s.wire.pauseFloor=s.wire.serial;
        if(room.paused)for(const s of room.slots.values()){
          if(soloPauseModes.has(room.mode)){
            s.pauseInputFloor=s.received;
            const held=s.queue.at(-1)??room.game.inputs[s.playerId];
            s.awaitFireRelease=held?.fire===true;
          }
          s.freshAt=null;clearCommands(room,s,'paused');seatPlayer(room.game,s,!!s.ws);
          room.record.record(room.game.tick,'neutral',{playerId:s.playerId,name:s.name,ack:s.ack,connected:!!s.ws});
        }
        captureEvents(room);
      }
      broadcast(room);return;
    }
    if(msg.type==='leave'){
      ws.voluntaryLeave=true;
      if(localModes.has(room.mode) && room.slots.size===1 && !room.finished){
        finish(room,{winner:null,reason:'practice-left'});rooms.delete(room.code);
      }
      // In a private party Leave relinquishes the seat immediately, including
      // its old bearer. A transport close alone continues to reserve the seat.
      if(room.mode==='private')detach(ws,1000);
      ws.close(1000,'Left match');return;
    }
    if(msg.type==='spectate'){
      const me=room.game.players.find(p=>p.id===slot.playerId);
      const peers=room.game.players.filter(p=>p.team===me.team && p.hp>0);
      if(me.hp<=0 && peers.length){
        const current=Math.max(0,peers.findIndex(p=>p.id===me.spectating));
        const target=typeof msg.value==='string'?peers.find(p=>p.id===msg.value):peers[(current+1)%peers.length];
        if(target)me.spectating=target.id;
      }return;
    }
    if(msg.type==='skipLesson' && room.mode==='training' && !room.finished){
      const outcome={winner:null,reason:'Training skipped'};
      room.record.record(room.game.tick,'finish-training',outcome);
      room.game.end(outcome);captureEvents(room);finish(room,room.game.result);broadcast(room);return;
    }
    if(msg.type==='block'){
      const id=room.game.players.find(p=>p.id===msg.value)?.id;
      if(id && id!==slot.playerId){
        slot.blocked??=new Set();slot.blocked.add(id);
        if(slot.roleOffer && [slot.roleOffer.from,slot.roleOffer.to].includes(id))clearRoleOffer(room,slot.roleOffer);
        const target=room.game.players.find(p=>p.id===id),me=room.game.players.find(p=>p.id===slot.playerId);
        if(target.team===me.team)send(room.slots.get(id)?.ws,{type:'voiceClosed',from:slot.playerId,blocked:true});
      }return;
    }
    if(msg.type==='voice'){
      const receiver=room.slots.get(msg.to);
      if(!receiver?.ws || receiver===slot || receiver.blocked?.has(slot.playerId) || slot.blocked?.has(receiver.playerId))return;
      const senderTeam=room.game.players.find(p=>p.id===slot.playerId).team;
      if(room.game.players.find(p=>p.id===receiver.playerId).team!==senderTeam)return;
      const now=Date.now();
      if(!slot.signalStart || now-slot.signalStart>10000){slot.signalStart=now;slot.signals=0;}
      if(++slot.signals>160)return;
      const {description,candidate}=msg.data??{};
      let data;
      if(description && ['offer','answer'].includes(description.type) && typeof description.sdp==='string' && description.sdp.length<=7000)
        data={description:{type:description.type,sdp:description.sdp}};
      else if(candidate && typeof candidate.candidate==='string' && candidate.candidate.length<=1024)
        data={candidate:{candidate:candidate.candidate,sdpMid:typeof candidate.sdpMid==='string'?candidate.sdpMid.slice(0,20):null,sdpMLineIndex:Number.isInteger(candidate.sdpMLineIndex)?candidate.sdpMLineIndex:null}};
      if(data)send(receiver.ws,{type:'voice',from:slot.playerId,data});
      return;
    }
    if(msg.type==='chat'){
      const text=typeof msg.value==='string'?msg.value.replace(/[\p{Cc}\p{Cf}<>]/gu,'').trim().slice(0,180):'';
      if (!text || Date.now()-(slot.chatAt||0)<750)return;
      slot.chatAt=Date.now();
      room.chat.push({id:++room.chatSerial,actor:slot.playerId,name:slot.name,team:room.game.players.find(p=>p.id===slot.playerId).team,text});
      if(room.chat.length>24)room.chat.shift();return;
    }
    if(['report','supportStatus','appeal'].includes(msg.type)){
      const target=room.slots.get(msg.value?.target??msg.target);
      try {
        send(ws,handleSupport({directory,matchId:room.round,tick:room.game.tick,playerId:slot.playerId,
          credentialHash:hashToken(slot.token),targetCredentialHash:target&&hashToken(target.token),players:room.game.players,message:msg}));
      }catch(e){error(ws,e.message);}return;
    }
    if(msg.type==='forfeit' && room.mode==='unranked' && room.game.time>=0 && !room.finished){
      const team=room.game.players.find(p=>p.id===slot.playerId).team;
      const peers=[...room.slots.values()].filter(s=>room.game.players.find(p=>p.id===s.playerId).team===team);
      if(!peers.some(s=>s.disconnectedAt && Date.now()-s.disconnectedAt>=300000))return error(ws,'Forfeit requires a five-minute teammate absence.');
      room.votes.add(slot.playerId);
      if(peers.every(s=>!s.ws || room.votes.has(s.playerId))){
        room.record.record(room.game.tick,'forfeit',{winner:1-team,reason:'forfeit'});
        room.game.end({winner:1-team,reason:'forfeit'});captureEvents(room);finish(room,room.game.result);broadcast(room);
      }
    }
  }

  websocket.on('connection',ws=>{
    stats.connections++;sockets.set(ws,null);let frames=0,windowStart=clock();
    ws.on('message',(data,binary)=>{
      if(binary)return ws.close(1003,'JSON text required');
      const now=clock();if(now-windowStart>=1000){windowStart=now;frames=0;}
      if(++frames>200)return ws.close(1008,'Input rate exceeded');
      let msg;try{msg=JSON.parse(data);}catch{return error(ws,'Invalid JSON.');}
      message(ws,msg);
    });
    ws.on('error',()=>{});
    ws.on('close',code=>{
      closedWireBytes+=ws._socket?.bytesWritten??0;
      detach(ws,code);
    });
  });

  function detach(ws,code){
    const session=sockets.get(ws);sockets.delete(ws);if(!session)return;
    const {room,slot}=session;
    if(!slot){room.observers.delete(ws);return;}
    if(slot.ws!==ws)return;
    if(liveSiege(room) && !ws.voluntaryLeave && ![1008,1003,4001].includes(code))operations.counts.drops++;
    closeVoicePeers(room,slot.playerId);
    clearRoleOffer(room,slot.roleOffer);
    slot.ws=null;clearCommands(room,slot,'interrupted');slot.freshAt=null;slot.received=slot.ack;slot.disconnectedAt=Date.now();room.votes.clear();
    // An explicit Leave clears the browser's saved seat. A lost connection
    // keeps ownership for that same host to reclaim on reload.
    if(room.mode==='private' && ws.voluntaryLeave && room.host===slot.playerId){
      room.host=[...room.slots.values()].find(s=>s.ws?.readyState===WebSocket.OPEN)?.playerId??null;
      room.paused=false;
    }
    const vacated=room.mode==='private' && ws.voluntaryLeave===true;
    bindSeat(room,slot,false,vacated);
    if(vacated)room.slots.delete(slot.playerId);
    if(room.mode==='unranked' && room.game.time<0 && !room.finished){
      room.slots.delete(slot.playerId);
      finish(room,{winner:null,reason:'assembly-disconnect'});
      if(!room.slots.size){rooms.delete(room.code);return;}
      startRound(room);
      for(const s of room.slots.values())if(s.ws)welcome(room,s);
      broadcast(room);
    }
    // Shared matches keep playing when everyone disconnects. A paused solo game
    // stays at its saved tick for a returning player until the usual idle expiry.
    if(!soloPauseModes.has(room.mode) && ![...room.slots.values()].some(s=>s.ws))room.paused=false;
  }

  function step(room){
    if(room.finished || room.paused || waitingFor(room))return;
    const t0=clock();
    let connected=0;
    for(const s of room.slots.values()){
      if(s.ws)connected++;
      if(s.freshAt!==null && performance.now()-s.freshAt>=300)expireCommands(room,s);
      if(room.mode==='practice'&&room.game.phase==='live'&&s.ws&&s.paceSolo&&s.freshAt===null)return;
      if(waitForMapBeat(s))return;
      const next=s.queue.shift();if(!next)continue;
      sim.setInput(room.game,s.playerId,next);s.ack=next.seq;
      room.record.record(room.game.tick,'input',{playerId:s.playerId,input:next});
    }
    sim.stepGame(room.game,STEP);
    captureEvents(room);
    const cost=clock()-t0;timings.push(cost);if(timings.length>4096)timings.shift();stats.ticks++;
    const active=fullSiege(room.mode) && room.game.time>=0;
    if(active)operations.active(room,connected,STEP);
    if(room.game.result)finish(room,room.game.result);
    return active;
  }
  let previous=clock(),debt=0,iteration=0,nextCleanup=Date.now()+60000;
  const timer=setInterval(()=>{
    const now=clock();debt+=now-previous;previous=now;
    stats.maxDebtMs=Math.max(stats.maxDebtMs,Math.round(debt));if(debt>=cadence*2)stats.overduePumps++;
    if(debt>250){
      const skipped=Math.floor((debt-250)/cadence);
      stats.deadlineMisses+=skipped;debt=250;
      if(skipped && [...rooms.values()].some(liveSiege))operations.counts.lostTicks+=skipped;
    }
    let count=0;
    while(debt>=cadence && count<MAX_TICKS_PER_PUMP){
      const started=performance.now();let active=false;
      for(const room of rooms.values())if(step(room))active=true;
      if(active){
        operations.counts.steps++;
        if(performance.now()-started>cadence)operations.counts.slowSteps++;
      }
      debt-=cadence;count++;iteration++;
    }
    if(count)for(const r of rooms.values())if(r.observers.size||[...r.slots.values()].some(s=>s.ws))broadcast(r,iteration,count);
    if(Date.now()>=operations.next)operations.flush(rooms.values());
    if(Date.now()>nextCleanup){
      nextCleanup=Date.now()+60000;
      for(const room of rooms.values()){
        if(room.finished || room.observers.size)continue;
        const soloPaused=room.paused&&soloPauseModes.has(room.mode);
        if(!soloPaused && !room.game.soloOpeningPending && !['training','range','tour','duel'].includes(room.mode))continue;
        const idle=[...room.slots.values()].every(slot=>slot.disconnectedAt && Date.now()-slot.disconnectedAt>=2400000);
        if(idle){
          finish(room,{winner:null,reason:'practice-left'});
          if(soloPaused)rooms.delete(room.code);
        }
      }
      for(const [code,room] of rooms)if(room.finished && Date.now()-room.endedAt>300000 && ![...room.slots.values()].some(s=>s.ws)&&!room.observers.size)rooms.delete(code);
      for(const [id,item] of completed)if(Date.now()-item.finishedAt>86400000)completed.delete(id);
    }
  },4);
  let closing;
  const close=()=>closing??=shutdown();
  async function shutdown(){
    clearInterval(timer);
    for(const room of rooms.values())finish(room,room.game.result || {winner:null,reason:'service-shutdown'});
    for(const ws of sockets.keys())ws.terminate();
    await Promise.all([...pendingReceipts]);
    await new Promise(resolve=>websocket.close(resolve));
    operations.close(rooms.values());
    if(server.listening) await new Promise(resolve=>{server.close(resolve);server.closeIdleConnections();});
  }
  return {server,metrics,close,setDraining(value){draining=!!value;},listen:async(port=4173,host='0.0.0.0')=>{await presentation;return new Promise((resolve,reject)=>{
    server.once('error',reject);server.listen(port,host,()=>{server.off('error',reject);resolve(server.address());});
  });}};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const instance=createSiegeServer();
  const {port}=await instance.listen(Number(process.env.PORT||4173),process.env.HOST||'127.0.0.1');
  console.log('Ancient Siege listening at http://localhost:'+port);
  if(process.platform!=='win32'){
    process.on('SIGUSR2',()=>instance.setDraining(true));process.on('SIGHUP',()=>instance.setDraining(false));
  }
  for(const signal of ['SIGTERM','SIGINT'])process.once(signal,async()=>{await instance.close();process.exit(0);});
}
