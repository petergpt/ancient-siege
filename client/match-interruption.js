import {isSoloMatch} from './solo-pause.js'

// A queued delta can arrive after a stall with an old picture.
// Require a requested baseline before accepting a new gesture. Repeated bad
// deltas and queued snapshots cannot postpone the retry deadline.
export function createConnectionWatch(){
  const quietMs=160
  let since=null,requestAt=0,showWaitAt=0,until=0,late=false,baseline=false
  function reset(){since=null;requestAt=showWaitAt=until=0;late=baseline=false}
  function wait(now,reason){
    if(reason==='expired')late=true
    const first=since===null
    if(first){
      since=now;requestAt=now;baseline=false
      // Replace a visible confirmation immediately. Keep waiting visible even
      // if the original confirmation expires or is dismissed during repair.
      showWaitAt=now<until?now:now+quietMs
    }
    if(reason==='delta')baseline=false
    return first
  }
  function retry(now){
    if(since===null||now<requestAt)return false
    requestAt=now+850
    return true
  }
  function receive(now,full,announce=true,interrupted=false){
    if(since===null)return false
    if(full)baseline=true
    if(!baseline||late)return false
    // A queued expiry can start a second repair just after the first full
    // state. A quiet repair must not erase a confirmation still being shown.
    if(!announce)until=0
    else if(interrupted||now-since>=quietMs)until=now+2300
    since=null
    return true
  }
  return {reset,wait,retry,receive,current(){late=false},dismiss(){until=0},
    get waiting(){return since!==null},
    expired:now=>since!==null&&now-since>=5000,
    notice:now=>since!==null?(now>=showWaitAt?'waiting':''):now<until?'restored':''}
}

export function connectionText(kind,es,routeStopped=false,overhead=false){
  if(kind==='waiting'&&overhead)return es?'Actualizando · Unidades y objetos ocultos':'Updating field · Units and items hidden'
  if(kind==='waiting')return es?'Sin datos recientes · Controles en espera':'Waiting for match · Controls on hold'
  if(kind==='restored'&&routeStopped)return es?'Ruta cancelada · Elige otra ruta':'Route stopped · Choose a new route'
  if(kind==='restored')return es?'Partida actualizada · Vuelve a pulsar':'Match updated · Press controls again'
  return ''
}

// The victim view hides everything outside the recap. Spectating and the
// return planner can also own the whole footer. Keep one visible status.
export function createReturnConnection(doc){
  const status=doc.createElement('div')
  status.id='return-connection'
  status.setAttribute('role','status')
  const death=doc.getElementById('death'),trip=doc.getElementById('return-trip')
  return (kind,es,routeStopped,overhead)=>{
    const card=kind&&(!death.hidden?death:!trip.hidden?trip:null)
    if(!card){
      if(status.parentElement)status.remove()
      return kind
    }
    const message=card===death?(kind==='waiting'?(es?'Sin datos recientes':'Waiting for match')
      :(es?'Partida actualizada':'Match updated')):connectionText(kind,es,routeStopped,overhead)
    if(status.parentElement!==card)card.append(status)
    if(status.dataset.connection!==kind)status.dataset.connection=kind
    if(status.lang!==(es?'es':'en'))status.lang=es?'es':'en'
    if(status.textContent!==message)status.textContent=message
    return ''
  }
}

export function resumeBlocked(state,waiting){
  return !!waiting||!!(state?.paused&&!isSoloMatch(state.mode))
}

export function menuStatus(state,owner,{waiting,returned,route,pausing,resumeLane},es,place){
  if(!state||!owner||state.phase==='ended')return null
  const solo=isSoloMatch(state.mode)
  const status=waiting?(es?'Esperando datos de la partida':'Waiting for match updates')
    :state.paused?(solo?(es?'Reloj en pausa':'Clock paused')
      :state.isHost?(es?'Sala en pausa':'Room paused')
      :(es?'En pausa · Espera al anfitrión':'Paused · Waiting for the host'))
    :solo&&pausing?(es?'Pausando…':'Pausing…')
    :state.waitingFor>0||state.soloOpeningPending?(es?'Esperando el inicio':'Waiting to start')
    :es?'La partida continúa':'Match is running'
  const seconds=Math.ceil(owner.respawnAt-state.time)
  const where=owner.hp>0?[owner.callsign,place,Math.ceil(owner.hp)+(es?' de vida':' HP')]
    :[es?'Has caído':'You are down',seconds>0?(es?'Regresas en ':'Return in ')+seconds+' s':'']
  const lane=({top:es?'Superior':'Top',mid:es?'Central':'Mid',bottom:es?'Inferior':'Bottom'})[resumeLane]
  const note=waiting?(es?'Espera para reanudar':'Wait to resume')
    :solo&&lane&&owner.hp>0&&(state.paused||pausing)?(es?'Al volver, seguirás en ':'Run resumes · ')+lane
    :[returned?(es?'Conexión restablecida':'Reconnected'):'',
      route?(es?'Ruta cancelada':'Route stopped'):''].filter(Boolean).join(' · ')
  return {status,note,where:where.filter(Boolean).join(' · '),team:owner.team}
}

export function recoveryCopy(es,room,saved,reason,delay){
  const title=es?'Reconectando con la partida':'Reconnecting to your match'
  const seat=es?(saved?'Tu plaza en la sala '+room+' está guardada en esta pestaña.':'Mantén esta pestaña abierta para volver a la sala '+room+'.')
    :(saved?'Your seat in '+room+' is saved in this tab.':'Keep this tab open to recover your seat in '+room+'.')
  const why=es?'Se interrumpió la conexión.':reason
  const next=delay==null?(es?'Contactando con la sala…':'Contacting room…'):
    delay>0?(es?'Nuevo intento en '+String(delay/1000).replace('.',',')+' s.':'Retrying in '+delay/1000+' s.'):
    es?'Vuelve a intentarlo cuando tengas conexión.':'Retry when your connection returns.'
  return {title,seat,message:[delay==null?'':why,next].filter(Boolean).join(' '),
    retry:es?'Reintentar ahora':'Retry now',cancel:es?'Salir de la partida':'Leave match'}
}
