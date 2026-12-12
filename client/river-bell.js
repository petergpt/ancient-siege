import {atBell,bellRules,nextBell} from '../game/river-bell.js'
import {bellRoads,bellRoad,canDirectBell,prizeLane} from '../game/bell-orders.js'
import {laneLabel,teamInk} from './lane-map.js'

const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
const side=(team,me,es)=>team===me.team?(es?'Aliados':'Allies'):(es?'Rivales':'Rivals')
const bank=(lane,es)=>lane==='top'?(es?'Norte':'North'):(es?'Sur':'South')
const seconds=t=>Math.max(0,Math.ceil(t))+'s'
const shape='M-1 -8h2v2C5 -5 5 -2 5 2l2 2v1H-7V4l2-2c0-4 0-7 4-8z M-2 6h4Q0 10 -2 6'
const icon='<svg aria-hidden="true" viewBox="-11 -11 22 22"><path fill="currentColor" d="'+shape+'"/></svg>'
const roadMarks={
  top:'M4 20V5h15m-4-4 4 4-4 4',
  mid:'M4 20 19 5m-7 0h7v7',
  bottom:'M4 20h15V5m-4 4 4-4 4 4'
}
const roadIcon=lane=>'<svg aria-hidden="true" viewBox="0 0 25 25" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path opacity=".22" d="M4 20V5h15v15H4L19 5"/><path d="'+roadMarks[lane]+'"/></svg>'
export const bellPanel=()=>`<details id="river-bell" class="map-decision" name="map-decision" data-decision="bell" hidden>
  <summary>${icon}<strong></strong><time role="timer" aria-live="off"></time></summary>
  <div class="decision-options">
  <div><span></span><meter min="0" max="${bellRules.hold}"></meter></div>
  <button type="button" hidden></button>
  <div class="bell-roads" role="group" hidden>${bellRoads.map(lane=>
    '<button type="button" data-bell-road="'+lane+'">'+roadIcon(lane)+'<b></b><small></small></button>').join('')}</div>
  <button type="button" data-meet-engine hidden></button></div></details>`

const put=(node,value)=>{if(node.textContent!==value)node.textContent=value}
function latestEngine(state,me){
  let best
  for(const c of state.creeps||[])if(c.bellEngine&&c.team===me.team&&c.hp>0&&(!best||c.bellOpens>best.bellOpens))best=c
  return best
}

// Bind to the offer the player pressed. Holding a pointer through a redraw,
// a new horn or a change of connection cannot spend a different reward.
export function bindBell(el,action,ready){
  const identity=b=>[b.dataset.opens,b.dataset.match,b.dataset.life,b.dataset.engine].join('/')
  let pressed
  el.addEventListener('pointerdown',e=>{
    const b=e.target.closest('button')
    pressed=b?identity(b):null
  })
  el.addEventListener('pointercancel',()=>{pressed=null})
  el.addEventListener('click',e=>{
    const b=e.target.closest('button'),at=pressed
    pressed=null
    if(!b||b.disabled||b.closest('[hidden]')||!ready()||e.detail&&at&&at!==identity(b))return
    const opens=Number(b.dataset.opens)
    if(b.dataset.bellRoad)action('bellOrder',{opens,lane:b.dataset.bellRoad})
    else if(b.hasAttribute('data-meet-engine'))action('meetEngine',b.dataset.engine)
    else action('bellTravel',opens)
  })
}

// Use the existing map shortcut, including on a pinned road. The centre
// remains available for local danger and for players actually in the ring.
export function bellShortcut(state,me,es){
  const b=state.riverBell,t=state.time
  if(!b||state.phase!=='live'||state.paused||state.result||state.delayed||me.hp<=0||state.observerId!==me.id)return ''
  if(canDirectBell(state,me))return (es?'Enviar máquina':'Send engine')+' · '+seconds(b.launch-t)
  if(b.winner>=0){
    if(t>=b.launch+4)return ''
    return (b.winner===me.team?(es?'Aliados':'Allies'):(es?'Rivales':'Rivals'))+' ◆ '+laneLabel(prizeLane(b),es)
  }
  if(t>=b.closes)return ''
  return (es?'Campana':'Bell')+' · '+bank(b.lane,es)+' '+(t<b.opens?'−'+seconds(b.opens-t):seconds(b.closes-t))
}
function roadText(row,es){
  if(row.full)return es?'Lleno ahora':'Full now'
  if(row.exposed)return es?'Defensa urgente':'Home exposed'
  const f=row.front
  if(!f)return es?'Base rival':'Enemy base'
  return (f.type==='tower'?'T'+f.tier:(es?'Cuartel':'Barracks'))+' · '+Math.ceil(100*f.hp/f.maxHp)+'%'
}
function syncPrize(el,state,me,es,connected,engine){
  const group=el.querySelector('.bell-roads')
  if(!group)return
  const b=state.riverBell,owner=!state.delayed&&me.id===state.observerId&&me.hp>0&&!state.paused
  group.hidden=!(owner&&canDirectBell(state,me))
  if(!group.hidden){
    const label=es?'Fijar el carril de la máquina':'Commit the engine to a lane'
    if(group.getAttribute('aria-label')!==label)group.setAttribute('aria-label',label)
    for(const button of group.querySelectorAll('button')){
      const lane=button.dataset.bellRoad
      button.disabled=!connected
      put(button.querySelector('b'),laneLabel(lane,es))
      put(button.querySelector('small'),roadText(bellRoad(state,me.team,lane),es))
    }
  }
  const meet=el.querySelector('[data-meet-engine]')
  meet.hidden=!(owner&&engine&&Math.hypot(engine.x-me.x,engine.z-me.z)>7)
  if(!meet.hidden){
    meet.disabled=!connected
    if(meet.dataset.engine!==engine.id)meet.dataset.engine=engine.id
    put(meet,es?'Ir a la máquina':'Meet engine')
  }
  for(const button of el.querySelectorAll('button')){
    const identity={match:state.matchId,life:me.deaths,opens:b?.opens??0}
    for(const k of Object.keys(identity))if(button.dataset[k]!==String(identity[k]))button.dataset[k]=identity[k]
  }
}

