// The only moving mark on these maps is the owner's recorded pose. The
// relative final bearing lives beside the last hit, never at a world point.
import {closeMap,lossSequence} from './loss-detail.js'
import {LANES,SOCKETS} from '../game/map.js'
import {laneNames,laneLabel,projectLane} from './lane-map.js'
import {positionLabel} from './map-hud.js'
import {recapAttack} from './engagement-feedback.js'
import {dressingLoss} from './support-feedback.js'
import {WEAPONS} from '../game/combat.js'
import {spanishWeapons} from './sparse-wallet.js'

const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const bearings={
  ahead:['from ahead','de frente','↑'],
  'front left':['from front left','de frente a la izquierda','↖'],
  'front right':['from front right','de frente a la derecha','↗']
}
const directions=[['N','NE','E','SE','S','SW','W','NW'],['N','NE','E','SE','S','SO','O','NO']]
const mapArrows=['↑','↗','→','↘','↓','↙','←','↖']
const heading=(p,es)=>directions[+es][Math.round(p.heading/45)%8]
const pose=p=>p&&[p.x,p.z,p.heading].every(Number.isFinite)&&Math.abs(p.x)<=114&&Math.abs(p.z)<=114&&p.heading>=0&&p.heading<360
const valid=r=>!!r&&pose(r.first)&&pose(r.fallen)&&Number.isFinite(r.at)&&Number.isFinite(r.span)&&r.span>=0&&
  Number.isSafeInteger(r.hits)&&r.hits>0&&Number.isFinite(r.damage)&&r.damage>=r.finalDamage&&Number.isFinite(r.finalDamage)&&r.finalDamage>0
const label=(p,team,es)=>{
  const area=positionLabel({...p,team},es?'es':'en')
  if(area!==(es?'Cruce del río':'River crossing'))return area
  const nearest=laneNames.map(lane=>({lane,...projectLane(lane,p.x,p.z)})).sort((a,b)=>a.offset2-b.offset2)[0]
  return nearest.offset2<=144?laneLabel(nearest.lane,es)+' · '+area:area
}
const points=path=>path.map(p=>Math.round(p.x)+','+Math.round(p.z)).join(' ')
const roads=Object.values(LANES).map(path=>'<polyline points="'+points(path)+'"/>').join('')
const field='<path fill="#142f2c" d="M-118-118H118V118H-118Z"/>'+
  '<path fill="#302528" d="M-118-88V-118H118V86Z"/>'+
  '<path fill="none" stroke="#eff6de" opacity=".09" stroke-width="2" d="M-60-118V118M0-118V118M60-118V118M-118-60H118M-118 0H118M-118 60H118"/>'+
  '<path fill="none" stroke="#357786" stroke-width="15" d="M-118-87Q-58-44 0-1T118 83"/>'+
  '<path fill="none" stroke="#63989d" stroke-width="3" d="M-118-87Q-58-44 0-1T118 83"/>'+
  '<g fill="none" stroke="#10191c" stroke-width="10" stroke-linejoin="round">'+roads+'</g>'+
  '<g fill="none" stroke="#86928a" stroke-width="5" stroke-linejoin="round">'+roads+'</g>'+
  SOCKETS.map((p,i)=>'<path transform="translate('+Math.round(p.x)+' '+Math.round(p.z)+')" fill="'+(i?'#f18c68':'#72d8be')+'" stroke="#0a151b" stroke-width="3" d="M0-14 13 0 0 14-13 0Z"/>').join('')+
  '<path stroke="#bd985e" fill="none" stroke-width="2" d="M-95-124h-29v29M95-124h29v29M-95 124h-29v-29M95 124h29v-29"/>'+
  '<path fill="#fff1ce" d="M-99-111l-7 17 7-5 7 5z"/><text x="-99" y="-77" fill="#fff1ce" text-anchor="middle" font-family="sans-serif" font-size="17">N</text>'

