import {cryRules} from '../game/battle-cry.js'

// The same silhouettes mark the two choices in the manual and on the field.
export function cryMark(kind){
  const mark=kind==='rush'
    ?'<path fill="currentColor" d="M1 3h4.5l4.9 7-4.9 7H1l4.9-7zm7.8 0h4.5l5 7-5 7H8.8l4.9-7z"/>'
    :'<path fill="currentColor" fill-rule="evenodd" d="M10 1 18 4v6c0 4-4 7-8 9-4-2-8-5-8-9V4zm0 2.8L4.6 6v4c0 2.2 2 4.4 5.4 6.1 3.4-1.7 5.4-3.9 5.4-6.1V6z"/><path fill="currentColor" d="M10 5.6 13.8 7v3c0 1.4-1.5 3-3.8 4.3z"/>'
  return '<svg aria-hidden="true" class="cry-mark" data-cry-mark="'+kind+'" width="16" height="16" viewBox="0 0 20 20">'+mark+'</svg>'
}
const troops='<svg aria-hidden="true" width="15" height="15" viewBox="0 0 20 20" fill="currentColor"><path d="M7 2 3 5v4l4 2 4-2V5zm0 11-5-2-1 6h12l-1-6zm7-9-1.6 1.1V9l1.6.9 3-1.6V6zm.1 7.8.8 5.2H19l-1-6z"/></svg>'
const choice=kind=>'<span class="cry-choice" data-kind="'+kind+'"><kbd></kbd>'+cryMark(kind)+'<b></b></span>'
const clock='<svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="8" cy="8" r="6.5"/><path d="M8 3.6v4.8l3 1.8"/></svg>'
export const battleCryMarkup='<div id="battle-cry" hidden>'+
  '<div class="cry-strip" aria-hidden="true">'+choice('rush')+choice('guard')+
  '<span class="cry-count">'+troops+'<b></b></span>'+
  '<span class="cry-receipt">'+cryMark('rush')+cryMark('guard')+'<b></b></span>'+
  '<span class="cry-outcome"></span><span class="cry-next">'+clock+'<span></span></span></div>'+
  '<span class="cry-spoken"></span><span class="cry-spoken" role="status"></span></div>'

// Teach on the quiet first walk, before the wave is in range. Waiting for
// an eligible troop can make the tip appear only after first contact.
export function firstWaveHint(state,p,es){
  if(state.variant!=='ancient-assault'||state.phase!=='live'||state.time<4||state.time>=14||
    state.observerId!==p.id||p.hp<=0||p.lastCry||!Number.isInteger(p.cryCount)||p.openingPush?.count!==0)return ''
  return es?'Junto a tu oleada, Carga la acelera. Guardia frena un proyectil de torre o súbdito por unidad.':
    'Near your wave, Rush speeds it up. Guard blocks one tower or creep bolt per unit.'
}

const fresh=(now,time,duration)=>Number.isFinite(time)&&now>=time&&now-time<duration
// Keep the full binding in the spoken description. Common punctuation and
// navigation keys have much shorter legends on a physical keyboard.
const legends={
  BracketLeft:'[',BracketRight:']',Backslash:'\\',Slash:'/',Minus:'−',Equal:'=',Comma:',',Period:'.',
  Semicolon:';',Quote:"'",Backquote:'`',ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',
  PageUp:'PgUp',PageDown:'PgDn',Backspace:'Bksp',Delete:'Del',Insert:'Ins',CapsLock:'Caps',
  'R Shift':'R⇧','R Ctrl':'RCtrl',Shift:'⇧',
}
const shortKey=key=>legends[key]??key
function affected(count,es){
  if(count==null)return ''
  if(!count)return es?'Solo tú':'Just you'
  return es?'Tú y '+count+(count===1?' súbdito':' súbditos'):'You and '+count+(count===1?' troop':' troops')
}

// Read the immutable owner totals, never a count of recently visible effects.
// Do not manufacture a zero for older recordings that predate the report.
function guardSummary(state,p,es){
  const r=p?.lastGuard
  if(!r||p.id!==state.observerId||state.variant!=='ancient-assault'||!Number.isFinite(r.at)||
    !(state.time>=r.at)||!Number.isSafeInteger(r.troops)||r.troops<0||typeof r.self!=='boolean'||
    !Number.isSafeInteger(r.blocks))return null
  const self=Number(r.self),troops=r.blocks-self
  if(troops<0||troops>r.troops)return null
  const total=r.troops+1
  const complete=state.time>=r.at+cryRules.guardSeconds
  const outcome=es?'Bloqueos '+r.blocks+'/'+total:r.blocks+'/'+total+' blocked'
  let detail=r.troops?(es?'Tú ':'You ')+self+'/1 · '+(es?'Súbditos ':'Troops ')+troops+'/'+r.troops:(es?'Solo tú':'Just you')
  const save=r.save
  if(save&&Number.isSafeInteger(save.damage)&&save.damage>=0){
    const elapsed=Math.min(2,Math.max(0,state.time-save.at))
    const time=elapsed<2?(es?'hasta ahora':'so far'):(es?'en 2 s':'in 2 s')
    detail+=es?' · Salvaste al último escolta. Daño del equipo a la torre ':' · Last escort saved. Team tower damage '
    detail+=save.damage+' '+time+(save.down?(es?' · Torre derribada':' · Tower down'):'')
  }
  const announcement=es?'Fin de Guardia. Bloqueos, '+r.blocks+' de '+total+'.':'Guard ended. '+r.blocks+' of '+total+(total===1?' shield':' shields')+' blocked a bolt.'
  return {r,complete,outcome,detail,announcement}
}

