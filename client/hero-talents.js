import {roles,assaultThresholds,assaultRewards,rallyRules,waveXpRules,talentLevel,levelCredits,levelDiscount,discountedCooldown} from '../game/hero-talents.js'
import {ROLE_TOOLS} from '../game/combat.js'
import {waveXpGuide,cryXpGuide} from './assault-rank.js'
import {signatureRules} from '../game/hero-signatures.js'
import {signatureDescription} from './hero-signatures.js'
import {rallyGuide,rallyReceipt,beaconName,reinforcementDescription} from './reinforcements.js'

const labels = {
  scout:[['Observer eye','Wide watch','Long watch','View angle','Reach'],
    ['Ojo observador','Panorámica','Larga vista','Ángulo de visión','Alcance']],
  warden:[['Trip chime','Quick reset','Long vigil','Chime duration','Cooldown'],
    ['Alarma','Rearme rápido','Vigilia','Duración','Recarga']],
  quartermaster:[['Ammo satchel','Quick pickup','Supply depot','Refill time','Satchel duration'],
    ['Bolsa de munición','Entrega rápida','Depósito','Tiempo de recogida','Duración']],
  medic:[['Field dressing','First aid','Deep care','Channel time','Healing'],
    ['Vendaje','Primeros auxilios','Cura profunda','Tiempo de aplicación','Curación']],
  trickster:[['Echo emitter','False start','Long diversion','Delay','Footstep trail'],
    ['Emisor de eco','Salida en falso','Distracción larga','Demora','Duración de pasos']]
}
const situations={
  scout:[['Watch an approach','Cover a junction','Watch a long lane'],['Vigila un acceso','Cubre un cruce','Vigila un tramo largo']],
  warden:[['Guard a path','Change lanes often','Hold one flank'],['Vigila un camino','Cambia de carril','Protege un flanco']],
  quartermaster:[['Supply a group','Keep allies moving','Prepare for arrivals'],['Abastece al grupo','Mantén el avance','Espera a refuerzos']],
  medic:[['Treat a wound','Help a moving push','Recover in cover'],['Trata una herida','Retoma el avance','Cura a cubierto']],
  trickster:[['Fake a crossing','Distract immediately','Set up a diversion'],['Simula un cruce','Distrae al instante','Prepara un engaño']]
}
const keys=['base','I','II']
const time=(seconds,es)=>(es?String(seconds).replace('.',','):String(seconds))+' s'
export function cooldownPreview(role,choice,level,es){
  const seconds=roles[role]?.[choice]?.cooldown??ROLE_TOOLS[role].cooldown
  return time(discountedCooldown(seconds,levelDiscount(level)),es)
}
export function talentChoices(role,bonus,es,upgraded=false){
  const [ability,one,two,left,right]=labels[role][Number(es)]
  const choices=keys.map((key,i)=>{
    const stats=roles[role][key]
    const values=role==='scout' ? [Math.round(360*Math.acos(stats.cosine)/Math.PI)+'°',(stats.reach+(upgraded?signatureRules.extraReach:0))+' m'] :
      role==='warden' ? [time(stats.duration,es),time(discountedCooldown(stats.cooldown,bonus),es)] :
      role==='quartermaster' ? [time(stats.hold,es),time(stats.duration,es)] :
      role==='medic' ? [time(stats.duration,es),stats.heal+(es?' PV':' HP')] :
      [time(stats.delay,es),time(stats.trail,es)]
    return {key,name:[es?'Estándar':'Standard',one,two][i],values,situation:situations[role][Number(es)][i]}
  })
  return {ability,left,right,choices}
}

const signatureNames={
  scout:['Extra sight and map marks','Más visión y marcas en el mapa'],
  warden:['Heal nearby creeps','Cura a súbditos cercanos'],
  quartermaster:['Share reserves','Comparte munición'],
  medic:['Heal nearby allies','Cura a aliados cercanos'],
  trickster:['Smoke on the first step','Humo en el primer paso']
}
const portrait={scout:0,warden:25,medic:50,quartermaster:75,trickster:100}
const mounts=new WeakMap()
// Offer the free decision on the first field visit after level two. Once
// dismissed, leave every later visit on the player's equipment.
const offered=new WeakMap()
export function offerTalent(body,state,owner){
  const xp=owner?.matchXp
  if(!state?.matchId || state.variant!=='ancient-assault' || state.phase!=='live' ||
     state.paused || owner?.hp<=0 || owner?.id!==state.observerId || !(xp?.level>=talentLevel) || xp.talent ||
     !body.querySelector('#away-shop'))return false
  const session=state.matchId+'/'+owner.id
  const current=mounts.get(body)
  if(!current || offered.get(body)===session)return false
  offered.set(body,session)
  current.offer()
  return true
}

