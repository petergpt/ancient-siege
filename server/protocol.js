import {seatDuel} from '../game/river-duel.js';
import {readHire} from '../game/vanguard-hire.js';
import {readBellOrder} from '../game/bell-orders.js';
import {readBuyback} from '../game/buyback.js';
import {changeAidOwner,readAid} from '../game/field-aid.js';
import {resetCare,validCare} from '../game/care.js';
import {settleDressing} from '../game/support-feedback.js';
import {validMatchXpChoice,validTalent} from '../game/match-xp.js';
import {readLoanChoice} from '../game/combat.js';
import {clearSquadReply,readSquadReply} from '../game/squad-orders.js';
import { randomBytes, randomInt } from 'node:crypto';

export const STEP = 1 / 64;
export const localModes = new Set(['practice','training','range','tour','duel','private']);
export const token = () => randomBytes(24).toString('base64url');
export const seed = () => randomInt(1, 0x7fffffff);
const bound = (n,a,b) => Math.min(b,Math.max(a,n));

export function readInput(data,variant) {
  if (!data || !Number.isSafeInteger(data.seq) || data.seq < 0) return null;
  const out = { seq:data.seq };
  if(data.duelRound!==undefined){
    if(!Number.isSafeInteger(data.duelRound)||data.duelRound<1)return null;
    out.duelRound=data.duelRound;
  }
  if(variant==='ancient-assault' && data.buyback!==undefined){
    out.buyback=readBuyback(data.buyback);
    if(!out.buyback)return null;
  }
  if(variant==='ancient-assault' && data.care!==undefined){
    if(!validCare(data.care))return null;
    out.care=data.care;
  }
  if(variant==='ancient-assault' && data.cry!==undefined){
    if(data.cry!=='rush' && data.cry!=='guard')return null;
    out.cry=data.cry;
  }
  if(variant==='ancient-assault' && data.fieldAid!==undefined){
    out.fieldAid=readAid(data.fieldAid);
    if(!out.fieldAid)return null;
  }
  if(variant==='ancient-assault' && data.talent!==undefined){
    if(!validTalent(data.talent))return null;
    out.talent=data.talent;
  }
  if(variant==='loadout' && (data.xpChoice!==undefined || data.xpGrant!==undefined)){
    if(!validMatchXpChoice(data))return null;
    out.xpChoice=data.xpChoice;out.xpGrant=data.xpGrant;
  }
  if(data.loanChoice!==undefined){
    out.loanChoice=readLoanChoice(data.loanChoice);if(!out.loanChoice)return null;
  }
  if(data.hireVanguard!==undefined && variant==='ancient-assault'){
    out.hireVanguard=readHire(data.hireVanguard);
    if(!out.hireVanguard)return null;
  }
  if(data.bellOrder!==undefined && variant==='ancient-assault'){
    out.bellOrder=readBellOrder(data.bellOrder);
    if(!out.bellOrder)return null;
  }
  if(data.squadReply!==undefined && variant==='ancient-assault'){
    out.squadReply=readSquadReply(data.squadReply);
    if(!out.squadReply)return null;
  }
  if(data.firePress !== undefined){
    if(!Number.isSafeInteger(data.firePress) || data.firePress<0 || data.firePress>data.seq)return null;
    out.firePress=data.firePress;
  }
  if(data.firePressTick!==undefined){
    if(!Number.isSafeInteger(data.firePressTick)||data.firePressTick<0)return null;
    out.firePressTick=data.firePressTick;
  }
  for (const [key,limit] of [['mx',1],['mz',1],['pitch',Math.PI/2],['yaw',Math.PI*10000]]) {
    if (data[key] !== undefined && !Number.isFinite(data[key])) return null;
    out[key] = bound(data[key] ?? 0,-limit,limit);
  }
  if(Number.isFinite(data.viewTime??data.clientTime))out.viewTime=data.viewTime??data.clientTime;
  for (const key of ['fire','scope','walk','crouch','jump','interact','reload','tool','throw','ping','drop','refund','recall','useItem','loan','soloReady']) {
    if(data[key] === true)out[key]=true;
  }
  for (const key of ['slot','buy','utility','pingType','deploy','ping','throw']) {
    if (typeof data[key] === 'number' && Number.isSafeInteger(data[key])) out[key] = data[key];
    if (typeof data[key] === 'string' && /^[a-zA-Z0-9_ -]{1,32}$/.test(data[key])) out[key] = data[key];
  }
  if (Array.isArray(data.buy) && data.buy.length <= 8 && data.buy.every(s => typeof s === 'string' && /^[a-z]{1,16}$/.test(s))) out.buy = [...data.buy];
  return out;
}

