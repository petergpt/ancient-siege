// Selecting a route is local. Starting movement always takes a second
// gesture, either on arrival or as a one-off request while waiting.
import {laneLabel} from './lane-map.js'
import {FOUNTAIN_RUN} from '../game/fountain-run.js'
import {returnBoard,returnWindow,returnPadOffer,sameReturnRoute} from './return-destinations.js'

export function returnShortcuts(binds={}) {
  const used=new Set(Object.values(binds).flat())
  const available=['KeyK','KeyL','KeyU','KeyN','Digit7','Digit8','Digit9'].filter(key=>!used.has(key))
  const take=code=>{
    const i=available.indexOf(code)
    return i<0?null:available.splice(i,1)[0]
  }
  const wave=take('KeyK'),post=take('KeyL')
  return {wave:wave??available.shift(),post:post??available.shift()}
}

const cap=code=>code?.replace(/^(Key|Digit)/,'')??''
export function padShortcut(binds={}){
  const used=new Set([...Object.values(binds).flat(),...Object.values(returnShortcuts(binds))])
  return ['KeyP','KeyI','KeyU','Digit0','Digit9'].find(code=>!used.has(code))
}
export function browseShortcut(binds={}){
  const used=new Set([...Object.values(binds).flat(),...Object.values(returnShortcuts(binds)),padShortcut(binds)])
  return ['KeyI','Digit0','Digit9','Digit8'].find(code=>!used.has(code))
}
const text=(el,value)=>{if(el.textContent!==value)el.textContent=value}
const kinds=['wave','post']
const gain=Math.round(100*(FOUNTAIN_RUN.speed/4.8-1))+'%'
const stops={
  road:['Back on the road','De vuelta en el carril'],
  rallyEnded:['Rally ended','Fin de la reunión'],
  alongside:['Alongside the engine','Junto a la máquina'],engineLost:['Engine lost','Máquina perdida'],
  wave:['Wave lost','Oleada perdida'],tower:['Tower fell','Torre caída'],
  danger:['Danger nearby · Take over','Peligro cerca · Toma el control'],stalled:['Route blocked','Ruta bloqueada'],
  towerEdge:['Enemy tower ahead · Take over','Torre rival delante · Toma el control'],
  joined:['Joined the wave','Con la oleada'],arrived:['Route complete','Ruta completada']
}
export function sprintLabel(run,time,es){
  if(run?.readyUntil>time)return (es?'Corre en menos de ':'Run within ')+Math.ceil(run.readyUntil-time)+' s'
  if(run?.until>time)return (es?'Impulso':'Sprint')+' +'+gain+' · '+Math.ceil(run.until-time)+' s'
  return ''
}

