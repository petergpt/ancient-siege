import {loadoutEnabled} from './loadout-rules.js';
import {changeCredits} from './combat.js';
import {earnedMoment,levelMoment,finalMoments} from './assault-moments.js';
import {roles,validTalent,rallyOrder,assaultRewards,waveXpRules,talentLevel,levelCredits,levelDiscount,discountedCooldown,assaultThresholds as levels} from './hero-talents.js';
export {validTalent};

// The seat retains progress across lives and reconnects. New rounds create new seats.
const rewards = {assist:25, escort:25, watcher:25, finish:10};
const threshold = 50;
const cap = 100;
// Promotions pay the seat once and improve future ability activations.
// Existing cooldowns and equipment are never rewritten.
export const assaultLevels = game => game.options?.variant==='ancient-assault' &&
  ['practice','private','unranked'].includes(game.options.mode);
export const matchXpEnabled = game => loadoutEnabled(game)||assaultLevels(game);
const rank=xp=>levels.findLastIndex(n=>xp>=n);
const unlocked=p=>(p._matchXp?.xp??0)>=levels[talentLevel-1];
export const signatureUnlocked=(game,p)=>assaultLevels(game)&&(p._matchXp?.xp??0)>=levels[3];
export const rallyUnlocked=(game,p)=>assaultLevels(game)&&(p._matchXp?.xp??0)>=levels[4];

export function selectTalent(game,player,value){
  if(!assaultLevels(game)||game.phase!=='live'||game.result||game.paused||
     !player.connected||player.hp<=0||player.bot||!unlocked(player)||!validTalent(value))return false;
  if(rallyOrder(value)){
    if(!rallyUnlocked(game,player))return false;
    const order=player._waveCall??={joined:0};
    order.armed=value==='beacon';
    return true;
  }
  player._matchXp.talent=value;
  return true;
}

// Bots take opposing branches for each mirrored pair, without advancing the
// game RNG or writing a bot's preference into a future human's seat.
function chosenTalent(game,player){
  if(!player.bot)return player._matchXp?.talent;
  return ((game.options.seed??70142)+Number(player.id.slice(1)))%2 ? 'II' : 'I';
}
export function castProfile(game,player){
  if(!assaultLevels(game)||!unlocked(player))return null;
  const choice=chosenTalent(game,player);
  return choice && choice!=='base' ? roles[player.role]?.[choice] : null;
}
export function abilityCooldown(game,player,seconds){
  if(!assaultLevels(game))return seconds;
  return discountedCooldown(seconds,levelDiscount(rank(player._matchXp?.xp??0)+1));
}

function progress(player) {
  return player._matchXp ??= {xp:0, spent:0, places:new Set(), last:null, claim:null};
}

// The normal lane bounty supplies range, team, life and sight at settlement.
// Remember at most one hit per seat on a living creep. A change of controller
// or a death ends that contribution, even if the seat returns immediately.
export function noteLaneHit(game,creep,player){
  if(!assaultLevels(game)||player.hp<=0||!player.connected)return;
  (creep._laneHits??=new Map()).set(player.id,{
    at:game.time,life:player.deaths,owner:player._aidOwner,bot:player.bot
  });
}
export function creditLaneHelp(game,player,creep){
  const hit=creep._laneHits?.get(player.id);
  if(!hit||hit.life!==player.deaths||hit.owner!==player._aidOwner||hit.bot!==player.bot||
     game.time<hit.at||game.time-hit.at>6)return;
  earnMatchXp(game,player,'laneAssist');
}

