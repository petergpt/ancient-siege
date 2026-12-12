import {aimedHitSurfaceVisible} from '../game/combat.js'
import {bannerText} from './camp-banner.js'

const sourceKinds = {operator:'Operator', creep:'Lane creep', tower:'Tower', neutral:'Neutral', field:'Battlefield'}
const unitTypes = {melee:'Melee creep', ranged:'Ranged creep', siege:'Siege creep', tower:'Tower'}
const spanishUnits = {melee:'súbdito cuerpo a cuerpo', ranged:'súbdito a distancia', siege:'súbdito de asedio', tower:'torre',
  roshan:'Roshan',tormentor:'Tormentor',neutral:'unidad neutral',battlefield:'campo de batalla',small:'unidad neutral pequeña',
  medium:'unidad neutral mediana',hard:'unidad neutral grande',ancient:'unidad neutral ancestral'}

const spanishRecapAttacks = new Map([
  ['Tower bolt','Proyectil de torre'],
  ['Melee strike','Golpe cuerpo a cuerpo'],
  ['Ranged bolt','Proyectil a distancia'],
  ['Siege round','Disparo de asedio'],
  ['Creep strike','Golpe de súbdito'],
  ['Roshan slam','Golpe de Roshan'],
  ['Roshan cleave','Barrido de Roshan'],
  ['Tormentor pulse','Pulso del Tormentor'],
  ['Camp bolt','Proyectil del campamento'],
  ['Battlefield damage','Daño del campo de batalla']
])

export function recapAttack(recap, language) {
  if(language==='es' && recap.kind!=='operator')return spanishRecapAttacks.get(recap.attack) ?? recap.attack
  return recap.attack
}

function operatorName(state,id) {
  return state.players.find(p=>p.id===id)?.name || 'Operator'
}

function teamTotalText(receipt,language) {
  return language==='es'
    ? 'Equipo cercano: +'+receipt.teamAward+' CR en total'
    : 'nearby team +'+receipt.teamAward+' CR total'
}

// A tower or troop can finish a player and still grant someone kill credit.
// Only the direct, owner-confirmed final blow also earns a race point.
function racePoint(state,r,language) {
  return state.towerRace && r.kind==='operator' && r.role==='kill'
    ? (language==='es'?' · +1 pto':' · +1 pt') : ''
}

export function receiptText(state,me,r,language='en') {
  if(r.kind==='creep' && r.vanguard){
    const es=language==='es'
    const headline=es?'Vanguardia derrotada':'Vanguard defeated'
    const own=r.delta?'+'+r.delta+' CR':(es?'Cartera llena':'Wallet full')
    return {headline,award:own+' · '+teamTotalText(r,language)}
  }
  if(r.kind==='camp'){
    const es=language==='es'
    const headline=r.banner?bannerText(r.banner,es):es?'Campamento despejado':'Camp cleared'
    const award=r.delta?'+'+r.delta+' CR':(es?'Cartera llena':'Wallet full')
    return {headline,award:award+(r.heal?' · +'+r.heal+(es?' PS':' HP'):'')}
  }
  if(language==='es'){
    const name=id=>state.players.find(p=>p.id===id)?.name
    if(r.kind==='operator'){
      const prefix=r.role==='assist'?'Asistencia contra ':r.role==='credit'?'Crédito por eliminar a ':'Eliminaste a '
      const finish=r.role==='credit'?' · remate: '+(spanishUnits[r.finisher]||'otra unidad'):''
      return {headline:prefix+(name(r.target)||'Operador')+(racePoint(state,r,language)||' · operador')+finish,award:r.delta?'+'+r.delta+' CR':'Cartera llena'}
    }
    const unit=spanishUnits[r.unit]||'súbdito'
    const who=name(r.finisher)||spanishUnits[r.finisher]
    const headline=r.kind!=='creep'?'Recompensa de línea':r.finisher===me.id?'Eliminaste al '+unit:
      who?who+' eliminó al '+unit:unit[0].toUpperCase()+unit.slice(1)+' eliminado'
    const own=r.outside?'Fuera de un radio de 20 m':r.delta?'Tú +'+r.delta+' CR':'Cartera llena'
    return {headline,award:own+' · '+teamTotalText(r,'es')}
  }
  if(r.kind==='operator'){
    const label=r.role==='assist'?'Assist on ':r.role==='credit'?'Kill credit on ':'Eliminated '
    const finisher=r.role==='credit'?' · finished by '+(unitTypes[r.finisher]||r.finisher):''
    return {headline:label+operatorName(state,r.target)+(racePoint(state,r,language)||' · operator')+finisher,award:r.delta?'+'+r.delta+' CR':'Wallet full'}
  }
  let headline='Lane bounty'
  if(r.kind==='creep'){
    const who=r.finisher===me.id?'You':state.players.find(p=>p.id===r.finisher)?.name||unitTypes[r.finisher]
    headline=who?who+' eliminated '+(unitTypes[r.unit]||'Creep').toLowerCase():(unitTypes[r.unit]||'Creep')+' eliminated'
  }
  const own=r.outside?'Outside 20 m':r.delta?'You +'+r.delta+' CR':'Wallet full'
  return {headline,award:own+' · '+teamTotalText(r,'en')}
}

