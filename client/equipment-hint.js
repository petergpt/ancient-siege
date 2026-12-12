import { WEAPONS } from '../game/combat.js'
import { spanishWeapons } from './sparse-wallet.js'
import { SATCHEL_HOLD_SECONDS } from '../game/equipment-interaction.js'

const satchelStatus = {
  used: 'Ammo satchel · Already used',
  full: 'Ammo satchel · Reserve full',
  'no-primary': 'Ammo satchel · Primary required',
  enemy: 'Enemy satchel · Shoot to destroy',
}
const satchelStatusEs = {
  used: 'Bolsa de munición · Ya utilizada',
  full: 'Bolsa de munición · Reserva llena',
  'no-primary': 'Bolsa de munición · Necesitas un arma principal',
  enemy: 'Bolsa enemiga · Dispara para destruirla',
}

export function interactHold(player, interactKey, heldKeys = [], language='en') {
  if(language==='es')return player.equipmentInteractHeld&&heldKeys.length
    ? 'Suelta '+heldKeys.join(' + ')+', luego mantén '+heldKeys[0] : 'Mantén '+interactKey
  return player.equipmentInteractHeld && heldKeys.length
    ? 'Release ' + heldKeys.join(' + ') + ', then hold ' + heldKeys[0]
    : 'Hold ' + interactKey
}

export function equipmentFeedback(state, player, interactKey, language='en', heldKeys=[]) {
  const target = player.equipmentInteraction
  if (!target || state.phase !== 'live' || state.paused || state.lesson ||
      player.hp <= 0 || player.connected === false) return null

  if (target.kind === 'drop' && target.status === 'ready') {
    const incoming = WEAPONS[target.weapon]?.name
    if (!incoming) return null
    const current = target.swap && WEAPONS[player.primary?.id]?.name
    const ammo = Number.isInteger(target.mag) && Number.isInteger(target.reserve)
      ? ' · ' + target.mag + '/' + target.reserve : ''
    const action = current
      ? (player.primary.loan ? 'Replace bound ' + current + ' with ' : 'Swap ' + current + ' for ') + incoming
      : 'Recover ' + incoming
    return { hint: interactKey + ' · ' + action + ammo }
  }

  if (target.kind !== 'satchel') return null
  const es = language === 'es'
  const status = (es ? satchelStatusEs : satchelStatus)[target.status]
  if (status) return { hint: status }
  if (!Number.isInteger(target.amount) || target.amount < 1) return null
  const weapon = WEAPONS[player.primary?.id]
  if (!weapon) return null
  const gunName = es ? spanishWeapons[weapon.id] : weapon.name
  const singular = target.amount === 1
  const rounds = es ? target.amount + (singular ? ' cartucho de reserva' : ' cartuchos de reserva')
    : target.amount + (singular ? ' reserve round' : ' reserve rounds')
  if (target.status === 'holding' && Number.isFinite(target.start) && target.end > target.start) {
    const label = es ? 'Mantén ' + interactKey + ' · Recogiendo ' + rounds : 'Hold ' + interactKey + ' · Refilling ' + rounds
    return { channel: { label: label + ' · ' + gunName, start: target.start, end: target.end } }
  }
  if (target.status === 'ready') {
    const hold = interactHold(player, interactKey, heldKeys, language)
    const seconds = target.hold ?? SATCHEL_HOLD_SECONDS
    const detail = es ? ' · Recoge ' + rounds + ' · ' + String(seconds).replace('.', ',') + ' s'
      : ' · Refill ' + rounds + ' from satchel · ' + seconds + 's'
    return { hint: hold + detail + ' · ' + gunName }
  }
  return null
}
