import {equipmentUse,firingStats} from './weapon-purpose.js'
export {equipmentUse}
// Presentation uses the received wallet and kit. The existing basket and
// confirmation handler own the order from both catalog views.
import { WEAPONS, UTILITIES, itemPrice } from '../game/combat.js'
import { FOUNTAINS } from '../game/map.js'
import { FOUNTAIN_BUY_RADIUS } from './armory-savings.js'
import { preparationPanel } from './preparation.js'
import { shopItemName, supplyCatalog } from './personal-supplies.js'

const guns = ['smg','carbine','rifle','scatter','heavy','support','marksman']
const equipment = { ...WEAPONS, ...UTILITIES }
const creditsEN = new Intl.NumberFormat('en-US', {useGrouping:'always'})
const creditsES = new Intl.NumberFormat('es-ES', {useGrouping:'always'})
const price = (value, es) => (es ? creditsES : creditsEN).format(value) + ' CR'

export function livingFountain(state, owner) {
  if (!owner || !(owner.hp > 0) || state.mode === 'range' || state.result ||
      !['live', 'assembly'].includes(state.phase)) return false
  const home = FOUNTAINS[owner.team]
  return Boolean(home) && Math.hypot(owner.x-home.x, owner.z-home.z) <= FOUNTAIN_BUY_RADIUS
}

export function counterView(state,owner) {
  if(!(owner?.hp>0))return ''
  return livingFountain(state,owner)?'fountain':state.mode==='range'?'range':'field'
}

// A low wallet alone is insufficient. Only the owner gets the spawn entitlement,
// and leaving the fountain consumes it even if the player subsequently returns.
export function canBorrowAtFountain(state,owner) {
  return state.phase==='live' && !state.paused && !(state.waitingFor>0) &&
    livingFountain(state,owner) && state.observerId===owner.id && owner.connected!==false &&
    owner.loanEligible===true && !owner.primary && owner.credits<WEAPONS.smg.price
}

export function awaitingFountainLoan(state,owner,claim) {
  return !!claim && claim.match===state.matchId && claim.owner===owner.id &&
    claim.death===owner.deaths && (state.ack??owner.ack??-1)<claim.seq
}

// The notice belongs to the request made in this open shop. An old receipt
// may still be present after reconnecting or after the next purchase.
export function fountainLoanFeedback(state,owner,claim,language) {
  const receipt=owner?.armoryReceipt
  if(!claim||!owner||claim.match!==state.matchId||claim.owner!==owner.id||claim.death!==owner.deaths||
      !Number.isSafeInteger(claim.seq)||claim.seq<1||receipt?.type!=='notice'||receipt.action!=='fountain-loan'||
      receipt.reason!=='funded'||receipt.inputSeq!==claim.seq||!Number.isFinite(receipt.at)||
      state.phase!=='live'||state.paused||state.waitingFor>0||state.observerId!==owner.id||owner.connected===false||
      !livingFountain(state,owner)||owner.primary||owner.credits<WEAPONS.smg.price)return ''
  const age=state.time-receipt.at
  if(!(age>=0&&age<4))return ''
  const es=language==='es',limit=price(WEAPONS.smg.price,es),balance=price(owner.credits,es)
  return es?'El préstamo exige menos de '+limit+'. Tienes '+balance+'.':
    'Loan requires under '+limit+'. You have '+balance+'.'
}

function carried(owner, item) {
  const weapon = WEAPONS[item]
  return weapon ? owner[weapon.slot]?.id === item && !owner[weapon.slot].loan : owner.utility?.includes(item)
}

export function featuredGuns(owner, saving, basket) {
  const order = [...new Set([saving, ...guns])].filter(k => guns.includes(k))
  const choices = order.filter(k => !carried(owner,k) && draftCost(basket,k,owner.tradeValue) <= owner.credits)
  // Keep the saved, affordable gun on the counter. Other catalog selections
  // stay in the draft even after the player folds the equipment list.
  const chosen = basket.filter(k => choices.includes(k))
  return [...new Set([...chosen, ...choices])].slice(0,3)
}

// The inexpensive utilities often are the only purchases possible after a death.
// Keep selected items visible so they can still be removed if a draft goes stale.
export function budgetPicks(owner,saving,basket,variant) {
  const picks=new Set([...basket,...featuredGuns(owner,saving,basket)])
  const packed=new Set([...(owner.utility||[]),...basket.filter(k=>UTILITIES[k])])
  if(packed.size<2)for(const key of supplyCatalog(variant)){
    if(!packed.has(key)&&draftCost(basket,key,owner.tradeValue)<=owner.credits)picks.add(key)
  }
  return picks
}

