import { nextShotAccuracy, previewShotTime, recoilReset } from '../game/accuracy.js'
import { WEAPONS } from '../game/firearms.js'

// A busy lane can evict the earliest rounds from the event window. Current
// owner rows carry the exact match state, including partial recovery. Older
// recordings can fall back to an unbroken chain of visible shot events.
function confirmedBurst(state, owner, weapon, time) {
  if (time - owner.lastFired > recoilReset) return 0
  if (Number.isSafeInteger(owner.shotBurst) && owner.shotBurst >= 0) return owner.shotBurst
  let count = 0
  let latest = owner.lastFired
  let serial
  const events = state.events ?? []
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    if (!Number.isFinite(e.t) || e.t > state.time) continue
    if (latest - e.t > recoilReset) return count || null
    if (e.actor !== owner.id) continue
    if (e.type === 'equip' || e.type === 'respawn') return count
    if (e.type !== 'shot') continue
    if (e.weapon !== weapon || !Number.isSafeInteger(e.serial) ||
        (count ? e.serial !== serial - 1 : e.t !== owner.lastFired)) return null
    count++
    latest = e.t
    serial = e.serial
    if (serial === 1) return count
  }
  return null
}

// A prospective owner-only sample at the last accepted stance and speed.
// Supply the rendered world camera's vertical FOV and CSS viewport height.
// Positive X is right, positive Y down. Immutable HUD styling stays external.
export function ownerShotSpread(state, seatId, projection) {
  if (!state || state.phase !== 'live' || state.result || state.paused ||
      !seatId || state.observerId !== seatId || !Number.isFinite(state.time)) return null
  const owner = state.players.find(p => p.id === seatId)
  const weapon = WEAPONS[owner?.weapon]
  if (!weapon || weapon.id === 'scatter' || weapon.slot !== owner.slot ||
      owner.connected === false || !(owner.hp > 0) || owner.flashUntil > state.time ||
      owner[owner.slot]?.id !== weapon.id || !(owner[owner.slot].mag > 0) ||
      owner.drawUntil > state.time || owner.reloadUntil > state.time || owner.rearmUntil > state.time ||
      owner.toolChannel || owner.siegeChannel || owner.fieldChannel ||
      typeof owner.grounded !== 'boolean' || !Number.isFinite(owner.speed) || owner.speed < 0 ||
      !Number.isFinite(owner.pitch) || !Number.isFinite(owner.lastFired)) return null
  if (projection?.drawnWeapon !== weapon.id) return null
  const { verticalFovDeg, heightCssPx, aimPitchRad = owner.pitch, cameraPitchRad = aimPitchRad } = projection
  if (!(verticalFovDeg > 0 && verticalFovDeg < 180 && heightCssPx > 0) ||
      ![verticalFovDeg, heightCssPx, aimPitchRad, cameraPitchRad].every(Number.isFinite)) return null

  // The slow marksman cannot legally continue the recoil sequence even if
  // the snapshot arrived immediately after its last round.
  const at = previewShotTime(owner, weapon, state.time)
  const burst = confirmedBurst(state, owner, weapon.id, at)
  const next = nextShotAccuracy(owner, weapon.id, burst ?? 0, at)
  const focal = heightCssPx / (2 * Math.tan(verticalFovDeg * Math.PI / 360))
  const spread = next.spread
  const result = { weapon: weapon.id, halfAngleRad: spread,
    dispersionPx: focal * Math.tan(spread), recoil: null, outerRadiusPx: null }
  if (burst === null) return result

  // Authority samples a disk in yaw/pitch. Spherical distance is bounded
  // by that disk's radius. Use the submitted camera pitch, including kick.
  const pitch = aimPitchRad + next.pitch
  const side = Math.sin(next.yaw) * Math.cos(pitch)
  const ahead = Math.cos(next.yaw) * Math.cos(pitch)
  const up = Math.sin(pitch) * Math.cos(cameraPitchRad) - ahead * Math.sin(cameraPitchRad)
  const depth = Math.sin(pitch) * Math.sin(cameraPitchRad) + ahead * Math.cos(cameraPitchRad)
  const angle = Math.atan2(Math.hypot(side, up), depth)
  if (angle + spread >= Math.PI / 2) return result
  result.recoil = { yawRad: next.yaw, pitchRad: next.pitch, xPx: focal * side / depth, yPx: -focal * up / depth }
  result.outerRadiusPx = focal * Math.tan(angle + spread)
  return result
}
