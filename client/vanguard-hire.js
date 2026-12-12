import {laneLabel,laneNames} from './lane-map.js'
import {HIRE} from '../game/vanguard-hire.js'

const drafts=new WeakMap()
const set=(node,value)=>{if(node.textContent!==value)node.textContent=value}
const clock=t=>Math.floor(t/60)+':'+String(t%60).padStart(2,'0')
const money=(n,es)=>n.toLocaleString(es?'es-ES':'en-US')+' CR'

export function hireMarkup(es){
  return `<details id="hire-vanguard" class="map-decision hire-card" name="map-decision" data-decision="hire" hidden aria-labelledby="hire-title">
    <summary>
      <svg aria-hidden="true" viewBox="0 0 28 28" fill="currentColor">
        <path d="M3 8l6 4 5-9 5 9 6-4-2 11H5zM5 21h18v2H5z"/>
        <path d="M14 10l2.4 4-2.4 3-2.4-3z" fill="#30261a"/>
      </svg>
      <strong id="hire-title"></strong><time role="timer" aria-live="off"></time>
    </summary>
    <div class="decision-options">
    <p class="hire-regular"></p>
    <div class="hire-orders" role="status" aria-atomic="true"><span></span><span></span></div>
    <p class="hire-cost"></p>
    <div class="hire-lanes" role="group" aria-label="${es?'Carril de la vanguardia extra':'Extra Vanguard lane'}">
      ${laneNames.map(lane=>`<button type="button" data-hire-lane="${lane}" aria-pressed="false" aria-describedby="hire-terms"></button>`).join('')}
    </div>
    <p id="hire-terms"></p>
    <div class="hire-confirm"></div>
    </div>
  </details>`
}

export function hireView(state,me,es){
  const h=state.vanguardHire
  if(!h||state.variant!=='ancient-assault'||state.phase!=='live'||state.result||state.paused||
    state.delayed||me.hp<=0||me.connected===false||state.observerId!==me.id||
    state.time<h.at-HIRE.lead||state.time>=h.at+HIRE.report)return null
  const ours=h.teams[me.team],rival=h.teams[1-me.team],before=state.time<h.at
  const open=before&&!ours,regular=laneLabel(h.regular,es)
  const reserved=h.reserved??0,available=Math.max(0,(me.credits??0)-reserved)
  const short=Math.max(0,h.price-available)
  function order(row,own){
    if(!row)return ''
    const side=own?(es?'Aliados':'Allies'):(es?'Rival':'Enemy')
    const status=row.launched===false?(es?'Carril lleno · Reembolso':'Lane full · Refunded'):
      row.launched===true?(es?'En marcha':'Marching'):(es?'Confirmada':'Locked')
    return side+(row.launched===false?'':' +1')+' · '+laneLabel(row.lane,es)+' · '+status
  }
  return {
    title:open?(es?'Contratar vanguardia':'Hire a Vanguard'):(es?'Vanguardias':'Vanguards'),
    timer:before?Math.ceil(h.at-state.time)+' s':
      (ours??rival)?.launched?(es?'Salida':'Launched'):(es?'Resultado':'Result'),
    regular:clock(h.at)+' · '+(es?'Una por equipo en ':'One per team on ')+regular,
    ours:order(ours,true),rival:order(rival,false),
    cost:open?money(h.price,es)+(short?'':' · '+money(available-h.price,es)+(es?' libres':' left')):'',
    terms:!open?'':short?(es?'Faltan ':'Need ')+money(short,es)+(es?'':' more')+
      (reserved?' · '+money(reserved,es)+(es?' reservados para equipo':' reserved for gear'):''):
      (es?'Ambos equipos ven la orden final.':'Both teams see the final order.'),
    open,affordable:open&&!short,at:h.at,price:h.price,
    lanes:laneNames.map(lane=>({lane,label:laneLabel(lane,es)+(lane===h.regular?' ×2':'')}))
  }
}

function paint(card,ui){
  const {view,es}=ui
  card.hidden=!view
  const confirm=card.querySelector('.hire-confirm')
  if(!view){confirm.replaceChildren();return}
  const get=s=>card.querySelector(s)
  set(get('#hire-title'),view.title)
  set(get('time'),view.timer)
  set(get('.hire-regular'),view.regular)
  const orders=get('.hire-orders')
  set(orders.firstChild,view.ours)
  set(orders.lastChild,view.rival)
  set(get('.hire-cost'),view.cost)
  set(get('#hire-terms'),view.terms)
  get('.hire-lanes').hidden=!view.open
  let selected
  for(const option of view.lanes){
    const button=get('[data-hire-lane="'+option.lane+'"]')
    set(button,option.label)
    button.disabled=!view.affordable
    const picked=option.lane===ui.choice
    if(picked)selected=option
    if(button.getAttribute('aria-pressed')!==String(picked))button.setAttribute('aria-pressed',String(picked))
  }
  // Replace the spending control whenever the price, lane or launch changes.
  // Releasing a held click must never buy a different order.
  if(!selected||!view.affordable){confirm.replaceChildren();return}
  if(confirm.firstChild?.dataset.hireVanguard===selected.lane)return
  const button=card.ownerDocument.createElement('button')
  button.type='button'
  button.dataset.hireVanguard=selected.lane
  button.dataset.hireAt=String(view.at)
  button.setAttribute('aria-describedby','hire-terms')
  button.textContent=(es?'Confirmar':'Confirm')+' · '+selected.label+' · '+money(view.price,es)
  confirm.replaceChildren(button)
}

export function syncHire(host,state,me,es){
  const card=host.querySelector('.hire-card')
  if(!card)return
  let ui=drafts.get(card)
  if(!ui){
    ui={}
    drafts.set(card,ui)
    card.addEventListener('click',event=>{
      const lane=event.target.closest('[data-hire-lane]')
      if(!lane)return
      event.stopPropagation()
      if(!ui.view?.affordable||host.hidden)return
      ui.choice=ui.choice===lane.dataset.hireLane?null:lane.dataset.hireLane
      paint(card,ui)
      card.scrollIntoView({block:'nearest'})
    })
  }
  const view=host.hidden?null:hireView(state,me,es)
  const key=view&&[state.matchId,me.id,me.team,me.deaths,view.at,view.price,es].join('/')
  if(key!==ui.key||!view?.affordable)ui.choice=null
  if(!view&&!ui.view)return
  Object.assign(ui,{view,key,es})
  paint(card,ui)
}
