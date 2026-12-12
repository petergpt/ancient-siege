import { guardType } from '../game/home-guard.js'
import { siegeOrders, syncSiegeOrders } from './siege-orders.js'
import { defenseObjective, pushObjective } from '../game/squad-orders.js'
import { replyMarkup, syncReplies } from './squad-replies.js'
import { laneDanger, dangerText } from './map-danger.js'
import { LIMIT, LANDMARKS } from '../game/map.js'
import { CAMP_REWARDS } from '../game/encounters.js'
import { assaultRewards } from '../game/hero-talents.js'
import { bannerEffect, campPreview, queuedBanners } from './camp-banner.js'
import { projectLane, laneLabel, laneNames, orderLanes, laneReport, activeOrder } from './lane-map.js'
import { matchClockValue } from './tower-race-hud.js'

import { bindPreview, markPost, syncPreview } from './map-preview.js'
import { rallyMarkup, syncRally } from './wave-rally.js'
import { hireMarkup, syncHire } from './vanguard-hire.js'
import { syncMapDecisions } from './map-decisions.js'

export function mapOrders(es,state) {
  const lanes=orderLanes(state)
  const buttons=lanes.map(lane=>{
    const path={top:'M4 22 V5 H21',mid:'M4 22 L21 5',bottom:'M4 22 H21 V5'}[lane]
    return `<div class="lane-options" role="group" aria-label="${laneLabel(lane,es)}">
      <div class="lane-name">
        <svg aria-hidden="true" viewBox="0 0 26 26" fill="none" stroke="currentColor">
          <rect x="4" y="5" width="17" height="17" opacity=".35"/><path d="${path}" stroke-width="2.5"/>
          <path d="M17 5h4v4" stroke-width="3"/></svg>
        <strong>${laneLabel(lane,es)}</strong>
        <span class="lane-meter" aria-hidden="true"><i></i><i></i></span>
      </div>
      <button type="button" data-lane-hold="${lane}" data-ping="Defend ${lane}" hidden>
        <span class="lane-call">${es?'Defender':'Defend'}</span><small></small><b></b>
      </button>
      <button type="button" data-lane-order="${lane}" data-ping="${laneLabel(lane,false)} lane">
        <span class="lane-call"></span><small></small><b></b>
      </button>
    </div>`
  }).join('')
  return `<section id="map-orders" hidden>
    <div class="lane-command">
      <div class="map-orders-heading">
        <h3>${es?'Órdenes':'Orders'}</h3>
        <span class="order-audience">${es?'Solo equipo':'Team only'}</span>
        <button type="button" id="recap-jump" aria-controls="siege-recap" hidden>${es?'Balance':'Recap'} <span aria-hidden="true">↓</span></button>
      </div>
      <div class="map-jumps">
        <button type="button" data-orders-top aria-controls="map-orders" aria-label="${es?'Volver a las órdenes':'Back to lane orders'}" title="${es?'Volver a las órdenes':'Back to lane orders'}">
          <svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3h14M4 12l6-6 6 6M10 7v11"/></svg>
        </button>
        <button type="button" data-siege-jump data-map-jump="siege" aria-controls="siege-orders" hidden>${es?'Asedio':'Siege'} <time></time></button>
        <button type="button" data-map-jump="hire" aria-controls="hire-vanguard" hidden>${es?'Contratar':'Hire'} <time></time></button>
        <button type="button" data-map-jump="bell" aria-controls="river-bell" hidden>${es?'Campana':'Bell'} <time></time></button>
      </div>
      <div class="lane-grid">
        <div class="lane-head" aria-hidden="true">
          <span>${es?'Carril':'Lane'}</span>
          <span>${es?'Defender':'Defend'}</span>
          <span>${es?'Avanzar':'Push'}</span>
        </div>
        ${buttons}
      </div>
      <div class="my-road" hidden>
        <strong>${es?'Mi ruta':'My route'}</strong>
        <small id="map-road-hint">${es?'Corre y fija. Repite para soltar.':'Run and pin. Select again to unpin.'}</small>
        <div>${lanes.map(lane=>`<button type="button" data-my-road="${lane}" aria-pressed="false" aria-describedby="map-road-hint">${laneLabel(lane,es)}</button>`).join('')}</div>
      </div>
      <button type="button" data-ping="Group up">
        <svg aria-hidden="true" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="13" cy="13" r="6"/><path d="M13 2v6m0 10v6M2 13h6m10 0h6"/></svg>
        ${es?'Reagruparse':'Group up'}
      </button>
      ${rallyMarkup(es)}
      ${replyMarkup(es)}
    </div>
    ${siegeOrders(es)}
    ${hireMarkup(es)}
  </section>`
}

