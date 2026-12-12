import {laneObjective} from '../game/squad-orders.js'
import {nextVanguard,VANGUARD} from '../game/vanguard.js'
import {rallyNumber,rallyPoint,joinedRally} from '../game/wave-rally.js'
import {runSeconds} from '../game/fountain-run.js'
import {FOUNTAINS} from '../game/map.js'
import {sprintTime} from './return-destinations.js'
import {laneLabel,laneNames,orderLanes,projectLane} from './lane-map.js'
import {markPost} from './map-preview.js'
import {rallyTower,atTowerEdge} from './lane-travel.js'

const set=(el,s)=>{if(el.textContent!==s)el.textContent=s}
const metres=(a,b)=>Math.ceil(Math.hypot(a.x-b.x,a.z-b.z))+' m'

export function rallyMarkup(es){
  return `<div class="vanguard-offer" hidden></div><details class="wave-rally" hidden>
    <summary><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 22V3l14 4-14 5M2 21h7M13 13l4 4 4-4m-8 5 4 4 4-4"/></svg>${es?'Reunirse con una oleada':'Rally on a wave'}</summary>
    <p>${es?'Elige una oleada para reemplazar la orden de equipo. La marca sigue a la tropa aunque caigas.':'Pick a wave to replace the squad order. The marker follows your troops even if you fall.'}</p>
    <div class="rally-options"></div>
  </details><div class="rally-report" hidden><strong></strong><span></span></div>`
}

export function rallyOptions(state,me){
  const groups=new Map()
  for(const c of state.creeps??[]){
    if(c.team!==me.team||c.hp<=0||!orderLanes(state).includes(c.lane))continue
    const rally=rallyNumber(c)
    if(!Number.isSafeInteger(rally)||rally<=0)continue
    const key=c.lane+'-'+rally
    if(!groups.has(key))groups.set(key,{key,lane:c.lane,rally,units:[]})
    groups.get(key).units.push(c)
  }
  return [...groups.values()].sort((a,b)=>a.rally-b.rally||laneNames.indexOf(a.lane)-laneNames.indexOf(b.lane))
}

function escortTotal(stats,es){
  return (es?'Máximo de aliados a 10 m de la oleada':'Peak allies within 10 m of the wave')+' · '+stats.peak
}
function resultText(stats,es){
  return (es?'Daño del equipo a torres T1–T3':'Team damage to T1–T3 towers')+' · '+stats.lost+' · '+escortTotal(stats,es)
}
export function rallyResult(last,es){
  const reason=(es?{lost:'Sin tropas',time:'Fin del plazo',changed:'Nueva orden',ended:'Fin de la reunión'}:
    {lost:'No troops left',time:'Time up',changed:'Order changed',ended:'Rally ended'})[last.reason]
  const lane=laneLabel(last.lane,es)+' '+(es?'oleada ':'wave ')+last.rally
  return {
    title:lane+' · '+(es?'Daño del equipo a T1–T3':'Team damage to T1–T3')+' · '+last.lost,
    body:escortTotal(last,es)+' · '+reason+' ('+(last.seconds||'<1')+' s)',
    hint:es?'Incluye a los bots y todo el daño a las torres del carril durante la reunión.':'Includes bots and all damage to enemy lane towers during the rally.'
  }
}
function approach(state,me,order,es){
  const gap=Math.hypot(me.x-order.x,me.z-order.z)
  if(gap<=6)return es?'Ya estás con la oleada.':'You’re with the wave.'
  const a=projectLane(order.lane,me.x,me.z),b=projectLane(order.lane,order.x,order.z)
  // Only estimate along this lane. From another lane the route may use a
  // very different crossing. Avoid suggesting a precise interception time.
  const home=FOUNTAINS[me.team]
  if(a.offset2>18**2&&Math.hypot(me.x-home.x,me.z-home.z)>20)return ''
  const seconds=runSeconds(Math.max(1,Math.abs(a.distance-b.distance)+Math.sqrt(a.offset2)-6),sprintTime(state,me))
  return '~'+seconds+(es?' s hasta la posición actual.':' s to its current position.')
}

