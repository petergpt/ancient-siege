import {defenseObjective} from '../game/squad-orders.js'
import {rivalColumn} from '../game/siege-plan.js'
import {laneLabel,laneNames} from './lane-map.js'

const spanishSignals=new Map(Object.entries({
  'Need ammo':'Pide munición','Group up':'Reagruparse',Contact:'Contacto',Danger:'Peligro',
  Rotate:'Rotar',Plant:'Plantar',Defuse:'Desactivar','Scout eye':'Ojo del explorador','Trip chime':'Campanilla'
}))
export function teamSignalLabel(label,lane,es){
  if(laneNames.includes(lane)){
    if(label==='Defend '+lane)return (es?'Defender ':'Defend ')+laneLabel(lane,es)
    if(label==='Push '+lane)return (es?'Avanzar por ':'Push ')+laneLabel(lane,es)
  }
  if(!es)return label
  const road=laneNames.find(l=>label?.toLowerCase()===l+' lane')
  return road?'Carril '+laneLabel(road,true).toLowerCase():spanishSignals.get(label)??label
}

const refusals={
  response:['That squad response is no longer available.','Esa respuesta de escuadra ya no está disponible.'],
  invalid:['Choose two different lanes.','Elige dos carriles distintos.'],
  taken:['Your team already committed this siege.','Tu equipo ya decidió este asedio.'],
  late:['Orders close 10 seconds before the siege.','Las órdenes se cierran 10 s antes del asedio.'],
  stale:['That siege has departed.','Ese asedio ya salió.'],
  cooldown:['Wait a second before signalling again.','Espera un segundo para volver a dar la orden.'],
}
export function siegeResponse(event,owner,es){
  if(event.type==='notice' && event.action==='siege' && event.actor===owner.id)
    return (refusals[event.reason]??refusals.invalid)[Number(es)]
  if(event.type!=='siege_commit')return ''
  const side=owner.team===event.team?(es?'Aliados':'Allies'):(es?'Rival':'Enemy')
  const when=Math.floor(event.at/60)+':'+String(event.at%60).padStart(2,'0')
  return side+' · '+(es?'Asedio ':'Siege ')+when+' · '+laneLabel(event.lane,es)+' ×2 · '+laneLabel(event.from,es)+' ×0'
}

export function activeTeamPing(state,team,event){
  if(event.type!=='ping'||event.team!==team||!(event.t>state.time-4))return false
  const launch=state.siegePlan?.launched?.[1-team]
  return !event.siegeWave||event.siegeWave!==launch?.wave||launch.applied!==false
}

// A lane picked in the draft arrives as an ordinary team ping. Keep the
// map mark and squad order, but don't repeat the player's own route in
// the score stack if that lane already has a route or tower card.
export function repeatsLaneCard(state,me,event,travelling,tower){
  if(event?.actor!==me.id||!laneNames.includes(event.lane)||
      event.label?.toLowerCase()!==event.lane+' lane')return false
  return travelling===event.lane||
    (!!tower&&state.structures.some(b=>b.id===tower&&b.lane===event.lane))
}

// Share the small team-signal slot. Direct teammate signals always take
// priority. A reconnect can rebuild the launch cue from the public snapshot.
export function siegeSignal(state,me,es,key,hints){
  const plan=state.siegePlan
  if(!plan || state.phase!=='live' || state.delayed || state.paused || me.hp<=0 || me.id!==state.observerId)return ''
  const now=state.time, side=me.team
  const moving=plan.launched.some(row=>row && now>=row.at && now<row.at+6)
  const soon=plan.at!=null&&now<plan.at && now>=plan.at-9
  if(soon||moving){
    const rows=moving?plan.launched:plan.orders
    const text=[side,1-side].map(team=>{
      const r=rows[team]
      if(!r||moving&&!(now>=r.at&&now<r.at+6))return ''
      const who=team===side?(es?'Aliados':'Allies'):(es?'Rival':'Enemy')
      return who+(r.applied===false?(es?' · Traslado cancelado':' · Transfer canceled'):' '+laneLabel(r.lane,es)+' ×2')
    }).filter(Boolean)
    if(text.length)return (es?'Asedio':'Siege')+(moving?(es?' en marcha':' out'):' · '+Math.ceil(plan.at-now)+'s')+' · '+text.join(' / ')
  }
  const rival=rivalColumn(plan,now,side)
  if(rival && now>=rival.at && now<rival.at+15 && hints && key){
    const canHold=defenseObjective(state.structures??[],side,rival.lane,state.sockets)
    if(!canHold)return key+(es?' · Avanzar por ':' · Push ')+laneLabel(rival.from,es)
    return key+(es?' · Defender ':' · Defend ')+laneLabel(rival.lane,es)+(es?' o avanzar por ':' or push ')+laneLabel(rival.from,es)
  }
  if(rival && now<rival.at){
    const cost=(es?'Rival ':'Enemy ')+laneLabel(rival.lane,es)+' ×2 · '+laneLabel(rival.from,es)+' ×0'
    const answered=state.counterRoute?.wave===rival.wave && rival.wave!=null
    const reply=hints && key ? key+(answered?(es?' · Cambiar orden':' · Change call'):(es?' · Responder':' · Respond'))+' · ':''
    const decision=!plan.orders[side] && now<plan.closesAt
    return cost+' · '+reply+(decision?(es?'Cierre ':'Lock '):(es?'Salida ':'Launch '))+Math.ceil((decision?plan.closesAt:rival.at)-now)+'s'
  }
  const last=state.siegeReports?.at(-1)
  if(last && now>=last.end && now<last.end+6){
    const action=key?(key+(es?' · Balance':' · Recap')):(es?'Asedio':'Siege')
    const row=state.siegeReports.find(r=>r.wave===last.wave && r.team===side)??last
    const own=row.team===side
    const base=state.siegeDetails?.find(d=>d.wave===row.wave)?.base
    const inner=own?base?.enemy:base?.allies
    if(!row.enemy&&inner)return action+' · '+(own?(es?'Torres interiores rivales':'Enemy inner towers'):
      (es?'Nuestras torres interiores':'Our inner towers'))+' −'+inner
    const hp=row.enemy
    return action+' · '+laneLabel(row.lane,es)+(own?(es?' · Torres rivales ':' · Enemy towers '):(es?' · Nuestras torres ':' · Our towers '))+(hp?'−'+hp:'0')
  }
  if(!hints||!key||plan.orders[side]||plan.closesAt==null)return ''
  const left=plan.closesAt-now
  if(left<=20&&left>12)return key+(es?' · Elige asedio · ':' · Choose siege lane · ')+Math.ceil(left)+'s'
  return ''
}