function recapLines(recap,language) {
  const source=sourceKinds[recap.kind]||'Battlefield'
  const who=recap.name?source+' '+recap.name:source
  const hits=recap.hits===1?'1 hit':recap.hits+' hits in '+recap.span.toFixed(1)+' s'
  if(language==='es'){
    const kind={operator:'Operador',creep:'Súbdito',tower:'Torre',neutral:'Neutral',field:'Campo de batalla'}[recap.kind]||'Campo de batalla'
    const angle={ahead:'de frente',front:'frente',rear:'atrás',behind:'atrás',left:'izquierda',right:'derecha','front left':'frente a la izquierda','front right':'frente a la derecha','back left':'atrás a la izquierda','back right':'atrás a la derecha'}
    return {final:['Último golpe',recap.name?kind+' '+recap.name:kind,recapAttack(recap,language),recap.bearing?(angle[recap.bearing]||recap.bearing):'dirección desconocida'].join(' · '),
      recent:'Daño reciente (todas las fuentes) · '+(recap.hits===1?'1 impacto':recap.hits+' impactos en '+recap.span.toFixed(1)+' s')}
  }
  return {
    final:['Final hit',who,recap.attack,recap.bearing?'from '+recap.bearing:'bearing unknown'].join(' · '),
    recent:'Recent damage taken (all sources) · '+hits
  }
}

export function recapText(recap,language='en') {
  const {final,recent}=recapLines(recap,language)
  return final+'\n'+recent
}

function showRecap(cause,lines) {
  if(!cause.firstElementChild?.dataset.recapPart) {
    cause.replaceChildren()
    for(const part of Object.keys(lines)) {
      if(part!=='final')cause.append(document.createElement('br'),document.createTextNode('\n'))
      const row=document.createElement('span')
      row.dataset.recapPart=part
      cause.append(row)
    }
  }
  for(const row of cause.children) {
    const part=row.dataset.recapPart
    if(part && row.textContent!==lines[part])row.textContent=lines[part]
  }
}

const receiptViews=new WeakMap()
const renderedRows=new WeakMap()

export function beginReceiptSession(box,previousState,seat,match) {
  if(!box)return
  const prior=receiptViews.get(box)
  const sameOwner=prior && prior.seat===seat && prior.match===match
  if(!sameOwner){box.replaceChildren();box.hidden=true;delete box.dataset.receipts}
  const status=document.getElementById('engagement-announcement')
  if(status?.textContent)status.textContent=''
  receiptViews.set(box,{seat,match,skip:previousState,baseline:true,through:sameOwner?prior.through:-Infinity,
    deaths:null, rival:null, payback:null,
    priorKill:sameOwner?prior.priorKill:null, rows:sameOwner?prior.rows:new Map()})
}

function receiptKey(r) {
  if(r.finishes)return JSON.stringify(['personal-finishes',r.at])
  if(r.kind==='creep')return JSON.stringify([r.kind,r.unitId,r.at])
  return r.creditId??JSON.stringify([r.at,r.kind,r.role,r.target,r.unitId])
}

const finishNames = {
  en:{melee:'Melee',ranged:'Ranged',siege:'Siege'},
  es:{melee:'Cuerpo a cuerpo',ranged:'A distancia',siege:'Asedio'}
}

