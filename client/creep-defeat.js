// Participant-only presentation. A typed bounty identifies the defeated unit.
// Only the preceding, successfully drawn world frame supplies its visible pose.
const MAX_TICKS = 4;
const MAX_MS = 100;
const TICK_SECONDS = 1 / 64;
export const canShowCreepDefeat = type => type === 'melee' || type === 'ranged' || type === 'siege';

export function liveOwner(state, scope) {
  const epoch = scope?.epoch;
  if (!(typeof epoch === 'string' && epoch.length || Number.isSafeInteger(epoch) && epoch >= 0) ||
      !Number.isFinite(scope.receivedAt) || !scope.ownerId || scope.ownerId !== scope.povId ||
      !state?.matchId || state.observerId !== scope.ownerId || state.phase !== 'live' || state.result ||
      state.paused || state.waitingFor > 0 || !Number.isSafeInteger(state.tick) || !Number.isFinite(state.time) ||
      !Array.isArray(state.players) || !Array.isArray(state.creeps)) return null;
  const owner = state.players.find(row => row.id === scope.ownerId);
  return owner?.hp > 0 && owner.connected !== false && Number.isSafeInteger(owner.deaths) &&
    (owner.team === 0 || owner.team === 1) && !(owner.flashUntil > state.time) ? owner : null;
}

function freshWall(then, now) {
  return Number.isFinite(now) && now >= then && now - then <= MAX_MS;
}

export function createCreepDefeatTracker() {
  let session = null;
  let frame = null;
  const seen = new Set();

  function reset() {
    session = null;
    frame = null;
    seen.clear();
  }

  function sameSession(state, scope, owner) {
    return session && session.match === state.matchId && session.epoch === scope.epoch &&
      session.owner === owner.id && session.team === owner.team && session.deaths === owner.deaths;
  }

  function recordReceipts(owner, visit) {
    if (!Array.isArray(owner.engagementReceipts)) return;
    for (const receipt of owner.engagementReceipts) {
      if (receipt?.kind !== 'creep' || typeof receipt.unitId !== 'string' || !receipt.unitId ||
          seen.has(receipt.unitId)) continue;
      // A lane unit's id is unique within its match. A rejected first delivery
      // is also spent, so a later draw cannot give a retained receipt a pose.
      seen.add(receipt.unitId);
      visit?.(receipt);
    }
  }

  function begin(state, scope, owner) {
    reset();
    session = {match:state.matchId, epoch:scope.epoch, owner:owner.id, team:owner.team, deaths:owner.deaths,
      tick:state.tick, time:state.time, receivedAt:scope.receivedAt};
    recordReceipts(owner);
  }

  function ordered(state, scope) {
    return state.tick >= session.tick && state.time >= session.time && scope.receivedAt >= session.receivedAt;
  }

  function advance(state, scope) {
    session.tick = state.tick;
    session.time = state.time;
    session.receivedAt = scope.receivedAt;
  }

  // Supply proof from exactly the preceding submitted frame. An unresolved
  // visibility check, intervening cover, or an empty submission clears it.
  function presented(state, scope, drawn, submittedAt) {
    frame = null;
    const owner = liveOwner(state, scope);
    if (!owner) return;
    if (!session) begin(state, scope, owner);
    if (!sameSession(state, scope, owner) || !ordered(state, scope)) return;
    advance(state, scope);
    recordReceipts(owner);
    if (!freshWall(scope.receivedAt, submittedAt) || !drawn) return;
    const eligible = new Map();
    for (const pose of drawn) {
      const unit = state.creeps.find(row => row.id === pose?.id);
      if (unit?.kind === 'creep' && unit.hp > 0 && unit.team === 1 - owner.team && canShowCreepDefeat(unit.type)) {
        eligible.set(unit.id, {type:unit.type, pose});
      }
    }
    if (eligible.size) frame = {tick:state.tick, time:state.time, receivedAt:scope.receivedAt, submittedAt, eligible};
  }

  function take(state, scope, now) {
    const owner = liveOwner(state, scope);
    if (!owner) {
      reset();
      return [];
    }
    if (!sameSession(state, scope, owner)) {
      begin(state, scope, owner);
      return [];
    }
    if (!ordered(state, scope)) {
      frame = null;
      recordReceipts(owner);
      return [];
    }
    advance(state, scope);
    const recent = frame && state.tick > frame.tick && state.tick - frame.tick <= MAX_TICKS &&
      state.time > frame.time && state.time - frame.time <= MAX_TICKS * TICK_SECONDS &&
      frame.submittedAt <= scope.receivedAt && freshWall(frame.receivedAt, now) && freshWall(scope.receivedAt, now);
    const poses = [];
    recordReceipts(owner, receipt => {
      if (!recent || !Number.isFinite(receipt.at) || receipt.at <= frame.time || receipt.at > state.time ||
          state.time - receipt.at > MAX_TICKS * TICK_SECONDS) return;
      const witness = frame.eligible.get(receipt.unitId);
      if (witness && witness.type === receipt.unit && !state.creeps.some(unit => unit.id === receipt.unitId && unit.hp > 0)) {
        const ownerAward=scope.creepFinishFor?.(receipt,owner.id);
        poses.push(ownerAward?{...witness.pose,ownerAward}:witness.pose);
      }
    });
    return poses;
  }
  return {presented, take, reset};
}
