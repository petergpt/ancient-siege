// Only the authenticated personal row is passed here. The viewed ally can
// change in the same packet that confirms the owner's death.
export function createOwnerCombatFeedback() {
  let previous = null;
  let pending = null;
  let recentLoss = null;
  let highTick = -1;
  let expiresAt = Infinity;
  let match, owner, deliveryGap;
  let timely = false;

  function discardLoss() {
    pending = null;
    recentLoss = null;
  }

  function reset() {
    previous = null;
    discardLoss();
    deliveryGap = null;
    timely = false;
  }

  function receive(state, personal, epoch, receivedAt) {
    if (!state || !personal || state.phase !== 'live' || state.paused || state.result || personal.connected === false ||
        !Number.isSafeInteger(state.tick) || !Number.isFinite(state.time) ||
        !Number.isFinite(personal.hp) || !Number.isSafeInteger(personal.deaths)) {
      reset();
      return;
    }
    const current = {
      match: state.matchId, id: personal.id, epoch, tick: state.tick, time: state.time, receivedAt,
      hp: personal.hp, deaths: personal.deaths, at: personal.lastDamaged,
      self: state.observerId === personal.id
    };
    if (current.match !== match || current.id !== owner) {
      reset();
      match = current.match;
      owner = current.id;
      highTick = -1;
    }
    const prior = previous;
    if (!prior || prior.epoch !== epoch) {
      // A reconnect can replay a retained prefix. Keep its highest observed tick
      // until this same seat has actually caught up, then establish a fresh baseline.
      reset();
      if (current.tick < highTick) return;
      previous = current;
      highTick = current.tick;
      return;
    }
    if (current.tick < highTick || current.time < prior.time) {
      // Don't replay a pre-correction sequence when the clock catches back up.
      discardLoss();
      return;
    }
    previous = current;
    if (current.tick === highTick) {
      if (prior.hp !== current.hp || prior.deaths !== current.deaths || prior.self !== current.self ||
          prior.at !== current.at) discardLoss();
      return;
    }
    highTick = current.tick;
    // After a transport gap, a packet received now can describe an old injury.
    // Keep the last continuous clock for the queued prefix. A genuinely stalled
    // host gets its new clock back after half a second of subsequent live play.
    if (Number.isFinite(receivedAt) && Number.isFinite(prior.receivedAt) &&
        receivedAt - prior.receivedAt >= 500) {
      const offset = prior.receivedAt - prior.time * 1000;
      deliveryGap = {offset:Math.min(offset, deliveryGap?.offset ?? offset), wall:receivedAt, time:current.time};
    }
    const timelyArrival = !deliveryGap || receivedAt - deliveryGap.offset - current.at * 1000 < 500;
    if (deliveryGap && (receivedAt - current.time * 1000 <= deliveryGap.offset ||
        receivedAt - deliveryGap.wall >= 500 && current.time - deliveryGap.time >= .5)) deliveryGap = null;
    const died = prior.self && prior.hp > 0 && current.hp === 0 && current.deaths === prior.deaths + 1;
    const sameLivingView = prior.self && current.self && prior.hp > 0 && current.hp > 0 &&
      prior.deaths === current.deaths;
    const at = current.at;
    const freshDamage = Number.isFinite(at) && at >= prior.time && at > prior.at &&
      at <= current.time && current.time - at < .5;
    const lostHealth = sameLivingView && current.hp < prior.hp;
    if (freshDamage && (died || lostHealth)) {
      // Later unchanged snapshots cannot renew an unpainted hit.
      expiresAt = Number.isFinite(receivedAt) ? receivedAt + 500 - (current.time - at) * 1000 : Infinity;
    }
    if (died && freshDamage) {
      recentLoss = null;
      timely = timelyArrival;
      pending = {kind:'death', id:cueId(current), at};
    } else if (lostHealth && freshDamage) {
      const earlierLoss = pending?.kind === 'hurt' ? pending.lostHp : 0;
      const loss = prior.hp - current.hp;
      // Equal consecutive hits otherwise paint identical numerals. Accumulate
      // only along a continuous, timely series of observed HP decreases.
      const continues = recentLoss && recentLoss.hp === prior.hp && at - recentLoss.at < .5 &&
        (!Number.isFinite(receivedAt) || !Number.isFinite(recentLoss.receivedAt) ||
          receivedAt - recentLoss.receivedAt < 500);
      // Several short transport delays can add up to an obsolete series, too.
      const clockOffset = Number.isFinite(receivedAt) && Number.isFinite(prior.receivedAt)
        ? Math.min(prior.receivedAt - prior.time * 1000, receivedAt - current.time * 1000,
            continues ? recentLoss.clockOffset ?? Infinity : Infinity)
        : null;
      const currentSeries = clockOffset === null || receivedAt - (clockOffset + at * 1000) < 500;
      recentLoss = timelyArrival && currentSeries
        ? {at, hp:current.hp, receivedAt, clockOffset, amount:loss + (continues ? recentLoss.amount : 0)}
        : null;
      timely = timelyArrival;
      const lostHp = earlierLoss + loss;
      pending = {kind:'hurt', id:cueId(current), at, lostHp, hp:current.hp,
        recentLostHp:recentLoss?.amount ?? loss};
    } else if (current.hp !== prior.hp || current.deaths !== prior.deaths ||
               current.hp > 0 && !sameLivingView) {
      discardLoss();
    } else if (current.at !== prior.at) {
      // A changed damage clock with no net loss cannot extend the HP series.
      recentLoss = null;
    }
  }

  function present(paintedAt = previous?.receivedAt) {
    const cue = pending;
    pending = null;
    // Test freshness at the actual paint. A burst of queued snapshots can cover
    // multiple seconds of simulation before the player sees a single frame.
    return cue && timely && !(paintedAt >= expiresAt) && previous.time - cue.at < .5 ? cue : null;
  }
  function baselineLivingFrame(state, personal, epoch, receivedAt) {
    // Entry and closing a menu can expose the current owner before another
    // packet arrives. The displayed HP is a baseline; it never emits a cue.
    if (!previous && personal.hp > 0 && state.observerId === personal.id)
      receive(state, personal, epoch, receivedAt);
  }
  return {receive, present, reset, baselineLivingFrame};
}

function cueId(row) {
  return [row.match, row.id, row.deaths, row.at].join('/');
}