const text=(el,value)=>{if(el.textContent!==value)el.textContent=value}
const percent=t=>Math.round(t*100)+'%'
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
const sends='[data-ping],[data-squad-reply],[data-hire-vanguard]'
const links=new WeakMap()
const refreshHover=new WeakMap()

// Use the same receipt freshness as the field controls. A stale click cannot
// send an order, dismiss its draft or turn into a delayed action on reconnect.
export function bindOrderLink(controls,ready,es){
  const note=controls.closest('.tactical-board').querySelector('#map-link')
  const link={ready,es,note,attempted:false}
  links.set(controls,link)
  // A paid confirmation held through a link interruption needs a fresh
  // press even if a new snapshot arrives just before release.
  const remember=event=>{
    const button=event.target.closest('[data-hire-vanguard]')
    link.purchase=button?{button,blocked:!ready()}:null
  }
  controls.addEventListener('pointerdown',remember,true)
  controls.addEventListener('keydown',event=>{
    if(!event.repeat&&['Space','Enter','NumpadEnter'].includes(event.code))remember(event)
  },true)
  controls.addEventListener('click',event=>{
    const button=event.target.closest(sends)
    if(!button)return
    const held=link.purchase
    link.purchase=null
    if(ready()&&!(held?.button===button&&held.blocked)){
      link.attempted=false
      return
    }
    event.preventDefault()
    event.stopPropagation()
    link.attempted=true
    syncOrderLink(controls)
  },true)
}

export function syncOrderLink(controls){
  const link=links.get(controls)
  if(!link)return
  const {es,note}=link
  const waiting=!controls.hidden&&!controls.inert&&!link.ready()
  if(waiting&&link.purchase)link.purchase.blocked=true
  for(const button of controls.querySelectorAll(sends)){
    if(waiting){
      if(!button.hasAttribute('aria-disabled'))button.setAttribute('aria-disabled','true')
    }else button.removeAttribute('aria-disabled')
  }
  const message=waiting?(es?'Esperando datos de la partida. Órdenes en pausa.':'Waiting for match data. Orders are on hold.'):
    !controls.hidden&&!controls.inert&&link.attempted?(es?'Datos actualizados. Vuelve a dar la orden.':'Match updated. Give the order again.'):''
  text(note,message)
}

function currentCall(button,active){
  button.toggleAttribute('data-active',!!active)
  if(active)button.setAttribute('aria-current','true')
  else button.removeAttribute('aria-current')
}

function postParts(post,es){
  if(!post)return []
  if(post.ancientMaxHp>0)return [es?'Ancestro':'Ancient',Math.ceil(post.ancientHp)+(es?' PV':' HP')]
  if(post.type!=='tower'&&post.type!=='barracks')return [es?'Ancestro':'Ancient']
  const name=post.tier===4?(es?'Interior':'Inner'):post.type==='tower'?'T'+post.tier:es?'Cuartel':'Barracks'
  return [name,Math.ceil(post.hp)+(es?' PV':' HP')]
}

export function postDetail(post,es){
  return postParts(post,es).join(' · ')
}