export function lossMap(p,first=false){
  if(!pose(p))return ''
  return '<svg class="loss-map" viewBox="-131 -131 262 262" aria-hidden="true" focusable="false">'+field+
    '<g transform="translate('+p.x+' '+p.z+') rotate('+p.heading+')" stroke="#061116" stroke-linejoin="round">'+
    '<path fill="#f4c269" stroke-width="5" d="M-24-33Q0-49 24-33L0-5Z"/>'+
    (first?'<path fill="#11252a" stroke="#64e2cf" stroke-width="5" d="M0-18 18 0 0 18-18 0Z"/><circle r="5" fill="#e2fffa" stroke="none"/>':'<circle r="17" fill="#102024" stroke-width="4"/><circle r="13" fill="none" stroke="#ffdc8e" stroke-width="4"/>'+
    '<circle r="6" fill="#fff8de" stroke="none"/>')+'</g></svg>'
}

export function lossCopy(r,team,es=false,overhead=false){
  if(!valid(r))return null
  const hp=es?' PV':' HP'
  const b=Object.hasOwn(bearings,r.bearing)?bearings[r.bearing]:null
  let bearing=b?.[+es]??(es?'dirección desconocida':'direction unknown')
  let arrow=b?.[2]||''
  if(overhead&&b){
    // Rotate the existing coarse sector into the north-up map. Use only
    // the frozen victim pose, even after changing targets or spectating.
    const offset=r.bearing==='front left'?-1:r.bearing==='front right'?1:0
    const sector=(Math.round(r.fallen.heading/45)+offset+8)%8
    arrow=mapArrows[sector]
    bearing=(es?'desde el ':'from ')+directions[+es][sector]
  }
  const item=es&&Object.keys(spanishWeapons).find(id=>WEAPONS[id]?.name===r.attack)
  const attack=item?spanishWeapons[item]:(es&&{Gunfire:'Disparos','Operator attack':'Ataque de operador','Knife strike':'Golpe de cuchillo','Concussion orb':'Orbe de conmoción'}[r.attack])||recapAttack(r,es?'es':'en')
  const source=r.name||attack||(es?'Campo de batalla':'Battlefield')
  const final=(es?'Último golpe':'Final hit')+' · '+source+' · −'+r.finalDamage+hp
  const count=r.hits===1?(es?'1 impacto':'1 hit'):r.hits+(es?' impactos':' hits')
  const seconds=r.span.toFixed(1).replace('.',es?',':'.')
  const duration=r.hits===1?'':(es?' en ':' in ')+(r.span<.05?(es?'<0,1':'<0.1'):seconds)+' s'
  const total=(es?'Perdiste '+r.damage+hp:r.damage+hp+' lost')+' · '+count+duration
  const earlier=r.hits===1?'':(es?'Impactos previos · Perdiste ':'Earlier hits · ')+(r.damage-r.finalDamage)+hp+(es?'':' lost')
  const describe=p=>label(p,team,es)+' · '+(es?'Mirabas al ':'Facing ')+heading(p,es)
  return {final,total,earlier,bearing,attack:r.name?attack:'',arrow,first:describe(r.first),fallen:describe(r.fallen)}
}

const angle=c=>'<span class="loss-angle">'+(c.arrow?'<span aria-hidden="true">'+c.arrow+'</span> ':'')+esc(c.bearing)+'</span>'
const spot=(first,text)=>'<span class="loss-spot'+(first?' loss-first':'')+'">'+text+'</span>'
const before=(r,c,es)=>r.hits>1?'<div class="loss-start">'+spot(true,'<b>'+(es?'Primer impacto':'First hit')+'</b> · '+esc(c.first)+
  (c.earlier?'<span class="loss-before">'+esc(c.earlier)+'</span>':''))+'</div>':''
const boardCache=new WeakMap()
export function boardLoss(r,team,es,mapKey=''){
  if(!valid(r))return ''
  const cache=boardCache.get(r)
  if(cache&&cache.team===team&&cache.es===es&&cache.mapKey===mapKey)return cache.html
  const c=lossCopy(r,team,es)
  const map=mapKey?'<div class="loss-find">'+esc(mapKey)+(es?' · Busca tu última posición en el mapa':' · Find your last position on the map')+'</div>':''
  const html='<section class="board-loss">'+closeMap(r)+'<div class="loss-board-text"><div class="loss-end">'+
    spot(false,'<b>'+(es?'Tu última muerte':'Your last death')+'</b> · '+esc(c.fallen))+'</div>'+
    '<div>'+esc(c.final)+' · '+angle(c)+'<br>'+esc(c.total)+(c.attack?' · '+esc(c.attack):'')+'</div>'+map+'</div>'+
    (r.hits>1?'<div class="loss-board-steps">'+before(r,c,es)+lossSequence(r,es)+'</div>':'')+'</section>'
  boardCache.set(r,{team,es,mapKey,html})
  return html
}