// Compare only public totals for the same time interval. Other waves and
// players contributed too, so never assign this damage to the engines.
function recapTitle(row,es){
  const when=Math.floor(row.at/60)+':'+String(row.at%60).padStart(2,'0')
  const duration=Math.floor(row.end-row.at)
  return when+' · '+(es?'PV de torres perdidos en ':'Tower HP lost in ')+duration+' s'
}
export function siegeRecap(row,es,viewer=row.team){
  const own=row.team===viewer
  const loss=hp=>hp?'−'+hp:'0'
  const totals=(a,b)=>{
    const [enemy,ours]=own?[a,b]:[b,a]
    return es?'Rival '+loss(enemy)+' · Aliados '+loss(ours):'Enemy '+loss(enemy)+' · Allies '+loss(ours)
  }
  return {
    side:own?(es?'Asedio aliado':'Allied siege'):(es?'Asedio rival':'Enemy siege'),
    title:recapTitle(row,es),
    target:laneLabel(row.lane,es)+' ×2 · '+totals(row.enemy,row.allies),
    donor:laneLabel(row.from,es)+' ×0 · '+totals(row.otherEnemy,row.otherAllies)
  }
}

export function counterRecap(state,row,team,es){
  if(row.team===team)return ''
  const r=state.counterReports?.find(v=>v.wave===row.wave)
  if(!r)return ''
  const time=Math.floor(r.at/60)+':'+String(Math.floor(r.at)%60).padStart(2,'0')
  const call=r.kind==='push'?(es?'Avanzar':'Push'):(es?'Defender':'Defend')
  const post=r.post==='tower'?'T'+r.tier:(es?'Cuartel':'Barracks')
  const outcome=r.hp>0?r.hp+(es?' PV':' HP'):(es?'destruido':'down')
  const nearby=es?'Máximo a 20 m del puesto':'Peak allies within 20 m of post'
  return (es?'Tu última orden ':'Your last call ')+time+' · '+call+' '+laneLabel(r.lane,es)+
    ' · '+post+' '+outcome+' · '+nearby+' '+r.peak
}

// One comparison per horn, even when the teams chose overlapping roads.
// Older replays have public losses but no timing or allied arrival record.
export function siegeComparisons(state,team,es,latestOnly=false){
  const groups=new Map(),reports=state.siegeReports??[],last=reports.at(-1)
  for(const row of reports){
    if(latestOnly&&row.wave!==last.wave)continue
    if(!groups.has(row.wave))groups.set(row.wave,[])
    groups.get(row.wave).push(row)
  }
  const ally=es?'Aliados':'Allies',enemy=es?'Rival':'Enemy',both=es?'Ambos':'Both'
  const loss=n=>n?'−'+n:'0'
  const time=n=>n>0&&n<1?'<1':Math.floor(n)
  return [...groups].map(([wave,rows])=>{
    const own=rows.find(r=>r.team===team),rival=rows.find(r=>r.team!==team)
    const detail=state.siegeDetails?.find(d=>d.wave===wave)
    const lanes=new Map()
    for(const r of [own,rival]){
      if(!r)continue
      for(const [lane,count,a,b] of [[r.lane,2,r.enemy,r.allies],[r.from,0,r.otherEnemy,r.otherAllies]]){
        if(!lanes.has(lane))lanes.set(lane,r===own?{enemy:a,allies:b}:{enemy:b,allies:a})
        lanes.get(lane)[r===own?'ours':'theirs']=count
      }
    }
    if(detail&&(detail.base.enemy||detail.base.allies||detail.open.base))lanes.set('base',detail.base)
    const lines=[]
    for(const [lane,d] of lanes){
      const name=lane==='base'?(es?'Torres interiores':'Inner towers'):laneLabel(lane,es)
      const orders=d.ours===d.theirs?(d.ours==null?'':both+' · '+name+' ×'+d.ours):
        d.theirs==null?ally+' · '+name+' ×'+d.ours:
        d.ours==null?enemy+' · '+name+' ×'+d.theirs:
        name+' · '+ally+' ×'+d.ours+' / '+enemy+' ×'+d.theirs
      const seconds=detail?.open[lane]
      const open=seconds==null?'':(es?'Torre rival vulnerable ':'Enemy tower open ')+time(seconds)+' s'
      lines.push({label:orders||name,hp:enemy+' '+loss(d.enemy)+' · '+ally+' '+loss(d.allies),open})
    }
    let arrival=''
    if(own&&detail?.arrived!=null){
      const lane=laneLabel(own.lane,es),n=detail.arrived
      arrival=lane+' · '+(es?'Máquinas aliadas que ayudaron a abrir una torre':'Allied engines that helped open a tower')+' · '+n+'/2'
    }
    return {title:recapTitle(rows[0],es),arrival,lines,note:rival?counterRecap(state,rival,team,es):''}
  })
}
