import {orderLanes} from './lane-map.js'
const pending = new Set(['selected', 'warned', 'late', 'unavailable'])
const maxReceiptAge = 500
const warningLead = 1.5

function pendingReturn(state, player) {
  if (!state?.matchId || state.delayed || state.phase !== 'live' || state.paused || state.result ||
      !Number.isSafeInteger(state.tick) || !Number.isFinite(state.time) ||
      !player?.id || ![0, 1].includes(player.team) || player.bot || player.connected === false ||
      !Number.isFinite(player.hp) || player.hp > 0 || player.reforming || player.reviveAt > state.time ||
      !Number.isFinite(player.respawnAt) || player.respawnAt <= state.time ||
      !pending.has(player.reinforcement?.status) || player.reinforcement.respawnAt !== player.respawnAt ||
      !state.players?.includes(player)) return false
  return state.observerId === player.id || state.players.some(p =>
    p.id === state.observerId && p.team === player.team && p.hp > 0)
}

// Observe authenticated owner packets. The session resets this clock on WELCOME,
// loss of transport or resync. Rendering and repeated packets cannot extend freshness.
export function createReturnPadClock() {
  let last = null
  function reset() {
    last = null
  }
  function observe(state, player, nowMs) {
    if (!Number.isFinite(nowMs) || !pendingReturn(state, player)) {
      reset()
      return
    }
    const sameLife = last && last.match === state.matchId && last.room === state.room &&
      last.player.id === player.id && last.player.team === player.team && last.player.deaths === player.deaths
    if (sameLife && (state.tick < last.tick || state.time < last.time || nowMs < last.received)) return

    // Network delivery may lag behind an already-received simulation tick.
    // Keep the earliest warning estimate until the life/clock really changes.
    const untilWarning = (player.respawnAt - warningLead - state.time) * 1000
    const measuredCutoff = player.reinforcement.status === 'selected' ? nowMs + untilWarning : nowMs
    const progressed = !sameLife || (state.tick > last.tick && state.time > last.time)
    last = {
      match: state.matchId, room: state.room, player, eye: state.observerId,
      tick: state.tick, time: state.time,
      received: progressed ? nowMs : last.received,
      cutoff: sameLife ? Math.min(last.cutoff, measuredCutoff) : measuredCutoff,
    }
  }
  function read(state, player, nowMs) {
    if (!last || player !== last.player || !pendingReturn(state, player) ||
        state.matchId !== last.match || state.room !== last.room || state.observerId !== last.eye ||
        state.tick !== last.tick || state.time !== last.time || !Number.isFinite(nowMs) ||
        nowMs < last.received || nowMs >= last.received + maxReceiptAge) return null

    const forwardOpen = nowMs < last.cutoff
    // Only a *received* post-refresh simulation sample may authorize a lane.
    // Walking the local clock past half a second cannot refresh a retained pad row.
    const deathAt = player.deathRecap?.at
    const currentPads = Number.isFinite(deathAt) && state.time - deathAt >= .5
    return {
      forwardOpen,
      lanes: forwardOpen && currentPads ? orderLanes(state).filter(lane => player.padStatus?.[lane] === true) : [],
      fountain: true,
      nextChangeAt: Math.min(last.received + maxReceiptAge, forwardOpen ? last.cutoff : Infinity),
    }
  }
  return {observe, read, reset}
}
