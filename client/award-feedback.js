// A single accepted wallet credit identifies one owner's picture and sound.
// The feed's elimination actor can be an earlier attacker, and a hit need
// not finish its target. Neither supplies a personal reward.
function acceptedAward(receipt, seat) {
  const {creditId:id, at, delta, kind} = receipt;
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(delta) || delta <= 0) return null;
  if (kind === 'operator' && ['kill', 'credit', 'assist'].includes(receipt.role) && typeof receipt.target === 'string') {
    return {id, at, kind, role:receipt.role, target:receipt.target, delta};
  }
  if (kind === 'lane') return {id, at, kind, role:'share', delta};
  if (kind === 'camp' && ['small','medium','hard','ancient'].includes(receipt.unit)) {
    return {id, at, kind, role:'clear', unit:receipt.unit, delta};
  }
  if (kind === 'creep' && ['melee', 'ranged', 'siege'].includes(receipt.unit) && typeof receipt.unitId === 'string') {
    return {id, at, kind, role:receipt.finisher === seat ? 'finish' : 'share', unit:receipt.unit,
      ...(receipt.vanguard&&receipt.unit==='melee'?{vanguard:true}:{}),unitId:receipt.unitId, delta};
  }
  return null;
}

export function createAwardFeedback() {
  let match, seat, life, latestTime = -Infinity, latestTick = -1, latestId = 0, primed = false;
  function reset() {
    // Reconnecting to the same match can replay an older full snapshot.
    primed = false;
  }
  function sample(state, seatId, eligible) {
    if (!state?.matchId || !seatId || !Number.isSafeInteger(state.tick) || !Number.isFinite(state.time)) {
      reset();
      return [];
    }
    if (state.matchId !== match || seatId !== seat) {
      match = state.matchId;
      seat = seatId;
      life = undefined;
      latestTime = -Infinity;
      latestTick = -1;
      latestId = 0;
      reset();
    }
    if (state.tick < latestTick || state.time < latestTime) return [];
    const owner = state.players?.find(p => p.id === seat);
    const playing = !!eligible && state.phase === 'live' && !state.paused && !state.result && !(state.waitingFor > 0) &&
      state.observerId === seat && owner?.hp > 0 && owner.connected !== false;
    const fresh = playing && primed && life === owner.deaths && state.tick > latestTick;
    const previousTime = latestTime;
    latestTick = state.tick;
    latestTime = state.time;
    life = owner?.deaths;
    primed = playing;
    const awards = [];
    if (fresh) {
      for (const receipt of owner.engagementReceipts ?? []) {
        if (!receipt || !Number.isFinite(receipt.at) || receipt.at <= previousTime ||
            receipt.at > state.time || state.time - receipt.at > 4 || receipt.creditId <= latestId) continue;
        const award = acceptedAward(receipt, seat);
        if (award) awards.push(award);
      }
    }
    const unique = [];
    for (const award of awards.sort((a,b) => a.id - b.id)) {
      if (award.id > latestId) {
        unique.push(award);
        latestId = award.id;
      }
    }
    return unique;
  }
  return {sample, reset};
}
