// A care invitation belongs to the two current participants. It never acts
// as a movement command. The shortcut must describe the invitation on screen.
import {returnShortcuts,padShortcut,browseShortcut} from './return-trip.js'

export function careShortcut(binds={}){
  const used=new Set([...Object.values(binds).flat(),...Object.values(returnShortcuts(binds)),padShortcut(binds),browseShortcut(binds)])
  return ['KeyN','KeyU','KeyI','Digit7','Digit8','Digit9','Digit0','KeyP','KeyK','KeyL'].find(k=>!used.has(k))
}

export function careArrow(p,ally,view){
  const x=ally.x-p.x,z=p.z-ally.z
  const angle=Math.atan2(x,z)-(view.overhead?0:view.yaw??p.yaw)
  if(!Number.isFinite(angle)||Math.hypot(x,z)<.3)return ''
  return ['↑','↗','→','↘','↓','↙','←','↖'][(Math.round(angle*4/Math.PI)%8+8)%8]+' '
}

function peerRow(state,p){
  const c=p?.support?.care
  if(!c||state.variant!=='ancient-assault'||state.observerId!==p.id||state.phase!=='live'||
      state.paused||state.result||!(p.hp>0)||p.connected===false||p.flashUntil>state.time||
      c.kind!=='offer'&&!(c.until>state.time))return null
  return state.players?.find(a=>a.id===c.peer&&a.id!==p.id&&a.team===p.team&&a.hp>0&&a.connected!==false)
}

export function careMark(state,p){
  const c=p.support?.care
  if(c&&['offer','pending','waiting','treating'].includes(c.kind))return peerRow(state,p)?.id
}

// A near-simultaneous answer can turn the same key from Accept into Cancel.
// Never apply the new meaning or a new patient to a press on the old hint.
export function careStamp(state,p,code){
  const c=p?.support?.care
  if(!code||!c?.action||!peerRow(state,p))return ''
  return JSON.stringify([state.matchId,p.id,p.deaths,c.peer,c.kind,c.sender,c.action,code])
}

export function carePress(state,p,binds,event,stamp){
  if(!stamp||!event.isTrusted||event.repeat||event.isComposing||event.ctrlKey||event.metaKey||event.altKey)return
  if(event.code===careShortcut(binds)&&stamp===careStamp(state,p,event.code))return p.support.care.action
}

const left=(until,time)=>Math.max(1,Math.ceil(until-time))+' s'
export function careHint(state,p,es,view){
  if(!view?.live)return null
  const ally=peerRow(state,p)
  if(!ally)return null
  const {kind,sender,until,action}=p.support.care
  const name=ally.name||ally.callsign||ally.id
  if(kind==='busy'||kind==='gone'){
    const note=kind==='busy'?(es?'No puede esperar':'Cannot wait'):(es?'Oferta terminada':'Care offer ended')
    const target=p.support.choice?.target
    const other=target&&state.players.find(a=>a.id===target&&a.team===p.team&&a.hp>0)
    const next=!other?'':target===p.id?(es?'Te curas':'Heal yourself'):(es?'Cura a ':'Heal ')+(other.name||other.callsign||other.id)
    return {text:name+' · '+note+(next?' · '+(view.tool?view.tool+' ':'')+next:''),gain:false}
  }
  const code=action&&careShortcut(view.binds)
  const key=code?.replace(/^(Key|Digit)/,'')
  const c=p.support.choice
  const distance=c?.ally===ally.id?c.range:Math.ceil(Math.hypot(p.x-ally.x,p.z-ally.z)*10)/10
  if(!Number.isFinite(distance))return null
  const metres=String(distance>6?Math.ceil(distance):distance).replace('.',es?',':'.')+' m'
  const parts=['✚ '+careArrow(p,ally,view)+name+' '+metres]
  if(kind==='pending')parts.push(sender?(es?'Sin respuesta':'Awaiting reply'):(es?'Ofrece curarte':'Offers care'))
  if(kind==='waiting')parts.push(sender?(es?'Aceptó':'Agreed'):(es?'Para si puedes':'Stop if safe'))
  if(kind==='treating')parts.push(es?'Mantente a 3 m':'Stay within 3 m')
  if(kind!=='offer')parts.push(left(until,state.time))
  if(sender&&c){
    const tool=view.tool?view.tool+' ':''
    if(c.target===ally.id)parts.push(tool+(es?'Curar':'Heal')+(c.xp?' · +'+c.xp+' XP '+(es?'al curar':'on heal'):''))
    else {
      if(c.target){
        const target=state.players.find(a=>a.id===c.target&&a.team===p.team&&a.hp>0)
        if(target)parts.push(tool+(c.target===p.id?(es?'Te curas':'Heal yourself'):(es?'Cura a ':'Heal ')+(target.name||target.callsign||target.id)))
      }
      const hint={
        wait:(es?'Evita golpes ':'Avoid hits ')+left(c.until,state.time),
        patientWait:(es?'Espera ':'Wait ')+left(c.until,state.time),
        sight:es?'Busca visión':'Get a clear view',
        smoke:es?'Sal del humo':'Leave smoke',
        face:es?'Mira al aliado':'Face ally'
      }[c.reason]
      if(hint||distance>3)parts.push(hint||(es?'Acércate a 3 m':'Get within 3 m'))
    }
  }
  if(key)parts.push(key+' '+(kind==='offer'?(es?'Pedir que espere':'Ask to wait'):
    kind==='pending'&&!sender?(es?'Aceptar':'Agree to wait'):(es?'Cancelar':'Cancel')))
  return {text:parts.join(' · '),gain:kind==='waiting'||kind==='treating',stamp:careStamp(state,p,code)}
}