export function guardBoard(state,p,es){
  const row=guardSummary(state,p,es)
  if(!row)return ''
  const {r,complete,outcome,detail}=row
  const time=Math.floor(r.at/60)+':'+String(Math.floor(r.at)%60).padStart(2,'0')
  const title=es?'Tu última Guardia':'Your last Guard'
  let note=''
  if(Number.isSafeInteger(r.joined)&&r.joined>=0&&Number.isSafeInteger(r.spent)&&r.spent>=0){
    note=es?'Carga extra · Seguidores '+r.joined+' · Escudos cedidos '+r.spent:
      'Bonus Rush · '+r.joined+' joined · '+r.spent+(r.spent===1?' shield spent':' shields spent')
  }else if(complete&&!r.blocks){
    note=!r.troops?(es?'Acércate a tu oleada para protegerla.':'Move near your wave to shield it.'):
      (es?'Usa Guardia justo antes del impacto de una torre o un súbdito.':'Call Guard just before a tower or troop bolt lands.')
  }
  return '<div class="board-guard">'+cryMark('guard')+'<b>'+title+' · '+time+'</b><strong>'+outcome+
    (complete?'':es?' hasta ahora':' so far')+'</strong><span>'+detail+'</span>'+(note?'<span>'+note+'</span>':'')+'</div>'
}

