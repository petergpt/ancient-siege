import {localPlay} from './match-host.js'
import {laneLabel,laneNames,orderLanes} from './lane-map.js'

const counter=n=>Number.isSafeInteger(n)&&n>=0
const supported=state=>['ancient-assault','tower-race'].includes(state?.variant)
function records(state,me){
  // A downed player's camera may follow a teammate at the buzzer. Only the
  // owner's row carries the server's lane record, regardless of camera.
  if(!supported(state)||state.phase!=='ended'||!Array.isArray(me?.roads))return []
  const rows=orderLanes(state).map(lane=>me.roads.find(r=>r?.lane===lane))
  return rows.every(r=>r&&counter(r.damage)&&counter(r.finishes))?rows:[]
}

// Use the same owner-only, active T1–T3 lanes as the detailed breakdown.
export function raceTowerDamage(state,me){
  if(state?.variant!=='tower-race')return null
  const rows=records(state,me)
  const total=rows.reduce((sum,row)=>sum+row.damage,0)
  return rows.length&&counter(total)?total:null
}

export function roadPlay(state,me,lane,es){
  const row=records(state,me).find(r=>r.lane===lane)
  const p=row?.play
  if(!p||!counter(p.tick)||!Number.isFinite(p.at)||p.at<0)return null
  const tower=[1,2,3].includes(p.tier)&&counter(p.amount)&&p.amount>0&&p.amount<=row.damage
  if(!tower&&(!row.finishes||p.tier!==undefined))return null
  const name=laneLabel(lane,es)
  const text=tower?
    (es?'Primer impacto en torre':'First tower hit')+' · '+name+' T'+p.tier+' · '+p.amount+(es?' PV':' HP'):
    (es?'Primer súbdito rematado':'First creep finish')+' · '+name
  return {tick:p.tick,at:p.at,text}
}

export function nextRoad(state,me,lane){
  if(state.mode!=='practice')return null
  const row=records(state,me).find(r=>r.lane===lane)
  return row?{lane,variant:state.variant,previous:row.damage,...(state.singleLane?{singleLane:true}:{})}:null
}

export function roadFormation(road){
  return laneNames.includes(road?.lane)?laneLabel(road.lane,false)+' lane':null
}

// A goal belongs to one chosen deployment in this tab. Reconnecting to the
// same round keeps it. Changing mode or road in the draft cancels the comparison.
export function roadChallenge(){
  let draft=null,entry=null,round=null
  return {
    home(plan){draft=plan;entry=round=null},
    deploy(mode,variant,formation,singleLane){
      entry=draft&&mode==='practice'&&draft.variant===variant&&!!draft.singleLane===!!singleLane&&
        roadFormation(draft)===formation?draft:null
      round=null
    },
    seat({matchId,playerId}){
      if(!matchId||!playerId)return
      if(entry){round={...entry,matchId,playerId};entry=draft=null}
      else if(round&&(round.matchId!==matchId||round.playerId!==playerId))round=null
    },
    current(state,me){
      return round&&state?.mode==='practice'&&state.variant===round.variant&&!!state.singleLane===!!round.singleLane&&
        state.matchId===round.matchId&&me?.id===round.playerId?round:null
    }
  }
}

export function goalLine(goal,es,rows=[]){
  if(!goal)return ''
  const {lane,previous}=goal
  const name=laneLabel(lane,es),now=rows.find(r=>r.lane===lane)?.damage
  const hp=es?' PV':' HP'
  let text
  if(now===undefined){
    text=previous?(es?'Iguala tu daño directo a las torres del carril':'Match your direct lane tower damage')+' · '+previous+hp:
      (es?'Daña una torre del carril con un impacto directo':'Land a direct hit on a lane tower')
  }else{
    const outcome=now>previous?(previous?(es?'Superaste tu marca':'Beat your mark'):(es?'Primer impacto conseguido':'First hit secured')):
      now===previous&&now?(es?'Igualaste tu marca':'Matched your mark'):(es?'Objetivo pendiente':'Goal missed')
    text=outcome+' · '+(es?'Ahora ':'This match ')+now+hp+' · '+(es?'Anterior ':'Last match ')+previous+hp
  }
  return '<p class="road-goal"><b>'+(es?'Reto personal':'Personal goal')+' · '+name+'</b> '+text+'</p>'
}

const paths={top:'M4 20V4h16',mid:'M4 20 20 4m-8 0h8v8',bottom:'M4 20h16V4'}
export function laneRecord(state,me,es,clock,goal){
  const rows=records(state,me)
  if(!rows.length)return ''
  const solo=state.mode==='practice'
  const best=Math.max(...rows.map(r=>r.damage))
  const heading=state.singleLane?(es?'Tu avance por el centro':'Your Mid push'):(es?'Tu avance por carril':'Your push by lane')
  const note=es?'Daño directo a torres T1–T3 y remates de súbditos.':'Direct damage to T1–T3 towers and creep finishes.'
  const plan=es?'Elige un carril e intenta superar tu marca.':'Pick a lane and try to beat your mark.'
  const cards=rows.map(r=>{
    const lane=laneLabel(r.lane,es),play=roadPlay(state,me,r.lane,es)
    const replay=play&&!localPlay?'<button type="button" class="road-clip" data-road-play="'+r.lane+'" aria-label="'+
      (es?'Ver':'Watch')+' · '+clock(play.at)+' · '+play.text+'"><span aria-hidden="true">▶</span> '+clock(play.at)+' · '+
      (r.play.tier?(es?'Primer impacto':'First hit'):(es?'Primer remate':'First finish'))+'</button>':''
    return '<li><h4><svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[r.lane]+'"/></svg>'+lane+'</h4>'+
      '<div class="road-stats"><b>'+r.damage+(es?' PV':' HP')+'</b> · '+r.finishes+' '+
      (es?(r.finishes===1?'remate':'remates'):(r.finishes===1?'finish':'finishes'))+'</div>'+
      (state.singleLane?'':'<span class="road-fill" aria-hidden="true"><i style="width:'+(best?100*r.damage/best:0)+'%"></i></span>')+
      replay+(solo?'<button class="road-next" type="button" data-press="result-road-'+r.lane+'">'+
        (state.singleLane?(es?'Supera tu marca':'Beat your mark'):(es?'Preparar ':'Set up ')+lane)+' <span aria-hidden="true">→</span></button>':'')+'</li>'
  }).join('')
  return '<section class="road-record" aria-labelledby="road-heading"><h3 id="road-heading">'+heading+'</h3><p>'+note+
    (solo&&!state.singleLane?' '+plan:'')+'</p>'+goalLine(goal,es,rows)+'<ul>'+cards+'</ul></section>'
}
