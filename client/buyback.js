import {buybackRules,buybackSavings} from '../game/buyback.js'
import {returnCredits} from './return-armory.js'

const crest='<svg aria-hidden="true" viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 15a11 11 0 1 1 3 9M1.5 10.5 5 16l5-4"/><path fill="currentColor" stroke="none" d="m16 7 5 9-5-2-5 2zm-2 10 2-1 2 1v6l-2 2-2-2z"/></svg>'
export const buybackMarkup=`<section id="buyback" hidden>
  <button type="button" id="buyback-review" data-buyback-action aria-haspopup="dialog" aria-describedby="buyback-summary">${crest}<strong></strong><span></span></button>
  <p id="buyback-summary" tabindex="-1"></p><p id="buyback-status" role="status" tabindex="-1"></p>
  <dialog id="buyback-dialog" aria-labelledby="buyback-title" aria-describedby="buyback-saved buyback-terms buyback-order">
    <header>${crest}<span id="buyback-limit"></span></header>
    <h2 id="buyback-title"></h2><p id="buyback-saved"></p>
    <p id="buyback-terms"></p><p id="buyback-order"></p>
    <div class="buyback-actions"><button type="button" id="buyback-back" data-buyback-action></button>
      <button type="button" id="buyback-spend" data-buyback-action></button></div>
  </dialog>
</section>`

const {cost,delay,minSaved}=buybackRules
const same=(a,b)=>!!a&&!!b&&a.matchId===b.matchId&&a.owner===b.owner&&a.death===b.death
export function buybackLife(state,p){
  if(state?.variant!=='ancient-assault'||state.phase!=='live'||state.result||!state.matchId||
      state.delayed||!p||!(p.hp<=0)||!(p.deaths>0)||!p.buybackOffer)return null
  return {matchId:state.matchId,owner:p.id,death:p.deaths}
}
export function canBuyback(state,p,request){
  return same(buybackLife(state,p),request)&&!state.paused&&p.buybackOffer.ready===true&&
    !p.buyback&&buybackSavings(state.time,p.respawnAt)>=minSaved
}
export function buybackCopy(state,p,es=false){
  const life=buybackLife(state,p)
  if(!life)return null
  const t=(en,sp)=>es?sp:en
  const name=t('Buyback','Recompra')
  const price=returnCredits(cost,es?'es':'en')+' CR'
  const seconds=Math.floor(buybackSavings(state.time,p.respawnAt))
  const saving=t('Save '+seconds+' s','Ahorra '+seconds+' s')
  const paid=p.buyback?.death===p.deaths
  const reason=paid?'−'+price:
    ({
      used:t('Already used this match.','Ya la usaste en esta partida.'),
      aegis:t('Unavailable during Aegis reform.','No disponible durante la reforma de la Égida.'),
      late:t('Too late. Must save at least '+minSaved+' s.','Es tarde. Debes ahorrar al menos '+minSaved+' s.'),
      funds:t('Requires '+price+'.','Necesitas '+price+'.'),
      order:t('Check your queued gear and leave '+price+' for Buyback.','Revisa tu pedido y reserva '+price+' para la recompra.'),
    })[p.buybackOffer.reason]
  const once=t('Once per match','Una vez por partida')
  const destination=t('Fountain in '+delay+' s','Fuente en '+delay+' s')
  const forward=p.reinforcement?.destination&&p.reinforcement.destination!=='fountain'
  const terms=forward?
    t('This replaces your forward pad. You cannot switch back.','Sustituye tu puesto avanzado. No podrás volver a elegirlo.'):
    t('You cannot change pads after paying.','No podrás cambiar de puesto después de pagar.')
  return {life,name,price,once,paid,ready:canBuyback(state,p,life),reason,saving,destination,terms,
    summary:destination+' · '+saving+' · '+once,
    title:t('Return to the fountain?','¿Volver a la fuente?'),
    timing:t('Back in '+delay+' s','Regresas en '+delay+' s')+' · '+saving,
    orderText:p.queuedBuy?.length?t('Your queued gear stays on order.','Conservas el pedido de equipo.'):'',
    back:t('Cancel','Cancelar'),spend:t('Spend ','Gastar ')+price}
}

const write=(node,text)=>{if(node.textContent!==text)node.textContent=text}