export function battleCryReadout(state,p,es,keys){
  if(state.variant!=='ancient-assault'||state.phase!=='live'||state.result||p?.id!==state.observerId||
    !(p?.hp>0)||!Number.isFinite(p.cryReadyAt))return null
  const {cry='',crouch='',guard='',down,toggle}=keys
  const rushName=es?'Carga':'Rush',guardName=es?'Guardia':'Guard'
  const name=es?'Grito de guerra':'Battle cry'
  const alternate=guard?(es?' Guardia directa, ':' Direct Guard, ')+guard+'.':''
  const wait=Math.max(0,Math.ceil(p.cryReadyAt-state.time))
  const time=wait?wait+' s':''
  if(!wait){
    const gesture=crouch&&cry?crouch+(toggle?'→':'+')+cry:''
    const rushKey=!cry?'—':!down?cry:toggle&&gesture?gesture:(es?'De pie':'Stand')
    const guardKey=(down?cry:gesture)||guard||'—'
    const count=p.cryCount
    const stand=es?'De pie':'Standing',low=es?'En cuclillas':'Crouched'
    const current=down&&guardKey!=='—'?'guard':rushKey!=='—'?'rush':guardKey!=='—'?'guard':''
    const hint=name+'. '+(down?low:stand)+'. '+rushName+', '+(down&&cry&&!toggle?rushKey+', '+cry:rushKey)+'. '+guardName+', '+guardKey+'.'+alternate+
      (count==null?'':' '+affected(count,es)+'.')
    // Keep an arrow key distinct from the arrow meaning “then”.
    const arrow=crouch.startsWith('Arrow')||cry.startsWith('Arrow')
    const separator=toggle?(arrow?' › ':'→'):'+'
    const gestureLabel=shortKey(crouch)+separator+shortKey(cry)
    return {mode:'ready',rushName,guardName,rushKey:gesture&&rushKey===gesture?gestureLabel:shortKey(rushKey),
      guardKey:gesture&&guardKey===gesture?gestureLabel:shortKey(guardKey),current,count,hint,
      announcement:es?'Grito de guerra listo':'Battle cry ready'}
  }
  const last=p.lastCry
  if(last?.kind==='guard'&&last.followUntil>state.time&&state.time>=last.followUntil-cryRules.followSeconds){
    const left=Math.ceil(last.followUntil-state.time)+' s'
    const stand=es?'Ponte de pie':'Stand first'
    const bind=es?'Asigna Carga':'Bind Rush'
    const rise=down&&toggle&&crouch
    const action=!cry?bind:!down?cry:rise?crouch+' → '+cry:stand+' → '+cry
    const key=!cry?'—':rise?shortKey(crouch)+'→'+shortKey(cry):shortKey(cry)
    const bonus=es?'Carga extra':'Bonus Rush'
    const blocked=es?last.blocked+(last.blocked===1?' bloqueo':' bloqueos'):last.blocked+' blocked'
    const count=p.cryCount
    const group=count==null?'':count?'+'+count:es?'Solo tú':'Solo'
    // Report only the shields the current formation would actually give up.
    // Old recordings only tell us whether the caller has one.
    const shield=p.guardUntil>state.time
    const n=p.rushShieldCost
    const priced=Number.isInteger(n)&&n>=0
    const price=es?'Pierdes '+n+(n===1?' escudo':' escudos'):'Lose '+n+(n===1?' shield':' shields')
    const cost=priced?(n?price:blocked):shield?(es?'Pierdes escudo':'Lose shield'):blocked
    const saved=p.lastGuard?.save
    const rescue=saved&&(saved.down?(es?'Torre derribada':'Tower down'):(es?'Escolta a salvo':'Escort saved'))
    const outcome=[!cry?bind:down?stand:rescue&&!n&&priced?rescue:cost,group].filter(Boolean).join(' · ')
    const announcement=(rescue?rescue+'. ':'')+(es?'Un súbdito bloqueó un proyectil. ':'A troop blocked a bolt. ')+bonus+'. '+action+'. '+
      (es?'Quienes cargan pierden su escudo.':'Joining Rush ends Guard.')
    const hint=announcement+' '+left+(es?' para usarla. ':' left to use it. ')+(count==null?'':affected(count,es)+'. ')+
      blocked+'. '+(priced?(n?price+'. ':(es?'No pierdes escudos. ':'No shields lost. ')):'')+
      (shield?(es?'Tu escudo sigue activo. ':'Your shield is active. '):'')+
      (es?'Recarga normal en ':'Regular cooldown ends in ')+time+'.'
    return {mode:'follow',current:cry&&!down?'rush':'',rushKey:key,rushName:bonus,
      outcome,time:left,hint,announcement,remaining:(last.followUntil-state.time)/cryRules.followSeconds}
  }
  // Keep the formation confirmation briefly after a bonus Rush. Then use
  // the rest of the same recharge strip for the original Guard's final tally.
  const report=guardSummary(state,p,es)
  if(report?.complete&&report.r.at===(last?.kind==='guard'?last.at:last?.guardAt)&&
    !(last?.followup&&fresh(state.time,last.at,3.2))){
    const {outcome,announcement,detail}=report
    const label=report.r.save?(es?'Escolta salvado':'Escort saved'):guardName
    return {mode:'guard',label,outcome,time,announcement,
      hint:announcement+' '+detail+'. '+name+(es?' disponible en ':' ready in ')+time+'.'}
  }
  const blocked=last?.kind==='guard'&&last.blocked>0&&last.blockedAt>=last.at&&fresh(state.time,last.blockedAt,3)
  const recent=fresh(state.time,last?.at,3.2)
  const kind=(blocked||recent)&&['rush','guard'].includes(last?.kind)?last.kind:''
  const next=name+(es?' disponible en ':' ready in ')+time+'.'
  if(!kind)return {mode:'wait',label:shortKey(cry||guard)||'—',outcome:es?'Grito':'Cry',time,hint:(cry||guard)+' · '+next,announcement:''}
  const count=last.count||0
  const protectedCount=es?(count?count+1+' protegidos':'1 protegido'):count+1+' protected'
  const label=kind==='rush'?(last.followup?(es?'Carga extra':'Bonus Rush'):rushName):guardName+(blocked?' ×'+(count+1):'')
  let outcome
  if(blocked)outcome=es?(last.blocked===1?'1 bloqueo':last.blocked+' bloqueos'):(last.blocked+' blocked')
  else if(kind==='guard')outcome=protectedCount
  else outcome=count?(es?(count===1?'Se une 1':'Se unen '+count):count+' joined'):(es?'Solo tú':'Just you')
  const announcement=(blocked?guardName+'. '+protectedCount:label)+'. '+outcome+'.'
  return {mode:kind,label,outcome,time,hint:announcement+' '+next,announcement}
}

function write(el,text){
  if(el.textContent!==text)el.textContent=text
}
export function showBattleCry(el,state,p,es,keys){
  const r=battleCryReadout(state,p,es,keys)
  if(!r){
    if(!el.hidden){
      el.hidden=true
      delete el.dataset.cry
      write(el.lastElementChild,'')
    }
    return
  }
  if(r.mode==='follow')el.style?.setProperty('--cry-left',Math.ceil(100*r.remaining)+'%')
  if(!el.hidden&&el.title===r.hint&&el.dataset.cry===r.mode)return
  el.lang=es?'es':'en'
  el.title=r.hint
  el.dataset.cry=r.mode
  el.dataset.current=r.current||''
  const [strip,description,status]=el.children
  const [rush,guard,count,receipt,outcome,next]=strip.children
  if(r.mode==='follow'){
    write(rush.firstElementChild,r.rushKey)
    write(rush.lastElementChild,r.rushName)
    write(outcome,r.outcome)
    write(next.lastElementChild,r.time)
  }else if(r.mode==='ready'){
    write(rush.firstElementChild,r.rushKey)
    write(guard.firstElementChild,r.guardKey)
    write(rush.lastElementChild,r.rushName)
    write(guard.lastElementChild,r.guardName)
    write(count.lastElementChild,r.count==null?'':r.count?'+'+r.count:'Solo')
    count.toggleAttribute('data-alone',!r.count)
  }else{
    write(receipt.lastElementChild,r.label)
    write(outcome,r.outcome)
    write(next.lastElementChild,r.time)
  }
  write(description,r.hint)
  el.hidden=false
  write(status,r.announcement)
}