export function nextBenefit(role,xp,es=false){
  if(!xp.target)return ''
  const benefit=[
    es?'Elige un talento · Recarga −5 %':'Choose a talent · Cooldown −5%',
    (es?'Recarga −10 % · ':'Ability cooldown −10% · ')+cooldownPreview(role,xp.talent??'base',3,es),
    signatureNames[role][Number(es)],
    es?'Pide dos refuerzos con una baliza':'Call two reinforcements with a beacon'
  ][xp.level-1]
  const credits=levelCredits[xp.level+1]
  return (xp.target-xp.xp)+(es?' XP para el nivel ':' XP to level ')+(xp.level+1)+' · '+benefit+(credits?' · +'+credits+' CR':'')
}

function levelPath(es){
  const labels=[es?'Inicio':'Start',es?'Talento':'Talent','+'+levelCredits[3]+' CR','+'+levelCredits[4]+' CR',es?'Baliza':'Beacon']
  return `<ol class="talent-path" aria-label="${es?'Niveles de partida':'Match levels'}">${assaultThresholds.map((xp,i)=>
    `<li aria-label="${es?'Nivel':'Level'} ${i+1} · ${xp} XP · ${labels[i]}"><b>${i+1}</b><span>${labels[i]}</span></li>`
  ).join('')}</ol>`
}

function earningHint(es,level,rallyEarned){
  const r=assaultRewards
  if(level<=waveXpRules.throughLevel&&!rallyEarned)return es?
    `Hasta ${r.wave} XP en cada oleada · Primer grito eficaz +${r.rally}`:
    `Up to ${r.wave} XP each wave clash · First helpful battle cry +${r.rally}`
  if(level<=waveXpRules.throughLevel)return es?
    `Hasta ${r.wave} XP por oleada en combate`:
    `Join the clash for up to ${r.wave} XP per wave`
  return es?`Apoyo de carril +${r.laneAssist} · Remate +${r.finish}`:
    `Lane assist +${r.laneAssist} · Last hit +${r.finish}`
}

export function earningGuide(es=false,level=1,rallyEarned=false){
  const r=assaultRewards
  const rows=es?[
    ['laneAssist','Daña a un súbdito y, sin morir, míralo caer a 20 m o menos en los 6 s siguientes.'],
    ['finish','Remata a un súbdito visible. No se suma al apoyo de carril.'],
    ['hero','Elimina a un héroe rival.'],
    ['assist','Ayuda a eliminar a un héroe rival.'],
    ['heal','Cura con botiquín o vendaje. Una vez por compañero entre ambos métodos.'],
    ['watcher','Activa un vigía. Una vez por vigía.'],
    ['camp','Ayuda a despejar un campamento y quédate cerca.'],
    ['escort','A 16 m o menos de una torre, mira cómo tu oleada la daña. Una vez por torre.']
  ]:[
    ['laneAssist','Damage a creep, stay alive and see it fall within 20 m in the next 6 seconds.'],
    ['finish','Finish a visible creep. This replaces your lane assist.'],
    ['hero','Defeat an enemy hero.'],
    ['assist','Assist against an enemy hero.'],
    ['heal','Restore health with field aid or a dressing. Once per teammate across both methods.'],
    ['watcher','Activate a Watcher. Once per Watcher.'],
    ['camp','Help clear a camp and stay nearby.'],
    ['escort','Watch your wave damage a tower from within 16 m of it. Once per tower.']
  ]
  rows.unshift(['wave',waveXpGuide(es)],['rally',cryXpGuide(es)])
  return `<details class="talent-earn"><summary><b>${es?'Cómo ganar XP':'How to earn XP'}</b> ${earningHint(es,level,rallyEarned)}</summary>
    <ul>${rows.map(([key,rule])=>`<li><b>+${r[key]}</b> ${rule}</li>`).join('')}</ul>
    <p>${es?'Conservas el nivel al morir. Cada partida empieza en el nivel 1. Cada nivel reduce la recarga de tu habilidad en un 5 %, hasta un 20 %.':
      'Keep your level through death. Each match starts at level 1. Each level cuts your ability cooldown by 5%, up to 20%.'}</p></details>`
}

