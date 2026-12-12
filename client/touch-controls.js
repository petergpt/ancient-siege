import {recallRestriction,RECALL_CHANNEL_SECONDS} from '../game/equipment-interaction.js'
import {supplyName} from './personal-supplies.js'
import {createTouchField} from './touch-camera.js'

// Touch contacts have their own identity. A remapped key or a mouse release
// must never release a trigger still held by the other hand.
export function touchStick(dx,dy,radius){
  const distance=Math.hypot(dx,dy),amount=Math.min(1,Math.max(0,(distance/radius-.13)/.87))
  return amount>0 ? {mx:dx/distance*amount,mz:-dy/distance*amount} : null
}

export function createTouchContacts({press,release,look,moving,point,clearPoint,route,showWalk}){
  const contacts=new Map(),actions=new Set()
  let axes=null,scope=false,plotting=false
  function armWalk(value){
    if(plotting===value)return
    plotting=value
    showWalk(value)
  }
  function moveStick(c,e){
    const next=touchStick(e.clientX-c.x,e.clientY-c.y,c.radius)
    const changed=!!axes!==!!next
    axes=next
    c.target.style.setProperty('--stick-x',((axes?.mx||0)*c.radius)+'px')
    c.target.style.setProperty('--stick-y',(-(axes?.mz||0)*c.radius)+'px')
    if(changed){
      if(axes)armWalk(false)
      moving(!!axes,e)
    }
  }
  function finish(c,cancelled=true){
    if(c.field)clearPoint(cancelled)
    if(c.action==='move'){
      axes=null
      c.target.style.removeProperty('--stick-x')
      c.target.style.removeProperty('--stick-y')
    }
    c.target.removeAttribute('data-held')
    contacts.delete(c.id)
    actions.delete(c.action)
  }
  return {
    get axes(){return axes},
    get plotting(){return plotting},
    owns(code){return !!code&&contacts.get(code.id)===code},
    held(action){
      if(action==='scope')return scope
      if(action==='walk')return false // The route picker is separate from quiet walking.
      if(action==='forward')return axes?.mz>0
      if(action==='back')return axes?.mz<0
      if(action==='left')return axes?.mx<0
      if(action==='right')return axes?.mx>0
      return actions.has(action)
    },
    start(action,target,e){
      // A single finger owns the absolute overhead pointer. Neither a second
      // finger nor the stick can change the first shot's submitted pixel.
      const field=action==='field'
      if(field)action=plotting?'destination':'fire'
      if(field&&actions.has('destination')||action==='walk'&&(axes||actions.has('fire')))return false
      if(actions.has(action)||contacts.has(e.pointerId))return false
      const c={action,target,id:e.pointerId,x:e.clientX,y:e.clientY,field}
      if(field&&!point(e))return false
      if(action==='move'){
        const rect=target.getBoundingClientRect()
        c.x=rect.left+rect.width/2;c.y=rect.top+rect.height/2;c.radius=rect.width*.34
      }
      contacts.set(c.id,c)
      actions.add(action)
      target.setAttribute('data-held','')
      if(action==='walk')armWalk(!plotting)
      else if(action==='move')moveStick(c,e)
      else if(action!=='look'){
        armWalk(false)
        if(action==='destination'){route(e);return true}
        if(action==='scope')scope=!scope
        press(c,e)
        // One labelled tap selects the displayed supply and uses it through
        // the usual throw binding. No keyboard event is synthesized.
        if(action==='utility1'||action==='utility2')press({action:'throw'},e)
      }
      return true
    },
    drag(e){
      const c=contacts.get(e.pointerId)
      if(!c)return
      if(c.action==='move')moveStick(c,e)
      // The firing thumb can track a moving opponent without a third finger.
      if(c.field){
        if(c.action==='fire'&&!point(e)){
          finish(c)
          release(c,e)
        }
      }else if(c.action==='look'||c.action==='fire'){
        const dx=e.clientX-c.x,dy=e.clientY-c.y
        c.x=e.clientX;c.y=e.clientY
        if(dx||dy)look(dx,dy)
      }
    },
    end(e,cancelled=e.type!=='pointerup'){
      const c=contacts.get(e.pointerId)
      if(!c)return
      const stopped=c.action==='move'&&axes
      // A real up may precede the next legal picture by one frame. A browser
      // cancellation or lost capture must discard even that pending press.
      finish(c,cancelled)
      if(stopped)moving(false,e)
      else if(!['look','move','walk','destination'].includes(c.action))release(c,e)
    },
    // The caller already neutralizes the trigger and publishes a single
    // stopped command. Do not send synthetic releases during that reset.
    reset(keepMovement=false){
      for(const c of contacts.values())if(!keepMovement||c.action!=='move')finish(c)
      armWalk(false)
      scope=false
    },
  }
}

