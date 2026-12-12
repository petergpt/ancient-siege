import {endingSpanish} from './result-beat.js'
import {spanishWeapons} from './sparse-wallet.js'

const teams = ['Radiant', 'Dire']
const lanes = {top:'carril superior', mid:'carril central', bottom:'carril inferior'}
const items = {...spanishWeapons, smoke:'Granada de humo', flare:'Bengala', orb:'Orbe de conmoción'}
const bosses = {roshan:'Roshan', tormentor:'Tormentor'}

const join = (...parts) => parts.filter(value => value != null && value !== '').join(' · ')
function structureSpanish(e, target) {
  const side = teams[target?.team ?? e.defender]
  const lane = lanes[target?.lane || e.lane]
  const tier = target?.tier ?? e.tier
  if ((target?.type || e.building) === 'barracks') {
    const type = {ranged:'a distancia', melee:'cuerpo a cuerpo'}[target?.barracks || e.barracks]
    return join(type ? 'Cuartel ' + type : 'Cuartel', side, lane)
  }
  const tower = tier === 4 ? 'Torre interior' : tier ? 'Torre de nivel ' + tier : 'Estructura'
  const index = /-inner-(\d+)$/.exec(e.entity || '')
  return join(index ? tower + ' ' + (Number(index[1]) + 1) : tower, side, lane)
}

// Receive names from the caller's own historical roster lookup. Missing actors
// in a public snapshot stay anonymous, including on a terminal-only reconnect.
export function eventSpanish(e, names = {}, target) {
  const actor = names[e.player ?? e.actor]
  const team = teams[e.team]
  const siteSide = /^socket([01])$/.exec(e.socket || e.entity || '')?.[1]
  const site = siteSide == null ? null : 'Ancestro de ' + teams[siteSide]
  const boss = bosses[e.boss || e.entity]
  switch (e.type) {
    case 'plant_start': return join('Colocación iniciada', actor || team, site)
    case 'planted': return join('Carga colocada', actor || team, site)
    case 'defuse_start': return join('Desactivación iniciada', actor || team, site)
    case 'defused': return join('Carga desactivada', actor || team, site)
    case 'detonation': return join('Carga detonada', site)
    case 'channel_cancel':
      return join(({plant:'Colocación interrumpida',defuse:'Desactivación interrumpida'})[e.action] || 'Interacción interrumpida', actor, site)
    case 'result': return join('Resultado', teams[e.winner] && 'Victoria de ' + teams[e.winner], endingSpanish(e.reason))
    case 'structure_destroyed': return join('Estructura destruida', structureSpanish(e,target))
    case 'shield': return join(e.open ? 'Escudo abierto' : 'Escudo cerrado', site || structureSpanish(e,target))
    case 'wave': return e.wave == null ? 'Oleada' : 'Oleada ' + e.wave
    case 'clock_warning': return 'Aviso de tiempo'
    case 'elimination': return join('Eliminación', actor, names[e.target])
    case 'respawn': return join('Reaparición', actor)
    case 'purchase': return join('Compra', actor, (e.items || []).map(k => items[k] || k).join(', '))
    case 'refund': return join('Reembolso', actor, (e.items || []).map(k => items[k] || k).join(', '))
    case 'loan': return join('Préstamo', actor, items[e.item])
    case 'boss-defeated': return join('Jefe derrotado', boss, actor)
    case 'boss-awake': return join('Jefe activo', boss)
    case 'boss-migration': return join('Cambio de fosa', boss)
    case 'roshan_death': return 'Roshan derrotado'
    case 'tormentor_death': return 'Tormentor derrotado'
    case 'aegis_claimed': return join('Égida recogida', actor, team)
    case 'horn_claimed': return join('Cuerno recogido', actor, team)
    case 'horn_used': return join('Cuerno utilizado', actor, team)
    default: return 'Suceso de la partida'
  }
}

export function strategySpanish(e, names) {
  const operator = id => names[id] || 'un operador'
  const boss = bosses[e.boss] || 'el jefe'
  const seconds = n => n.toFixed(1).replace('.', ',') + ' s'
  const structure = structureSpanish(e)
  if (e.type === 'strategy_pick') return operator(e.actor) + ' eliminó a ' + operator(e.target) +
    ' en el ' + lanes[e.lane] + '. ' + teams[e.team] + ' destruyó la estructura ' + seconds(e.gap) +
    ' después (' + structure + '). La ventana de escolta llevaba abierta ' + seconds(e.windowSeconds) + '.'
  const participants = new Intl.ListFormat('es').format(e.participants.map(operator))
  if (e.type === 'strategy_trade') return teams[1-e.team] + ' destruyó la estructura (' + structure +
    ') durante el ataque de ' + participants + ' contra ' + boss + '.'
  return join('Ataque a ' + boss, participants, e.damage + ' de daño confirmado en ' + seconds(e.raidEnd - e.raidStart),
    e.defeated ? 'Su equipo derrotó al jefe' : '')
}