// Both buy surfaces keep their order and focus when inspecting a talent.
// Only the authoritative owner's XP projection can mark a choice as active.
export function showTalents(body,state,owner,language,choose,toolKey='Q'){
  const xp=owner?.matchXp, es=language==='es'
  const eligible=state?.variant==='ancient-assault' && (state.phase==='live'||state.phase==='assembly') && !state.result &&
    owner?.id===state.observerId && owner.hp>0 && xp?.level>=1 && Object.hasOwn(roles,owner.role)
  let view=mounts.get(body)
  if(!eligible){
    view?.remove()
    mounts.delete(body)
    return
  }
  const id=[state.matchId,owner.id,owner.role,language].join('/')
  if(view?.id!==id || !body.contains(view.section)){
    view?.remove()
    const host=body.querySelector('.fountain-ledger, #armory-services .balance')
    if(!host)return
    view=mountTalents(body,host,id,owner.role,owner.team,es,choose)
    mounts.set(body,view)
  }
  view.update(xp,!!state.paused||state.phase!=='live',state.time,owner.toolReadyAt,toolKey)
}

function mountTalents(body,host,id,role,team,es,choose){
  const opener=document.createElement('button')
  const level=es?'Nivel ':'Level ',talents=es?'Talentos':'Talents'
  opener.id='open-talents'
  opener.type='button'
  opener.lang=es?'es':'en'
  opener.setAttribute('aria-controls','hero-talents')
  opener.setAttribute('aria-expanded','false')
  opener.innerHTML='<i aria-hidden="true">✦</i><span></span><b></b>'
  host.append(opener)
  const section=document.createElement('section')
  section.id='hero-talents'
  section.hidden=true
  section.lang=opener.lang
  section.setAttribute('aria-labelledby','talent-title')
  const {ability,left,right,choices}=talentChoices(role,0,es)
  section.innerHTML=`<div class="talent-head">
    <button type="button" data-back-equipment>‹ ${es?'Equipo':'Equipment'}</button>
    ${levelPath(es)}
    <small></small></div>
    <div class="talent-intro"><i aria-hidden="true" style="background-position:${portrait[role]}% ${team?100:0}%"></i>
      <div><div class="talent-skill"><kbd></kbd><h3 id="talent-title">${ability}</h3><small></small></div>
      <p class="talent-next" role="status"></p></div></div>
    <div class="talent-choice"><b id="talent-label">${level}${talentLevel} · ${talents}</b>
      <span class="talent-status" role="status"></span></div>
    <div class="talent-cards" role="group" aria-labelledby="talent-label">${choices.map(c=>`<button type="button" data-talent="${c.key}" aria-pressed="false">
      <i aria-hidden="true">${c.key==='base'?'◆':c.key}</i><strong>${c.name}</strong><small>${c.situation}</small>
      <span>${left} <b></b></span><span>${right} <b></b></span>
    </button>`).join('')}</div>
    ${earningGuide(es)}
    <details class="signature-guide"><summary><b></b> ${signatureNames[role][Number(es)]}</summary><span>${signatureDescription(role,es)}</span></details>
    <div class="rally-guide" hidden></div>
    <details class="rally-locked"><summary><b>${level}5 · ${assaultThresholds[4]} XP</b> ${beaconName(es)}</summary>
      <span>${reinforcementDescription(es)}</span></details>`
  body.prepend(section)
  const cards=[...section.querySelectorAll('[data-talent]')]
  // Each specialization improves one of the two displayed stats. For
  // the warden, Quick reset improves the second stat (cooldown).
  cards.slice(1).forEach((card,i)=>card.querySelectorAll('span')[role==='warden'?1-i:i].classList.add('improved'))
  const status=section.querySelector('.talent-status')
  const back=section.querySelector('[data-back-equipment]')
  const keycap=section.querySelector('kbd')
  const header=section.querySelector('.talent-head')
  const steps=header.querySelectorAll('.talent-path li')
  const earning=section.querySelector('.talent-earn')
  const hint=earning.querySelector('summary').lastChild
  const lockedRally=section.querySelector('.rally-locked')
  const guide=section.querySelector('.signature-guide')
  const rally=section.querySelector('.rally-guide')
  let order,receipt
  let current, pending, sentAt, lastBonus, lastLevel, lastXp, failure=false
  function reveal(control){
    control.focus({preventScroll:true})
    // A compact panel can fit the whole beacon offer even when it needs to
    // scroll the comparison out of view. Keep its cost and outcome together.
    const target=control===order&&rally.offsetHeight<=body.clientHeight?rally:control
    target.scrollIntoView({block:'nearest'})
  }
  function open(value){
    section.hidden=!value
    opener.setAttribute('aria-expanded',String(value))
    if(value){
      body.scrollTop=0
      const first=order??cards[keys.indexOf(current)]
      reveal(first.disabled?back:first)
    }else opener.focus({preventScroll:true})
  }
  opener.onclick=e=>{e.stopPropagation();open(true)}
  section.onclick=e=>{
    e.stopPropagation()
    if(e.target.closest('[data-back-equipment]'))return open(false)
    const card=e.target.closest('[data-talent],[data-rally]')
    if(!card || pending || card.disabled || lastLevel<talentLevel)return
    const key=card.dataset.talent??card.dataset.rally
    if(!choose(key)){
      failure=true
      status.textContent=es?'No se pudo enviar. Vuelve a intentarlo.':'Couldn’t send. Try again.'
      return
    }
    failure=false
    sentAt=performance.now()
    pending=key
    status.textContent=es?'Confirmando…':'Confirming…'
  }
  return {id,section,offer(){open(true);reveal(cards[1])},remove(){opener.remove();section.remove()},update(xp,paused,time,readyAt,toolKey){
    const call=xp.reinforcement,armed=!!call?.armed
    const unlocked=xp.level>=talentLevel,capped=xp.level===5
    let transfer=false
    const changed=current!==(xp.talent??'base')
    current=xp.talent??'base'
    if(pending && (xp.talent===pending||(pending==='beacon'&&armed)||(pending==='role'&&call&&!armed))){pending=null;failure=false}
    if(pending && performance.now()-sentAt>3000){pending=null;failure=true}
    if(changed)failure=false
    if(keycap.hidden!==armed)keycap.hidden=armed
    if(keycap.textContent!==toolKey)keycap.textContent=toolKey
    if(changed || lastXp!==xp.xp || lastLevel!==xp.level){
      lastXp=xp.xp
      hint.textContent=' '+earningHint(es,xp.level,xp.rallyEarned)
      const total=xp.xp+(capped?'':' / '+xp.target)+' XP'
      const rank=level+xp.level
      const progress=(capped?100:100*(xp.xp-xp.base)/(xp.target-xp.base))+'%'
      opener.querySelector('span').textContent=unlocked?talents:rank
      opener.title=(es?'Ver niveles y talentos':'View levels and talents')+' · '+rank+' · '+total+(unlocked?' · '+choices[keys.indexOf(current)].name:'')
      opener.toggleAttribute('data-preview',!unlocked)
      if(!unlocked)opener.style.setProperty('--progress',progress)
      header.querySelector('small').textContent=rank+' · '+total+(capped?(es?' · Máx.':' · Max'):'')
      header.style.setProperty('--progress',progress)
      section.querySelector('.talent-next').textContent=nextBenefit(role,xp,es)
    }
    if(lastBonus!==xp.bonus || lastLevel!==xp.level){
      lastLevel=xp.level
      lastBonus=xp.bonus
      steps.forEach((step,i)=>{
        step.toggleAttribute('data-earned',i<xp.level)
        if(i+1===xp.level)step.setAttribute('aria-current','step')
        else step.removeAttribute('aria-current')
      })
      section.querySelector('.talent-skill small').textContent=xp.bonus?
        (es?'Recarga −':'Cooldown −')+xp.bonus+(es?' %':'%'):''
      const active=xp.level>=4
      guide.toggleAttribute('data-active',active)
      guide.querySelector('b').textContent=(es?'Nivel 4':'Level 4')+' · '+(active?(es?'Activo':'Active'):assaultThresholds[3]+' XP')
      // Compare what will actually unlock, including the first talent cooldown.
      const stats=talentChoices(role,unlocked?xp.bonus:levelDiscount(talentLevel),es,active)
      cards.forEach((card,i)=>card.querySelectorAll('span b').forEach((node,j)=>{node.textContent=stats.choices[i].values[j]}))
      rally.hidden=!capped
      if(!rally.hidden&&!order){
        transfer=earning.contains(document.activeElement)||lockedRally.contains(document.activeElement)
        earning.remove()
        lockedRally.remove()
        rally.innerHTML=`<b>${es?'Nivel 5 · Refuerzos':'Level 5 · Reinforcements'}</b>
          <button type="button" data-rally="beacon"></button>
          <p>${es?`Cambia un uso por dos soldados si proteges la baliza y la oleada durante ${rallyRules.hold} s. Recuperas tu habilidad en ${rallyRules.cooldown} s.`:
            `Trade one use for two soldiers. Protect the beacon and wave for ${rallyRules.hold} s. Your ability returns after ${rallyRules.cooldown} s.`}</p>
          <strong role="status"></strong>
          <details><summary>${es?'Reglas de la baliza':'Beacon rules'}</summary><span>${rallyGuide(es)}</span></details>`
        order=rally.querySelector('button')
        receipt=rally.querySelector('strong')
      }
    }
    if(order){
      const label=armed?(es?'Volver a ':'Restore ')+ability:(es?'Preparar baliza':'Equip beacon')
      if(order.textContent!==label)order.textContent=label
      if(order.dataset.rally!==(armed?'role':'beacon'))order.dataset.rally=armed?'role':'beacon'
      if(order.disabled!==paused)order.disabled=paused
      const disabled=String(paused||!!pending)
      if(order.getAttribute('aria-disabled')!==disabled)order.setAttribute('aria-disabled',disabled)
      const wait=Math.ceil(readyAt-time)
      const next=toolKey+' · '+(armed?beaconName(es):ability)+(wait>0?' · '+wait+' s':'')
      const outcome=rallyReceipt(call,time,es,true)
      const note=failure?(es?'Sin confirmar. Inténtalo de nuevo.':'Not confirmed. Try again.'):
        pending?(es?'Confirmando…':'Confirming…'):next+(outcome?'  /  '+outcome:'')
      if(receipt.textContent!==note)receipt.textContent=note
      if(transfer)reveal(paused?back:order)
    }
    const mark=!unlocked?xp.xp+' XP':armed?'↑↑':!xp.talent?'✧':current==='base'?'✓':current
    if(opener.lastElementChild.textContent!==mark)opener.lastElementChild.textContent=mark
    opener.toggleAttribute('data-new',unlocked&&(!xp.talent||(capped&&!call)))
    cards.forEach((card,i)=>{
      if(card.disabled!==(paused||!unlocked))card.disabled=paused||!unlocked
      const pressed=String(unlocked&&keys[i]===current)
      if(card.getAttribute('aria-pressed')!==pressed)card.setAttribute('aria-pressed',pressed)
    })
    const message=!unlocked?(es?'Vista previa · Elige al llegar a ':'Preview · Choose at ')+assaultThresholds[talentLevel-1]+' XP':
      paused?(es?'Partida en pausa':'Match paused'):
      failure?(es?'Sin confirmar. Vuelve a intentarlo.':'Not confirmed. Try again.'):
      pending?(es?'Confirmando…':'Confirming…'):
      !xp.talent&&!armed?(es?'Elige gratis · Puedes cambiar':'Free choice · Switch anytime'):
      (armed?(es?'Tras la baliza · ':'After beacon · '):(es?'En uso · ':'Active · '))+choices[keys.indexOf(current)].name+
        (es?' · Cambia gratis':' · Switch for free')
    if(status.textContent!==message)status.textContent=message
  }}
}
