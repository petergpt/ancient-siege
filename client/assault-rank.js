import {waveXpRules,talentLevel} from '../game/hero-talents.js'

// The manual and talent panel explain the same personal reward.
export function waveXpGuide(es=false){
  const {range,activeSeconds,throughLevel}=waveXpRules
  return es?
    `Hasta llegar al nivel ${throughLevel+1}, ganas XP una vez por oleada aliada entre todos los carriles. Cuando un súbdito golpee a uno del otro bando, mantente a ${range} m o menos de ambos, sin obstáculos. Puedes mirar en cualquier dirección. Cuenta si en los últimos ${activeSeconds} s avanzaste 1 m, atacaste, usaste tu habilidad o ayudaste a tus tropas con un grito.`:
    `Earn this once per friendly wave across all lanes until level ${throughLevel+1}. When one creep hits a rival creep, stay within ${range} m of both with a clear line of sight. You can face any direction. You qualify if you moved 1 m, attacked, used your ability or helped troops with a battle cry in the last ${activeSeconds} s.`
}

export function cryXpGuide(es=false){
  const level=waveXpRules.throughLevel+1
  return es?
    `Antes del nivel ${level}, ayuda a un súbdito con Carga o Guardia. Espera a que el contador muestre al menos uno. Solo ganas XP por el primer grito que alcance a tus tropas en cada partida.`:
    `Before level ${level}, help a troop with Rush or Guard. Wait for the count to show at least one. Only the first cry that reaches a troop each match earns XP.`
}

// Both clocks belong to the owner's snapshot. Seeking, pausing or reconnecting
// cannot extend a gain or erase a promotion when the next creep falls.
const sources={
  wave:['Wave clash','Choque de oleadas'],rally:['Battle cry','Grito de guerra'],
  finish:['Last hit','Remate'],laneAssist:['Lane assist','Apoyo de carril'],
  assist:['Hero assist','Asistencia'],hero:['Hero defeated','Baja de héroe'],
  escort:['Tower escort','Escolta'],camp:['Camp cleared','Campamento'],
  watcher:['Watcher','Vigía'],heal:['Healing','Curación'],
}
const combined={wave:['Wave + more','Oleada y más'],rally:['Cry + more','Grito y más'],other:['Multiple gains','Varias acciones']}
const upgrades={
  scout:['Sight and map marks','Visión y marcas'],
  warden:['Wave healing','Cura de oleada'],
  quartermaster:['Shared ammo','Munición compartida'],
  medic:['Group healing','Cura en grupo'],
  trickster:['First-step smoke','Humo al primer paso'],
}
const recent=(now,at,duration)=>Number.isFinite(at)&&now>=at&&now-at<duration

export function rankReadout(state,owner,es=false,buyKey='B'){
  const r=owner?.matchXp
  if(!r||state.variant!=='ancient-assault'||state.phase!=='live'||state.result||
    owner.hp<=0||owner.id!==state.observerId)return null
  const lang=es?1:0
  const last=r.last
  const source=last?.mixed?(combined[last.reason]??combined.other)[lang]:sources[last?.reason]?.[lang]
  const gain=last?.amount>0&&recent(state.time,last.at,2.6)
    ?'+'+last.amount+' XP'+(source?' · '+source:''):''
  // Older recordings carry only the most recent award.
  const at=r.promotedAt??(last&&r.xp-last.amount<r.base?last.at:null)
  const promoted=r.level>1&&recent(state.time,at,6)
  const progress=r.target?r.xp+'/'+r.target+' XP':r.xp+' XP · '+(es?'MÁX':'MAX')
  const bonus=r.bonus?(es?'Recarga de habilidad':'Ability cooldown')+' −'+r.bonus+'%':''
  const beacon=r.level===5&&!r.reinforcement
  const available=r.level>=talentLevel&&(!r.talent||beacon)
  const badge=r.talent&&r.talent!=='base'?' · '+r.talent:''
  const talents=buyKey+(es?' · Talentos':' · Talents')
  const reinforce=talents+(es?' · Baliza':' · Beacon')
  const unlock=promoted&&({
    [talentLevel]:!r.talent?talents+(es?' disponibles':' unlocked'):bonus,
    3:bonus,
    4:upgrades[owner.role]?.[lang]||bonus,
    5:beacon?reinforce:bonus,
  })[r.level]
  const detail=unlock||(available?(beacon?reinforce:talents):'')
  const credits=promoted&&r.levelCredits>0?'+'+r.levelCredits+' CR':''
  const full=(es?'Nivel ':'Level ')+r.level
  // Use the gain's existing row for the promotion. Keep the award source
  // in its accessible name and let the payout outlast a rapid second gain.
  const receipt=credits?(gain?'+'+last.amount+' XP':full)+' · '+credits:gain
  return {label:(es?'NV ':'LV ')+r.level+badge,level:r.level,progress,gain,detail,bonus,promoted,available,credits,receipt,
    choice:available&&!beacon&&(!unlock||r.level===talentLevel)?talents:'',
    fill:r.target?Math.max(0,Math.min(1,(r.xp-r.base)/(r.target-r.base))):1}
}

