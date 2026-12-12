import { BUILDINGS, FOUNTAINS, LANES } from '../game/map.js'
import { WEAPONS, itemPrice } from '../game/combat.js'
import {shopItemName} from './personal-supplies.js'

import {padName} from './reinforcement.js'

const spanishNumber=new Intl.NumberFormat('es-ES',{useGrouping:'always'})
export const returnCredits=(value,language)=>language==='es'?spanishNumber.format(value):Number(value).toLocaleString('en-US')
const laneLines = Object.entries(LANES).map(([lane, path]) =>
  '<polyline class="return-lane" data-lane="'+lane+'" points="'+path.map(p=>Math.round(p.x)+','+Math.round(p.z)).join(' ')+'"/>'
).join('')

// Fixed landmarks are public map geometry. The active mark follows the owner's accepted destination.
const districtMaps = FOUNTAINS.map((home, team) => {
  const locations = [{...home, lane:'fountain'}, ...BUILDINGS.filter(b=>b.team===team && b.tier===2)]
  return '<svg class="return-map" viewBox="-100 -100 200 200" aria-hidden="true" focusable="false">'+
    '<path class="return-river" d="M-110 -83 Q-42 -34 0 -1 T110 82"/>'+ laneLines +
    locations.map(p=>'<g class="return-marker" data-site="'+p.lane+'" transform="translate('+Math.round(p.x)+' '+Math.round(p.z)+')">'+
      '<circle class="return-ring" r="11"/><path d="M0 -5 5 0 0 5 -5 0Z"/></g>').join('')+'</svg>'
})

const inventoryRow = (id, label) => '<div class="return-kit-row"><i class="return-chassis" aria-hidden="true"></i>'+
  '<div><small id="'+id+'-label">'+label+'</small><strong id="'+id+'"></strong></div></div>'

export function returnPadPresentation() {
  return '<div id="return-district" hidden><div id="return-chart" aria-hidden="true"></div>'+
    '<div class="return-bearing"><small id="return-destination-label">Return destination</small><strong id="return-destination"></strong>'+
    '<span><span id="return-countdown-label">Reinforcement in</span> <b id="return-countdown"></b></span></div></div>'
}

export function returnKitPresentation() {
  return '<div class="return-kit" id="return-kit" hidden>'+inventoryRow('return-equipped','Equipped')+
    inventoryRow('return-queued','Queued for return')+'</div>'
}

export function returnOrderBar(language='en') {
  return '<div id="return-order-bar" hidden><div class="return-draft"><small>'+(language==='es'?'Selección':'Selection')+'</small>'+
    '<strong id="return-draft"></strong></div></div>'
}

function setKitRow(node, items, emptyLabel, es) {
  const text = items.map(id=> shopItemName(id,es) || id).join(', ') || emptyLabel
  if (node.textContent !== text) node.textContent = text
  const weapon = items.find(id=>WEAPONS[id]?.slot==='primary') || items.find(id=>WEAPONS[id])
  const chassis = weapon || (items.length ? 'utility' : 'empty')
  const row = node.closest('.return-kit-row')
  if (row.dataset.returnWeapon !== chassis) row.dataset.returnWeapon = chassis
}