export function rallyGuidance(state,me,order,es,key,travel){
  const tower=rallyTower(state,me.team,order)
  const guide=tower?(es?'Oleada bajo una torre rival.':'Wave under an enemy tower.'):approach(state,me,order,es)
  let steps
  if(!joinedRally(state,me))steps=es?'Únete para seguir a esta tropa.':'Join to follow these troops.'
  else if(travel?.preference||travel?.pinned(state,me)&&!travel.choice(state,me)?.rally)
    steps=es?'Tu ruta personal tiene prioridad. Bórrala para volver a la oleada.':'Your personal route takes priority. Clear it to rejoin the wave.'
  else if(atTowerEdge(me,tower))
    steps=es?'Desde aquí avanzas por tu cuenta.':'Take over here to go farther.'
  else if(travel?.rally)
    steps=tower?(es?'La marcha se detendrá antes de entrar en alcance.':'Your run will stop outside tower range.'):
      travel.escorting?(es?'Sigues a la oleada hasta que haya peligro.':'Following the wave until danger.'):
      (es?'Al llegar, pulsa de nuevo para escoltar.':'Press again after arrival to escort.')
  else if(!key)steps=es?'Asigna una tecla para seguir el carril.':'Bind Follow lane to run.'
  else if(tower)steps=es?'Pulsa '+key+' para acercarte. La marcha se detiene antes de entrar en alcance.':
    'Press '+key+' to approach. The run stops outside tower range.'
  else if(travel?.canEscort?.(state,me))
    steps=es?'Pulsa '+key+' para escoltar hasta que haya peligro. Repite para parar.':
      'Press '+key+' to escort until danger. Press again to stop.'
  else steps=es?'Cierra el mapa y pulsa '+key+' para ir. Al llegar, repite para escoltar.':
    'Close the map and press '+key+' to meet them. Press again after arrival to escort.'
  return [guide,steps].filter(Boolean).join(' ')
}

export function rallyRunLabel(state,me,order,es,travel){
  const tower=rallyTower(state,me.team,order)
  if(tower)return atTowerEdge(me,tower)?'':(es?'Hasta el límite de la torre':'Run to tower edge')
  const escort=travel?.canEscort?.(state,me)
  return (escort?(es?'Escoltar oleada ':'Escort wave '):(es?'Ir a la oleada ':'Meet wave '))+order.rally+' · '+laneLabel(order.lane,es)
}

// Only public launch times and living members of our own team are eligible.
// Keep an active squad invitation in place until the player responds.
export function vanguardShortcut(state,me,es){
  if(!['ancient-assault','tower-race'].includes(state.variant)||state.phase!=='live'||
    state.result||state.paused||state.delayed||me.hp<=0||me.id!==state.observerId)return ''
  const at=state.time-state.time%60
  if(at<60||state.time-at>=15)return ''
  const leader=state.creeps?.find(c=>c.team===me.team&&c.vanguard&&c.hp>0&&orderLanes(state).includes(c.lane)&&rallyNumber(c)===at/30+1)
  if(!leader)return ''
  return (es?'Escolta · Vanguardia':'Escort · Vanguard')+(state.singleLane?'':' '+laneLabel(leader.lane,es))
}

export function hireShortcut(state,me,es){
  const hire=state.vanguardHire
  if(!hire||state.phase!=='live'||state.result||state.paused||state.delayed||me.hp<=0||me.id!==state.observerId)return ''
  const ours=hire.teams[me.team],time=hire.at-state.time
  if(time<=-6)return ''
  if(ours?.launched===false)return es?'Carril lleno · Reembolso':'Lane full · Refunded'
  if(ours)return (es?'+1 Vanguardia · ':'+1 Vanguard · ')+laneLabel(ours.lane,es)
  if(time<=0||me.credits-(hire.reserved??0)<hire.price)return ''
  return (es?'Contratar vanguardia':'Hire Vanguard')+' · '+Math.ceil(time)+' s'
}

export function vanguardOffer(state,me,order){
  if(state.phase!=='live'||state.result||order?.actor||order?.call||state.counterRoute?.until>state.time)return
  const hire=state.vanguardHire
  if(hire&&hire.at>state.time)return
  const race=state.variant==='tower-race'
  if(!race&&state.variant!=='ancient-assault')return
  let leader
  for(const c of state.creeps??[]){
    if(c.team!==me.team||!c.vanguard||c.hp<=0||!orderLanes(state).includes(c.lane))continue
    if(!leader||rallyNumber(c)>rallyNumber(leader)||
      rallyNumber(c)===rallyNumber(leader)&&c.lane===hire?.teams[me.team]?.lane)leader=c
  }
  if(leader)return {lane:leader.lane,rally:rallyNumber(leader),leader,race}
  const next=nextVanguard(state.time,state.variant,state.singleLane)
  if(next&&next.at-state.time<=15)return {lane:next.lane,seconds:Math.ceil(next.at-state.time)}
}