export function createReturnTrip(card,travel,requestPad){
  const doc=card.ownerDocument
  const region=doc.createElement('section')
  region.id='return-trip'
  region.hidden=true
  region.setAttribute('aria-labelledby','return-trip-title')
  region.innerHTML=`<header><strong id="return-trip-title"></strong><span id="return-trip-action" role="status" aria-atomic="true"></span></header>
    ${kinds.map(kind=>`<button type="button" data-return-route="${kind}" aria-pressed="false">
      <kbd></kbd><strong></strong><b></b><span></span></button>`).join('')}`
  card.append(region)
  const note=doc.createElement('div')
  note.id='return-route-note'
  note.hidden=true
  note.setAttribute('role','status')
  const sprint=doc.createElement('div')
  sprint.id='fountain-sprint'
  sprint.hidden=true
  doc.getElementById('lane-follow')?.after(sprint,note)
  const buttons=Array.from(region.querySelectorAll('button'))
  const pad=doc.createElement('button')
  pad.id='route-pad'
  pad.type='button'
  pad.hidden=true
  region.querySelector('header').prepend(pad)
  let offer=null,pressedOffer=null
  const identity=()=>offer&&[offer.life,offer.from,offer.lane].join('/')
  function request(){
    if(!current||!offer||region.hidden||pad.hidden||doc.hidden||!doc.hasFocus())return false
    requestPad?.({state:current.state,me:current.me,from:offer.from,lane:offer.lane})
    return true
  }
  // A route can disappear or a prior request can settle while a pointer
  // or Space is held. Never turn that gesture into its opposite.
  pad.addEventListener('pointerdown',()=>{pressedOffer=identity()})
  pad.addEventListener('pointercancel',()=>{pressedOffer=null})
  pad.addEventListener('keydown',e=>{
    if(['Space','Enter','NumpadEnter'].includes(e.code)){
      if(e.repeat)e.preventDefault()
      else pressedOffer=identity()
    }
  })
  pad.addEventListener('click',()=>{
    const valid=!pressedOffer||pressedOffer===identity()
    pressedOffer=null
    if(valid)request()
  })
  const title=region.querySelector('header strong'),action=region.querySelector('header span')
  const control=doc.createElement('button')
  control.id='return-control'
  control.type='button'
  region.querySelector('header').append(control)
  let current,previous=[],changed=[null,null],lost=null,browsed=[]
  function toggleRun(){
    if(!current?.down||!travel.preference||region.hidden||doc.hidden||!doc.hasFocus())return false
    travel.toggleReturnRun()
    paint()
    return true
  }
  function browse(){
    if(!current||travel.preference||region.hidden||control.hidden||doc.hidden||!doc.hasFocus())return false
    // Use fixed lane order so changes to the danger ranking cannot trap
    // the player bouncing between two lanes.
    const order=['top','mid','bottom']
    browsed=current.options[0].slice()
    if(current.faster){
      previous=current.choices=[current.faster,current.choices[1]]
      current.faster=null
      changed=[null,null]
      lost=null
      paint()
      return true
    }
    previous=current.choices=current.options.map((list,i)=>{
      if(!list.length)return
      const lanes=list.slice().sort((a,b)=>order.indexOf(a.lane)-order.indexOf(b.lane)||a.seconds-b.seconds)
      return lanes[(lanes.indexOf(current.choices[i])+1)%lanes.length]
    })
    changed=[null,null]
    lost=null
    paint()
    return true
  }
  // The same space holds Browse and the explicit run request. A gesture
  // spanning a change of selection must never become a run request.
  let pressedControl
  const rememberControl=()=>{pressedControl=travel.preference??null}
  control.addEventListener('pointerdown',rememberControl)
  control.addEventListener('pointercancel',()=>{pressedControl=undefined})
  control.addEventListener('keydown',e=>{
    if(['Space','Enter','NumpadEnter'].includes(e.code)){
      if(e.repeat)e.preventDefault()
      else rememberControl()
    }
  })
  control.addEventListener('click',()=>{
    const valid=pressedControl===undefined||pressedControl===(travel.preference??null)
    pressedControl=undefined
    if(valid)travel.preference?toggleRun():browse()
  })
  function toggle(i){
    if(!current||region.hidden||doc.hidden||!doc.hasFocus()||!current.choices[i])return false
    const route=current.choices[i]
    lost=null
    travel.prepareReturn(travel.preference?.kind===route.kind?null:route)
    paint()
    return true
  }
  buttons.forEach((button,i)=>{
    let pressed=null
    button.addEventListener('pointerdown',()=>{pressed=current?.choices[i]})
    button.addEventListener('pointercancel',()=>{pressed=null})
    button.addEventListener('keydown',e=>{
      if(['Space','Enter','NumpadEnter'].includes(e.code)){
        if(e.repeat)e.preventDefault()
        else pressed=current?.choices[i]
      }
    })
    button.addEventListener('click',()=>{
      const valid=!pressed||sameReturnRoute(pressed,current?.choices[i])
      pressed=null
      if(valid)toggle(i)
    })
  })
  region.addEventListener('keydown',event=>{
    if(['Space','Enter','NumpadEnter','Tab'].includes(event.code))event.stopPropagation()
  })
  function key(event){
    if(!current||region.hidden||event.altKey||event.metaKey||event.ctrlKey||event.shiftKey||event.isComposing||
        event.target?.closest?.('input,textarea,select,[contenteditable="true"],dialog,[aria-modal=true]'))return false
    if(offer&&current.padKey===event.code)return event.repeat||request()
    if(!travel.preference&&!control.hidden&&current.browseKey===event.code)return event.repeat||browse()
    const i=kinds.findIndex(k=>current.keys[k]===event.code)
    if(i<0||!current.choices[i])return false
    return event.repeat||toggle(i)
  }
  function paint(){
    const {choices,down,keys,es,followKey}=current
    const choice=travel.preference
    const route=choices.find(r=>r&&r.kind===choice?.kind&&r.lane===choice.lane)
    offer=down&&requestPad?returnPadOffer(current.state,current.me,current.plan,route):null
    if(!offer&&doc.activeElement===pad)buttons[choices.indexOf(route)]?.focus({preventScroll:true})
    pad.hidden=!offer
    title.hidden=!!offer
    if(offer){
      const key=current.touch?'':cap(current.padKey),back=offer.lane==='fountain'
      const where=laneLabel(back?offer.from:offer.lane,es)
      const intent=back?(es?'Volver a la Fuente':'Switch to Fountain'):
        (es?'Salir en ':'Start at ')+where+' T2 · '+(es?'ahorra ~':'save ~')+offer.saved+' s'+(es?' · Sin protección':' · No spawn shield')
      text(pad,(key?key+' · ':'')+intent)
      if(key)pad.setAttribute('aria-keyshortcuts',key)
      else pad.removeAttribute('aria-keyshortcuts')
      pad.title=back?(es?'Recupera el impulso y la protección de la Fuente.':'Get the fountain sprint and protection.'):
        (es?'Compara el recorrido hasta la posición actual, incluido el impulso de la Fuente. En el puesto vuelves sin protección. Si se cierra, vuelves a la Fuente.':
          'Estimated run to the current position, including the fountain sprint. The pad has no spawn protection. If blocked, you return to the fountain.')
    }
    text(title,down?(es?'Llegada con espera':'Arrival incl. respawn'):(es?'Tiempo de viaje':'Travel time'))
    const hotkey=current.touch?'':choice?followKey:cap(current.browseKey)
    control.hidden=choice?!down:!current.options.some(list=>list.length>1)
    if(choice&&down){
      const queued=travel.returnRun
      control.setAttribute('aria-pressed',String(queued))
      text(control,(hotkey?hotkey+' · ':'')+(queued?(es?'Salida lista · Cancelar':'Run queued · Cancel'):
        (es?'Correr al volver':'Run on respawn')))
      control.title=es?'Solo esta vez. Muévete para cancelar.':'This return only. Move to cancel.'
    }else{
      control.removeAttribute('aria-pressed')
      const quick=current.faster
      const wait=down?Math.ceil(current.me.respawnAt-current.state.time):0
      text(control,(hotkey?hotkey+' · ':'')+(quick?
        (es?'Oleada ':'Wave ')+laneLabel(quick.lane,es)+' · ~'+(wait+quick.moving)+' s':
        (es?'Otras rutas':'Other routes')))
      control.title=es?'Ver otras rutas sin elegir una.':'Cycle through routes without committing.'
    }
    if(hotkey)control.setAttribute('aria-keyshortcuts',hotkey)
    else control.removeAttribute('aria-keyshortcuts')
    const reroute=current.options[1]?.find(r=>r.exposed&&r!==choices[1])
    const instruction=lost
      ?laneLabel(lost.route.lane,es)+(lost.route.kind==='post'?' T'+lost.route.tier:'')+
        (es?' · Ruta perdida':' · Route lost')
      :choice
      ?down?(offer?'':es?'Repite para borrar':'Pick again to clear'):current.touch?
        (es?'Toca Correr':'Tap Run lane'):followKey+(es?' para correr':' to run')
      :current.rally?(down?(es?'Al volver · ':'On return · '):'')+followKey+' · '+(es?'Reunirse en ':'Regroup ')+laneLabel(current.rally.lane,es)
      :reroute&&!control.hidden?laneLabel(reroute.lane,es)+' T'+reroute.tier+(es?' expuesta':' exposed')
      :(es?'Elige una ruta':'Pick a route')
    text(action,instruction)
    action.hidden=!instruction
    for(const [i,button] of buttons.entries()){
      const item=choices[i]
      button.hidden=!item
      if(!item)continue
      const code=keys[item.kind],pressed=item.kind===choice?.kind
      button.dataset.lane=item.lane
      button.setAttribute('aria-pressed',String(pressed))
      if(code)button.setAttribute('aria-keyshortcuts',cap(code))
      else button.removeAttribute('aria-keyshortcuts')
      text(button.querySelector('kbd'),cap(code))
      const lane=laneLabel(item.lane,es)
      const headline=item.kind==='wave'?(es?'Escoltar · ':'Escort · ')+lane:
        (item.danger?(es?'Defender · ':'Defend · '):(es?'Cubrir · ':'Guard · '))+lane+' T'+item.tier
      const replaced=changed[i]?.until>current.state.time
      text(button.querySelector('strong'),(replaced?(es?'Nueva · ':'New · '):'')+headline)
      button.toggleAttribute('data-changed',replaced)
      const moving=item.moving>item.seconds+2
      const wait=down?Math.ceil(current.me.respawnAt-current.state.time):0
      text(button.querySelector('b'),(down?(es?'en ':'in '):'')+(moving?(wait+item.seconds)+'–'+(wait+item.moving):'~'+(wait+item.seconds))+' s')
      const nearby=item.ally&&(es?item.ally+' cerca':item.ally+' nearby')
      const detail=item.kind==='wave'?[item.rally?(es?'Escuadra':'Squad'):null,item.group.length+' '+(es?
        (item.group.length===1?'súbdito':'súbditos'):(item.group.length===1?'troop':'troops')),item.siege?(es?'Asedio':'Siege'):null,nearby]:
        [Math.ceil(item.health*100)+'% '+(es?'de vida':'HP'),item.exposed?(es?'Expuesta':'Shield open'):item.danger?(es?'En peligro':'Incoming'):(es?'Con escudo':'Shield up'),nearby]
      if(item.kind==='wave'&&item.danger)detail.push(item.enemyTower?(es?'Torre rival':'Enemy tower'):(es?'En disputa':'Contested'))
      text(button.querySelector('span'),detail.filter(Boolean).join(' · '))
      const estimate=moving?(es?'Tiempo a pie si la oleada se detiene o sigue avanzando':'Run time if the wave stops or keeps moving'):
        (es?'Tiempo a pie hasta la posición actual':'Run time to its current position')
      button.title=(down?(es?'Incluye la espera. ':'Includes respawn. '):'')+estimate+' · '+(es?'La marcha se detiene si hay peligro':'Stops at danger')
      button.toggleAttribute('data-danger',item.danger)
    }
  }
  function render(state,me,{language,binds,followKey,available,plan,mapKey,touch=false}){
    const life=returnWindow(state,me)
    const stop=travel?.notice
    const ready=available&&!state.paused&&!(me.flashUntil>state.time)
    const run=ready&&me?.hp>0&&state.phase==='live'&&state.observerId===me.id&&me.fountainRun
    const label=sprintLabel(run,state.time,language==='es')
    if(sprint.hidden===!!label)sprint.hidden=!label
    if(label){
      sprint.lang=language
      text(sprint,label)
      const left=run.until?(run.until-state.time)/FOUNTAIN_RUN.seconds:(run.readyUntil-state.time)/FOUNTAIN_RUN.ready
      sprint.style.setProperty('--remaining',Math.ceil(100*left)+'%')
    }
    const showStop=ready&&stop&&state.time>=stop.time&&state.time<stop.time+(stop.bell?5:2.8)&&
      state.phase==='live'&&state.matchId===stop.match&&me.id===stop.owner&&state.observerId===me.id&&
      me.hp>0&&me.team===stop.team&&me.deaths===stop.life
    if(showStop){
      // Keep the handoff in the player's line of sight. Move the existing
      // notice, so the map and the center never give duplicate instructions.
      const danger=stop.reason==='danger'||stop.reason==='towerEdge'||!!stop.bell
      const anchor=danger?doc.getElementById('team-signal'):sprint
      if(anchor&&note.previousElementSibling!==anchor)anchor.after(note)
      note.toggleAttribute('data-danger',danger)
      note.lang=language
      const target=stop.bell?(language==='es'?'Campana':'Bell'):laneLabel(stop.lane,language==='es')
      const b=state.riverBell
      const retry=stop.bell&&b?.opens===stop.bell&&b.winner<0&&state.time<b.closes&&mapKey
      text(note,(touch&&stop.reason==='danger'?'':target+' · ')+stops[stop.reason][Number(language==='es')]+
        (retry?' · '+mapKey+(language==='es'?' para revisar la ruta':' to check route'):''))
    }
    if(note.hidden===!!showStop)note.hidden=!showStop
    if(!life||travel?.lane||!travel||!followKey){
      current=null
      if(!region.hidden)region.hidden=true
      if(travel?.preference){
        travel.prepareReturn(null)
        for(const button of buttons)button.setAttribute('aria-pressed','false')
      }
      return false
    }
    if(!ready){
      current=null
      region.hidden=true
      return false
    }
    const selected=travel.preference?.life===life?travel.preference:null
    const {choices,options,faster}=returnBoard(state,me,selected,previous)
    const rally=travel.defaultRally?.(state,me)
    changed=choices.map((item,i)=>{
      const old=previous[i]??changed[i]?.old
      if(!old||old.life!==life)return null
      if(!item)return {old}
      return sameReturnRoute(old,item)?changed[i]:{old:item,until:state.time+4}
    })
    previous=choices
    if(lost&&(lost.route.life!==life||lost.until<=state.time))lost=null
    if(travel.preference&&!choices.some(c=>sameReturnRoute(c,selected))){
      if(selected)lost={route:selected,until:state.time+4}
      travel.prepareReturn(null)
    }
    const down=me.hp<=0
    const parent=down?card:card.parentElement
    if(region.parentElement!==parent)parent.append(region)
    region.lang=language==='es'?'es':'en'
    current={life,choices,options,rally,faster:browsed.some(r=>sameReturnRoute(r,faster))?null:faster,down,browseKey:browseShortcut(binds),keys:returnShortcuts(binds),es:language==='es',followKey,
      plan,state,me,touch,padKey:down?padShortcut(binds):null}
    region.hidden=!lost&&!choices.some(Boolean)&&!(down&&plan?.fountain&&me.reinforcement.destination!=='fountain')
    paint()
    return !!travel.preference
  }
  return {render,key,toggleRun}
}