// The receipts grow upward from the vitals. Neither changes the position of
// the health digits or the progress bar below them.
export const rankNotes='<div id="rank-notes" hidden><span class="rank-gain" role="status"></span><span class="rank-detail" role="status"></span><b class="rank-choice" aria-hidden="true"></b></div>'
export const rankMarkup='<div id="hero-rank" hidden><b></b><i role="meter" aria-valuemin="0" aria-valuemax="100"></i>'+
  '<span class="rank-progress"></span></div>'

export function showAssaultRank(el,state,owner,es,buyKey){
  const display=rankReadout(state,owner,es,buyKey)
  const notes=el.parentElement.querySelector('#rank-notes')
  const hidden=!display
  if(el.hidden!==hidden)el.hidden=notes.hidden=hidden
  if(!display)return
  const {label,level,progress,gain,detail,bonus,promoted,available,fill,credits,receipt}=display
  const gainAt=gain?String(owner.matchXp.last.at):''
  const stamp=[es,label,progress,gain,gainAt,receipt,detail,display.choice,promoted,available,fill].join('|')
  if(el.dataset.rank===stamp)return
  el.dataset.rank=stamp
  el.lang=notes.lang=es?'es':'en'
  const [badge,meter,total]=el.children
  const [award,unlock,choice]=notes.children
  const [rank,style]=label.split(' · ')
  badge.textContent=rank
  badge.dataset.style=style?' · '+style:''
  badge.setAttribute('aria-label',label)
  total.textContent=progress
  const full=(es?'Nivel ':'Level ')+level
  meter.setAttribute('aria-label',full)
  meter.setAttribute('aria-valuenow',String(Math.round(fill*100)))
  meter.setAttribute('aria-valuetext',progress+(bonus?' · '+bonus:''))
  // Leave each polite region alone when only the other receipt changes.
  if(award.textContent!==receipt||award.dataset.at!==gainAt){
    award.dataset.at=gainAt
    award.textContent=receipt
  }
  if(award.getAttribute('aria-label')!==gain)award.setAttribute('aria-label',gain)
  const name=promoted?[full,credits,detail].filter(Boolean).join(' · '):detail
  if(unlock.getAttribute('aria-label')!==name)unlock.setAttribute('aria-label',name)
  if(unlock.textContent!==detail)unlock.textContent=detail
  if(choice&&choice.textContent!==display.choice)choice.textContent=display.choice
  el.style.setProperty('--earned',fill*100+'%')
  el.title=[full,progress,bonus,credits,detail].filter(Boolean).join(' · ')
  el.toggleAttribute('data-promoted',promoted)
  notes.toggleAttribute('data-promoted',promoted)
  el.toggleAttribute('data-talent-ready',available)
}