export function attackStatus(post,es){
  // In Assault, losing both inner towers exposes the Ancient. A live wave
  // must still open its shield, including after the first fracture.
  if(post?.shieldOpen || (post?.exposed && !post.ancientPhase))return {open:true,text:es?'Abierto':'Open'}
  if(post?.ancientAwaitingWave)return {open:false,text:es?'Otra oleada':'New wave'}
  return {open:false,text:post?.exposed?(es?'Escudo':'Shield up'):''}
}

function action(button,post,verb,name,status,detail,es,banners){
  const parts=postParts(post,es),hp=parts.join(' · ')
  const max=post?.ancientMaxHp??post?.maxHp,hpNow=post?.ancientHp??post?.hp
  const damaged=max>0&&hpNow<max
  button.toggleAttribute('data-damaged',damaged)
  if(damaged){
    const health=percent(hpNow/max)
    if(button.style.getPropertyValue('--health')!==health)button.style.setProperty('--health',health)
  }
  text(button.querySelector('.lane-call'),verb)
  const target=button.querySelector('small')
  if(target.dataset.post!==hp){
    target.dataset.post=hp
    target.replaceChildren(...parts.map(part=>{
      const span=button.ownerDocument.createElement('span')
      span.textContent=part
      return span
    }))
  }
  text(button.querySelector('b'),status)
  const caption=[verb+' '+name,hp,status,banners&&bannerEffect(banners,es)].filter(Boolean).join(' · ')
  const label=caption+' · '+detail
  if(button.title!==label){
    button.title=label
    button.setAttribute('aria-label',label)
  }
  markPost(button,post,caption)
}

