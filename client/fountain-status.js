import {UTILITIES} from '../game/combat.js'
import {shopItemName} from './personal-supplies.js'
import {fountainReceiptKey} from './return-seat.js'

const notices = {
  'Upgrade unavailable':'Mejora no disponible',
  'Upgrade cancelled · equipment or balance changed':'Reserva cancelada · ha cambiado el equipo o el saldo',
  'Submitting order…':'Enviando pedido…',
  'Submitting loan request…':'Enviando solicitud de préstamo…',
  'Insufficient credits':'Créditos insuficientes',
  'Already equipped':'Ya lo tienes equipado',
  'Select 1–4 items':'Selecciona entre 1 y 4 artículos',
  'Unknown equipment':'Equipo desconocido',
  'Only one gun per slot':'Solo puedes llevar un arma por ranura',
  'Carry two distinct consumables':'Solo puedes llevar dos consumibles distintos',
  'Return to your fountain to buy':'Vuelve a tu fuente para comprar',
  'Armory busy · command queue full. Try again.':'La armería está ocupada. Vuelve a intentarlo.',
  'Armory request expired before processing. Try again.':'La solicitud caducó antes de procesarse. Vuelve a intentarlo.',
  'Armory unavailable while the match is paused or waiting for players.':'La armería está cerrada durante la pausa o la espera de jugadores.',
  'Armory request cancelled when the seat disconnected. Try again.':'La solicitud se canceló al perder la conexión. Vuelve a intentarlo.',
  'Order could not be sent. Check your connection and try again.':'No se pudo enviar el pedido. Comprueba la conexión y vuelve a intentarlo.',
  'The order could not be sent. Check your equipment before retrying.':'No se pudo enviar el pedido. Comprueba tu equipo antes de volver a intentarlo.',
  'Order unconfirmed. Check your equipment or queued order before retrying.':'Pedido sin confirmar. Comprueba tu equipo o el pedido en cola antes de volver a intentarlo.',
  'Order unconfirmed. Check your equipment before retrying.':'Pedido sin confirmar. Comprueba tu equipo antes de volver a intentarlo.',
  'Connection restored. Check your equipment and queued order before retrying.':'Conexión restablecida. Comprueba tu equipo y el pedido en cola antes de volver a intentarlo.',
  'Connection restored. Check your equipment before retrying.':'Conexión restablecida. Comprueba tu equipo antes de volver a intentarlo.',
  'Review your order in the armory at your fountain.':'Revisa el pedido en la armería de tu fuente.',
  'Order declined. Review your equipment.':'Pedido rechazado. Comprueba tu equipo.',
  'No recent purchase to refund':'No hay ninguna compra reciente que reembolsar',
  'Purchase already refunded':'Esta compra ya se reembolsó',
  'Refund expired · the 10-second window has closed':'El plazo de 10 segundos para solicitar el reembolso ha vencido',
  'Refund unavailable after leaving the fountain':'Ya no puedes solicitar un reembolso después de salir de la fuente',
  'Refund unavailable after dropping equipment':'Ya no puedes solicitar un reembolso después de soltar el equipo',
  'Refund unavailable after exchanging equipment':'Ya no puedes solicitar un reembolso después de cambiar de equipo',
  'Refund unavailable after firing':'Ya no puedes solicitar un reembolso después de disparar',
  'Refund unavailable after a knife swing':'Ya no puedes solicitar un reembolso después de atacar con el cuchillo',
  'Refund unavailable after using armor':'Ya no puedes solicitar un reembolso después de usar el blindaje',
  'Refund unavailable after using a health pack':'Ya no puedes solicitar un reembolso después de usar el botiquín',
  'Refund unavailable after using equipment':'Ya no puedes solicitar un reembolso después de usar el equipo',
  'Refund unavailable after using a role tool':'Ya no puedes solicitar un reembolso después de usar la herramienta de tu rol',
}
for (const utility of Object.values(UTILITIES))
  notices['Refund unavailable after using '+utility.name] = 'Ya no puedes solicitar un reembolso después de usar '+utility.name

export const counterNotice = (text, language) => language === 'es' ? notices[text] ?? text : text

export function counterReceipt(receipt, language, history = false) {
  const es = language === 'es'
  if (!receipt) return ''
  if (receipt.type === 'cancelled') return es?'Reserva cancelada':'Reservation cancelled'
  if (receipt.type === 'reserved') return (es?'Reservado · ':'Reserved · ')+shopItemName(receipt.items[1],es)
  if (receipt.type === 'queued') return es ? 'Pedido en cola para el refuerzo' : 'Purchase queued for respawn'
  if (receipt.type === 'notice') return receipt.action === 'armory' ? counterNotice(receipt.message,language) : ''
  const items = (receipt.items ?? []).map(id => shopItemName(id,es) || id).join(', ')
  if (receipt.type === 'purchase' && items) {
    if (history && !receipt.trade) return (es ? 'Última compra confirmada · ' : 'Last confirmed purchase · ') + items
    return (es ? 'Compra confirmada · ' : 'Purchased ') + items +
      (receipt.trade?' · −'+receipt.cost.toLocaleString(es?'es-ES':'en-US',{useGrouping:'always'})+' CR':'')
  }
  if (receipt.type === 'refund' && items) {
    const amount = receipt.delta.toLocaleString(es?'es-ES':'en-US',{useGrouping:'always'})
    return (es?'Reembolso · ':'Refunded ') + items + ' · +' + amount + (es?' créditos':' credits') +
      (receipt.delta < receipt.cost ? (es?' (saldo máximo de 6.000)':' (wallet limit 6,000)'):'')
  }
  return ''
}

