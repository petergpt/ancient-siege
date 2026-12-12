// A spectator can draw between two received poses of the same authorized ally.
// Never predict past the newest sample or bridge a change of viewpoint.
import { viewedOperator } from './perspective.js'

const maximumGapMs = 150
// Nominal interval of the 20 Hz participant stream.
const playbackDelayMs = 50
const transfers = new Set(['travel_arrived', 'respawn', 'aegis_revived'])

export function createAllyFollow() {
  let from, to, lastDraw, playbackOrigin

  function clear() {
    from = to = lastDraw = playbackOrigin = undefined
  }

  function receive(state, owner, at) {
    const ally = viewedOperator(state, owner)
    if (ally === owner || state.phase !== 'live' || state.result || state.paused ||
        !Number.isFinite(ally.yaw) || !Number.isFinite(ally.pitch)) {
      clear()
      return
    }
    const next = { ally, at, tick: state.tick, time: state.time, matchId: state.matchId,
      ownerId: owner.id, ownerLife: owner.deaths, team: owner.team }
    const adjacent = to && to.matchId === next.matchId && to.ownerId === owner.id &&
      to.ownerLife === owner.deaths && to.team === owner.team && to.ally.id === ally.id &&
      to.ally.deaths === ally.deaths && state.tick > to.tick && state.time > to.time &&
      (state.time - to.time) * 1000 <= maximumGapMs && at > to.at && at - to.at <= maximumGapMs &&
      Math.hypot(ally.x - to.ally.x, ally.y - to.ally.y, ally.z - to.ally.z) <= 2.5 &&
      !state.events?.some(e => e.actor === ally.id && e.tick > to.tick && transfers.has(e.type))
    from = adjacent ? to : undefined
    to = next
    if (!adjacent) {
      lastDraw = playbackOrigin = undefined
    } else if (playbackOrigin === undefined) {
      playbackOrigin = at - from.time * 1000
    } else {
      // At 20 Hz, snapshots alternate between three and four 64 Hz simulation
      // ticks. Keep one playback clock across them. Ease receipt jitter into
      // its offset instead of restarting a whole interval at each packet.
      const target = at - next.time * 1000 + playbackDelayMs
      const elapsed = at - from.at
      playbackOrigin += (target - playbackOrigin) * (1 - Math.exp(-elapsed / 500))
    }
  }

  function sample(ally, at) {
    if (!to || ally !== to.ally) return
    // The first drawn ally frame, or a frame after a long stall, snaps to the
    // actual pose. Do not walk back toward an earlier packet on the next draw.
    if (lastDraw === undefined || at < lastDraw || at - lastDraw > maximumGapMs ||
        at - to.at >= maximumGapMs) {
      from = playbackOrigin = undefined
    }
    lastDraw = at
    if (!from) return
    const span = (to.time - from.time) * 1000
    const t = Math.max(0, Math.min(1, (at - playbackOrigin - from.time * 1000) / span))
    // Keep turns and translation on one continuous playback clock. A late
    // packet must not restart the camera rotation independently of the body.
    if (t === 1) return
    const a = from.ally, b = to.ally
    const yawDelta = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw))
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      yaw: a.yaw + yawDelta * t,
      pitch: a.pitch + (b.pitch - a.pitch) * t
    }
  }

  return { clear, receive, sample }
}
