import {canDirectBell} from '../game/bell-orders.js'
import {rivalColumn} from '../game/siege-plan.js'

const panels=new WeakMap()

// Open the most urgent available choice once. A new offer must never
// replace an in-progress draft or move the confirmation under the pointer.
export function firstDecision(state,me,visible){
  const options=[]
  const plan=state.siegePlan, bell=state.riverBell, hire=state.vanguardHire
  if(visible.bell&&bell){
    if(canDirectBell(state,me)&&me.id===state.observerId&&!state.delayed)options.push(['bell',bell.launch])
    else if(bell.winner<0&&state.time<bell.closes)options.push(['bell',bell.closes])
  }
  if(visible.hire&&hire&&state.time<hire.at&&!hire.teams[me.team]&&
    me.credits-(hire.reserved??0)>=hire.price)options.push(['hire',hire.at])
  if(visible.siege&&plan){
    if(plan.closesAt>state.time&&!plan.orders[me.team])options.push(['siege',plan.closesAt])
    const rival=rivalColumn(plan,state.time,me.team)
    if(rival)options.push(['siege',rival.at+30])
  }
  return options.sort((a,b)=>a[1]-b[1])[0]?.[0]??['siege','bell','hire'].find(k=>visible[k])
}

function mount(el){
  const board=el.closest('.tactical-board')
  const top=el.querySelector('[data-orders-top]')
  top.addEventListener('click',event=>{
    event.stopPropagation()
    const grid=el.querySelector('.lane-grid')
    const target=grid.querySelector('[data-lane-hold][data-threat]:not([hidden])')||
      grid.querySelector('button[data-active]:not([hidden])')||grid.querySelector('button:not([hidden])')
    target?.focus({preventScroll:true})
    el.closest('.tactical-side').scrollTop=0
  })
  const slots={}
  for(const item of board.querySelectorAll('.map-decision')){
    const key=item.dataset.decision
    const jump=board.querySelector('[data-map-jump="'+key+'"]')
    slots[key]={item,jump,timer:item.querySelector('summary time'),shortcut:jump.querySelector('time')}
    jump.addEventListener('click',event=>{
      event.stopPropagation()
      if(item.hidden)return
      item.open=true
      const target=item.querySelector('.siege-answer:not([hidden]) button:enabled')||
        [...item.querySelectorAll('button:enabled')].find(b=>!b.closest('[hidden]'))||item.querySelector('summary')
      target.focus({preventScroll:true})
      item.scrollIntoView({block:'start'})
      target.scrollIntoView({block:'nearest'})
    })
  }
  const panel={slots}
  panels.set(el,panel)
  return panel
}

export function syncMapDecisions(el,state,me,es){
  const panel=panels.get(el)??mount(el),{slots}=panel
  const visible={}
  for(const [key,{item,jump,timer,shortcut}] of Object.entries(slots)){
    const show=!item.hidden&&(!el.hidden||key==='bell')
    visible[key]=show
    if(!show&&item.open)item.open=false
    const quick=show&&(key!=='bell'||item.classList.contains('ringing'))
    if(jump.hidden===quick)jump.hidden=!quick
    if(quick&&key==='hire'){
      const locked=state.time>=state.vanguardHire.at||!!state.vanguardHire.teams[me.team]
      const name=locked?(es?'Vanguardia ':'Vanguard '):(es?'Contratar ':'Hire ')
      if(jump.firstChild.nodeValue!==name)jump.firstChild.nodeValue=name
    }
    // Siege can have a second, more urgent countercall clock.
    if(quick&&key!=='siege'&&shortcut.textContent!==timer.textContent)shortcut.textContent=timer.textContent
  }
  if(!panel.initialized&&state.phase!=='assembly'){
    const first=firstDecision(state,me,visible)
    if(first)slots[first].item.open=true
    panel.initialized=!!first
  }
}