function syncChampion(el,state,me,order,es){
  const slot=el.querySelector('.vanguard-offer')
  if(!slot)return
  const offer=vanguardOffer(state,me,order)
  slot.hidden=!offer
  if(!offer){if(slot.firstChild)slot.replaceChildren();return}
  const {lane,rally,leader,race,seconds}=offer
  const call=state.squadCall?.call??0
  const key=[lane,rally,race,call,es].join(':')
  let row=slot.firstChild
  if(!row||row.dataset.key!==key){
    row=el.ownerDocument.createElement(leader?'button':'div')
    row.dataset.key=key
    if(leader){
      row.type='button'
      if(race)row.dataset.ping=laneLabel(lane,false)+' lane'
      else Object.assign(row.dataset,{squadReply:'rally',call:String(call),rally:String(rally),lane})
    }
    row.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6l5 4 4-8 4 8 5-4-2 11H5zM5 19h14v2H5z"/></svg><b></b><small></small><span></span>'
    slot.replaceChildren(row)
  }
  const name=laneLabel(lane,es)
  // Race sends a suggested lane call. Its destination changes to our own
  // tower while that lane is exposed. Assault always follows the wave.
  const objective=leader&&race?laneObjective(state,me.team,lane):null
  const defend=objective?.kind==='defend'
  const action=!leader?'':!race?(es?'Reunirse · ':'Rally · '):defend?
    (es?'Defender · ':'Defend · '):(es?'Avanzar · ':'Push · ')
  const title=action+(es?'Vanguardia ':'Vanguard ')+name
  set(row.children[1],title)
  set(row.children[2],leader?metres(me,leader):seconds+' s')
  set(row.lastChild,(defend?(es?'Protege la torre. Rival · ':'Hold the tower. Enemy bounty · '):
    (es?'Escolta a la tuya. Rival · ':'Escort yours. Enemy bounty · '))+VANGUARD.bounty+' CR')
  const caption=(es?'Escolta a tu vanguardia. Derrota a la rival para compartir ':'Escort yours. Stop the enemy Vanguard to share ')+VANGUARD.bounty+' CR.'
  if(row.title!==caption)row.title=caption
  if(leader)markPost(row,objective?.point??leader,title+' · '+caption)
}

export function syncRally(el,state,me,order,es,followKey,travel){
  const box=el.querySelector('.wave-rally')
  if(!box)return
  const enabled=state.phase==='live'&&state.variant==='ancient-assault'
  syncChampion(el,state,me,order,es)
  box.hidden=!enabled
  const replies=el.querySelector('.squad-replies')
  const active=enabled&&order?.rally
  if(active&&box.dataset.call!==String(order.call))box.open=false
  box.dataset.call=active?String(order.call):''
  const report=el.querySelector('.rally-report'),last=state.rallyReport
  report.hidden=!enabled||!!active||!last
  if(!report.hidden){
    const result=rallyResult(last,es)
    set(report.firstChild,result.title)
    report.title=result.hint
    set(report.lastChild,result.body)
  }
  const detail=replies.querySelector('.rally-detail')
  detail.hidden=!active
  if(active){
    set(detail,order.troops+(es?' en pie':' left')+' · '+metres(me,order)+' · '+rallyGuidance(state,me,order,es,followKey,travel))
    detail.title=order.stats?resultText(order.stats,es):''
  }
  if(!enabled||!box.open)return
  const options=rallyOptions(state,me),list=box.querySelector('.rally-options')
  const call=state.squadCall?.call??0
  const key=call+':'+options.map(row=>row.key).join(',')
  if(list.dataset.keys!==key){
    list.dataset.keys=key
    // Give every wave a new button if the offer changes under a held press.
    const buttons=options.map(row=>{
      const button=el.ownerDocument.createElement('button')
      button.type='button'
      button.dataset.squadReply='rally'
      button.dataset.call=String(call)
      button.dataset.rally=String(row.rally)
      button.dataset.lane=row.lane
      button.innerHTML='<strong></strong><small></small>'
      return button
    })
    list.replaceChildren(...(buttons.length?buttons:[es?'Espera la próxima oleada.':'Wait for the next wave.']))
  }
  options.forEach(({rally,lane,units},i)=>{
    const button=list.children[i],point=rallyPoint(units)
    const picked=!!active&&rally===order.rally&&lane===order.lane
    const title=laneLabel(lane,es)+' · '+(point.vanguard?(es?'Vanguardia':'Vanguard'):(es?'Oleada ':'Wave ')+rally)
    button.toggleAttribute('data-vanguard',!!point.vanguard)
    const info=units.length+(es?' en pie':' left')+' · '+metres(me,point)+(point.type==='siege'?(es?' · Máquina':' · Engine'):'')
    button.disabled=picked
    button.toggleAttribute('data-active',picked)
    set(button.firstChild,title)
    set(button.lastChild,info)
    markPost(button,point,title+' · '+info)
  })
}