// Icons for utilities are also used by the field and reinforcement catalogs.
const glyphs = {
  smoke:'M5 17a4 4 0 0 1 0-8 5 5 0 0 1 10-1 4 4 0 1 1 4 8H9m-6 4h11m3-1h3',
  flare:'M12 1v5m0 12v5M1 12h5m12 0h5M4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3M12 7l2 3 3 2-3 2-2 3-2-3-3-2 3-2Z',
  orb:'M12 2l9 5v10l-9 5-9-5V7Zm0 0L8 12l4 10 4-10-4-10M3 7l5 5-5 5m18 0-5-5 5-5M8 12h8',
  medpack:'M4 6h16v15H4ZM8 6V3h8v3M9 13.5h6m-3-3v6',
  armor:'M12 3 3 6v5q0 6 9 11 9-5 9-11V6Zm0 4v11M7 9l5 3 5-3',
}
export function supplyGlyph(key) {
  return '<svg class="icon supply-glyph" aria-hidden="true" viewBox="0 0 24 24"><path d="'+glyphs[key]+'"/></svg>'
}

// A new primary replaces the one in the draft. Its true cost must account
// for any sidearm and supplies the player intends to keep in this order.
export function draftCost(basket, next, tradeValue) {
  const slot=WEAPONS[next]?.slot
  return basket.reduce((total,key)=>total + (key===next || (slot && WEAPONS[key]?.slot===slot) ? 0 : itemPrice(key,tradeValue)), itemPrice(next,tradeValue))
}

// The same catalog supplies both the illustrated preview and an itemized
// order. Only rebuild a bundle when its contents change, never per snapshot.
const picture = k => WEAPONS[k] ? '<i class="fountain-gun" data-weapon="'+k+'" aria-hidden="true"></i>' : supplyGlyph(k)
function showBundle(id,basket,es,range,tradeValue) {
  const list=id('order-lines'), art=id('order-preview')
  const keys=basket.length>1?basket:[]
  const stamp=keys.join('/')+'-'+(tradeValue||0)
  if(list.dataset.items===stamp)return
  list.dataset.items=stamp
  list.hidden=art.hidden=!keys.length
  // Keys, localized names and costs all come from the fixed equipment catalog.
  list.innerHTML=keys.map(k=>'<li>'+shopItemName(k,es)+'<b>'+(range?(es?'Gratis':'Free'):price(itemPrice(k,tradeValue),es))+'</b></li>').join('')
  art.innerHTML=keys.map(picture).join('')
}

// A small illuminated mark pairs a lane effect with its price. The full
// description stays in the existing comparison panel and accessible name.
const roles={
  smg:['Siphon','Drenaje','M12 2C10 6 5 10 5 14a7 7 0 0 0 14 0C19 10 14 6 12 2ZM9 14c0 2 1 3 3 3'],
  scatter:['Arc','Arco','M11 2 5 12h6l-1 10 9-13h-7l3-7ZM4 4l2 2m12 10 2 2'],
  carbine:['Mend','Cura','M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z'],
  rifle:['Pierce','Perfora','M3 5l7 7-7 7m8-14 7 7-7 7m10-15v16'],
  support:['Siege','Asedio','M4 3v7l2 2-1 9h14l-1-9 2-2V3h-4v4h-2V3h-4v4H8V3ZM10 21v-5h4v5'],
  marksman:['Giant ×2','Coloso ×2','M3 7l5 3 4-7 4 7 5-3-2 10H5ZM6 21h12M12 11v3'],
  heavy:['Bounty','Prima','M12 2l9 5v10l-9 5-9-5V7ZM12 7l4 5-4 5-4-5Z'],
}
function roleMark(key,variant,es,range){
  const data=roles[key]
  if(range||!data||!['ancient-assault','tower-race'].includes(variant)||
    variant==='tower-race'&&key==='support')return ''
  return '<span class="lane-effect" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="'+data[2]+'"/></svg>'+data[es?1:0]+'</span>'
}