const icons={
  walk:'M12 21c-2-3-7-8-7-12a7 7 0 1 1 14 0c0 4-5 9-7 12zM9.5 9a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
  map:'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
  buy:'M3 8h18l-1 13H4zm5 2V7a4 4 0 0 1 8 0v3m-7 4h6',
  recall:'M3 11 12 3l9 8M6 9v11h12V9m-8 11v-6h4v6',
  followLane:'m4 20 6-6V8m-4 4 4-5 4 5m-4 2 5-5V4m-3 2 3-3 3 3',
  pause:'M8 5v14m8-14v14',
  fire:'M12 1v6m0 10v6M1 12h6m10 0h6M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16M12 11v2',
  reload:'M20 10a8 8 0 1 0-1 6M20 4v6h-6',
  scope:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0zm-2 6 6 6M7 10h6m-3-3v6',
}
const labels={
  walk:['Walk','Caminar'],
  move:['Move','Mover'],map:['Tactical map','Mapa táctico'],buy:['Shop','Tienda'],
  followLane:['Run lane','Correr'],stop:['Stop','Parar'],pause:['Pause','Pausa'],
  tool:['Hero ability','Habilidad'],fire:['Fire and drag to aim','Dispara y desliza para apuntar'],
  reload:['Reload','Recargar'],scope:['Aim down sights','Apuntar'],interact:['Use','Usar'],
  recall:['Recall','Volver'],lotus:['Lotus','Loto'],horn:['Horn','Cuerno'],
  smoke:['Smoke','Humo'],orb:['Orb','Orbe'],flare:['Flare','Bengala'],medpack:['Heal','Curar'],
}
export function touchLabel(action,es){
  return labels[action]?.[es?1:0]
}
function button(action){
  const path=icons[action]
  const icon=path?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>':
    action==='move'?'<i></i>':action==='tool'?'<b>Q</b>':''
  return '<button type="button" tabindex="-1" data-touch="'+action+'">'+icon+'</button>'
}

