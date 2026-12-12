import { WEAPONS } from '../game/combat.js'

export function recentReturn(state, me) {
  const choice = me.reinforcement
  return me.hp > 0 && (choice?.status === 'arrived' || choice?.status === 'fallback') &&
    state.time >= choice.respawnAt && state.time < choice.respawnAt + 4
}

// The map can follow a living teammate while its owner is waiting to return.
// Use the owner's receipt and the match clock, including quarter-speed planning.
export function mapLife(state, me, es) {
  if (!state.towerRace || state.phase !== 'live' || state.result || state.delayed || !Number.isFinite(me?.hp) || me.bot) return null
  if (me.hp <= 0) {
    const at = me.reviveAt > state.time ? me.reviveAt : me.respawnAt
    const seconds = Math.ceil(at - state.time)
    return seconds > 0 && Number.isFinite(seconds)
      ? {kind:'down', label:es?'Vuelves en':'Respawn in', value:seconds+' s'}
      : {kind:'down', label:es?'En espera':'Waiting', value:''}
  }
  const value = Math.ceil(me.hp) + (es?' PV':' HP')
  if (recentReturn(state, me)) return {kind:'return', label:es?'De vuelta':'Back in play', value:'· '+value}
  return {kind:me.hp < 30?'hurt':'live', label:'', value}
}

const padNames = {
  en: { top: 'Top', mid: 'Mid', bottom: 'Bottom', fountain: 'Fountain' },
  es: { top: 'Superior', mid: 'Central', bottom: 'Inferior', fountain: 'Fuente' },
}

export function padName(lane, language = 'en', full = false) {
  const es = language === 'es'
  const names = es ? padNames.es : padNames.en
  if (!Object.hasOwn(names, lane)) return ''
  const name = names[lane]
  if (!full || lane === 'fountain') return name
  return es ? 'Carril ' + name.toLowerCase() : name + ' lane'
}

const loanCost = WEAPONS.smg.price
const loanPrice = loanCost.toLocaleString('en-US')
const spanishCredits = new Intl.NumberFormat('es-ES', { useGrouping: 'always' })
export const loanTerms = 'After queued purchases, you qualify with an empty primary slot and under ' + loanPrice +
  ' credits. The free SMG comes with one spare magazine and stays bound until replacement or death.'

export function reinforcementLoanTerms(language = 'en') {
  if (language !== 'es') return loanTerms
  return 'Primero se tramitan las compras en cola. Si después tienes la ranura de arma principal vacía y menos de ' +
    spanishCredits.format(loanCost) + ' créditos, puedes recibir la Compact SMG gratis. Incluye un cargador de reserva y queda vinculada hasta que la reemplaces o mueras.'
}

export function reinforcementLoan(player, time, language = 'en') {
  const es = language === 'es'
  const choosing = player.hp <= 0 && player.respawnAt > 0 && !(player.reviveAt > time)
  const receipt = player.loanElection?.death === player.deaths ? player.loanElection : null
  if (!choosing && (player.hp <= 0 || !receipt)) return null
  const selected = receipt ? (receipt.requested ? 'request' : 'decline') : ''
  let text
  switch (receipt?.status) {
    case 'pending':
      text = es ? 'Préstamo solicitado para tu próximo refuerzo.' : 'Loan requested for your next reinforcement.'
      break
    case 'declined':
      text = es ? 'Has rechazado el préstamo para este refuerzo.' : 'Loan declined for this reinforcement.'
      if (choosing) text += es ? ' Aún puedes cambiar de opción.' : ' You can still change your choice.'
      break
    case 'granted':
      if (receipt.source === 'fountain')
        text = es ? 'Recogiste la Compact SMG en préstamo en la Fuente.' : 'Bound Compact SMG claimed at the Fountain.'
      else
        text = es ? 'Recibiste la Compact SMG en préstamo al volver.' : 'Bound Compact SMG issued at reinforcement.'
      break
    case 'ineligible':
      if (receipt.reason === 'primary') {
        text = es ? 'Préstamo no disponible. Ya tenías un arma principal al volver.' :
          'Loan unavailable. Your primary slot was filled at reinforcement.'
      } else if (es) {
        const balance = Number.isFinite(receipt.balance) ? spanishCredits.format(receipt.balance) : spanishCredits.format(loanCost) + ' o más'
        text = 'Préstamo no disponible. Tenías ' + balance + ' créditos al volver. Se necesitan menos de ' + spanishCredits.format(loanCost) + ' créditos.'
      } else {
        text = 'Loan unavailable. You had ' + (Number.isFinite(receipt.balance) ? receipt.balance.toLocaleString('en-US') : loanPrice + ' or more') +
          ' credits at reinforcement. The loan requires under ' + loanPrice + '.'
      }
      break
    default:
      text = es ? 'Puedes pedir el préstamo tanto para la Fuente como para un puesto de avanzada.' :
        'You can request a loan for Fountain or forward reinforcement.'
  }
  return { choosing, selected, text }
}

