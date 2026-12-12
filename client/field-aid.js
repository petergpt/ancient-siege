import {AID} from '../game/field-aid.js'
import {FOUNTAINS} from '../game/map.js'

const mounts=new WeakMap()
const portrait={scout:0,warden:25,medic:50,quartermaster:75,trickster:100}
const set=(el,value)=>{if(el.textContent!==value)el.textContent=value}
const life=(p,es)=>p.hp>0?Math.ceil(p.hp)+(es?' PV':' HP'):(es?'En espera':'Respawning')

export function aidHint(state,p,es,key){
  if(!key||!state.fieldAid||state.phase!=='live'||state.paused||p.hp<=0||!p.primary||p.credits<AID.price)return ''
  const wounded=state.players.some(q=>{
    const row=state.fieldAid.members[q.id]
    return q.id!==p.id&&q.team===p.team&&q.connected&&q.hp>0&&q.hp<=AID.threshold&&row&&!row.held&&!(row.readyAt>state.time)
  })
  if(!wounded)return ''
  return key+(es?' · Botiquín para un aliado herido · ':' · Field aid for a wounded ally · ')+AID.price+' CR'
}

export function aidHud(state,p,es){
  if(state.phase!=='live'||p.hp<=0||p.id!==state.observerId)return ''
  const row=state.fieldAid?.members[p.id]
  const label=es?'Botiquín':'Field aid'
  const paid=p.support?.aid
  if(paid&&(!row?.held||state.time-paid.at<3))
    return label+' · '+paid.name+' +'+paid.amount+(es?' PV':' HP')
  if(!row?.held)return row?.readyAt>state.time+AID.cooldown-2.5 ? label+' +'+AID.heal+(es?' PV':' HP') : ''
  if(p.hp>AID.threshold)return label+' · ≤'+AID.threshold+(es?' PV':' HP')
  const home=FOUNTAINS[p.team]
  if(Math.hypot(p.x-home.x,p.z-home.z)<=7)return es?'Botiquín en reserva':'Field aid held'
  const wait=Math.max(0,Math.ceil(Math.max(p.lastDamaged,p.lastFired)+AID.quiet-state.time))
  return (es?'No dispares':'Hold fire')+' · +'+AID.heal+(es?' en ':' in ')+wait+' s'
}

export function aidMessage(e,me,es,name){
  if(e.type==='field_aid'&&e.actor===me.id)
    return (es?'Botiquín para ':'Field aid sent to ')+name(e.target)+' · −'+e.cost+' CR'
  if(e.type==='field_aid'&&e.target===me.id)
    return name(e.actor)+(es?' te envió ayuda. Con 70 PV o menos, evita disparar y recibir daño durante 4 s.':
      ' sent field aid. At 70 HP or less, avoid firing and damage for 4 s.')
  if(e.type==='field_aid_heal'){
    if(e.target===me.id)return (es?'Ayuda':'Field aid')+(e.sameSponsor?(es?' de ':' from ')+name(e.actor):'')+' · +'+e.amount+(es?' PV':' HP')
    if(e.actor===me.id&&e.sameSponsor)return (es?'Tu ayuda curó a ':'Your aid healed ')+name(e.target)+' · +'+e.amount+(es?' PV':' HP')
  }
  return ''
}

// Bind the recipient to the exact seat revision displayed at selection.
// A second click confirms the debit. Never infer acceptance from a wallet
// change or a transport acknowledgement, including after a reconnect.
export function showAid(body,state,owner,language,send,busy){
  let view=mounts.get(body)
  const host=body.querySelector('.fountain-ledger, #armory-services .balance')
  if(!host||!state.fieldAid||state.phase!=='live'||state.result||owner.hp<=0||owner.id!==state.observerId){
    view?.remove();mounts.delete(body);return
  }
  const key=[state.matchId,owner.id,owner.deaths,language].join('/')
  if(view?.key!==key||!host.contains(view.open)){
    view?.remove()
    view=mount(body,host,key,language==='es',send)
    mounts.set(body,view)
  }
  view.update(state,owner,busy)
}