export function syncMapOrders(el,state,me,es,travel,followKey) {
  if(!el)return
  const time=el.ownerDocument.getElementById('map-time')
  if(time)text(time,state.phase==='live'?clock(Math.max(0,matchClockValue(state))):'')
  const eligible=['practice','unranked','private'].includes(state.mode) && !state.result && !state.paused &&
    !state.lesson && !state.range && !me.bot && me.connected!==false
  const enabled=eligible&&['live','assembly'].includes(state.phase)&&me.hp>0&&state.observerId===me.id
  const waiting=eligible&&state.phase==='live'&&!!state.towerRace&&me.hp<=0&&!state.delayed
  const visible=enabled||waiting
  if(el.hidden===visible)el.hidden=!visible
  if(el.inert!==waiting)el.inert=waiting
  syncHire(el,state,me,es)
  if(!visible){refreshHover.get(el)?.();syncPreview(el,'');syncOrderLink(el);syncMapDecisions(el,state,me,es);return}
  // The host accepts squad calls only while alive. Keep their positions during
  // a race respawn, using public tower info without the followed ally's reports.
  if(waiting){
    const {time,phase,variant,singleLane,structures,matchId}=state
    state={time,phase,variant,singleLane,structures,matchId,players:[me],creeps:[],field:[]}
  }
  text(el.querySelector('.order-audience'),waiting?(es?'Al volver':'On return'):(es?'Solo equipo':'Team only'))
  const opening=state.phase==='assembly'
  const roads=el.querySelector('.my-road')
  if(roads){
    roads.hidden=opening||!travel
    const pinned=travel?.pinned(state,me)
    for(const button of roads.querySelectorAll('[data-my-road]')){
      const active=String(button.dataset.myRoad===pinned)
      if(button.getAttribute('aria-pressed')!==active)button.setAttribute('aria-pressed',active)
    }
  }
  const explicit=!opening&&state.variant==='ancient-assault'
  el.toggleAttribute?.('data-camp-orders',explicit)
  const order=activeOrder(state,me.team)
  const route=state.counterRoute?.until>state.time?state.counterRoute:null
  const current=order||route
  text(el.querySelector('h3'),opening?(es?'Carril inicial':'Opening lane'):(es?'Órdenes':'Orders'))
  const group=el.querySelector('[data-ping="Group up"]')
  group.hidden=opening
  currentCall(group,order?.kind==='group')
  syncReplies(el,order,me,state.players,es,state.time,route)
  syncRally(el,state,me,order,es,followKey,travel)
  syncSiegeOrders(el,state,me,es,route||order)
  syncMapDecisions(el,state,me,es)
  const lanes=laneReport(state,me.team)
  const threats=laneDanger(state,me,lanes)
  const structures=state.structures??[], sockets=state.sockets??[]
  for(const row of lanes){
    const name=laneLabel(row.lane,es)
    const threat=threats.find(t=>t.tower.lane===row.lane)
    const button=el.querySelector('[data-lane-order="'+row.lane+'"]')
    const hold=el.querySelector('[data-lane-hold="'+row.lane+'"]')
    const home=defenseObjective(structures,me.team,row.lane,explicit?sockets:undefined)
    const base=explicit&&guardType(home)
    const exposed=base?home.shieldOpen:row.defend
    const away=pushObjective({structures,sockets},me.team,row.lane)
    const guarded=!!(explicit&&home)
    const selected=current?.lane===row.lane
    hold.hidden=!guarded
    button.parentElement.toggleAttribute('data-split',guarded)
    const signal=explicit?'Push '+row.lane:laneLabel(row.lane,false)+' lane'
    if(button.dataset.ping!==signal)button.dataset.ping=signal
    button.toggleAttribute('data-default-hold',guarded&&!!(exposed||threat?.incoming))
    const towers=row.standing.map(t=>t?4-t.tier:0)
    const count=(es?'Torres':'Towers')+' · Radiant '+towers[0]+' / Dire '+towers[1]
    const defend=exposed?(es?'Expuesto':'Exposed'):threat?.incoming?(es?'Oleada':'Incoming'):''
    const attack=attackStatus(away,es)
    if(guarded){
      action(hold,home,es?'Defender':'Defend',name,defend,
        base?(es?'Pide apoyo en esta entrada':'Call allies to guard this entrance'):count,es)
      hold.toggleAttribute('data-threat',!!exposed)
      hold.toggleAttribute('data-incoming',!!threat?.incoming)
      currentCall(hold,selected&&current.kind==='defend'&&(!current.home||current.home.id===home.id))
    }
    const autoHold=!explicit&&!opening&&row.defend
    const call=opening?(es?'Elegir':'Choose'):autoHold?(es?'Defender':'Defend'):(es?'Avanzar':'Push')
    action(button,opening?null:autoHold?home:away,call,name,opening?'':autoHold?defend:attack.text,
      !explicit&&threat?dangerText(threat,es,true)+' · '+count:count,es,state.campBanners?.[row.lane])
    button.toggleAttribute('data-threat',autoHold)
    button.toggleAttribute('data-breached',!opening&&!row.standing[me.team])
    button.toggleAttribute('data-incoming',!explicit&&!!threat?.incoming)
    button.toggleAttribute('data-open',!opening&&!autoHold&&attack.open)
    currentCall(button,selected&&!current.rally&&(!explicit||current.kind==='push') ||
      (opening&&state.lanePlans?.some(p=>p.actor===me.id&&p.lane===row.lane)))
    const meter=button.parentElement.querySelector('.lane-meter')
    const split=percent(row.split/row.road.length)
    if(meter.style.getPropertyValue('--front')!==split)meter.style.setProperty('--front',split)
    for(const team of [0,1]){
      const tip=row.fronts[team], marker=meter.children[team]
      marker.hidden=!tip
      if(tip)marker.style.left=percent(tip.distance/row.road.length)
    }
  }
  const help=state.singleLane?(es?'Las oleadas van por el centro. Flanquea por los lados.':'Waves push Mid. Use the side roads to flank.'):
    opening?(es?'Elige tu carril inicial en el mapa o en la lista.':'Pick your opening lane on the map or in the list.'):
    explicit?queuedBanners(state.campBanners,es)||(state.time<60?
      (es?'Pulsa una bandera. Desde 1:00, despeja el campamento para reforzar su carril.':'Mark a gold flag. From 1:00, clear the camp to boost its lane.'):
      (es?'Pulsa un carril o una bandera. Despeja campamentos para reforzar oleadas.':'Click to call a lane or mark a camp. Clear camps to boost waves.')):
    (es?'Pulsa un carril para dar una orden al equipo.':'Select a lane to send a team order.')
  refreshHover.get(el)?.()
  syncPreview(el,waiting?'':threats.length?dangerText(threats[0],es):help)
  syncOrderLink(el)
}