const sameItems = (a,b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v,i)=>v===b[i])

export function createFountainStatus(storage) {
  let prior, confirmed, issue
  function observe(state, owner) {
    const receipt = owner.armoryReceipt
    const revision = receipt?.revision ?? 0
    const alive = owner.hp > 0
    const life = JSON.stringify([state.matchId,owner.id,owner.deaths])
    if (prior?.life === life && prior.alive === alive &&
        (state.tick < prior.tick || revision < prior.revision)) return
    const continuous = prior?.life === life && prior.tick <= state.tick
    const changed = continuous && revision > prior.revision
    if (!continuous || prior.alive !== alive) { confirmed = null; issue = null }
    const isCommerce = receipt && (['purchase','refund'].includes(receipt.type) ||
      (receipt.type === 'notice' && receipt.action === 'armory'))
    if (!alive && state.matchId && Number.isInteger(owner.deaths)) {
      // Queued equipment belongs to the next arrival. Payment and refund history
      // from the previous life is independent of this reinforcement order.
      if (receipt?.type === 'queued' && owner.queuedBuy?.length && sameItems(owner.queuedBuy,receipt.items)) {
        confirmed = receipt
        if (issue?.seq != null && issue.seq === receipt.inputSeq) issue = null
      } else if (receipt?.type === 'notice' && receipt.action === 'armory' &&
                 (changed || !continuous || prior.alive)) {
        const stamp = JSON.stringify([life,'reinforcement',revision,receipt.inputSeq,receipt.message])
        let remembered = false
        try { remembered = storage?.getItem(fountainReceiptKey) === stamp } catch {}
        const deathAt = owner.deathRecap?.at
        const dated = Number.isFinite(deathAt) && state.events?.some(e => e.actor === owner.id &&
          e.type === 'notice' && e.action === 'armory' && e.message === receipt.message && e.t > deathAt && e.t <= state.time)
        if ((changed && !prior.alive) || remembered || dated) {
          confirmed = receipt
          if (issue?.seq != null && issue.seq === receipt.inputSeq) issue = null
          if (!remembered) { try { storage?.setItem(fountainReceiptKey,stamp) } catch {} }
        }
      } else if (confirmed?.type === 'queued') confirmed = null
    } else if (alive && state.matchId && Number.isInteger(owner.deaths) && isCommerce && (changed || !continuous || !prior.alive)) {
      const arrived = ['arrived','fallback'].includes(owner.reinforcement?.status) ? owner.reinforcement.respawnAt : null
      const transaction = receipt.type === 'purchase' || receipt.type === 'refund'
      // A cold latest receipt has no life or time. A retained matching owner event after
      // the last return, or this tab's previously witnessed decision, can identify it.
      const retained = continuous && transaction && Number.isFinite(arrived) && state.events?.some(e =>
        e.actor === owner.id && e.type === receipt.type && e.t >= arrived && e.t <= state.time &&
        e.cost === receipt.cost && e.balance === receipt.balance && sameItems(e.items,receipt.items))
      const stamp = JSON.stringify([life,revision,receipt.inputSeq??null,receipt.type,receipt.items,receipt.cost,receipt.balance])
      let remembered = false
      try { remembered = transaction && storage?.getItem(fountainReceiptKey) === stamp } catch {}
      const queued = prior?.receipt
      const settled = changed && queued?.type === 'queued' && Number.isSafeInteger(queued.inputSeq) &&
        receipt.inputSeq === queued.inputSeq && (sameItems(queued.items,receipt.items) || receipt.type === 'notice')
      if ((changed && (prior.alive || settled)) || retained || remembered) {
        confirmed = receipt
        if (issue?.seq != null && issue.seq === receipt.inputSeq) issue = null
        if (transaction && !remembered) { try { storage?.setItem(fountainReceiptKey,stamp) } catch {} }
      }
    }
    prior = {life, tick:state.tick, alive, revision, receipt}
  }
  return {
    observe,
    reset() { prior = confirmed = issue = null },
    edit() { issue = null; if (confirmed?.type === 'notice') confirmed = null },
    problem(text,seq) { issue = {text,seq} },
    text(pending,language) {
      if (pending) return counterNotice(pending.kind === 'loan' ? 'Submitting loan request…' : 'Submitting order…',language)
      if (issue) return counterNotice(issue.text,language)
      return counterReceipt(confirmed,language,true)
    },
  }
}