// The last recap stays in this seat's in-memory overview. A different session,
// a rewind or an unobserved later death must not inherit the previous one.
export function createLossHistory(){
  let saved=null
  function clear(){saved=null}
  function observe(state,p){
    if(!p||!state?.matchId||state.phase!=='live'||state.delayed||p.hp>0&&state.observerId&&state.observerId!==p.id){clear();return}
    if(saved&&(saved.match!==state.matchId||saved.owner!==p.id||saved.deaths!==p.deaths||state.time<saved.recap.at))clear()
    if(p.hp<=0){
      const recap=p.deathRecap
      saved=valid(recap)&&recap.at<=state.time?{match:state.matchId,owner:p.id,deaths:p.deaths,recap}:null
    }else if(saved)saved.returned??=state.time
  }
  // The full map can mark the player's last position for one minute on
  // return. Never draw it for another seat or on a delayed perspective.
  function mark(state,p){
    if(!saved||!Number.isFinite(saved.returned)||!state||!p||state.phase!=='live'||state.result||state.delayed||
       state.matchId!==saved.match||p.id!==saved.owner||state.observerId!==p.id||p.deaths!==saved.deaths||
       !(p.hp>0)||!(state.time>=saved.returned&&state.time<saved.returned+60))return null
    const {x,z}=saved.recap.fallen
    return {x,z}
  }
  return {clear,observe,mark,board:(team,es,key)=>boardLoss(saved?.recap,team,es,key)}
}

export const lossMarkup='<div id="death-chart" hidden></div>'
export function createLossDisplay(id){
  const chart=id('death-chart'),summary=id('damage-summary'),history=id('loss-history')
  let last=''
  function clear(){
    if(!last)return
    last=''
    chart.hidden=true
    chart.replaceChildren()
    history.hidden=true
    history.replaceChildren()
    summary.replaceChildren()
    summary.removeAttribute('aria-label')
    summary.removeAttribute('title')
    delete id('death').dataset.report
  }
  function show(state,p,es,boardKey,mapKey='',touch=false,overhead=false){
    const r=p.deathRecap
    if(!valid(r)||state.phase!=='live'||p.hp>0||state.delayed||r.at>state.time||p.reviveAt>state.time){clear();return false}
    const loss=dressingLoss(state,p,es)
    const key=[state.matchId,p.id,p.deaths,r.at,es,boardKey,mapKey,loss,touch,overhead].join('/')
    if(last===key)return true
    last=key
    const c=lossCopy(r,p.team,es,overhead)
    const more=es?'Detalles del daño':'Damage details'
    const shortcut=touch?'':' · Alt+I'
    const later=touch?(es?'Marca en el mapa al volver (60 s)':'Map mark on return (60 s)'):mapKey&&boardKey?
      boardKey+(es?' · Historial   /   ':' · Review   /   ')+mapKey+(es?' · Marca al volver (60 s)':' · Map mark on return (60 s)'):
      (boardKey?boardKey+' · ':'')+(es?'Última muerte en Estado de la partida':'Last death in Match overview')
    id('death').dataset.report='known'
    const local=closeMap(r)
    chart.innerHTML=lossMap(r.fallen)+local
    chart.hidden=false
    summary.innerHTML='<span class="loss-place">'+esc(c.fallen)+'</span><span class="loss-final">'+esc(c.final)+' · '+angle(c)+'</span>'+
      '<span class="loss-total">'+esc(c.total)+'</span><span class="loss-more">'+(es?'Detalles':'Details')+shortcut+'</span>'+
      (loss?'<span class="loss-stopped">'+esc(loss)+'</span>':'')
    summary.setAttribute('aria-label',[c.fallen,c.final,c.bearing,c.total,loss,more].filter(Boolean).join('. '))
    summary.title=more+shortcut
    history.innerHTML=local+'<div class="loss-exchange"><div class="loss-end">'+spot(false,esc(c.fallen))+'</div>'+
      before(r,c,es)+lossSequence(r,es)+'<span class="loss-later">'+(c.attack?esc(c.attack)+' · ':'')+esc(later)+'</span></div>'
    history.hidden=false
    return true
  }
  return {show,clear}
}
