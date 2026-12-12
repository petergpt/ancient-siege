// One browser tab owns one match. The worker uses the same fixed-step engine,
// visibility projection, input validation and deltas as the network host.
// A session ends with the tab. There are no sockets, disk writes or remote calls.
import {createGame, setInput, stepGame, snapshot, stoppedPlanningPing, refuseArmoryInput} from '../game/core.js';
import {midRush} from '../game/tower-race.js';
import {currentBuybackDeath} from '../game/buyback.js';
import {PROTOCOL, createWireEncoder, encodeState} from '../game/wire.js';
import {STEP, chooseSeat, localModes, readInput, safeLabel, seatPlayer} from '../server/protocol.js';
import {admitInput, armoryInput, redundantRenewal} from '../server/input-queue.js';
import {markPicture, pictureStatus} from '../server/input-age.js';
import {setMapPace, waitForMapBeat} from '../server/map-pace.js';

const tickMs = STEP * 1000;
const variants = new Set(['regular', 'tower-race', 'lane-camp', 'loadout', 'ancient-assault']);
const timelineEvents = new Set(['result', 'planted', 'defused', 'detonation', 'structure_destroyed', 'boss-defeated', 'clock_warning']);
const timelineKeys = ['type','id','tick','t','socket','entity','team','lane','tier','winner','reason','boss','seconds'];
const hex = size => Array.from(crypto.getRandomValues(new Uint8Array(size)), n => n.toString(16).padStart(2,'0')).join('');
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] % 0x7ffffffe + 1;