// Mid Rush can return players behind the second tower. Offer the actual
// control in the existing arrival line, without starting a run for them.
export function midArrivalText(choice, language, followKey, touch=false) {
  const es=language==='es'
  const fallback=choice?.status==='fallback'
  const location=choice?.destination==='mid' ? (es?'De vuelta en el centro':'Back in Mid')
    : fallback ? (es?'Fuente · Centro bloqueado':'Fountain · Mid blocked')
    : es?'En la fuente':'At Fountain'
  const action=touch ? (es?'Toca Correr':'Tap Run lane')
    : followKey ? followKey+(es?' para correr':' to run') : ''
  return action ? location+' · '+action : location
}

export function reinforcementText(choice, language = 'en') {
  const es = language === 'es'
  if (!choice) return es ? 'Fuente seleccionada. Elige un carril disponible antes del aviso de llegada de 1,5 s.' :
    'Fountain selected. Choose an available lane before its 1.5 s warning.'
  const origin = padName('fountain', language)
  const requested = padName(choice.requested, language) || origin
  const destination = padName(choice.destination, language) || origin
  if (es) {
    const place = name => name === origin ? 'la Fuente' : 'el carril ' + name.toLowerCase()
    const arrival = destination === origin ? 'a la Fuente' : 'al carril ' + destination.toLowerCase()
    switch (choice.status) {
      case 'warned': return 'Puesto reservado en ' + place(destination) + '. Aviso de llegada activo.'
      case 'late': return 'Pediste ' + place(requested) + ' demasiado tarde. Volverás ' + arrival + '.'
      case 'unavailable': return 'Puesto no disponible en ' + place(requested) + '. Volverás a la Fuente.'
      case 'arrived': return 'Has vuelto ' + arrival + '.'
      case 'fallback':
        if (choice.reason === 'blocked') return 'El puesto reservado estaba bloqueado. Has vuelto a la Fuente.'
        if (choice.reason === 'late') return 'Pediste ' + place(requested) + ' demasiado tarde. Has vuelto a la Fuente.'
        return 'El puesto en ' + place(requested) + ' no estaba disponible. Has vuelto a la Fuente.'
      default:
        return destination === origin ? 'Fuente seleccionada.' :
          'Has elegido ' + place(destination) + '. Se comprobará el puesto antes de la llegada.'
    }
  }
  switch (choice.status) {
    case 'warned': return destination + ' pad reserved. Arrival warning active.'
    case 'late': return requested + ' requested too late. Reinforcing at ' + destination + '.'
    case 'unavailable': return requested + ' pad unavailable. Returning to Fountain.'
    case 'arrived': return 'Reinforced at ' + destination + '.'
    case 'fallback':
      if (choice.reason === 'blocked') return 'Reserved pad blocked. Reinforced at Fountain.'
      if (choice.reason === 'late') return requested + ' requested too late. Reinforced at Fountain.'
      return requested + ' pad unavailable. Reinforced at Fountain.'
    default:
      return destination === 'Fountain'
        ? 'Fountain selected.'
        : destination + ' selected. The pad will be checked before arrival.'
  }
}

// The pad authority refreshes the personal availability row twice a second.
// Wait for that refresh on each death so a previous life's list never flashes.
export function returnPadWindow(player, time) {
  return player?.hp <= 0 && !(player.reviveAt > time) &&
    player.reinforcement?.status === 'selected' && player.reinforcement.destination === 'fountain' &&
    Number.isFinite(player.respawnAt) && time < player.respawnAt - 1.5
}

export function openReturnLanes(player, time) {
  if (!returnPadWindow(player, time) || !player.deathRecap ||
      time - player.deathRecap.at < .5 || !player.padStatus) return []
  return ['top', 'mid', 'bottom'].filter(lane => player.padStatus[lane] === true)
}

export function plannerPadStatus(player, plan, language) {
  const es = language === 'es'
  const destination = reinforcementText(player.reinforcement,language)
  if (!plan) return destination + (es ? ' Esperando opciones actuales.' : ' Waiting for current options.')
  if (!plan.forwardOpen) return destination + (es ? ' Elección de carril cerrada.' : ' Forward choices closed.')
  return plan.hit ? plan.hit.text + ' · ' + destination : destination
}

export function returnPadHint(player, time, buyKey, language = 'en') {
  const text = reinforcementText(player.reinforcement, language)
  const available = openReturnLanes(player, time).map(lane => padName(lane, language))
  if (!available.length) return text
  const hint = language === 'es' ? ' · Puestos de avanzada disponibles · ' : ' · Forward pads open: '
  return text + ' ' + buyKey + hint + available.join(', ')
}

export function returnPadChoice(player, time, buyKey, language = 'en') {
  const available = openReturnLanes(player, time)
  if (!available.length) return ''
  const prompt = language === 'es' ? 'Elegir puesto' : 'Choose pad'
  return [padName('fountain', language), buyKey, prompt, available.map(lane => padName(lane, language)).join(', ')].join(' · ')
}