// Review and spend are separate native controls. The confirmation is scoped
// to the exact match, seat and death, even if a reconnect replaces the DOM view.
export function createBuyback(id,send){
  const region=id('buyback'),review=id('buyback-review'),dialog=id('buyback-dialog')
  const back=id('buyback-back'),spend=id('buyback-spend'),status=id('buyback-status')
  const doc=region.ownerDocument,summary=id('buyback-summary')
  let current=null,reviewing=null,pending=null,failed=null,openedBy=null
  function dismiss(){
    reviewing=null
    if(dialog.open)dialog.close()
  }
  function paint(){
    const c=current
    const t=(en,sp)=>c.es?sp:en
    const allowed=c?.open&&c.ready&&c.connected&&!c.order&&!pending
    const focused=region.contains(doc.activeElement)
    if(!allowed||!same(reviewing,c?.life))dismiss()
    if(region.hidden!==!c?.open)region.hidden=!c?.open
    if(region.hidden)return
    if(region.lang!==t('en','es'))region.lang=t('en','es')
    if(review.hidden!==!c.ready)review.hidden=!c.ready
    if(review.disabled!==!allowed)review.disabled=!allowed
    write(review.querySelector('strong'),c.name)
    write(review.querySelector('span'),c.price)
    write(summary,c.paid?'':c.ready?c.summary:c.name+' · '+(c.reason||t('Unavailable','No disponible')))
    write(status,c.paid?c.name+' · '+c.reason:pending?t('Request sent…','Solicitud enviada…'):
      !c.ready?'':!c.connected?t('Waiting for connection…','Esperando conexión…'):
      c.order?t('Waiting for your order…','Esperando el pedido…'):
      failed?t('Buyback was not confirmed. Try again.','No se confirmó la recompra. Vuelve a intentarlo.'):'')
    region.toggleAttribute('data-paid',c.paid)
    // If the offer expires under the keyboard, land on the reason. A retry
    // becomes reachable in place once the host answers or the link returns.
    if(focused&&!allowed){
      const next=status.textContent?status:summary
      if(doc.activeElement!==next)next.focus()
    }else if(allowed&&(doc.activeElement===status||doc.activeElement===summary))review.focus()
    if(!c.ready)return
    write(id('buyback-limit'),c.name+' · '+c.once)
    write(id('buyback-title'),c.title)
    write(id('buyback-saved'),c.timing)
    write(id('buyback-terms'),c.terms)
    write(id('buyback-order'),c.orderText)
    write(back,c.back)
    write(spend,c.spend)
  }
  review.addEventListener('click',e=>{
    if(!current?.open||review.hidden||review.disabled||dialog.open)return
    reviewing=current.life
    openedBy=e.detail?{x:e.clientX,y:e.clientY,at:e.timeStamp}:null
    dialog.showModal()
    back.focus()
  })
  back.addEventListener('click',dismiss)
  dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
  doc.defaultView.addEventListener('blur',dismiss)
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden)dismiss()})
  spend.addEventListener('click',e=>{
    if(!e.isTrusted||!dialog.open||!same(reviewing,current?.life)||review.disabled||pending)return
    // If the dialog landed under a double click, the second press still
    // belongs to the opener. Keyboard and deliberate pointer moves are free.
    if(e.detail&&openedBy&&e.timeStamp-openedBy.at<500&&
       Math.hypot(e.clientX-openedBy.x,e.clientY-openedBy.y)<10)return
    const request=reviewing
    dismiss()
    const seq=send(request)
    if(Number.isSafeInteger(seq)&&seq>0){
      pending={...request,seq}
      failed=null
    }else failed=request
    paint()
  })
  function update(state,p,{es,open,connected,order}){
    const c=buybackCopy(state,p,es)
    if(pending&&!same(pending,c?.life))pending=null
    if(failed&&!same(failed,c?.life))failed=null
    if(pending&&(c.paid||state.ack>=pending.seq)){
      failed=c.paid?null:pending
      pending=null
    }
    current=c&&{...c,es,open,connected,order}
    paint()
  }
  function refused(matchId,seq){
    if(!pending||pending.matchId!==matchId||pending.seq!==seq)return false
    failed=pending
    pending=null
    paint()
    return true
  }
  return {update,dismiss,refused}
}
