import {markPost} from './map-preview.js'
import {rivalColumn} from '../game/siege-plan.js'
import {defenseObjective,pushObjective} from '../game/squad-orders.js'
import {laneLabel, laneNames} from './lane-map.js'

const label = (lane, es) => laneLabel(lane, es)
const clock = seconds => Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
const set = (el,value) => { if (el.textContent !== value) el.textContent=value }
const panels = new WeakMap()

export function siegeOrders(es) {
  const targets=laneNames.map(lane=>`<button type="button" data-siege-lane="${lane}"
    aria-pressed="false" aria-describedby="siege-intent">${label(lane,es)}</button>`).join('')
  const sources=laneNames.map(lane=>`<button type="button" data-siege-from="${lane}"
    aria-describedby="siege-intent" hidden></button>`).join('')
  return `<details id="siege-orders" hidden aria-labelledby="siege-title" class="map-decision" name="map-decision" data-decision="siege">
    <summary>
      <svg aria-hidden="true" viewBox="0 0 26 22" fill="none" stroke="currentColor" stroke-width="1.9">
        <path d="M2 2h4v4h5V2h4v4h5V2h4v8l-3 3H5l-3-3Z"/>
        <circle cx="7" cy="17" r="3"/><circle cx="19" cy="17" r="3"/><path d="M10 17h6"/>
      </svg>
      <strong id="siege-title"></strong>
      <time class="siege-clock" role="timer" aria-live="off"></time>
      <small data-answer-clock></small>
    </summary>
    <div class="decision-options">
    <p id="siege-intent" aria-live="polite"></p>
    <div class="siege-options" role="group" aria-label="${es?'Reforzar carril':'Reinforce lane'}">${targets}</div>
    <div class="siege-source" role="group" aria-labelledby="transfer-label" hidden>
      <strong id="transfer-label">${es?'Confirmar traslado':'Confirm transfer'}</strong>${sources}
    </div>
    <div class="siege-dispatch" role="status" aria-atomic="true" hidden>
      <span data-siege-ours></span><span data-siege-rival></span>
    </div>
    <div class="siege-answer" hidden>
      <div class="answer-heading"><strong data-answer-title></strong><time role="timer" aria-live="off"></time></div>
      <div><button type="button" data-answer="hold" aria-describedby="answer-note"><span></span><small></small></button><button type="button" data-answer="trade" aria-describedby="answer-note"><span></span><small></small></button></div>
      <small data-answer-note id="answer-note"></small>
    </div>
    </div>
  </details>`
}

function dispatch(row,own,launched,es) {
  if (!row) return ''
  const who=own ? (es?'Tu equipo':'Allies') : (es?'Rival':'Enemy')
  const when=launched ? (es?' en marcha':' marching') : ''
  if (row.applied===false)
    return who+(es?' · Carril lleno, traslado cancelado':' · Lane full, transfer canceled')
  return who+when+' · '+label(row.lane,es)+' ×2 · '+label(row.from,es)+' ×0'
}

// A draft stays local. The only network action is the final donor button,
// which includes the wave the player actually saw.
export function siegeOffer(plan,time,team,selected,es) {
  if (!plan || !Array.isArray(plan.orders) || !Array.isArray(plan.launched)) return null
  const {at,closesAt,wave}=plan, own=plan.orders[team], enemy=plan.orders[1-team]
  const open=Number.isSafeInteger(wave) && time<closesAt && !own
  const lane=open && laneNames.includes(selected)?selected:null
  const title=(es?'Asedio':'Siege')+(at==null?'':' · '+clock(at))
  const left=at==null?'':clock(Math.ceil(Math.max(0,(open?closesAt:at)-time)))
  const timer=left&&(open?(es?'Cierra en ':'Locks in '):(es?'Sale en ':'March in '))+left
  const messages=(side,pending)=>[dispatch(plan.launched[side],side===team,true,es),
    dispatch(pending,side===team,false,es)].filter(Boolean).join('\n')
  const ours=messages(team,own)
  const rival=messages(1-team,enemy)
  let hint=''
  if (at==null) hint=es?'Desde 32:00, asedio en todos los carriles.':'From 32:00, every lane gets siege.'
  else if (own) hint=es?'Orden pública y definitiva. Escolta el asedio.':'Both teams can see your order. Escort the pair.'
  else if (!open) hint=es?'Órdenes cerradas · Uno por carril.':'Orders closed · One per lane.'
  else if (!lane) hint=es?'Una máquina por carril. Elige dónde enviar dos. Ambos equipos verán la orden.':'One engine per lane. Pick a lane for two. Both teams see the order.'
  else hint=es?`${label(lane,es)} recibe dos. Elige el carril sin máquina. Orden pública y definitiva.`:
    `${label(lane,es)} gets two. Pick the lane that loses its engine. This is public and final.`
  return {open,lane,title,timer,left,ours,rival,hint,options:laneNames.filter(from=>lane && from!==lane).map(from=>({
    from,ping:'Siege '+lane+' '+from+' '+wave,
    text:(es?'Mover de ':'Move from ')+label(from,es),
    description:es?`Mover de ${label(from,es)} a ${label(lane,es)}. ${label(from,es)} se queda sin asedio. Confirmar orden pública.`:
      `Move from ${label(from,es)} to ${label(lane,es)}. ${label(from,es)} gets no siege. Confirm public order.`
  }))}
}

