import {careArrow,careMark} from './care-hints.js'
import {positionLabel} from './map-hud.js'

// Live targeting uses the current teammate name. Settled receipts use the
// stable operator callsign so a replacement never inherits another name.
const localReach=18
function suggested(p){
  const c=p.support?.choice
  return c?.range<=localReach&&!(c.target===p.id&&c.range>10)?c.ally:null
}

// Only the fresh owner view can ask the badge pass for a patient. The pass
// still checks its own projection, team, sight and depth for this exact row.
export function medicalTarget(state,p,scope,now){
  const age=now-scope?.receivedAt
  if(scope?.ownerId!==p.id||scope.povId!==p.id||!(age>=0&&age<300)||
     state.observerId!==p.id||state.phase!=='live'||state.paused||state.result||!(p.hp>0)||p.flashUntil>state.time)return null
  const peer=careMark(state,p)
  if(peer)return peer
  if(p.role!=='medic')return null
  const id=p.toolChannel?.kind==='medic'?p.toolChannel.target:suggested(p)
  return id&&id!==p.id?id:null
}

const self=es=>es?'Tú':'You'
const hp=es=>es?' PV':' HP'
const left=(until,t)=>Math.max(0,Math.ceil(until-t))+' s'
function patient(state,p,id,es){
  if(id===p.id)return self(es)
  const ally=state.players?.find(t=>t.id===id)
  return ally?.name||ally?.callsign||id
}
const recipient=(r,p,es)=>r.target===p.id?self(es):r.name

export function dressingLoss(state,p,es){
  const r=p?.support?.dressing
  if(!r||r.reason!=='down'||r.life!==p.deaths)return ''
  return (es?'Vendaje interrumpido al caer':'Dressing stopped when you fell')+' · '+recipient(r,p,es)
}

export function dressingLabel(state,p,es){
  return (es?'Vendaje':'Dressing')+' · '+patient(state,p,p.toolChannel.target,es)
}

// Keep distant patients on the tactical map. An actual self-cast, channel,
// nearby invitation or treatment receipt still belongs beside the ability.
export function mapPatient(state,p,es){
  const c=p.support?.choice
  if(p.role!=='medic'||state.phase!=='live'||state.result||state.observerId!==p.id||
      !(p.hp>0)||p.flashUntil>state.time||!(c?.range>localReach))return ''
  const ally=state.players?.find(q=>q.id===c.ally&&q.team===p.team&&q.hp>0&&q.connected!==false)
  if(!ally)return ''
  return (es?'Herido · ':'Wounded · ')+patient(state,p,c.ally,es)+' · '+
    positionLabel(ally,es?'es':'en')+' · '+Math.ceil(c.range)+' m'
}

function ready(state,p,c,es,view){
  if(c.reason==='wait')return (es?'Evita golpes de héroes · ':'Avoid hero hits · ')+left(c.until,state.time)
  if(c.reason==='smoke')return es?'Sal del humo para curarte':'Leave smoke to heal yourself'
  const own=c.target===p.id?(es?'Te curas':'Heal yourself'):''
  if(!c.ally)return own||(es?'Busca un herido a 3\u00a0m':'Face a hurt ally within 3\u00a0m')
  // Show tenths near the boundary so stepping just outside 3 m never
  // appears to be in range.
  const range=String(c.range>6?Math.ceil(c.range):c.range).replace('.',es?',':'.')+' m'
  if(own&&!suggested(p))return own
  const ally=state.players?.find(q=>q.id===c.ally&&q.team===p.team&&q.hp>0)
  if(!ally)return own
  if(c.range>localReach)return own
  const name='✚ '+(view?.live?careArrow(p,ally,view):'')+patient(state,p,c.ally,es)
  if(c.target===c.ally)return name+' · '+range+
    (c.xp?' · +'+c.xp+' XP '+(es?'al curar':'on heal'):'')
  const action={
    range:es?'Acércate a 3 m':'Get within 3 m',
    face:es?'Mira al aliado':'Face ally',
    sight:es?'Recupera la visión':'Get a clear view',
    patientWait:(es?'Espera ':'Wait ')+left(c.until,state.time)
  }[c.reason]
  return (own?own+' · ':'')+name+' '+range+' · '+action
}

