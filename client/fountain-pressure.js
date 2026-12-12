import { FOUNTAINS } from '../game/map.js'
import { FOUNTAIN_BUY_RADIUS } from './armory-savings.js'

const lanes = {top: ['Top','superior'], mid: ['Mid','central'], bottom: ['Bottom','inferior']}
const recentSeconds = 2.5
const receiptGapMs = 500

function regularSeat(state, me) {
  return !!state?.matchId && ['regular','ancient-assault'].includes(state.variant) &&
    ['practice','private','unranked'].includes(state.mode) && state.phase === 'live' &&
    !state.paused && !state.result && !state.lesson && !state.range &&
    !!me?.id && (me.team === 0 || me.team === 1) && !me.bot && me.connected !== false &&
    Number.isFinite(me.hp) && Number.isSafeInteger(state.tick) && Number.isFinite(state.time)
}

function permittedEye(state, me) {
  return state.observerId === me.id || (me.hp <= 0 &&
    state.players?.some(p => p.id === state.observerId && p.team === me.team))
}

// Follow only public allied tower HP while the participant waits for reinforcement.
// The first living owner picture can then describe a hit already received at the fountain.
export function createFountainPressure() {
  let match, room, owner, team, tick, time, received, observedState
  let towers = new Map()

  function reset() {
    match = room = owner = team = tick = time = received = observedState = undefined
    towers.clear()
  }
  function sameSeat(state, me) {
    return match === state.matchId && room === state.room && owner === me.id && team === me.team
  }
  function observe(state, me, now) {
    if (!regularSeat(state, me) || !Number.isFinite(now) || me.flashUntil > state.time || !permittedEye(state, me)) {
      reset()
      return
    }
    if (!sameSeat(state, me) || now < received || now - received >= receiptGapMs ||
        state.tick < tick || state.time < time || state.time - time >= receiptGapMs / 1000) reset()

    const next = new Map()
    for (const row of state.structures ?? []) {
      if (row.type !== 'tower' || row.tier !== 1 || row.team !== me.team || !Object.hasOwn(lanes,row.lane) ||
          row.id !== 'tower-' + me.team + '-' + row.lane + '-1' || !Number.isFinite(row.hp) || row.hp <= 0) continue
      const prior = towers.get(row.id)
      let hit = null
      if (row.shieldOpen === true && prior) {
        if (state.tick > tick && state.time > time && row.hp < prior.hp) {
          hit = {time: state.time, received: now}
        } else if (row.hp === prior.hp) {
          hit = prior.hit
        }
      }
      next.set(row.id, {hp: row.hp, lane: row.lane, hit})
    }
    towers = next
    match = state.matchId
    room = state.room
    owner = me.id
    team = me.team
    tick = state.tick
    time = state.time
    received = now
    observedState = state
  }

  function current(state, me, now) {
    return regularSeat(state, me) && sameSeat(state, me) && !(me.flashUntil > state.time) &&
      state.tick === tick && state.time === time && Number.isFinite(now) &&
      now >= received && now - received < receiptGapMs
  }

  function newestHit(language, now, eligibleLanes = null) {
    let newest = null
    for (const [id, row] of towers) {
      if (eligibleLanes && !eligibleLanes.includes(row.lane)) continue
      const hit = row.hit
      if (!hit || time - hit.time >= recentSeconds || now - hit.received >= recentSeconds * 1000) continue
      if (!newest || hit.time > newest.hit.time || (hit.time === newest.hit.time && id < newest.id)) {
        newest = {id, lane: row.lane, hit}
      }
    }
    if (!newest) return null
    const [en, es] = lanes[newest.lane]
    return {tower: newest.id, lane: newest.lane, text: language === 'es' ? 'Impacto en tu T1 ' + es : 'Your ' + en + ' T1 was hit'}
  }

  function read(state, me, language, now) {
    if (!current(state, me, now) || state.observerId !== owner || me.hp <= 0) return null
    const home = FOUNTAINS[team]
    if (!(Math.hypot(home.x - me.x, home.z - me.z) <= FOUNTAIN_BUY_RADIUS)) return null
    return newestHit(language, now)
  }

  function readForPads(state, me, eligibleLanes, language, now) {
    if (state !== observedState || !current(state, me, now) || me.hp > 0 || !permittedEye(state, me) ||
        !state.players?.some(p => p.id === owner && p.team === team && p.hp <= 0 && !p.bot && p.connected !== false) ||
        !Array.isArray(eligibleLanes) || !eligibleLanes.length) return null
    return newestHit(language, now, eligibleLanes)
  }
  return {observe, read, readForPads, reset}
}