// The received timestamp groups finishes from the same simulation tick. It
// does not establish which shot or action produced them.
export function personalFinishGroup(latest,receipts,ownerId) {
  if(!latest || latest.kind!=='creep' || !ownerId)return latest
  const byUnit=new Map()
  for(const r of receipts){
    if(r.kind==='creep' && r.at===latest.at && r.finisher===ownerId &&
       Object.hasOwn(finishNames.en,r.unit) && typeof r.unitId==='string' && r.unitId &&
       Number.isSafeInteger(r.delta) && r.delta>=0 && Number.isSafeInteger(r.teamAward) && r.teamAward>=0)
      byUnit.set(r.unitId,r)
  }
  if(byUnit.size<2)return latest
  return {kind:'creep',at:latest.at,finishes:[...byUnit.values()],share:latest.finisher!==ownerId ? latest : null}
}

export function finishGroupText(group,language) {
  const es=language==='es',names=finishNames[es?'es':'en'],items=group.finishes
  const first=items[0],same=items.every(r=>r.delta===first.delta && Boolean(r.outside)===Boolean(first.outside))
  const buckets=new Map()
  let teamAward=0
  for(const r of items){
    const key=JSON.stringify([r.unit,Boolean(r.vanguard),r.delta,Boolean(r.outside)])
    const bucket=buckets.get(key)
    if(bucket)bucket.count++
    else buckets.set(key,{r,count:1})
    teamAward+=r.teamAward
  }
  const outside=es?'Fuera de 20 m':'Outside 20 m',capped=es?'Cartera llena':'Wallet full'
  const labels=[]
  for(const {r,count} of buckets.values()){
    let text=(r.vanguard?(es?'Vanguardia':'Vanguard'):names[r.unit])+(count>1?' ×'+count:'')
    if(!same){
      if(r.delta)text+=' +'+r.delta+' CR'+(count>1?(es?' c/u':' each'):'')
      else text+=' · '+(r.outside?outside:capped)
    }
    labels.push(text)
  }
  const team=teamTotalText({teamAward},language)
  const headline=es?'Eliminaste '+items.length+' súbditos':'You eliminated '+items.length+' creeps'
  if(same){
    const own=first.delta?'+'+first.delta+' CR '+(es?'por remate':'per finish'):first.outside?outside:capped
    return {headline:headline+' · '+labels.join(' + '),award:own+' · '+team}
  }
  return {headline,award:labels.join(' / ')+' · '+team}
}

// Called on an accepted own-camera packet. A retained hit cannot acquire a
// newly visible body when the HUD next paints or another packet arrives.
export function observePriorCreepFinish(box,previous,state,me) {
  const view=receiptViews.get(box)
  if(!view || view.baseline || view.priorKill || !view.rows.size || !previous || !me ||
     view.seat!==me.id || !state.matchId || view.match!==state.matchId || previous.matchId!==state.matchId ||
     state.phase!=='live' || previous.phase!=='live' || state.result || state.paused || previous.paused ||
     state.observerId!==me.id || previous.observerId!==me.id || me.hp<=0 || me.connected===false ||
     me.flashUntil>state.time || (me.team!==0 && me.team!==1) ||
     !(state.tick>previous.tick && state.time>previous.time && state.time>=view.through))return false
  const priorOwner=previous.players.find(p=>p.id===me.id)
  if(!priorOwner || priorOwner.hp<=0 || priorOwner.deaths!==me.deaths ||
     priorOwner.connected===false || priorOwner.flashUntil>previous.time)return false
  const received=me.engagementReceipts??[]
  let receipt
  for(const r of received) {
    if(r.kind==='creep' && r.at<=state.time && state.time-r.at<=4 && (!receipt || r.at>=receipt.at))receipt=r
  }
  if(!receipt || receipt.finisher!==me.id || !receipt.unitId || !Object.hasOwn(finishNames.en,receipt.unit) ||
     personalFinishGroup(receipt,received,me.id)!==receipt)return false
  const key=receiptKey(receipt)
  if(!view.rows.has(key))return false
  for(const hit of state.events??[]) {
    if(hit.type!=='hit' || hit.actor!==me.id || !(hit.amount>0) || !hit.target ||
       hit.target===receipt.unitId || !Number.isSafeInteger(hit.tick) ||
       hit.tick<=previous.tick || hit.tick>state.tick || state.tick-hit.tick>3 ||
       !(hit.t>Math.max(previous.time,receipt.at) && hit.t<=state.time))continue
    const body=state.creeps?.find(unit=>unit.id===hit.target)
    if(body?.kind!=='creep' || body.type!==receipt.unit || body.team!==1-me.team || !(body.hp>0) ||
       body.active===false || !Number.isFinite(body.x) || !Number.isFinite(body.y) || !Number.isFinite(body.z))continue
    if(previous.creeps?.some(unit=>unit.id===body.id && unit.kind==='creep' && unit.type===body.type &&
       unit.team===body.team && unit.hp>0 && unit.active!==false) && aimedHitSurfaceVisible(state,me,body)){
      view.priorKill=key
      return true
    }
  }
  return false
}