const camps = LANDMARKS.filter(s=>s.kind==='camp')
const campLabels = {
  en:{small:'Small camp',medium:'Medium camp',hard:'Hard camp',ancient:'Ancient camp'},
  es:{small:'Campamento pequeño',medium:'Campamento mediano',hard:'Campamento difícil',ancient:'Campamento ancestral'}
}

// Only select a lane when its line is unambiguous. The shared Ancient at
// either end of all three roads should never silently issue a random order.
export function mapTarget(x,z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null
  const camp = camps.find(c=>Math.hypot(c.x-x,c.z-z)<3.4)
  if (camp) return {camp}
  const hits = laneNames.filter(lane=>projectLane(lane,x,z).offset2<5.5**2)
  return hits.length===1 ? {lane:hits[0]} : null
}

export function bindMapOrders(canvas,controls,es,selectCamp) {
  const key=canvas.closest?.('.tactical-board')?.querySelector('.map-supply-guide')
  if (key) {
    const scale=document.createElement('span')
    scale.className='map-vision-key'
    for (const label of (es?['Visible','Explorado','Sin explorar']:['In sight','Explored','Unseen'])) {
      const swatch=document.createElement('span')
      swatch.textContent=label
      scale.appendChild(swatch)
    }
    key.appendChild(scale)
  }
  const preview=bindPreview(canvas,controls)
  const canMark=()=>selectCamp&&controls.hasAttribute('data-camp-orders')
  let previous,pointedLane
  function target(event) {
    const box=canvas.getBoundingClientRect()
    const world = f=>(f-.5)*LIMIT*2/.93
    return controls.hidden || controls.inert ? null : mapTarget(
      world((event.clientX-box.left)/box.width),world((event.clientY-box.top)/box.height))
  }
  function button(hit) {
    const row=hit?.lane && controls.querySelector('[data-lane-order="'+hit.lane+'"]')
    return row?.hasAttribute?.('data-default-hold')?controls.querySelector('[data-lane-hold="'+hit.lane+'"]'):row
  }
  function hover(hit) {
    pointedLane=hit?.lane
    const next=button(hit)
    if (next!==previous) {
      previous?.removeAttribute('data-hover')
      next?.setAttribute('data-hover','')
      previous=next
    }
    const pin=hit?.camp&&canMark()
    canvas.style.cursor=next||pin?'pointer':hit?.camp?'help':''
    if (hit?.camp) {
      const tier=hit.camp.tier, reward=CAMP_REWARDS[tier]
      const name=campLabels[es?'es':'en'][tier]
      if(pin)markPost(canvas,hit.camp,name+' · '+reward.credits+' CR · '+assaultRewards.camp+' XP · '+campPreview(hit.camp,es))
      canvas.title=pin?'':name+(es?' · Ayuda cerca para ganar hasta ':' · Nearby contributors earn up to ')+reward.credits+' CR + '+reward.heal+(es?' PV':' HP')
    } else {
      canvas.title=next?.title??''
    }
    preview(pin?canvas:next)
  }
  // The default lane action can change under a stationary pointer when a
  // wave arrives. Keep its highlight and destination aligned with the click.
  refreshHover.set(controls,()=>{
    if(pointedLane)hover(controls.hidden||controls.inert?null:{lane:pointedLane})
  })
  controls.addEventListener?.('focusin',()=>{if(pointedLane)hover(null)})
  canvas.addEventListener('pointermove',e=>hover(target(e)))
  canvas.addEventListener('pointerleave',()=>hover(null))
  canvas.addEventListener('click',e=>{
    const hit=target(e)
    if(hit?.camp&&canMark())selectCamp(hit.camp)
    else button(hit)?.click()
  })
}
