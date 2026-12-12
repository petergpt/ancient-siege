import { WEAPONS } from '../game/firearms.js'

export function equippedReadout(operator, time) {
  const weapon = WEAPONS[operator?.weapon]
  const gun = weapon && operator[weapon.slot]
  const unavailable = { state: 'unavailable', mag: '—', reserve: '', reload: null }
  if (!weapon || operator.hp <= 0 || !gun || (gun.id && gun.id !== weapon.id) ||
      !Number.isFinite(gun.mag) || !Number.isFinite(gun.reserve)) return unavailable
  const until = operator.reloadUntil
  const reload = Number.isFinite(until) && until !== 0 && until > time
    ? { start: until - weapon.reload, end: until, progress: Math.max(0, Math.min(1, 1 - (until - time) / weapon.reload)) }
    : null
  return { state: reload ? 'reload' : gun.mag > 0 ? 'loaded' : gun.reserve > 0 ? 'reserve' : 'empty',
    low: !reload && gun.mag > 0 && gun.mag * 5 <= weapon.mag,
    mag: gun.mag, reserve: '/ ' + gun.reserve, reload }
}

export function sightMode(player, time) {
  if (!player || player.hp <= 0) return 'hip'
  if (player.weapon === 'knife') return 'knife'
  if (!WEAPONS[player.weapon] || !player.scoped || (player.reloadUntil && player.reloadUntil > time) ||
      player.drawUntil > time) return 'hip'
  return player.weapon === 'marksman' ? 'optic' : 'sights'
}

export function localKnifeResult(state, owner) {
  if (owner?.hp <= 0 || owner?.weapon !== 'knife' || state.observerId !== owner.id) return null
  const e = state.events?.findLast(e => e.type === 'knife_swing' && e.actor === owner.id && e.weapon === 'knife' &&
    typeof e.hit === 'boolean' && e.t <= state.time && state.time - e.t < .4)
  return e ? e.hit ? 'hit' : 'miss' : null
}