export function createTouchControls(canvas,callbacks){
  const doc=canvas.ownerDocument,win=doc.defaultView
  const coarse=win.matchMedia('(pointer:coarse)').matches
  if(!coarse&&!win.navigator.maxTouchPoints)return null
  let active=coarse||!!doc.getElementById('starter-shop')?.pendingStarterAim?.touch
  let pad,buttons,guide,overview,language,running,shownState,shownOverhead,guideUntil
  function showWalk(armed){
    buttons.walk.setAttribute('aria-pressed',String(armed))
    guide.textContent=armed?(language?'Toca un destino':'Tap a destination'):
      (language?'Toca para disparar · Pellizca para ampliar':'Tap to fire · Pinch to zoom')
    guide.toggleAttribute('data-armed',armed)
  }
  const contacts=createTouchContacts({...callbacks,showWalk})
  const field=createTouchField(contacts,callbacks)
  function reset(keepMovement){
    field.reset()
    contacts.reset(keepMovement)
  }
  function mount(){
    pad=doc.createElement('div')
    pad.id='touch-controls'
    pad.hidden=true
    pad.innerHTML=button('pause')+button('map')+'<div class="touch-travel">'+button('buy')+button('followLane')+button('recall')+'</div>'+
      '<div class="touch-combat"><span class="touch-guide"></span>'+['move','fire','walk','reload','tool','scope','interact'].map(button).join('')+
      '<div class="touch-items">'+['utility1','utility2','useItem'].map(button).join('')+'</div></div>'
    guide=pad.querySelector('.touch-guide')
    buttons=Object.fromEntries([...pad.querySelectorAll('[data-touch]')].map(el=>[el.dataset.touch,el]))
    // Reuse the on-screen scores as the touch equivalent of holding Tab.
    // This is a normal menu opener so a tap can never reach the firing field.
    overview=doc.createElement('button')
    overview.type='button'
    overview.id='touch-overview'
    overview.dataset.panel='scoreboard'
    overview.setAttribute('aria-haspopup','dialog')
    doc.querySelector('#hud .matchbar').append(overview)
    doc.body.append(pad)
  }
  function hide(){
    if(!pad||pad.hidden)return
    reset()
    pad.hidden=true
    doc.documentElement.removeAttribute('data-touch-play')
  }
  function item(node,id,es){
    if(!id||id==='armor'){
      if(!node.hidden)node.hidden=true
      return
    }
    const name=labels[id]?.[es?1:0]??id
    if(node.dataset.caption!==name){
      node.dataset.caption=name
      node.setAttribute('aria-label',supplyName(id,es)??name)
    }
    if(node.hidden)node.hidden=false
  }
  function update(state,owner,overhead,following,es){
    if(!active||!owner||!callbacks.ready()){hide();return}
    if(!pad)mount()
    // A rendered frame can repeat the previous snapshot. Only lane intent,
    // camera choice and language can change these controls between snapshots.
    if(!pad.hidden&&shownState===state&&shownOverhead===overhead&&running===following&&language===es)return
    shownState=state;shownOverhead=overhead
    if(pad.hidden)pad.hidden=false
    const fallen=owner.hp<=0
    doc.documentElement.toggleAttribute('data-touch-play',true)
    pad.toggleAttribute('data-overhead',overhead)
    pad.toggleAttribute('data-fallen',fallen)
    pad.toggleAttribute('data-duel',!!state.duel)
    if(overhead&&!fallen&&!guide.hasAttribute('data-tried')){
      guideUntil??=Math.max(0,state.time)+8
      if(state.time>=guideUntil)guide.dataset.tried=''
    }
    // Run on respawn has its own route-specific control on the death card.
    const canRun=!fallen&&!['range','tour','training'].includes(state.mode)
    if(buttons.followLane.hidden===canRun)buttons.followLane.hidden=!canRun
    const recall=canRun&&!fallen&&!state.duel&&(contacts.held('recall')||!recallRestriction(state,owner))
    if(buttons.recall.hidden===recall)buttons.recall.hidden=!recall
    pad.toggleAttribute('data-items-only',!owner.packHeal&&!(owner.aegisUntil>state.time)&&!owner.utility?.includes('armor'))
    item(buttons.utility1,owner.utility?.[0],es)
    item(buttons.utility2,owner.utility?.[1],es)
    item(buttons.useItem,owner.hornUntil>state.time?'horn':owner.lotus?'lotus':null,es)
    if(language!==es||running!==following){
      language=es;running=following
      overview.setAttribute('aria-label',es?'Estado de la partida':'Match overview')
      showWalk(contacts.plotting)
      for(const [key,node] of Object.entries(buttons)){
        if(!labels[key])continue
        const caption=touchLabel(key==='followLane'&&running?'stop':key,es)
        node.setAttribute('aria-label',caption)
        if(['followLane','buy','interact','recall','walk'].includes(key))node.dataset.caption=caption
      }
      buttons.recall.setAttribute('aria-label',es?'Mantén '+RECALL_CHANNEL_SECONDS+' s para volver a la fuente':'Hold '+RECALL_CHANNEL_SECONDS+' seconds to recall')
      buttons.followLane.setAttribute('aria-pressed',String(running))
    }
    const scoped=String(!!owner.scoped)
    if(buttons.scope.getAttribute('aria-pressed')!==scoped)buttons.scope.setAttribute('aria-pressed',scoped)
  }
  win.addEventListener('pointerdown',e=>{
    // An actual mouse used to deploy or resume on a hybrid device opts back
    // into the regular desktop controls. Never intercept the menu gesture.
    if(!e.isTrusted)return
    if(!callbacks.ready()){
      if(e.pointerType==='touch')active=true
      else if(e.pointerType==='mouse')active=false
      if(!active)hide()
      return
    }
    if(e.pointerType!=='touch'||doc.pointerLockElement)return
    // A hybrid player may resume overhead with a mouse and tap the field
    // before the next paint. Use that touch, never the previous mouse pixel.
    const overhead=e.target===canvas&&doc.documentElement.hasAttribute('data-overhead-camera')
    if(overhead&&!active){
      active=true
      if(!pad)mount()
    }
    if(!active||!pad||pad.hidden&&!overhead)return
    const target=e.target===canvas?canvas:e.target.closest?.('#touch-controls [data-touch],#weapon-slots [data-weapon-slot],#battle-cry .cry-choice')
    if(!target)return
    const action=target===canvas?(overhead?'field':'look'):target.dataset?.touch||target.dataset?.weaponSlot||
      (target.dataset?.kind==='rush'?'cry':target.dataset?.kind==='guard'?'guard':null)
    if(!action)return
    if(pad.hasAttribute('data-fallen')&&!['pause','buy','map','followLane'].includes(action))return
    e.preventDefault()
    target.setPointerCapture(e.pointerId)
    if(overhead){
      if(field.start(target,e))guide.dataset.tried=''
    }else contacts.start(action,target,e)
  },true)
  win.addEventListener('pointermove',e=>{
    if(e.pointerType==='touch'&&active&&pad&&!pad.hidden&&callbacks.ready()&&!field.drag(e))contacts.drag(e)
  },true)
  for(const type of ['pointerup','pointercancel','lostpointercapture'])win.addEventListener(type,e=>{
    if(e.pointerType==='touch'&&!field.end(e))contacts.end(e)
  },true)
  // The projection used by an active pinch belongs to the old viewport.
  win.addEventListener('resize',field.cancel)
  return {get active(){return active},get axes(){return contacts.axes},held:contacts.held,owns:contacts.owns,reset,update}
}