// This lives only in the current player's receipt view. Public elimination
// credit alone can be assigned to someone other than the source of death.
function updateRival(view,state,me,ownScene) {
  if(view.baseline || state.paused || state.phase!=='live' || state.result ||
     state.time<view.through || state.time-view.through>4) {
    view.rival=null
    view.payback=null
  } else if(me.deaths!==view.deaths) {
    view.rival=null
    view.payback=null
    const death=me.deathRecap
    if(me.hp===0 && me.deaths===view.deaths+1 && death?.kind==='operator' &&
       death.at>view.through && death.at<=state.time) {
      const event=state.events?.find(e=>e.type==='elimination' && e.target===me.id &&
        e.t===death.at && e.actor && e.source===e.actor)
      const rival=event && state.players.find(p=>p.id===event.source && p.team===1-me.team)
      if(rival && rival.name===death.name)view.rival=rival.id
    }
  } else if(view.rival && me.hp>0 && state.time>view.through) {
    const win=me.engagementReceipts?.find(r=>r.kind==='operator' && r.role==='kill' &&
      r.target===view.rival && r.at>view.through && r.at<=state.time)
    if(win) {
      view.payback=ownScene && state.observerId===me.id ? receiptKey(win) : null
      view.rival=null
    }
  }
  view.deaths=me.deaths
}