export function fountainShop(language, icon, variant, view='fountain', loanReturn=false) {
  const es = language === 'es'
  const range=view==='range', field=view==='field'
  const items = keys => keys.map(k => {
    const item = equipment[k]
    return '<button type="button" class="equipment" data-item="'+k+'" aria-pressed="false">'+picture(k)+
      '<span class="item-name">'+shopItemName(k,es)+'</span><span class="item-quote">'+roleMark(k,variant,es,range)+'<b class="cost">'+(range?(es?'Gratis':'Free'):price(item.price,es))+'</b></span></button>'
  }).join('')
  const supplies = supplyCatalog(variant).map(k=>'<span data-supply="'+k+'" hidden>'+supplyGlyph(k)+'</span>').join('')
  const targets = guns.map(k => '<option value="'+k+'">'+shopItemName(k,es)+' · '+price(WEAPONS[k].price,es)+'</option>').join('')
  const primary=guns.filter(k=>WEAPONS[k].slot==='primary').sort((a,b)=>WEAPONS[a].price-WEAPONS[b].price)
  return `<div id="${view==='fountain'?'fountain-shop':'away-shop'}" class="supply-counter" data-view="${view}" lang="${es?'es':'en'}">
    <div class="fountain-ledger">
      <div class="balance"><span>${es?'Saldo':'Wallet'}</span><img src="/assets/owner-finish-coin.svg" alt=""><strong id="buy-cash"></strong></div>
      <button type="button" id="fountain-loan" data-press="loan" hidden
        title="${es?'Un cargador extra. Se pierde al cambiar de arma principal o morir.':'One spare magazine. Keep it until you replace it or die.'}">
        ${picture('smg')}<span>${es?'Préstamo SMG · Gratis':'Borrow SMG · Free'}</span>
      </button>
      <div class="fountain-kit"><small>${es?'En mano':'In hand'}</small><strong id="fountain-kit"></strong></div>
    </div>
    <section ${view!=='fountain'?'id="armory-catalog"':''} class="fountain-rack" aria-labelledby="fountain-stock-title">
      <div class="fountain-stock-head"><h3 id="fountain-stock-title"></h3>
        <button type="button" class="secondary" id="fountain-catalog-toggle" data-fountain-catalog aria-expanded="${!(view==='fountain'&&loanReturn)}" aria-controls="fountain-stock"></button></div>
      <div id="fountain-stock">
        <div class="primary-stock">${items(primary)}</div>
        <h4>${es?'Secundaria y suministros':'Sidearm &amp; supplies'}</h4>
        <div class="extra-stock">${items(['heavy',...supplyCatalog(variant)])}</div>
        <p id="fountain-empty" hidden></p>
      </div>
      <details id="fountain-tools"><summary>
        <span id="services-link"></span>
        <span>${es?'Volver al equipo':'Back to equipment'}</span></summary>
        <div class="fountain-services">
          ${range?'':`<label class="form-line" for="savings-target">${es?'Ahorrar para':'Save for weapon'} <select class="inline-input" id="savings-target"><option value="">${es?'Ninguna':'None'}</option>${targets}</select></label>
          <p class="copy" id="armory-savings" data-feel="savings" role="status" hidden></p>`}
          <div class="panel-actions"><button class="secondary" data-press="refund">${es?'Reembolsar la última compra':'Refund recent buy'}</button></div>
          ${preparationPanel(false,es)}
          <div id="buy-live-squad"><h3>${es?'Equipo de la escuadra':'Squad equipment'}</h3><p id="buy-squad"></p></div>
        </div>
      </details>
    </section>
    <aside id="fountain-offer" aria-labelledby="fountain-selection">
      <div class="fountain-preview-stage" aria-hidden="true">
        <i id="fountain-preview" class="fountain-gun"></i>${supplies}<div id="order-preview" hidden></div>
      </div>
      <div class="fountain-summary">
        <small id="fountain-offer-label"></small>
        <h3 id="fountain-selection"></h3><ul id="order-lines" hidden></ul><p id="fountain-specs"></p>
        <dl id="fountain-stats">
          <div><dt>${es?'Cargador':'Magazine'}</dt><dd id="fountain-mag"></dd></div>
          <div><dt id="fountain-trigger"></dt><dd id="fountain-rate"></dd></div>
          <div><dt>${es?'Alcance':'Range'}</dt><dd id="fountain-range"></dd></div>
          <div><dt>${es?'Recarga':'Reload'}</dt><dd id="fountain-reload"></dd></div>
        </dl>
      </div>
      <div class="fountain-checkout">
        ${field?'<p id="buy-location"></p>':''}
        <div id="reinforcement-loan" hidden><p id="loan-election-status" role="status"></p></div>
        <p class="copy" id="purchase-info" role="status"></p>
        <div class="fountain-total"><p class="copy" id="${field?'field-budget':'buy-location'}"></p>
          <button type="button" data-clear-draft hidden>${es?'Vaciar':'Clear'}</button></div>
        <button class="primary" type="button" data-press="buy"></button>
        <button type="button" id="track-item" data-save-item hidden></button>
      </div>
    </aside></div>`
}