const early=reason=>reason==='wave'||reason==='rally';
export function earnMatchXp(game, player, reason, place, detail) {
  const assault=assaultLevels(game);
  const awards=assault?assaultRewards:rewards;
  const limit=assault?(early(reason)?levels[waveXpRules.throughLevel]:levels.at(-1)):cap;
  // A delivered kit can settle during a reserved disconnect. tickAid has
  // already verified that the sponsor still owns that seat.
  if (!matchXpEnabled(game) || game.phase !== 'live' || game.result ||
      !player || (!assault && player.bot) || (!player.connected && reason!=='heal') ||
      !Object.hasOwn(awards,reason)) return;
  const record = progress(player);
  if(assault)earnedMoment(game,player,reason,place,detail);
  if (record.xp >= limit || (place && record.places.has(place))) return;
  if (place) record.places.add(place);
  const amount = Math.min(limit-record.xp, awards[reason]);
  record.xp += amount;
  if(assault){
    const before=rank(record.xp-amount)+1,level=rank(record.xp)+1;
    if(level>before){
      let payout=0;
      for(let n=before+1;n<=level;n++)payout+=levelCredits[n]??0;
      // Show what actually fit in the wallet. Preserve the receipt across
      // further XP gains, even if several settle on this simulation tick.
      record.levelCredits=payout?changeCredits(game,player,payout,'Level bonus').delta:0;
      levelMoment(game,player,level);
    }
  }
  // Sum every Assault gain on this tick, including ordinary gains that
  // settled before a clash. Give the new early routes naming priority.
  const last=record.last;
  const together=assault&&last?.at===game.time;
  const mixed=together&&(last.mixed||reason!==last.reason);
  const source=together&&early(last.reason)&&reason!=='wave'?last.reason:reason;
  record.last = {reason:source,
    amount:amount+(together?last.amount:0), at:game.time,...(mixed?{mixed:true}:{})};
}

export function matchXpView(player,game) {
  const record = player._matchXp ?? {xp:0,spent:0,last:null,claim:null};
  if(game && assaultLevels(game)){
    const {xp,last}=record,index=rank(xp);
    const talent=unlocked(player)&&chosenTalent(game,player);
    const call=player._waveCall;
    const reinforcement=call&&{armed:!!call.armed,joined:call.joined,status:call.status,at:call.at,
      lane:call.lane,until:call.until};
    const promotion=player._assaultMoments?.level;
    return {xp,level:index+1,base:levels[index],target:levels[index+1]??null,bonus:levelDiscount(index+1),last,
      ...(index<waveXpRules.throughLevel&&record.places?.has('rally')?{rallyEarned:true}:{}),
      ...(promotion?.level===index+1?{promotedAt:promotion.at,...(record.levelCredits?{levelCredits:record.levelCredits}:{})}:{}),
      ...(reinforcement?{reinforcement}:{}),
      ...(talent?{talent}:{}),...(game.phase==='ended'?{moments:finalMoments(player)}:{})};
  }
  const earned = Math.floor(record.xp / threshold);
  return {xp:record.xp, cap, level:1+earned, target:record.xp<cap?(1+earned)*threshold:null,
    available:earned-record.spent, nextGrant:record.spent+1, last:record.last, claim:record.claim};
}

export const validMatchXpChoice = input => ['primary','sidearm'].includes(input.xpChoice) &&
  Number.isInteger(input.xpGrant) && input.xpGrant>=1 && input.xpGrant<=cap/threshold;

export function claimMatchXp(game, player, input, weapons) {
  if (!loadoutEnabled(game) || game.phase!=='live' || game.result || player.bot ||
      !player.connected || !validMatchXpChoice(input)) return;
  const record = progress(player);
  // An old selection arriving after another successful selection is harmless,
  // even if a second unspent entitlement was already earned.
  if (input.xpGrant <= record.spent) return;
  const choice = input.xpChoice;
  const gun = player[choice], weapon = gun && weapons[gun.id];
  let result = 'filled', amount = 0;
  if (input.xpGrant !== record.spent+1 || input.xpGrant>Math.floor(record.xp/threshold)) result='unearned';
  else if (player.hp<=0) result='dead';
  else if (!weapon) result='missing';
  else if (gun.reserve>=weapon.reserve) result='full';
  else {
    amount = Math.min(weapon.mag,weapon.reserve-gun.reserve);
    gun.reserve += amount;
    record.spent++;
  }
  record.claim = {result, choice, amount, seq:input.seq};
}