export function updateReturnPresentation(id, set, player, time, basket, pending, key, language='en') {
  const es=language==='es'
  const destination = player.reinforcement?.destination
  const team = player.team
  const chart = id('return-chart')
  if (chart.dataset.team !== String(team)) {
    chart.innerHTML = districtMaps[team] || ''
    chart.dataset.team = String(team)
  }
  if (chart.dataset.destination !== (destination || '')) chart.dataset.destination = destination || ''
  if (chart.dataset.language !== language) {
    chart.dataset.language = language
    set('return-destination-label',es?'Destino del refuerzo':'Return destination')
    set('return-countdown-label',es?'Refuerzo en':'Reinforcement in')
    set('return-equipped-label',es?'Equipado':'Equipped')
    set('return-queued-label',es?'Pedido para el refuerzo':'Queued for return')
  }
  set('return-destination', padName(destination,language,true) || (es?'Esperando puesto':'Awaiting pad'))
  const deadline = player.reinforcement?.respawnAt ?? player.respawnAt
  set('return-countdown', Number.isFinite(deadline) ? Math.ceil(Math.max(0, deadline-time))+(es?' s':'s') : '—')
  setKitRow(id('return-equipped'), [player.primary?.id, player.sidearm?.id, ...(player.utility || [])].filter(Boolean), es?'Sin equipo':'No equipment',es)
  setKitRow(id('return-queued'), player.queuedBuy || [], es?'Sin pedido':'No order',es)
  const draft = basket.map(k=>shopItemName(k,es) || k)
  const reserved=player.reservedBuy?returnCredits(itemPrice(player.reservedBuy,player.tradeValue),language)+' CR':''
  set('return-draft', pending ? (es?'Enviando pedido…':'Submitting order…') : draft.join(', ') || reserved || (es?'Elige equipo':'Choose equipment'))
  set('return-close-key', key)
  id('return-close-key').hidden = !key
}

// Move the original controls once when the buy window changes. Delegation and native focus stay on the same nodes.
export function arrangeReturnArmory(id, active) {
  // These nodes belong to the persistent dialog, including when a new catalog
  // replaces the dead player's order bar on reinforcement.
  const district = id('return-district')
  district.hidden = !active
  id('return-kit').hidden = !active
  const box = district.closest('.modalbox')
  box.classList.toggle('return-armory', active)
  const bar = id('return-order-bar')
  if (!bar) return
  if (active === !bar.hidden) return
  bar.hidden = !active
  const services = id('armory-services'), catalog = id('armory-catalog'), actions = id('armory-actions')
  const credits = id('buy-cash').closest('.balance'), buy = box.querySelector('[data-press="buy"]')
  const body = id('panel-body'), info = id('purchase-info')
  const move = (parent, node, before = null) => {
    if (parent.moveBefore) parent.moveBefore(node, before)
    else parent.insertBefore(node, before)
  }
  if (active) {
    move(body, catalog, services)
    move(bar, credits, bar.firstElementChild)
    move(bar, buy)
    move(bar, info)
  } else {
    move(body, services, catalog)
    move(services, credits, id('buy-location'))
    move(actions, buy, actions.firstElementChild)
    move(body, info, id('buy-live-squad'))
  }
}

// A controls-only fallback keeps dialog keyboard users on the same choice across
// a rebuild, or on a usable next action if that choice disappeared on arrival.
export function returnControlFocus(box) {
  const focused = document.activeElement
  return box.classList.contains('return-armory') && box.contains(focused) &&
    focused.matches('button,input,select,summary') ? focused : null
}

export function restoreReturnFocus(box, previous) {
  if (!previous || (document.activeElement !== previous && document.activeElement !== document.body)) return
  if (document.activeElement === previous && !previous.disabled && !previous.closest('[hidden]')) return
  const usable = node => node && !node.disabled && node.getClientRects().length
  let control = previous.isConnected && usable(previous) ? previous : null
  if (!control && !previous.isConnected) {
    const key = ['item','pad','loanElection','press'].find(key=>previous.dataset[key])
    if (key) control = [...box.querySelectorAll('button')].find(node=>node.dataset[key]===previous.dataset[key] && usable(node))
    else if (previous.id) {
      const replacement = document.getElementById(previous.id)
      if (box.contains(replacement) && usable(replacement)) control = replacement
    }
  }
  if (!control && previous.dataset.pad) {
    const accepted = box.querySelector('#pad-choices [aria-pressed="true"]')
    if (usable(accepted)) control = accepted
  }
  control ??= box.querySelector('.modal-head .keyicon')
  if (document.activeElement !== control) control?.focus({preventScroll:true})
}
