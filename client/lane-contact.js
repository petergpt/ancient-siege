import { aimedHitSurfaceVisible, eyeHeight, sightClear, visibleCreep } from '../game/combat.js'
import { CAMP_REACH, CAMP_REWARDS, wardCaster } from '../game/encounters.js'
import { VANGUARD } from '../game/vanguard.js'
import { equippedReadout } from './combat-readout.js'

// Keep the cue on the body under the reticle. Allied poses may exist behind
// walls, and very close enemy creeps may still be replicated inside smoke.
function aimedBody(state, viewer) {
  const origin = { x: viewer.x, y: viewer.y + eyeHeight(viewer), z: viewer.z }
  let nearest = null
  let nearestRange = 30
  for (const group of [state.players, state.creeps, state.field]) {
    for (const body of group || []) {
      if (body.id === viewer.id || !(body.hp > 0) || body.active === false ||
          !Number.isFinite(body.x) || !Number.isFinite(body.y) || !Number.isFinite(body.z)) continue
      if (!['player', 'decoy', 'creep', 'neutral', 'boss'].includes(body.kind)) continue
      const range = Math.hypot(body.x - viewer.x, body.z - viewer.z)
      if (range > nearestRange || !aimedHitSurfaceVisible(state, viewer, body)) continue
      nearest = body
      nearestRange = range
    }
  }
  if (!nearest) return null
  const height = nearest.kind === 'creep' ? (nearest.type === 'siege' ? 1.55 : 1) : (nearest.crouched ? 1.05 : 1.35)
  const center = { x: nearest.x, y: nearest.y + height, z: nearest.z }
  return sightClear(state, origin, center) ? nearest : null
}

function canReturnFire(me, time) {
  return me.connected !== false && (me.slot === 'primary' || me.slot === 'sidearm') &&
    me[me.slot]?.id === me.weapon && equippedReadout(me, time).state === 'loaded' &&
    !(me.drawUntil > time || me.rearmUntil > time || me.toolChannel || me.fieldChannel || me.siegeChannel)
}

function rangedPhaseEnd(body, time) {
  if (body.windupEnd > time) return body.windupEnd
  if (body.lastFired <= time && time - body.lastFired < .8) return body.lastFired + .8
  return null
}

// Repeated packets announcing the same phase can shorten its displayed
// deadline. They cannot give an already elapsed windup a second lease.
export function createLanePhaseClock() {
  const samples = new Map()
  return {
    receive(state, receivedAt, continuous) {
      if (!continuous) samples.clear()
      // A body leaving the receiver's view hides its cue immediately. Keep the
      // original deadline in case this same cast reappears before sim expiry.
      for (const [id, sample] of samples) {
        if (sample.end <= state.time) samples.delete(id)
        else sample.present = false
      }
      for (const body of state.creeps ?? []) {
        if (body.type !== 'ranged' || !(body.hp > 0)) continue
        const end = rangedPhaseEnd(body, state.time)
        if (end === null) continue
        const previous = samples.get(body.id)
        const deadline = receivedAt + 1000 * (end - state.time)
        const until = previous?.end === end ? Math.min(previous.until, deadline) : deadline
        samples.set(body.id, { end, until, present: true })
      }
    },
    active(id, end, now) {
      const sample = samples.get(id)
      return sample?.present === true && sample.end === end && now < sample.until
    }
  }
}

