import {orderText} from './lane-map.js'

export function replyMarkup(es) {
  return `<section class="squad-replies" hidden aria-label="${es?'Respuesta de equipo':'Squad response'}">
    <div class="reply-title"><b></b><time role="timer" aria-live="off"></time></div>
    <div class="reply-caller"></div>
    <div class="reply-roster" role="status"></div>
    <div class="reply-route" hidden></div>
    <div class="rally-detail" hidden></div>
    <div class="reply-actions">
      <button type="button" data-squad-reply="join"></button>
      <button type="button" data-squad-reply="decline"></button>
    </div>
  </section>`
}

// Keep the message short beside the minimap. The map lists the individual
// responders, and shows only confirmations that came back from the host.
export function replyHint(order,me,es,mapKey) {
  const {actor,joined,declined,members}=order
  if(actor!==me.id){
    if(joined.includes(me.id))return es?'Vas en camino':'On my way'
    if(declined.includes(me.id))return es?'Has pasado':'You passed'
    return [mapKey,es?'Responder':'Reply'].filter(Boolean).join(' · ')
  }
  if(order.solo&&!members.length)return es?'Sin bots asignados':'No bots assigned'
  const votes=[]
  if(joined.length)votes.push(joined.length+(es?' van':' in'))
  if(declined.length)votes.push(declined.length+(es?' pasan':' pass'))
  if(members.length)votes.push(members.length+(members.length===1?' bot':' bots'))
  return votes.join(' · ') || (es?'Sin respuestas':'Awaiting replies')
}

const set=(node,value)=>{if(node.textContent!==value)node.textContent=value}
const tiles={scout:0,warden:25,medic:50,quartermaster:75,trickster:100}
const rendered=new WeakMap()

// Build groups from the recipient's confirmed roster. A pass, a human
// promise and an assigned bot have different meanings even on one call.
export function replyGroups(order,me,players,es){
  const groups=[
    [order.joined,es?'Van':'Joining','join'],
    [order.members,'Bots','bots'],
    [order.declined,es?'Pasan':'Passing','pass']
  ]
  return groups.flatMap(([ids,title,kind])=>{
    const people=(ids??[]).flatMap(id=>{
      const p=players.find(p=>p.team===me.team&&p.id===id)
      if(!p)return []
      const name=id===me.id?(es?'Tú':'You'):p.name||p.callsign
      return name?[{name,role:p.role,team:p.team}]:[]
    })
    return people.length?[{title,kind,people}]:[]
  })
}

function roster(el,groups,empty){
  const stamp=JSON.stringify([groups,empty])
  if(rendered.get(el)===stamp)return
  rendered.set(el,stamp)
  const nodes=groups.map(({title,kind,people})=>{
    const row=document.createElement('div')
    row.dataset.response=kind
    const label=document.createElement('strong')
    label.textContent=title+' · '+people.length
    row.append(label)
    for(const p of people){
      const person=document.createElement('span')
      if(Object.hasOwn(tiles,p.role)){
        const portrait=document.createElement('i')
        portrait.setAttribute('aria-hidden','true')
        portrait.style.backgroundPosition=tiles[p.role]+'% '+(p.team?100:0)+'%'
        person.append(portrait)
      }
      person.append(p.name)
      row.append(person)
    }
    return row
  })
  el.replaceChildren(...(nodes.length?nodes:[empty]))
}

export function syncReplies(el,order,me,players,es,time,route){
  const box=el.querySelector('.squad-replies')
  if(!box)return
  const current=order||route
  // Questions go directly under the six fixed orders. Receipts can wait
  // below personal travel and group actions. Do not move a live button
  // again when a roster, a timer or a response changes.
  const routePicker=el.querySelector('.my-road')
  const reply=!!order?.call&&(order.actor!==me.id||!!order.rally)
  if(reply&&routePicker.previousElementSibling!==box)routePicker.before(box)
  else if(!reply&&routePicker.previousElementSibling===box)routePicker.parentElement.append(box)
  box.toggleAttribute('data-rally',!!order?.rally)
  box.hidden=!current
  if(!current)return
  const {actor,joined,declined}=current
  const caller=players.find(p=>p.team===me.team&&p.id===actor)
  const label=caller?.name||caller?.callsign
  set(box.querySelector('.reply-title b'),orderText(current,es))
  const left=Math.max(0,Math.ceil(current.until-time))
  set(box.querySelector('time'),left+(es?' s restantes':'s left'))
  set(box.querySelector('.reply-caller'),!order?(es?'Tu ruta':'Your route'):
    actor===me.id?(es?'Tu orden':'Your call'):label?(es?'Orden de ':'Called by ')+label:(es?'Orden automática':'Automatic call'))
  roster(box.querySelector('.reply-roster'),replyGroups(current,me,players,es),
    order?.solo?(es?'Sin bots asignados':'No bots assigned'):!order?(es?'Sin aliados asignados':'No allies assigned'):(es?'Sin respuestas':'Awaiting replies'))
  // A personal response can outlast its volunteers. An automatic task may
  // then recruit other allies while the caller's original route is still live.
  const personal=box.querySelector('.reply-route')
  personal.hidden=!route||!order||(order.siegeWave===route.wave&&order.kind===route.kind&&order.lane===route.lane)
  if(!personal.hidden)set(personal,(es?'Tu ruta · ':'Your route · ')+orderText(route,es)+' · '+Math.ceil(route.until-time)+' s')
  const actions=box.querySelector('.reply-actions')
  const cancel=actor===me.id&&!!order?.rally
  actions.hidden=!reply
  if(actions.hidden)return
  const going=joined.includes(me.id),pass=declined.includes(me.id)
  const choices=cancel?[['withdraw',es?'Cancelar orden':'End rally']]:[
    [going?'withdraw':'join',going?(es?'Retirarme':'Withdraw'):order.rally?(es?'Unirme':'Join wave'):(es?'Voy':'On my way')],
    [pass?'withdraw':'decline',pass?(es?'Deshacer':'Undo pass'):(es?'Paso':'Pass')]
  ]
  // Replace the controls on a new call so a press started on the old one
  // cannot acknowledge its replacement on pointer release.
  if(actions.dataset.call!==String(order.call)){
    actions.dataset.call=String(order.call)
    actions.replaceChildren(...Array.from(actions.children,b=>b.cloneNode(false)))
  }
  actions.children[1].hidden=cancel
  choices.forEach(([answer,text],i)=>{
    const button=actions.children[i]
    if(button.dataset.squadReply!==answer)button.dataset.squadReply=answer
    if(button.dataset.call!==actions.dataset.call)button.dataset.call=actions.dataset.call
    set(button,text)
  })
}