function outcome(b,me,es){
  const who=side(b.winner,me,es), lane=laneLabel(prizeLane(b),es)
  if(b.launched===false)return who+' · '+lane+(es?' lleno, sin máquina':' full, no engine')
  if(b.launched)return who+' · '+(es?'Máquina en marcha por ':'Engine marching on ')+lane
  return who+' · '+(es?'Máquina extra en ':'Extra engine on ')+lane+' · '+clock(b.launch)
}
function contest(b,me,es){
  const near=me.hp>0&&atBell(b,me)
  if(b.contested)return es?'En disputa · Avance detenido':'Contested · Progress paused'
  if(b.team>=0){
    const who=side(b.team,me,es)
    if(near&&b.team!==me.team)return es?'Borrando avance rival':'Clearing rival progress'
    return who+' · '+b.progress.toFixed(1)+' / '+bellRules.hold+' s'
  }
  return es?'Mantén el círculo 4 s':'Hold the circle for 4s'
}

// Share the existing squad signal line. Distant players get brief changes
// of state. Keep the countdown in view for a player approaching the river.
export function bellSignal(state,me,es,mapKey){
  const b=state.riverBell,t=state.time
  if(!b||state.phase!=='live'||state.paused||state.delayed||me.hp<=0||me.id!==state.observerId)return ''
  const d=Math.round(Math.hypot(b.x-me.x,b.z-me.z))
  if(b.winner>=0){
    if(t<b.wonAt+6&&canDirectBell(state,me)&&mapKey)return (es?'Campana ganada':'Bell won')+' · '+mapKey+(es?' para elegir carril':' to choose lane')
    return t<b.wonAt+5||t<b.orderedAt+4||t>=b.launch&&t<b.launch+4?outcome(b,me,es):''
  }
  if(t>=b.closes)return t<b.closes+3?(es?'Campana sin reclamar':'Bell unclaimed'):''
  const name=(es?'Campana ':'Bell · ')+bank(b.lane,es)
  if(t<b.opens){
    if(t>b.opens-10&&d>35)return ''
    return name+' · '+(es?'Abre en ':'Opens in ')+seconds(b.opens-t)+' · '+(es?'Máquina ':'Engine ')+laneLabel(b.lane,es)+(mapKey?' · '+mapKey:'')
  }
  if(d>35&&t>=b.opens+5)return ''
  const here=atBell(b,me)
  return (here?(es?'Campana · ':'Bell · '):name+' '+d+' m · ')+contest(b,me,es)+(here?' · '+seconds(b.closes-t):'')
}