// Inject a monotonic clock so tests can exercise throttling without sleeping.
// send() is postMessage in production, which takes its own copy of every packet.
export function createSoloHost({build, send, clock = () => performance.now(), seed = randomSeed}) {
  let room, slot, owner;
  let nextTick = Infinity, nextPicture = Infinity;
  const error = (message, code) => send({type:'error', message, ...(code ? {code} : {})});
  const pendingRepair = () => slot.wire.repair !== undefined;
  const backlogged = () => slot.delta && slot.wire.serial - slot.wireAck >= 5;
  const waiting = () => room.paused || room.finished ||
    (slot.paceSolo && room.game.phase === 'live' && slot.freshAt === null);

  function envelope() {
    return {build, protocol:PROTOCOL, region:'Local', matchId:room.round, room:room.code,
      mode:room.mode, variant:room.variant, roster:room.roster, ...(room.singleLane ? {singleLane:true} : {}), isHost:true, waitingFor:0,
      paused:room.paused, ack:slot.ack, factions:room.factions};
  }

  function welcome() {
    send({type:'welcome', ...envelope(), inputFloor:Math.max(slot.ack, slot.armoryFloor, slot.pauseInputFloor ?? -1),
      playerId:owner.id, role:owner.role, token:slot.token, blocked:[], voiceUnavailable:[], iceServers:[]});
    publish(clock());
  }

  function startRound() {
    room.round = hex(12);
    room.game = createGame({mode:room.mode, variant:room.variant, difficulty:room.difficulty,
      ...(room.singleLane ? {singleLane:true} : {}),
      ...(room.roster === '6v6' ? {roster:room.roster} : {}), factions:room.factions,
      seed:seed(), ...(room.soloOpening ? {soloOpening:true} : {})});
    room.paused = room.finished = false;
    room.lastEvent = 0;
    room.timeline = [];
    room.pings = new Map();
    owner = chooseSeat(room.game.players, room.team, room.role, room.rolePreferences);
    slot = {playerId:owner.id, name:room.name || owner.callsign, token:room.token,
      delta:room.delta, wire:createWireEncoder(), wireAck:0, ack:-1, received:-1, armoryFloor:-1,
      freshAt:null, queue:[], lastManualPing:-Infinity, lastFrozenPing:-Infinity};
    seatPlayer(room.game, slot, true);
    nextTick = clock() + tickMs;
    nextPicture = Infinity;
    welcome();
  }

  function join(msg) {
    if (msg.protocol !== PROTOCOL || msg.build !== build)
      return error('The battlefield changed. Refresh this tab to load the current game.', 'BUILD_MISMATCH');
    if (msg.token || msg.room) return error('Local games last only while the tab is open.', 'SEAT_UNAVAILABLE');
    if (room) return error('Already playing a solo match.');
    const {mode = 'practice', variant = 'regular', roster = '5v5'} = msg;
    if (!localModes.has(mode) || mode === 'private') return error('Choose Solo or a practice drill to play on this device.');
    if (!variants.has(variant) || (mode !== 'practice' && variant !== 'regular'))
      return error('Choose a supported game mode.');
    if (roster !== '5v5' && !(roster === '6v6' && variant === 'loadout'))
      return error('Six per side is available in Loadout & loot.');
    room = {mode, variant, roster, singleLane:midRush({mode,variant,singleLane:msg.singleLane}), code:hex(3).toUpperCase(), token:hex(16), factions:['CT','T'],
      difficulty:['recruit','regular','veteran'].includes(msg.difficulty) ? msg.difficulty : 'regular',
      soloOpening:mode === 'practice' && msg.soloOpening === true, delta:msg.delta === true,
      team:msg.team === 1 ? 1 : 0, role:msg.role, rolePreferences:msg.rolePreferences, name:safeLabel(msg.name)};
    startRound();
  }

  function captureEvents(now) {
    const {events} = room.game;
    // Only visit newly emitted events, even late in a busy match.
    let first = events.length;
    while (first && events[first-1].id > room.lastEvent) first--;
    for (let i = first; i < events.length; i++) {
      const event = events[i];
      room.lastEvent = event.id;
      if (event.type === 'ping' && event.inputSeq !== undefined) {
        if (event.actor === owner.id) slot.lastManualPing = now;
        room.pings.set(event.id, now);
        for (const [id, at] of room.pings) if (now - at > 5000) room.pings.delete(id);
      }
      if (!timelineEvents.has(event.type)) continue;
      const entry = {};
      for (const key of timelineKeys) if (event[key] !== undefined) entry[key] = event[key];
      room.timeline.push(entry);
      if (room.timeline.length > 128) room.timeline.shift();
    }
    if (room.game.result && !room.finished) {
      room.finished = true;
      // A result can land while all five permitted snapshots are outstanding.
      // Publish it on the next receipt even if the regular cadence isn't due.
      nextPicture = -Infinity;
      setMapPace(room, slot, false);
    }
  }

  function publish(now) {
    const {wire} = slot;
    const repairing = pendingRepair();
    if (repairing ? now < (wire.nextRepairAt ?? 0) : backlogged()) return;
    const state = {...snapshot(room.game, owner.id), timeline:room.timeline, chat:[], ...envelope()};
    if (room.mode === 'practice' && room.variant === 'ancient-assault') state.planning = !!slot.planning;
    if (room.finished && room.game._ancientPlays) state.ancientPlays = room.game._ancientPlays;
    if (room.pings.size) state.events = state.events.filter(e => e.type !== 'ping' ||
      e.inputSeq === undefined || now - (room.pings.get(e.id) ?? -Infinity) < 4000);
    if (repairing) {
      // A full replacement also reopens the receipt window. Discard the
      // wake-up time from before the page stopped consuming pictures.
      if (backlogged()) nextTick = now + tickMs;
      slot.wireAck = wire.serial;
    }
    const packet = slot.delta ? encodeState(wire, state, repairing) : {type:'state', state};
    if (wire.repair) packet.repair = wire.repair;
    if (repairing) {
      delete wire.repair;
      wire.nextRepairAt = now + 350;
    }
    if (slot.delta) markPicture(wire, now);
    // A paused game needs a heartbeat for the client's picture-age check.
    // The final result needs no recurring timer.
    // Anchor the regular stream to its intended deadline. Adding 50 ms to
    // every actual wake would silently reduce it to 16 Hz on a 64 Hz clock.
    const regular = nextPicture <= now && nextPicture + 50 > now ? nextPicture + 50 : now + 50;
    nextPicture = room.finished ? Infinity : waiting() ? now + 200 : regular;
    send(packet);
  }

  function refuse(seq, reason) {
    refuseArmoryInput(room.game, owner.id, seq, reason);
    captureEvents(clock());
    send({type:'armoryDecision', matchId:room.round, seq, status:'refused', reason,
      message:owner.armoryReceipt.message});
  }

  function neutralize(reason) {
    setMapPace(room, slot, false);
    for (const queued of slot.queue) if (armoryInput(queued)) refuse(queued.seq, reason);
    slot.queue.length = 0;
    slot.freshAt = null;
    // A missed renewal releases held controls but preserves a treatment
    // already in progress. Explicit pauses cancel the treatment as usual.
    const keep = reason === 'expired' && owner.toolChannel?.kind === 'medic';
    seatPlayer(room.game, keep ? {...slot, keepDressing:true} : slot, true);
    captureEvents(clock());
  }

  function input(msg, now) {
    const {game, round} = room;
    const command = readInput(msg.input, room.variant);
    if (!command || room.finished || command.seq <= slot.received || command.firePressTick > game.tick) return;
    const purchase = armoryInput(command);
    if (purchase && command.seq <= slot.armoryFloor) return;
    if (purchase) slot.armoryFloor = command.seq;
    if (command.fire && command.firePressTick === undefined && owner.hp <= 0) command.firePressTick = game.tick;
    const picture = pictureStatus(slot.wire, msg.seenWire, now);
    if (picture === 'expired' || picture === 'paused') {
      slot.received = command.seq;
      if (slot.freshAt !== null) neutralize('expired');
      if (purchase) refuse(command.seq, picture);
      if (picture === 'expired' && !slot.wire.late) {
        slot.wire.late = true;
        send({type:'inputExpired'});
      }
      return;
    }
    if (slot.wire.late) {
      slot.wire.late = false;
      send({type:'inputCurrent'});
    }
    if (room.paused) {
      slot.pauseInputFloor = slot.received = command.seq;
      slot.awaitFireRelease = !!command.fire;
      if (purchase) refuse(command.seq, 'paused');
      if (game.phase === 'assembly' && command.ping && now - slot.lastManualPing >= 1000 &&
          stoppedPlanningPing(game, owner.id, command)) {
        slot.ack = command.seq;
        slot.lastFrozenPing = now;
        captureEvents(now);
        publish(now);
      }
      return;
    }
    if (room.mode === 'practice' && slot.delta && typeof msg.repairing === 'boolean') {
      slot.paceSolo = true;
      if (msg.repairing) {
        slot.received = command.seq;
        if (slot.freshAt !== null) neutralize('expired');
        return;
      }
    }
    if (command.hireVanguard && msg.matchId !== round) delete command.hireVanguard;
    if (command.buyback && (msg.matchId !== round || !currentBuybackDeath(game, owner, command.buyback)))
      delete command.buyback;
    if (slot.pauseInputFloor !== undefined) {
      const oldPress = command.firePress === undefined ? slot.awaitFireRelease : command.firePress <= slot.pauseInputFloor;
      if (command.fire && oldPress) delete command.fire;
      else slot.awaitFireRelease = false;
    }
    if (command.ping && now - slot.lastFrozenPing < 1000) delete command.ping;
    if (slot.planning && slot.queue.length && redundantRenewal(slot.queue.at(-1), command)) slot.queue.pop();
    if (!admitInput(slot.queue, command, game)) {
      if (purchase) { slot.received = command.seq; refuse(command.seq, 'full'); }
      return;
    }
    if (waiting()) {
      // Leave the slower paused heartbeat behind on the first fresh input.
      // The player's next picture should arrive on the first resumed step.
      nextTick = now + tickMs;
      nextPicture = nextTick;
    }
    setMapPace(room, slot, msg.planOnMap === true && msg.matchId === round && picture === 'current');
    slot.freshAt = now;
    slot.received = command.seq;
  }

  function pause(msg, now) {
    const paused = msg.paused === undefined ? !room.paused : msg.paused;
    if (typeof paused !== 'boolean' || paused === room.paused || room.finished) return;
    room.paused = paused;
    slot.wire.pauseFloor = slot.wire.serial;
    if (paused) {
      slot.pauseInputFloor = slot.received;
      slot.awaitFireRelease = (slot.queue.at(-1) ?? owner.input)?.fire === true;
      neutralize('paused');
    }
    nextTick = now + tickMs;
    publish(now);
  }

  function receive(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'join') return join(msg);
    if (msg.type === 'echo') return send({type:'echo', sent:msg.sent, now:Date.now()});
    if (!room || (msg.matchId !== undefined && msg.matchId !== room.round)) return;
    const now = clock();
    if (msg.type === 'leave') {
      room = slot = owner = null;
      nextTick = nextPicture = Infinity;
    } else if (msg.type === 'reset') startRound();
    else if (msg.type === 'receipt') {
      if (slot.delta && Number.isSafeInteger(msg.seq) && msg.seq > slot.wireAck && msg.seq <= slot.wire.serial) {
        const stalled = backlogged();
        slot.wireAck = msg.seq;
        if (stalled) {
          nextTick = now + tickMs;
          if (nextPicture <= now) publish(now);
        }
      }
    } else if (msg.type === 'resync') {
      slot.wire.repair = Number.isSafeInteger(msg.repair) && msg.repair > 0 ? msg.repair : 0;
      publish(now);
    } else if (msg.type === 'input') {
      if (!room.finished && slot.freshAt !== null && now - slot.freshAt >= 300) neutralize('expired');
      input(msg, now);
    } else if (msg.type === 'pause') pause(msg, now);
    else if (msg.type === 'spectate' && owner.hp <= 0 && !room.finished) {
      const peers = room.game.players.filter(p => p.team === owner.team && p.hp > 0);
      const index = Math.max(0, peers.findIndex(p => p.id === owner.spectating));
      const target = typeof msg.value === 'string' ? peers.find(p => p.id === msg.value) : peers[(index+1) % peers.length];
      if (target) owner.spectating = target.id;
    } else if (msg.type === 'skipLesson' && room.mode === 'training' && !room.finished) {
      room.game.end({winner:null, reason:'Training skipped'});
      captureEvents(now);
      publish(now);
    }
  }

  function pump() {
    if (!room) return;
    const now = clock();
    if (!room.finished && slot.freshAt !== null && now - slot.freshAt >= 300) neutralize('expired');
    if (pendingRepair() && now >= (slot.wire.nextRepairAt ?? 0)) publish(now);
    if (backlogged() || room.finished) return;
    if (waiting()) {
      if (now >= nextPicture) publish(now);
      return;
    }
    // Never repay a suspended tab's wall time. Limit a wake to eight ordinary
    // ticks and deliver at most one fresh picture after catching up.
    const count = Math.min(8, Math.floor((now - nextTick) / tickMs) + 1);
    if (count <= 0) return;
    nextTick += count * tickMs;
    if (nextTick <= now) nextTick = now + tickMs;
    const priorShots = owner.shotSerial, priorPhase = room.game.phase, wasAlive = owner.hp > 0;
    const scoped = owner.scoped, crouched = owner.crouched, round = room.game.duel?.round;
    let urgent = false;
    for (let i = 0; i < count && !waiting(); i++) {
      if (waitForMapBeat(slot)) continue;
      const command = slot.queue.shift();
      if (command) {
        urgent ||= armoryInput(command) || command.reload || command.slot || command.tool || command.cry;
        setInput(room.game, owner.id, command);
        slot.ack = command.seq;
      }
      stepGame(room.game, STEP);
      captureEvents(now);
    }
    // Send the shot, stance, purchase or life boundary on the resolving step.
    // Ordinary movement still uses the normal 20 Hz picture stream.
    if (urgent || owner.shotSerial !== priorShots || (owner.hp > 0) !== wasAlive ||
        owner.scoped !== scoped || owner.crouched !== crouched ||
        room.game.duel?.round !== round || room.game.phase !== priorPhase || now >= nextPicture) publish(now);
  }

  // Absolute deadlines let a worker sleep between ticks and stop completely
  // at the result or when a suspended page has five unconsumed pictures.
  function deadline() {
    if (!room) return Infinity;
    if (pendingRepair() && (backlogged() || room.finished || waiting())) return slot.wire.nextRepairAt ?? 0;
    if (backlogged() || room.finished) return Infinity;
    if (waiting()) return nextPicture;
    return nextTick;
  }
  return {receive, pump, deadline};
}