function renderReceipts(box,state,me,language,{ownScene=false,announce=true}) {
  let view=receiptViews.get(box)
  if(view?.skip===state)return
  if(!view || view.seat!==me.id || (state.matchId && view.match && state.matchId!==view.match)){
    beginReceiptSession(box,null,me.id,state.matchId)
    view=receiptViews.get(box)
  }
  view.skip=null
  updateRival(view,state,me,ownScene)
  const payback=ownScene && me.hp>0 && state.observerId===me.id ? view.payback : null
  const now=Math.max(view.through,state.time)
  let operator,creep
  for(const r of me.engagementReceipts??[]){
    if(r.at>state.time || now-r.at>4)continue
    if(r.kind==='operator' && (!operator || r.at>=operator.at))operator=r
    if((r.kind==='creep'||r.kind==='camp') && (!creep || r.at>=creep.at))creep=r
  }
  if(ownScene && creep)creep=personalFinishGroup(creep,me.engagementReceipts,me.id)
  if(view.priorKill && (!creep || receiptKey(creep)!==view.priorKill))view.priorKill=null
  const displayed=[operator,creep].filter(Boolean).sort((a,b)=>a.at-b.at)
  const previousTime=view.through
  view.through=Math.max(view.through,state.time)
  const baseline=view.baseline
  view.baseline=false
  const keys=displayed.map(receiptKey)
  const sign=JSON.stringify([language,displayed,view.priorKill,payback])
  if(!baseline && box.dataset.receipts===sign)return
  if(box.dataset.receipts!==sign)box.dataset.receipts=sign
  for(const [key,node] of view.rows){
    if(!keys.includes(key)){node.remove();view.rows.delete(key)}
  }
  box.hidden=displayed.length===0
  const announcements=[]
  for(const [index,r] of displayed.entries()){
    const key=keys[index]
    let row=view.rows.get(key)
    const newAward=!row && !baseline && r.at>previousTime
    if(!row) {
      row=document.createElement('div')
      row.dataset.feel='elimination'
      row.dataset.kind=r.kind
      row.append(document.createElement('span'),document.createTextNode(' · '),document.createElement('span'))
      view.rows.set(key,row)
    }
    const text=r.finishes?finishGroupText(r,language):receiptText(state,me,r,language)
    const prior=key===view.priorKill
    let headline=prior
      ? (language==='es'?'Tu baja previa · '+spanishUnits[r.unit]:'Your prior kill · '+unitTypes[r.unit])
      : text.headline
    if(payback===key)headline=(language==='es'?'Revancha · ':'Payback · ')+operatorName(state,r.target)+racePoint(state,r,language)
    const award=text.award
    const copy=JSON.stringify([language,r,headline,award])
    if(renderedRows.get(row)===copy){
      if(row!==box.children[index])box.insertBefore(row,box.children[index]??null)
      continue
    }
    renderedRows.set(row,copy)
    const title=row.firstElementChild,money=row.lastElementChild
    const stateName=r.kind==='lane'?'shared':r.role==='assist'?'assisted':r.role==='credit'?'credited':'eliminated'
    if(r.kind==='creep')row.toggleAttribute?.('data-personal-paid',r.finisher===me.id&&r.delta>0||r.finishes?.every(item=>item.delta>0)===true)
    if(row.dataset.state!==stateName)row.dataset.state=stateName
    if(payback===key)row.dataset.duel='payback'
    else delete row.dataset.duel
    let amount
    if(r.kind==='operator'||r.kind==='camp'){
      money.dataset.feel='bounty'
      money.dataset.state=r.delta?'earned':'unpaid'
      amount=award
    }else{
      money.dataset.feel='team-share'
      const unpaid=language==='es'
        ? (r.outside?'Fuera de un radio de 20 m':'Cartera llena')
        : (r.outside?'Outside 20 m':'Wallet full')
      amount=r.finishes||r.vanguard?award:(r.delta?'':unpaid+' · ')+teamTotalText(r,language)
      if(r.share){
        const shared=receiptText(state,me,r.share,language)
        amount+=' · '+shared.headline+' · '+shared.award
      }
    }
    money.dataset.kind=r.kind
    if(title.textContent!==headline || money.textContent!==amount || row.lang!==language){
      if(row.lang!==language)row.lang=language
      if(money.lang!==language)money.lang=language
      if(title.textContent!==headline)title.textContent=headline
      if(money.textContent!==amount)money.textContent=amount
    }
    if(newAward && announce)announcements.push(headline+' · '+amount)
    if(row!==box.children[index])box.insertBefore(row,box.children[index]??null)
  }
  const status=document.getElementById('engagement-announcement')
  if(!status)return
  if(announcements.length){
    status.lang=language
    const message=announcements.join('. ')
    if(typeof status.ariaNotify==='function')status.ariaNotify(message)
    else status.replaceChildren(document.createTextNode(message))
  }else if(status.textContent)status.textContent=''
}

export function renderEngagementFeedback(state,me,primaryKey,language='en',presentation={}) {
  if(!me||!state)return
  const box=document.getElementById('engagement-receipt')
  if(box)renderReceipts(box,state,me,language==='es'?'es':'en',presentation)
  const death=document.getElementById('death')
  if(!death)return
  const recap=me.hp<=0&&me.deathRecap
  const condition=me.hp>0?'alive':me.reviveAt>state.time?'reforming':'down'
  const kind=recap?.kind||'field'
  if(death.dataset.feel!=='death')death.dataset.feel='death'
  if(death.dataset.state!==condition)death.dataset.state=condition
  if(death.dataset.kind!==kind)death.dataset.kind=kind
  const cause=document.getElementById('death-cause')
  if(!cause)return
  if(!recap) {
    if(cause.firstElementChild?.dataset.recapPart)cause.replaceChildren()
    return
  }
  const reforming=me.reviveAt>state.time
  const es=language==='es',key=primaryKey('buy')
  const action=reforming?(es?'Reapareces en la marca de la Égida.':'Reforming at the Aegis marker.'):
    me.queuedBuy?.length?(es?'Pedido en cola. '+key+' · Revisar equipo y punto de retorno.':'Order queued. '+key+' to review your order or return pad.'):
    es?key+' · Elegir equipo y punto de retorno.':'Press '+key+' to choose a return pad and equipment.'
  showRecap(cause,{...recapLines(recap,language),action})
}
