import {paidSupply} from '../game/loadout-rules.js'
import {UTILITIES, WEAPONS} from '../game/combat.js'
import {spanishWeapons} from './sparse-wallet.js'

// The legacy snapshot has no variant field. Its armory uses the regular catalog.
export function supplyCatalog(variant) {
  return variant === 'loadout' ? Object.keys(UTILITIES) : Object.keys(UTILITIES).filter(id => !paidSupply(id))
}

const spanishSupplies = {smoke:'Granada de humo', flare:'Bengala', orb:'Orbe de conmoción', medpack:'Botiquín', armor:'Blindaje corporal'}

export function supplyName(id, es) {
  if (es && Object.hasOwn(spanishSupplies, id)) return spanishSupplies[id]
  return UTILITIES[id]?.name
}

export function shopItemName(id, es) {
  return (es && spanishWeapons[id]) || WEAPONS[id]?.name || supplyName(id, es)
}

export function supplyDetail(id, es) {
  if (id === 'orb') return es ? 'Explosión de 3 m · Torre sin escudo, 42 PV al impactar' : '3 m blast · Direct hit on open tower, 42 HP'
  if (id === 'medpack') return es ? 'Recupera hasta 25 PV tras 2 s sin daño.' : 'Restores up to 25 HP after 2 s without damage.'
  if (id === 'armor') return es ? 'Absorbe la mitad del daño de balas al torso, tropas y animales, hasta 20 PV en total.' : 'Absorbs half of torso bullet, lane creep and camp damage, up to 20 HP total.'
  return ''
}

export function carriedSupply(id, index, owner, time, es, key) {
  if (id === 'armor') return supplyName(id, es) + ' · ' + (owner.armorRemaining ?? UTILITIES.armor.capacity) + '/20'
  if (id !== 'medpack') return supplyName(id, es) || id
  const name = supplyName(id, es)
  if (owner.hp >= owner.maxHp) return name + (es ? ' · Salud completa' : ' · Full health')
  const wait = UTILITIES.medpack.quiet - (time - owner.lastDamaged)
  if (wait > 0) return name + ' · ' + Math.ceil(wait) + ' s'
  return name + ' · ' + key('utility' + (index + 1)) + ' → ' + key('throw') + ' · +' +
    Math.min(owner.maxHp - owner.hp, UTILITIES.medpack.heal) + (es ? ' PV' : ' HP')
}
