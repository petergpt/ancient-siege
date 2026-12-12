// The receipt records the actual pad. A requested forward pad may legally fall
// back to the fountain, and a cold connection can receive an old arrival.
import {WEAPONS} from '../game/combat.js'
import {buyWindow} from './armory-savings.js'
import {returnCredits} from './return-armory.js'
import {shopItemName} from './personal-supplies.js'

export function atRespawnShop(state, owner) {
  return Boolean(state && owner && owner.connected!==false && owner.hp>0 &&
    state.observerId===owner.id && ['practice','private','unranked'].includes(state.mode) &&
    state.phase==='live' && !state.lesson && buyWindow(state,owner)==='fountain' &&
    owner.reinforcement?.destination==='fountain' &&
    ['arrived','fallback'].includes(owner.reinforcement.status))
}

export function homeReinforcement(previous, state, owner) {
  if (!previous || !atRespawnShop(state,owner) || previous.matchId!==state.matchId ||
      previous.phase!=='live' || previous.paused || previous.tick>=state.tick) return false
  const last=previous.players.find(p=>p.id===owner.id)
  return Boolean(last && last.hp<=0 && last.deaths===owner.deaths && last.team===owner.team &&
    !last.reforming && !(last.reviveAt>previous.time) && last.respawnAt>0 &&
    last.respawnAt===owner.reinforcement.respawnAt && state.time>=last.respawnAt)
}

// A map opened by the dead player may still have keyboard focus on arrival.
// The deferred shop belongs to that particular return, even if cash changes.
export function sameFountainReturn(offer, state, owner) {
  return Boolean(offer && atRespawnShop(state,owner) && offer.match===state.matchId &&
    offer.owner===owner.id && offer.team===owner.team && offer.deaths===owner.deaths &&
    offer.arrival===owner.reinforcement.respawnAt)
}

export function replacementOffer(owner, lost) {
  if (owner.primary) return null
  const gun=WEAPONS[lost]
  if (gun?.slot==='primary' && gun.price>0 && gun.price<=owner.credits) return lost
  if (owner.credits<WEAPONS.smg.price && owner.loanEligible) return 'loan'
  return 'smg'
}

export function lostReplacement(owner, lost, language) {
  const old=WEAPONS[lost]
  if (old?.slot!=='primary' || old.price<=0 || owner.primary?.id===old.id) return null
  const es=language==='es', price=n=>returnCredits(n,language)+' CR'
  const deficit=old.price-owner.credits
  const shortfall=deficit>0 ? ' · '+(es?'Faltan '+price(deficit):price(deficit)+' short') : ''
  return {id:old.id,name:(es?'Arma perdida · ':'Lost · ')+shopItemName(old.id,es),
    cost:(es?'Reposición · ':'Replacement · ')+price(old.price)+shortfall}
}

export const respawnShopMarkup=`<section id="respawn-shop" role="dialog" aria-labelledby="respawn-shop-title" hidden>
  <h2 id="respawn-shop-title"></h2><div class="respawn-shop-ledger">
    <span id="respawn-shop-kit"></span><strong id="respawn-shop-wallet"></strong></div>
  <div id="respawn-shop-loss" hidden><i class="fountain-gun" aria-hidden="true"></i><div>
    <strong id="respawn-shop-lost-name"></strong><span id="respawn-shop-replacement-price"></span></div></div>
  <div id="respawn-shop-offers"><button type="button" class="primary" data-respawn-buy hidden><i class="fountain-gun" aria-hidden="true"></i><span></span></button>
    <button type="button" class="secondary" data-respawn-more></button>
    <button type="button" class="secondary" data-respawn-keep></button></div><p id="respawn-shop-status" role="status"></p></section>`

export function refreshRespawnShop(region, owner, lost, pending, status, language) {
  const es=language==='es', write=(id,text)=>{const n=region.querySelector(id);if(n.textContent!==text)n.textContent=text}
  const offer=replacementOffer(owner,lost),price=n=>returnCredits(n,language)+' CR'
  const equipped=owner[owner.slot]?.id??owner.weapon
  const kit=shopItemName(equipped,es)??(equipped==='knife'?(es?'Cuchillo':'Knife'):'—')
  region.lang=es?'es':'en'
  write('#respawn-shop-title',es?'Armería de la fuente':'Fountain armory')
  write('#respawn-shop-kit',(es?'En mano · ':'In hand · ')+(owner[owner.slot]?.loan?(es?'Préstamo · ':'Bound · '):'')+kit)
  write('#respawn-shop-wallet',price(owner.credits))
  const loss=region.querySelector('#respawn-shop-loss')
  const old=lostReplacement(owner,lost,language)
  if (old) {
    if(loss.dataset.weapon!==old.id) {
      loss.dataset.weapon=old.id
      loss.querySelector('i').dataset.weapon=old.id
    }
    write('#respawn-shop-lost-name',old.name)
    write('#respawn-shop-replacement-price',old.cost)
    loss.hidden=false
  } else if(!loss.hidden) {
    loss.hidden=true
    delete loss.dataset.weapon
    delete loss.querySelector('i').dataset.weapon
    write('#respawn-shop-lost-name','')
    write('#respawn-shop-replacement-price','')
  }
  let buy=region.querySelector('[data-respawn-buy]')
  const keep=region.querySelector('[data-respawn-keep]')
  const gun=offer==='loan'?'smg':offer, cost=offer==='loan'?0:WEAPONS[gun]?.price
  const priceKey=cost===undefined?'':String(cost)
  let restoreFocus=false
  if (buy.dataset.respawnBuy!==(offer??'') || buy.dataset.price!==priceKey) {
    // A native press that started on the former offer must end with that button.
    restoreFocus=buy===region.ownerDocument.activeElement
    const next=buy.cloneNode(true)
    next.dataset.respawnBuy=offer??''
    next.dataset.price=priceKey
    buy.replaceWith(next)
    buy=next
  }
  buy.hidden=!offer;buy.disabled=!offer||Boolean(pending)||owner.credits<cost
  if(offer){
    buy.querySelector('i').dataset.weapon=gun
    const verb=offer==='loan'?(es?'Pedir prestado ':'Borrow '):(es?'Comprar ':'Buy ')
    write('[data-respawn-buy] span',verb+shopItemName(gun,es)+' · '+price(cost))
  }
  keep.disabled=region.querySelector('[data-respawn-more]').disabled=Boolean(pending)
  if (restoreFocus && !region.hidden) (buy.disabled?keep:buy).focus({preventScroll:true})
  write('[data-respawn-more]',es?'Más equipo':'More equipment')
  write('[data-respawn-keep]',es?'Conservar equipo':'Keep gear')
  write('#respawn-shop-status',pending?(es?'Enviando…':'Submitting…'):status||'')
}