export function counterOptions(plan,time,team,structures,es,sockets=[]){
  const row=rivalColumn(plan,time,team)
  if(!row)return null
  const hold=defenseObjective(structures??[],team,row.lane,sockets)
  const trade=pushObjective({structures:structures??[],sockets},team,row.from)
  const hp=t=>t?.ancientMaxHp>0?(es?'Ancestro':'Ancient')+' · '+Math.ceil(t.ancientHp)+(es?' PV':' HP'):
    !t||!['tower','barracks'].includes(t.type)?(es?'Base rival':'Enemy base'):
    (t.tier===4?(es?'Interior':'Inner'):t.type==='tower'?'T'+t.tier:es?'Cuartel':'Barracks')+' · '+Math.ceil(t.hp)+(es?' PV':' HP')
  const close=clock(row.at+30),until=clock(row.at+50)
  return {
    title:(es?'Responder al asedio de ':'Answer the ')+clock(row.at)+(es?'':' siege'),
    posts:{hold:hp(hold),trade:hp(trade)},
    points:{hold,trade},left:clock(Math.max(0,Math.ceil(row.at+30-time))),
    hold:hold?(es?'Defender ':'Defend ')+label(row.lane,es):'',
    trade:(es?'Avanzar por ':'Push ')+label(row.from,es),
    note:es?'Solo equipo. Responde antes de '+close+'. Termina antes de '+until+'. Las máquinas no cambian de ruta.':
      'Team only. Call by '+close+'. Ends by '+until+'. Engines stay on course.',
    wave:row.wave
  }
}

function render(card,ui){
  const {plan,time,team,es}=ui
  const offer=siegeOffer(plan,time,team,ui.choice,es)
  card.hidden=!offer
  if (!offer) return
  const get=s=>card.querySelector(s)
  set(get('#siege-title'),offer.title)
  set(get('.siege-clock'),offer.timer)
  set(get('[data-siege-ours]'),offer.ours)
  set(get('[data-siege-rival]'),offer.rival)
  get('.siege-dispatch').hidden=!(offer.ours || offer.rival)
  const answer=counterOptions(plan,time,team,ui.structures,es,ui.sockets)
  const respond=es?'Responder':'Respond'
  set(get('[data-answer-clock]'),answer?respond+' · '+answer.left:'')
  if(ui.jump){
    const name=answer?respond:(es?'Asedio':'Siege')
    if(ui.jump.firstChild.nodeValue!==name+' ')ui.jump.firstChild.nodeValue=name+' '
    set(ui.jump.querySelector('time'),answer?.left??offer.left)
    ui.jump.toggleAttribute('data-urgent',!!answer)
  }
  get('.siege-answer').hidden=!answer
  if(answer){
    set(get('[data-answer-title]'),answer.title)
    set(get('.answer-heading time'),(es?'Quedan ':'Time left ')+answer.left)
    set(get('[data-answer-note]'),answer.note)
    for(const kind of ['hold','trade']){
      const button=get('[data-answer="'+kind+'"]')
      button.disabled=button.hidden=!answer[kind]
      if(answer[kind]){
        set(button.querySelector('span'),answer[kind])
        set(button.querySelector('small'),answer.posts[kind])
        const active=(ui.current?.siegeWave??ui.current?.wave)===answer.wave &&
          ui.current.kind===(kind==='hold'?'defend':'push')
        button.toggleAttribute('data-active',active)
        const caption=answer[kind]+' · '+answer.posts[kind]
        button.setAttribute('aria-label',caption+(active?(es?' · Orden actual':' · Current call'):''))
        markPost(button,answer.points[kind],caption)
      }
      button.dataset.ping='Counter '+kind+' '+answer.wave
    }
  }
  set(get('#siege-intent'),offer.hint)
  get('.siege-options').hidden=!offer.open
  get('.siege-source').hidden=!offer.lane
  for (const lane of laneNames) {
    const target=get('[data-siege-lane="'+lane+'"]')
    target.setAttribute('aria-pressed',String(lane===offer.lane))
    const button=get('[data-siege-from="'+lane+'"]')
    const source=offer.options.find(v=>v.from===lane)
    button.hidden=button.disabled=!source
    if (source) {
      set(button,source.text)
      button.dataset.ping=source.ping
      button.setAttribute('aria-label',source.description)
    } else button.removeAttribute('data-ping')
  }
}

export function syncSiegeOrders(host,state,me,es,current=null) {
  const card=host.querySelector('#siege-orders')
  if (!card) return
  let ui=panels.get(card)
  if (!ui) {
    ui={}
    panels.set(card,ui)
    ui.jump=host.querySelector('[data-siege-jump]')
    card.addEventListener('click',event=>{
      const button=event.target.closest('[data-siege-lane]')
      if (!button || card.hidden) return
      event.stopPropagation()
      ui.choice=button.dataset.siegeLane===ui.choice?null:button.dataset.siegeLane
      render(card,ui)
      card.scrollIntoView?.({block:'nearest'})
    })
  }
  const plan=state.phase==='live' && state.variant==='ancient-assault'?state.siegePlan:null
  const key=[state.matchId,me.id,me.team,me.deaths,plan?.wave].join('/')
  if (ui.key!==key || !plan || plan.orders?.[me.team]) ui.choice=null
  const tick=Math.floor(state.time)
  if (ui.key===key && ui.tick===tick && ui.es===es && ui.plan===plan && ui.structures===state.structures && ui.current===current && ui.sockets===state.sockets) return
  Object.assign(ui,{plan,key,time:state.time,team:me.team,tick,es,current,sockets:state.sockets,structures:state.structures})
  render(card,ui)
}