export function seatPlayer(game, slot, connected) {
  const p = game.players.find(p => p.id === slot.playerId);
  const sameSeat=connected&&p.connected&&!p.bot&&!slot.vacated&&!slot.rejoining;
  if(!sameSeat){
    if(game.options?.variant==='ancient-assault')resetCare(game,p);
    // A different occupant cannot inherit an ally's in-progress treatment.
    for(const q of game.players)if(q!==p&&q.toolChannel?.kind==='medic'&&q.toolChannel.target===p.id){
      settleDressing(game,q,'patientLeft');
      q.toolChannel=null;q.dressingUntil=0;
      delete q._dressingHeal;delete q._groupDressing;
    }
  }
  if(game.options?.variant==='ancient-assault'&&p.bot!==(slot.vacated===true))changeAidOwner(game,p);
  // A bot's deployed devices still work after a human takes the seat.
  // Keep earlier personal results and delayed caster credit with the caster.
  if(p.bot&&connected&&!slot.vacated){
    // Keep the seat's XP and one-time awards without crediting its last
    // action to the incoming player.
    if(p._matchXp)p._matchXp.last=null;
    p._signatureFloor=game.events.at(-1)?.id??0;
    for(const effect of game.effects)if(effect.owner===p.id)effect._withholdSignature=true;
  }
  if(!connected || !p.connected || p.bot || slot.vacated || slot.rejoining)clearSquadReply(game,p);
  if(connected && (p.bot || !p.connected))p._pushJoinedAt=game.time;
  if(p._fieldOrder && (!connected||p.bot||slot.vacated)){
    if(p._fieldOrder.queued){p.queuedBuy=[];delete p._queuedBuySeq;}
    delete p._fieldOrder;
  }
  if(slot.vacated){
    delete p._counterWatch;delete p._counterReports;
    delete p._assaultMoments;
    delete p._laneRecord;
    p._vacatedPrivateSeat=true;
    // A pending checkout or loan is consent from the departing player.
    p.queuedBuy=[];delete p._queuedBuySeq;delete p.loanElection;
    delete p._lanePlan;
    delete p.spectating;
  }
  if(connected && p._vacatedPrivateSeat){
    delete p._vacatedPrivateSeat;
    p.ack=slot.ack;
    p._ownerEventFloor=game.events.at(-1)?.id??0;
    p._ownerPushFloor=p._pushReceipts?.length??0;
    for(const key of ['armoryReceipt','loanElection','gateReceipt','_lostPrimary','_deathRecap','_engagementReceipts','lastRefund','_towerOrbImpact','_lanePerk'])delete p[key];
    if(p._matchXp){p._matchXp.last=null;p._matchXp.claim=null;delete p._matchXp.talent;}
    if(['arrived','fallback'].includes(p.reinforcement?.status))delete p.reinforcement;
    for(const push of [p._openingPush,p._towerPush]){
      if(push?.completedAt!=null)push.previousOwner=true;
    }
    for(const tower of game.structures) tower._waveImpact?.witnessed.delete(p.id);
    for(const effect of game.effects){
      if(effect.kind==='orb' && effect.owner===p.id && !effect.burst)effect._withholdImpactReceipt=true;
    }
  }
  if(p.bot){
    // A joining human begins a new input sequence. The current life and gun
    // still belong to this operator, including its death tick and fire cooldown.
    p._lastSeq=slot.ack;
    p._lastFirePress=slot.ack;
    p._blockedFirePress=slot.ack;
    p._fireHeld=false;
    p._waitForFireRelease=false;
    // A bot's confirmed orders still settle normally, but their sequence
    // belongs to the former input stream, never to the incoming human's.
    delete p._queuedBuySeq;
    delete p._packHeal;
    delete p._campDressing;
    for(const key of ['armoryReceipt','loanElection'])if(p[key]?.inputSeq!==undefined){
      const {inputSeq,...decision}=p[key];
      p[key]=decision;
    }
  }
  // Same-life handoffs invalidate the former controller's communicated task.
  const handoff=p.bot!==(slot.vacated===true);
  if(handoff){
    delete p._support;
    // A replacement may take over mid-exchange. Keep the life marker used
    // for recovery, but start the new controller's private report afresh.
    delete p._hurtFirst;
    delete p._hurtDamage;
    delete p._hurtSteps;
    delete p._deathRecap;
    delete p._defenseLife;
    delete p._waveCall;
    delete p.lastCry;
    delete p._lastGuard;
    p._cryFloor=game.events.at(-1)?.id??0;
  }
  p.bot = slot.vacated===true;
  p.connected = connected||p.bot;
  if (p.bot) p.name=p.callsign;
  else if (slot.name) p.name=slot.name;
  // Replace all held controls at transport boundaries, including objective holds.
  for(const socket of game.sockets)if(socket.channel?.playerId===p.id){
    if(!game.result)game.emit('channel_cancel',{socket:socket.id,player:p.id,action:socket.channel.type});
    socket.channel=null;
  }
  p.siegeChannel=null;p.fieldChannel=null;
  // Only neutralizing stale inputs sets this recorded flag. All ordinary
  // treatment conditions are rechecked on the next live tick.
  const keep=slot.keepDressing===true&&sameSeat&&['practice','private','unranked'].includes(game.options?.mode)&&
    game.phase==='live'&&p.hp>0&&p.toolChannel?.kind==='medic';
  if(!keep){
    if(!handoff)settleDressing(game,p,connected?'reset':'disconnect');
    p.toolChannel=null;p.dressingUntil=0;
    delete p._dressingHeal;delete p._groupDressing;
  }
  if(p._equipmentHold){
    const satchel=game.effects.find(e=>e.id===p._equipmentHold && e.kind==='satchel');
    if(satchel)delete satchel._visits[p.id];
  }
  p._equipmentHold=null;p._objectiveHeld=false;p._interactHeld=false;
  p.input = {seq:slot.ack, mx:0, mz:0, yaw:p.yaw, pitch:p.pitch};
  game.inputs[p.id] = p.input;
  if(connected && game.options?.mode==='duel')seatDuel(game,p);
}

export function safeLabel(text) {
  return typeof text === 'string' ? text.normalize('NFKC').replace(/[^\p{L}\p{N} _.-]/gu,'').trim().slice(0,24) : '';
}

export function chooseSeat(available,team,primary,preferences){
  const allies=available.filter(p=>p.team===team);
  const choices=[primary,...(Array.isArray(preferences)?preferences.slice(0,5):[])];
  for(const role of choices){
    const candidate=allies.find(p=>p.role===role);
    if(candidate)return candidate;
  }
  return allies[0]??available[0];
}

// The exchange only changes the two operator kits. Both players keep their
// credentials, room seats, weapon purchases and independently chosen handles.
export function exchangeRoles(game,{from,to,fromUsesCallsign,toUsesCallsign}){
  const a=game.players.find(p=>p.id===from),b=game.players.find(p=>p.id===to);
  if(game.phase!=='assembly'||!a||!b||a===b||a.team!==b.team||a.bot||b.bot)return false;
  [a.role,b.role]=[b.role,a.role];
  [a.callsign,b.callsign]=[b.callsign,a.callsign];
  if(fromUsesCallsign)a.name=a.callsign;
  if(toUsesCallsign)b.name=b.callsign;
  return true;
}