function mount(body,host,key,es,send){
  const open=document.createElement('button'),page=document.createElement('section')
  const t=(en,spanish)=>es?spanish:en, title=t('Field aid','Botiquín')
  const money=new Intl.NumberFormat(es?'es-ES':'en-US',{useGrouping:'always'})
  const credits=n=>money.format(n)+' CR'
  open.type='button';open.id='open-aid';open.lang=page.lang=es?'es':'en'
  open.setAttribute('aria-controls','field-aid')
  open.setAttribute('aria-expanded','false')
  open.innerHTML='<i aria-hidden="true">✚</i> '+title+' <b>'+credits(AID.price)+'</b>'
  host.append(open)
  page.id='field-aid';page.hidden=true
  page.setAttribute('aria-labelledby','aid-title')
  page.innerHTML=`<div class="aid-head">
    <button type="button" data-aid-back>‹ ${t('Equipment','Equipo')}</button>
    <h3 id="aid-title">${title}</h3><b data-aid-wallet></b></div>
    <div class="aid-intro"><b>+${AID.heal} ${t('HP','PV')}</b>
      <p>${t(`One kit heals an ally outside their fountain at ${AID.threshold} HP or less, after ${AID.quiet} seconds without firing or taking damage.`,
        `Cura a un aliado fuera de su fuente con ${AID.threshold} PV o menos, tras ${AID.quiet} segundos sin disparar ni recibir daño.`)}</p></div>
    <div class="aid-team" role="group" aria-label="${t('Choose a teammate','Elige un aliado')}"></div>
    <div class="aid-checkout"><button type="button" class="primary" data-aid-send disabled></button>
      <span role="status" aria-atomic="true" data-aid-status></span></div>
    <small>${t(`No refunds. The kit survives death. After use, the recipient waits ${AID.cooldown} s for another.`,
      `Sin reembolso. El botiquín se conserva al morir. Tras usarlo, el aliado espera ${AID.cooldown} s para recibir otro.`)}</small>`
  body.prepend(page)
  const get=s=>page.querySelector(s),team=get('.aid-team'),confirm=get('[data-aid-send]'),status=get('[data-aid-status]')
  const cards=new Map()
  let selected,pending,note='',state,owner,busy
  function refresh(){
    if(page.hidden)return
    const {members,receipt}=state.fieldAid
    const wallet=owner.credits,players=state.players.filter(p=>p.team===owner.team&&p.id!==owner.id)
    const find=id=>players.find(p=>p.id===id)
    set(get('[data-aid-wallet]'),credits(wallet))
    if(pending){
      if(receipt?.inputSeq===pending.seq){
        note=receipt.status==='sent'?t('Sent to ','Ayuda para ')+pending.name+' · −'+AID.price+' CR':
          receipt.status==='funds'?t('Insufficient credits.','Créditos insuficientes.'):
          t('Unavailable. No credits spent.','No disponible. Sin coste.')
        pending=null;selected=null
      }else if(owner.armoryReceipt?.inputSeq===pending.seq&&owner.armoryReceipt.type==='notice'){
        note=t('Order declined. No credits spent.','Pedido rechazado. Sin coste.');pending=null;selected=null
      }else if(performance.now()-pending.at>4000){
        note=t('Unconfirmed. Check the team and your balance.','Sin confirmar. Revisa el equipo y tu saldo.')
        pending=null;selected=null
      }
    }
    for(const p of players){
      const row=members[p.id]
      let card=cards.get(p.id)
      if(!card){
        card=document.createElement('button');card.type='button';card.dataset.aidTarget=p.id
        card.innerHTML='<i aria-hidden="true"></i><strong></strong><span></span><b></b>'
        team.append(card);cards.set(p.id,card)
      }
      const locked=!row||!p.connected||row.held||row.readyAt>state.time
      if(selected?.target===p.id&&!pending&&(locked||row.revision!==selected.revision)){
        selected=null;note=t('Team changed. Choose again.','El equipo cambió. Elige de nuevo.')
      }
      const active=selected?.target===p.id
      const detail=!p.connected?t('Away','Ausente'):row?.held?t('Has aid','Con ayuda'):
        row?.readyAt>state.time?Math.ceil(row.readyAt-state.time)+' s':active?t('Selected','Elegido'):t('Choose','Elegir')
      const [face,name,hp,detailEl]=card.children
      face.style.backgroundPosition=portrait[p.role]+'% '+(p.team?100:0)+'%'
      const health=Math.min(100,Math.max(0,100*p.hp/(p.maxHp||100)))+'%'
      if(hp.style.getPropertyValue('--health')!==health)hp.style.setProperty('--health',health)
      hp.toggleAttribute('data-wounded',p.hp>0&&p.hp<=AID.threshold)
      set(name,p.name);set(hp,life(p,es));set(detailEl,detail)
      card.disabled=!!(pending||locked||busy||state.paused)
      if(card.getAttribute('aria-pressed')!==String(active))card.setAttribute('aria-pressed',String(active))
    }
    const target=find(selected?.target),short=wallet<AID.price
    confirm.disabled=!!(!target||pending||busy||state.paused||short)
    set(confirm,(target?t('Send to ','Enviar a ')+target.name:title)+' · '+AID.price+' CR')
    const latest=!target&&receipt?.status==='sent'&&state.time-receipt.at<12?
      t('Kit sent','Botiquín enviado')+' · −'+AID.price+' CR':''
    set(status,state.paused?t('Match paused','Partida en pausa'):pending?t('Confirming…','Confirmando…'):
      note||latest||(short?t('Need ','Faltan ')+(AID.price-wallet)+' CR':target?t('Balance after gift','Saldo tras el regalo')+' · '+credits(wallet-AID.price):
        t('Choose a teammate.','Elige un aliado.')))
  }
  open.onclick=e=>{
    e.stopPropagation();page.hidden=false;open.setAttribute('aria-expanded','true');body.scrollTop=0;refresh()
    const first=team.querySelector('button:enabled')||get('[data-aid-back]')
    first.focus({preventScroll:true})
  }
  page.onclick=e=>{
    e.stopPropagation()
    if(e.target.closest('[data-aid-back]')){
      page.hidden=true;open.setAttribute('aria-expanded','false');selected=null;note='';open.focus({preventScroll:true});return
    }
    const card=e.target.closest('[data-aid-target]')
    if(card&&!card.disabled){
      const target=card.dataset.aidTarget
      selected={target,revision:state.fieldAid.members[target].revision};note='';refresh()
      return
    }
    if(!e.target.closest('[data-aid-send]')||confirm.disabled||!selected||pending)return
    const seq=send(selected)
    if(!seq)note=t('Could not send. Try again.','No se pudo enviar. Inténtalo de nuevo.')
    else pending={seq,name:state.players.find(p=>p.id===selected.target).name,at:performance.now()}
    refresh()
  }
  return {key,open,remove(){open.remove();page.remove()},update(s,p,b){state=s;owner=p;busy=b;refresh()}}
}
