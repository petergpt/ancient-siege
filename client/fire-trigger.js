import {semiAutomatic} from '../game/firearms.js'

// Only a physical press started by this living owner can drive a gun or its local feedback.
export function createFireTrigger() {
  const sources = new Set()
  let seat = null
  let deaths = null
  let alive = false
  let presented = false

  return {
    observe(owner) {
      if (owner.id !== seat || owner.deaths !== deaths || owner.hp <= 0) {
        sources.clear()
        presented = false
      }
      seat = owner.id
      deaths = owner.deaths
      alive = owner.hp > 0
    },
    present(owner) {
      if (!alive || owner.hp <= 0 || owner.id !== seat || owner.deaths !== deaths || presented) return false
      presented = true
      return true
    },
    press(code) {
      if (presented) sources.add(code)
    },
    release(code) { sources.delete(code) },
    clear() { sources.clear() },
    get held() { return sources.size > 0 },
  }
}

// The wire samples the physical controls independently. This latch exists
// only for a tap that starts and ends between two equipment submissions.
export function createPresentedFireEdge() {
  let frame, pending, equipmentSeq = -1
  function ready(state, owner) {
    return owner && owner.hp > 0 && owner.connected !== false && state.phase === 'live' &&
      !state.paused && (owner.slot === 'primary' || owner.slot === 'sidearm') &&
      owner[owner.slot]?.id === owner.weapon && owner[owner.slot].mag > 0 &&
      !(owner.drawUntil > state.time || owner.reloadUntil > Math.max(0, state.time) ||
        owner.rearmUntil > state.time || owner.fieldChannel || owner.siegeChannel || owner.toolChannel) &&
      (state.ack ?? owner.ack ?? -1) >= equipmentSeq
  }
  function sameSeat(edge, state, owner) {
    return edge && edge.match === state.matchId && edge.owner === owner?.id &&
      edge.life === owner.deaths && edge.slot === owner.slot && edge.weapon === owner.weapon
  }
  return {
    submitted(state, owner, firearm, readyAt = 0) {
      if (!ready(state, owner) || firearm !== owner.weapon) { frame = pending = null; return }
      if (!sameSeat(frame, state, owner)) {
        pending = null
        frame = { match: state.matchId, owner: owner.id, life: owner.deaths, slot: owner.slot, weapon: firearm }
      }
      frame.readyAt = readyAt
    },
    press(state, owner, seq, now) {
      if (ready(state, owner) && sameSeat(frame, state, owner) && now >= frame.readyAt && !pending)
        pending = { ...frame, tick: state.tick, seq, at: now }
    },
    forFrame(state, owner, now) {
      if (!ready(state, owner) || !sameSeat(pending, state, owner) ||
          now - pending.at > 250 || (state.ack ?? owner.ack ?? -1) >= pending.seq) pending = null
      return pending
    },
    drawn() { pending = null },
    equipment(seq) { equipmentSeq = seq; frame = pending = null },
    clear() { frame = pending = null },
    welcome() { equipmentSeq = -1; frame = pending = null },
  }
}

// Losing access to the owner's live state suppresses feedback, but does not
// release the physical button. Only a new press can predict a semi-auto shot.
export function wantsFireFeedback(weapon, held, freshPress) {
  return Boolean(freshPress || (held && !semiAutomatic(weapon)))
}