const stop={
  down:['You fell','Caíste'],
  patientDown:['Ally fell','Aliado caído'],
  patientLeft:['Ally left','El aliado se fue'],
  hit:['Hero hit you','Un héroe te golpeó'],
  patientHit:['Hero hit ally','Un héroe golpeó al aliado'],
  range:['Over 3 m apart','A más de 3 m'],
  sight:['Lost sight','Sin visión'],
  smoke:['Entered smoke','Entraste en el humo'],
  attack:['Attack pressed','Pulsaste ataque'],
  disconnect:['Disconnected','Desconexión'],
  reset:['Controls reset','Controles reiniciados']
}

function dressingResult(r,p,es){
  const name=recipient(r,p,es)
  if(r.reason!=='done')return {text:(es?'Cancelado':'Stopped')+' · '+name+' · '+stop[r.reason][es?1:0],gain:false}
  const base=r.amount?name+' +'+r.amount+hp(es):name+(es?' · Vida llena':' · Already full')
  const extra=r.extra?' · +'+r.extra+hp(es)+(es?' en grupo':' extra'):''
  return {text:base+extra,gain:!!(r.amount||r.extra)}
}

// Finish the thought where the progress bar was. A new channel always wins.
export function dressingFinish(state,p,es){
  const r=p.support?.dressing
  if(!r||state.phase!=='live'||p.hp<=0||state.observerId!==p.id||state.time-r.at>=3.5||r.life!==p.deaths)return null
  return dressingResult(r,p,es)
}

function deviceResult(d,time,es){
  const active=d.until>time
  if(d.kind==='chime'){
    if(d.pings)return {text:es?'Alarma activada · Equipo avisado':'Tripped · Team alerted',gain:true}
    return {text:active?(es?'Alarma lista · ':'Armed · ')+left(d.until,time):
      (es?'Alarma inactiva · Sin avisos':'Chime ended · No alert'),gain:false}
  }
  const count=d.pings+(es?(d.pings===1?' aviso':' avisos'):(d.pings===1?' team ping':' team pings'))
  return {text:(active?(es?'Vigila ':'Watching ')+left(d.until,time):(es?'Ojo inactivo':'Eye ended'))+' · '+count,gain:d.pings>0}
}

export function supportLine(state,p,es,view){
  if(state.phase!=='live'||p.hp<=0||state.observerId!==p.id)return null
  if(p.toolChannel?.kind==='medic'){
    const own=p.toolChannel.target===p.id
    return {text:(own?'':(es?'Mantén visión a 3 m':'Stay in sight within 3 m')+' · ')+(es?'No ataques':'Don’t attack'),gain:false}
  }
  const s=p.support
  if(s?.dressing)return dressingResult(s.dressing,p,es)
  if(s?.choice){
    const text=ready(state,p,s.choice,es,view)
    return text?{text,gain:false}:null
  }
  if(s?.echo){
    const d=s.echo,n=view?.echoTurns??0
    if(!d.count)return {text:d.ended?(es?'Eco cortado antes de sonar':'Echo cut before first step'):
      (es?'Primer paso en ':'First step in ')+left(d.first,state.time),gain:false}
    const steps=d.count+(es?(d.count===1?' paso':' pasos'):(d.count===1?' step':' steps'))
    const outcome=n?(es?(n===1?'1 giró hacia el eco':n+' giraron hacia el eco'):
      n+' turned toward Echo'):(d.ended?(es?'Sin giros a la vista':'No turns seen'):(es?'Observa si giran':'Watch for turns'))
    return {text:(d.cut?(es?'Eco cortado':'Cut short'):steps)+' · '+outcome,gain:n>0}
  }
  if(s?.device)return deviceResult(s.device,state.time,es)
  return null
}

export function supportStats(me,es){
  const totals=me.support?.totals
  if(!totals)return []
  const heal=es?'PV curados a aliados':'ally HP restored'
  return [
    [totals.echoCasts,es?'ecos':'Echo casts',es?'eco':'Echo cast'],
    [totals.echoTurns,es?'giros hacia los pasos':'turns toward steps',es?'giro hacia los pasos':'turn toward steps'],
    [totals.healed,heal,heal],
    [totals.eye,es?'avisos del ojo':'eye pings',es?'aviso del ojo':'eye ping'],
    [totals.chime,es?'alarmas activadas':'chime trips',es?'alarma activada':'chime trip']
  ].filter(([n])=>Number.isSafeInteger(n)&&n>=0)
}