export function syncBell(el,state,me,es,connected=true){
  if(!el)return
  const b=state.riverBell,t=state.time,next=nextBell(t)
  const live=state.variant==='ancient-assault'&&['practice','private','unranked'].includes(state.mode)
  const active=b&&(b.winner>=0||t<b.closes)
  const unit=live&&latestEngine(state,me)
  const engine=unit&&(!active||b.winner===me.team&&b.launched&&unit.bellOpens===b.opens)?unit:null
  el.hidden=!live||(!active&&!next&&!engine)
  if(el.hidden)return
  const site=(active?b:next)??engine, lane=laneLabel(site.lane,es)
  const head=(es?'Campana del río':'River Bell')+' · '+bank(site.lane,es)
  const open=active&&t>=b.opens&&b.winner<0
  let title=head,timer=''
  const marker=active&&b.winner===me.team&&b.launched!==false?(es?' Busca el rombo dorado al salir.':' Look for the gold diamond at launch.'):''
  let detail
  if(engine){
    const d=Math.round(Math.hypot(engine.x-me.x,engine.z-me.z))
    title='◆ '+(es?'Máquina aliada':'Allied engine')+' · '+laneLabel(engine.lane,es)
    detail=Math.ceil(engine.hp)+'/'+engine.maxHp+(es?' PV':' HP')+(me.hp>0?' · '+d+' m':'')+
      (d<=7&&me.hp>0?(es?' · Escolta cerca':' · You are alongside'):'')+
      (next?' · '+(es?'Próxima campana ':'Next Bell ')+clock(next.opens):'')
  }else if(active&&b.winner>=0){
    const choose=canDirectBell(state,me)&&state.observerId===me.id&&!state.delayed
    title=choose?(es?'Enviar máquina':'Send engine'):t<b.launch?
      side(b.winner,me,es)+' · '+(es?'Máquina en ':'Engine on ')+laneLabel(prizeLane(b),es):outcome(b,me,es)
    if(t<b.launch)timer=seconds(b.launch-t)
    detail=choose?
      (es?'Orden pública y definitiva. Sin orden va a ':'Public and final. Defaults to ')+lane+' · '+clock(b.launch):
      b.launched===false?(es?'No había espacio al salir.':'No room at departure.'):
      b.launched?(b.winner===me.team?(es?'Máquina perdida':'Engine lost'):(es?'Vigila ese carril.':'Watch that lane.')):
      b.destination?(es?'Carril confirmado. Ambos equipos ven la orden.':'Lane locked. Both teams can see the order.')+marker:
      (es?'El carril puede cambiar antes de la salida.':'The lane can change until departure.')
    if(!connected&&b.winner===me.team&&!b.destination&&t<b.launch)detail=es?'Actualizando la partida…':'Updating match…'
  }else if(active){
    timer=open?seconds(b.closes-t):'−'+seconds(b.opens-t)
    detail=(open&&(b.team>=0||b.contested)?contest(b,me,es)+' · ':'')+
      (es?'Mantén el círculo 4 s sin rivales y dirige una máquina extra.':'Hold for 4s to direct an extra engine. Rivals pause capture.')
  }else{
    timer=clock(site.opens)
    detail=es?'Gana el círculo y elige el carril de una máquina extra.':'Win the circle to direct an extra engine.'
  }
  syncPrize(el,state,me,es,connected,engine)
  const countdown=el.querySelector('time')
  if(countdown)put(countdown,timer)
  for(const [tag,text] of [['strong',title],['span',detail]]){
    const node=el.querySelector(tag)
    if(node.textContent!==text)node.textContent=text
  }
  const meter=el.querySelector('meter')
  meter.hidden=!open
  if(open){meter.value=b.progress;meter.setAttribute('aria-label',es?'Progreso de la campana':'Bell progress')}
  const travel=el.querySelector('button')
  travel.hidden=!active||b.winner>=0||state.paused||state.delayed||me.id!==state.observerId||
    me.hp<=0||atBell(b,me)||state.phase!=='live'
  if(!travel.hidden){
    travel.dataset.opens=String(b.opens)
    travel.disabled=!connected
    const label=connected?(es?'Ir a la campana':'Run to bell'):(es?'Actualizando…':'Updating…')
    if(travel.textContent!==label)travel.textContent=label
    travel.title=es?'Solo tú. La marcha se detiene ante peligro o al moverte.':'Only you move. Danger or manual movement stops the run.'
  }
  el.classList.toggle('ringing',!!active||!!engine)
}

export function bellRecap(rows,me,es){
  if(!rows?.length)return ''
  const lines=rows.map(b=>{
    const result=b.launched===undefined?(es?'La partida terminó antes de la salida':'Match ended before departure'):
      b.launched===false?(es?'Carril lleno':'Lane full'):
      Math.round(b.damage)+(es?' de daño a estructuras':' structure damage')
    return '<li>'+clock(b.wonAt)+' · '+side(b.team,me,es)+' · '+(b.bank?bank(b.bank,es)+' → ':'')+laneLabel(b.lane,es)+' · '+result+'</li>'
  })
  return '<h3 class="panel-section">'+(es?'Máquinas de la campana':'River Bell engines')+'</h3><ul class="copy">'+lines.join('')+'</ul>'
}

let bellPath
export function drawBell(c,at,state,large){
  const b=state.riverBell
  if(!b||b.winner>=0||state.time>=b.closes)return
  const x=at(b.x),z=at(b.z),s=large?1.46:.91
  const color=b.contested?'#fff':teamInk[b.team]??'#ffd47b'
  c.save()
  c.translate(x,z)
  c.strokeStyle='#12171b';c.lineWidth=large?4:3
  c.beginPath();c.arc(0,0,Math.abs(at(bellRules.radius)-at(0)),0,Math.PI*2);c.stroke()
  c.lineWidth=1.5;c.strokeStyle=color;c.stroke()
  // Offset the marker so it never covers a player in the circle.
  c.scale(s,s);c.translate(0,-23)
  c.fillStyle='#151b21';c.beginPath();c.arc(0,0,11,0,Math.PI*2)
  c.moveTo(-4,9);c.lineTo(0,16);c.lineTo(4,9);c.fill()
  c.strokeStyle='#d7b573';c.lineWidth=1;c.stroke()
  if(b.progress>0){
    c.beginPath();c.arc(0,0,11,-Math.PI/2,Math.PI*(2*b.progress/bellRules.hold-.5))
    c.lineWidth=3;c.strokeStyle=color;c.stroke()
  }
  c.fillStyle=color;c.fill(bellPath??=new Path2D(shape))
  c.restore()
}