export function refreshFountainShop(id, state, owner, basket, saved, total, pending, blocked, language, focusCompact = false) {
  const es = language === 'es'
  const write = (key,value) => { const el=id(key); if(el.textContent!==value)el.textContent=value }
  const toggle = id('fountain-catalog-toggle')
  const root = id('fountain-shop') || id('away-shop')
  const range=root.dataset.view==='range', field=root.dataset.view==='field'
  const free=es?'Gratis':'Free'
  const tradeValue=owner.tradeValue||0
  const services=range?(es?'Reembolsos y escuadra':'Refunds & squad'):
    state.variant==='loadout'?(es?'XP, ahorro, reembolsos y escuadra':'XP, savings, refunds & squad'):
    (es?'Ahorro, reembolsos y escuadra':'Savings, refunds & squad')
  write('services-link',services)
  const team = String(owner.team)
  if (root.dataset.team!==team) root.dataset.team=team
  if (focusCompact) {
    id('fountain-tools').open = false
    if (!featuredGuns(owner,saved,basket).includes('smg')) toggle.setAttribute('aria-expanded','true')
  }
  const expanded = toggle.getAttribute('aria-expanded') === 'true'
  const picks = expanded ? null : budgetPicks(owner,saved,basket,state.variant)
  write('buy-cash', price(owner.credits,es))
  write('fountain-stock-title', expanded ? (es?'Arma principal':'Primary weapons') : (es?'A tu alcance':'Within budget'))
  toggle.hidden=range
  write('fountain-catalog-toggle', expanded ? (es?'Asequibles':'Budget picks') : (es?'Todo el equipo':'All equipment'))
  const held = owner.weapon
  write('fountain-kit', shopItemName(held,es) || (held==='knife' ? (es?'Cuchillo':'Knife') : '—'))
  const empty = picks?.size === 0
  id('fountain-empty').hidden = !empty
  if(empty)write('fountain-empty', es?'No hay compras disponibles con tu saldo.':'No purchases available at this balance.')
  const packedUtility = new Set([...(owner.utility || []), ...basket.filter(k => UTILITIES[k])])
  for(const button of id('fountain-stock').querySelectorAll('[data-item]')){
    const k=button.dataset.item, owned=carried(owner,k)
    button.hidden=!!picks && !picks.has(k)
    // A choice can always be removed from a draft that becomes stale.
    const packFull = UTILITIES[k] && packedUtility.size >= 2
    button.disabled=Boolean(pending || ((owned || packFull) && !basket.includes(k)))
    button.dataset.owned=String(Boolean(owned))
    const displayName=shopItemName(k,es)
    const short=!range&&owner.credits<draftCost(basket,k,tradeValue)
    const text = owned ? (k===held ? (es?'En mano':'In hand') : (es?'En tu equipo':'Owned')) :
      range ? free : price(itemPrice(k,tradeValue),es)
    const detail=packFull&&!owned&&!basket.includes(k) ? (es?'Sin espacio. ':'Pack full. ')+equipmentUse(state,k,es) : equipmentUse(state,k,es)
    const label=displayName+' · '+text+' · '+detail
    if(button.getAttribute('aria-label')!==label){
      button.setAttribute('aria-label',label)
      button.title=detail
    }
    button.toggleAttribute('data-over-budget',short && !owned)
    const cost=button.querySelector('.cost')
    if(cost.textContent!==text)cost.textContent=text
  }
  const reservation=field && owner.reservedBuy
  const preview = basket.at(-1) || reservation || owner.primary?.id || owner.sidearm?.id
  const image=id('fountain-preview'), gun=WEAPONS[preview], bundle=basket.length>1
  image.hidden=!gun||bundle
  if(image.dataset.weapon!==(preview||''))image.dataset.weapon=preview||''
  for (const supply of root.querySelectorAll('[data-supply]')) supply.hidden=bundle||supply.dataset.supply!==preview
  const replaced = gun && owner[gun.slot]
  const slot = gun?.slot==='sidearm' ? (es?'Secundaria':'Sidearm') : (es?'Principal':'Primary')
  const order=field?'Plan':es?'Pedido':'Order'
  const trade=basket.reduce((n,k)=>n+equipment[k].price-itemPrice(k,tradeValue),0)
  const label = trade ? (es?'Canje · −':'Trade-in · −')+price(trade,es) :
    !basket.length && reservation ? (es?'Reservado · ':'Reserved · ')+price(itemPrice(reservation,tradeValue),es) :
    !basket.length && tradeValue ? (es?'Precios con canje incluido':'Prices include trade-in') :
    !basket.length ? (owner.primary?.loan && gun?.slot==='primary'
      ? (es?'En préstamo · ':'Borrowed · ') : (es?'En uso · ':'Equipped · '))+slot :
    bundle ? order :
    replaced ? (es?'Sustituye a ':'Replaces ')+shopItemName(replaced.id,es) :
    order+' · '+(range?free:price(total,es))
  write('fountain-offer-label',label)
  write('fountain-selection', bundle?basket.length+(es?' artículos':' items')+(range?'':' · '+price(total,es)):
    shopItemName(preview,es) || (es?'Sin arma de fuego':'No firearm'))
  showBundle(id,basket,es,range,tradeValue)
  write('fountain-specs', bundle?'':equipmentUse(state,preview,es))
  id('fountain-stats').hidden=!gun || basket.length>1
  if (gun) {
    const stats=firingStats(preview,es)
    write('fountain-mag', String(gun.mag))
    write('fountain-trigger', stats.mode)
    write('fountain-rate', stats.cadence)
    write('fountain-range', stats.range)
    write('fountain-reload', String(gun.reload).replace('.',es?',':'.')+' s')
  }
  root.toggleAttribute('data-bundle',bundle)
  const clear=root.querySelector('[data-clear-draft]')
  clear.hidden=!basket.length
  clear.disabled=Boolean(pending)
  const track=id('track-item')
  const cancel=reservation && preview===reservation && basket.length<=1
  const reserve=field && tradeValue && gun?.slot==='primary' && basket.length===1 &&
    total<=owner.credits && !carried(owner,preview) && state.phase==='live'
  track.hidden=Boolean(pending || !(cancel || (gun && basket.length===1 && (field || (!range && total>owner.credits && !blocked)))))
  if (!track.hidden) {
    track.dataset.saveItem=preview
    track.dataset.order=cancel?'unreserve':reserve?'reserve':''
    track.disabled=Boolean((cancel||reserve)&&(state.paused||state.waitingFor>0||state.result))
    track.setAttribute('aria-pressed',String(Boolean(cancel||(!reserve&&saved===preview))))
    write('track-item',cancel?(es?'Cancelar reserva':'Cancel reservation'):
      reserve?(reservation?(es?'Cambiar reserva':'Change reservation'):(es?'Reservar':'Reserve'))+' · '+price(total,es):
      saved===preview?(es?'✓ Ahorrando · Cancelar':'✓ Saving · Cancel'):(es?'Ahorrar para esta arma':'Save for this weapon'))
    if(cancel||reserve)write('buy-location',es?'Paga en la fuente o al reaparecer.':'Pay at the fountain or on respawn.')
  }
  const waiting=state.phase==='assembly' && !state.paused && state.waitingFor>0
  const note=blocked && !field ? (waiting ? (es?'Las compras se habilitan al completarse las escuadras.':'Purchases open when both squads are full.') :
    (es?'Las compras se habilitarán al reanudarse la partida.':'Purchases open when play resumes.')) :
    cancel ? (es?'Saldo tras la entrega · ':'After delivery · ')+price(owner.credits-itemPrice(reservation,tradeValue),es) :
    !basket.length && field && tradeValue ? (es?'Reserva un arma principal o ahorra.':'Reserve a primary or save for one.') :
    !basket.length ? (field ? (es?'Elige un arma para ahorrar.':'Pick a gun to save for.') :
      range ? (es?'Prueba el equipo gratis.':'Try any gear for free.') :
      (es?'Elige equipo para comprar.':'Choose gear to buy.')) :
    range ? (es?'Sin coste en el campo de práctica.':'Free in the practice range.') :
    total>owner.credits ? (es?'Faltan '+price(total-owner.credits,es):'Need '+price(total-owner.credits,es)+' more') :
    (es?'Saldo restante · ':'Balance left · ')+price(owner.credits-total,es)
  const budget=field?'field-budget':'buy-location'
  write(budget,note)
  id(budget).toggleAttribute('data-short',total>owner.credits)
  const buy=id('fountain-offer').querySelector('[data-press="buy"]')
  buy.hidden = pending?.kind==='fountain-loan' || (!pending && (field || !basket.length || !track.hidden))
  const confirmation=pending?(es?'Enviando…':'Submitting…'):(range?(es?'Equipar gratis':'Equip for free'):(es?'Comprar':'Buy'))+(basket.length&&!range?' · '+price(total,es):'')
  if(buy.textContent!==confirmation)buy.textContent=confirmation
  buy.disabled=Boolean(buy.disabled || packedUtility.size>2 || basket.some(k=>carried(owner,k)))
  if (focusCompact) id('fountain-stock').querySelector('[data-item="smg"]').focus()
}