export function laneContact(state, me, pose = me, { language = 'en', firearmReady = true, phaseClock, presentAt } = {}) {
  if (state?.phase !== 'live' || state.result || state.paused || state.lesson || !pose ||
      !(me?.hp > 0) || me.flashUntil > state.time ||
      (state.observerId && state.observerId !== me.id)) return null
  const viewer = { id: me.id, crouched: me.crouched, x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw, pitch: pose.pitch }
  const body = aimedBody(state, viewer)
  if (!body) return null
  const ally = body.team === me.team
  const side = ally ? 'ally' : 'enemy'
  const prefix = ally ? 'Allied ' : 'Enemy '
  const spanish = language === 'es'
  const team = ally ? 'aliado' : 'enemigo'
  // Treat an illusion as the operator it depicts.
  if (body.kind === 'player' || body.kind === 'decoy') {
    const text = spanish ? `Operador ${team}` : prefix + 'operator'
    return { kind: 'operator', side, state: 'operator', text }
  }
  if (body.kind === 'neutral' && !state.range && CAMP_REWARDS[body.type]) {
    const {credits,heal}=CAMP_REWARDS[body.type]
    const siteId=body.id?.replace(/-\d+$/,'')
    const home=state.field.find(f=>f.kind==='site' && f.id===siteId) ?? body
    const near=Math.hypot(home.x-me.x,home.z-me.z)<=CAMP_REACH
    const text=near
      ? (spanish?'Campamento':'Camp')+' · '+credits+' CR · '+heal+(spanish?' PS':' HP')
      : (spanish?'Acércate al campamento · 15 m':'Close to camp · 15 m')
    return {kind:'neutral',side:'neutral',state:near?'bounty':'distant',text}
  }
  if (body.kind !== 'creep') return null
  const kind = body.type
  if (kind === 'melee') {
    const caster=!ally && wardCaster(state.creeps,body,me)
    if(caster && visibleCreep(state,viewer,caster) &&
       sightClear(state,{...caster,y:caster.y+1},{...body,y:body.y+1})){
      if(body.vanguard)return {kind,side,state:'ward',text:spanish?'Vanguardia protegida · Elimina al mago':'Vanguard warded · Target the caster'}
      return {kind,side,state:'ward',text:spanish?'Escudo · Elimina al mago':'Warded · Target the caster'}
    }
    if(body.vanguard){
      const text=ally
        ? (spanish?'Vanguardia aliada · Escóltala a la torre':'Allied Vanguard · Escort to tower')
        : (spanish?'Vanguardia enemiga · '+VANGUARD.bounty+' CR a repartir':'Enemy Vanguard · '+VANGUARD.bounty+' CR shared')
      return {kind,side,state:ally?'escort':'intercept',text}
    }
    const text = spanish ? `Súbdito cuerpo a cuerpo ${team} · Primera línea` : prefix + 'melee creep · Front line'
    return { kind, side, state: 'frontline', text }
  }
  if (kind === 'siege') {
    const label = spanish ? `Súbdito de asedio ${team}` : prefix + 'siege creep'
    const action = spanish
      ? (ally ? 'Escóltalo hasta la torre' : 'Impide que dispare a la torre')
      : (ally ? 'Escort to the tower' : 'Stop its tower shots')
    return { kind, side, state: ally ? 'escort' : 'intercept', text: label + ' · ' + action }
  }
  if (kind !== 'ranged') return null
  const label = spanish ? `Súbdito a distancia ${team}` : prefix + 'ranged creep'
  const end = rangedPhaseEnd(body, state.time)
  if (end === null || (phaseClock && !phaseClock.active(body.id, end, presentAt)))
    return { kind, side, state: 'ranged', text: label }
  if (body.windupEnd > state.time)
    return { kind, side, state: 'aiming', text: label + (spanish ? ' · Prepara el disparo' : ' · Drawing a bolt') }
  // A short release cue fits inside the 1.1 s recovery. Never infer which
  // target the bolt was cast at, or show an enemy aim point from its yaw.
  const reply = !ally && firearmReady && canReturnFire(me, state.time)
  const release = spanish ? ' · Ya disparó' : ' · Bolt away'
  const action = spanish ? ' · Contraataca' : ' · Return fire'
  return { kind, side, state: 'recovering', text: label + release + (reply ? action : '') }
}

export function clearLaneContact(element) {
  if (!element || element.hidden) return
  element.hidden = true
  element.textContent = ''
  delete element.dataset.kind
  delete element.dataset.side
  delete element.dataset.state
}

export function renderLaneContact(element, state, me, pose, enabled = true, options) {
  if (!element) return
  const contact = enabled ? laneContact(state, me, pose, options) : null
  // When the nearby tower already has the two-line action card, team
  // badges distinguish heroes. Keep timed troop and camp cues available.
  if (!contact || (contact.kind === 'operator' && options?.towerFocus)) return clearLaneContact(element)
  if (element.textContent !== contact.text) {
    element.dataset.kind = contact.kind
    element.dataset.side = contact.side
    element.dataset.state = contact.state
    element.textContent = contact.text
  }
  if (element.hidden) element.hidden = false
}
