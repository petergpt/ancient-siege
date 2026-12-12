import {careHint} from './care-hints.js'
import {signatureRules as rules} from '../game/hero-signatures.js'
import {roles} from '../game/hero-talents.js'
import {rallyLine} from './reinforcements.js'
import {supportLine} from './support-feedback.js'

// Both cameras use the same compact second line. The complete explanation
// lives with the talent choices, including the preview before level 4.
export function signatureDescription(role,es){
  const r=rules
  switch(role){
    case 'scout':return es?`El ojo se eleva si hay espacio. Cada segundo marca en el mapa a los rivales visibles en su cono (+${r.extraReach} m) y en todas las direcciones a ${r.flankRange} m.`:`The eye rises where space allows. Each second it marks visible rivals on the team map, extending its cone by ${r.extraReach} m and watching all sides within ${r.flankRange} m.`
    case 'warden':return es?`Tras 0,75 s, la alarma devuelve hasta ${r.repairHp} PV a cada uno de los ${r.repairCount} súbditos aliados más heridos a ${r.repairRange} m. Destruirla o activarla antes anula la cura.`:`After 0.75 s the chime restores up to ${r.repairHp} HP each to the ${r.repairCount} weakest allied creeps within ${r.repairRange} m. Breaking or tripping it first cancels the heal.`
    case 'quartermaster':return es?`Al colocar la bolsa, los aliados a ${r.supplyRange} m reciben hasta medio cargador de reserva. Se prioriza el arma principal. Aún puedes usar la bolsa.`:`On placement, allies within ${r.supplyRange} m get up to half a magazine in reserve, primary first. The satchel stays available.`
    case 'medic':return es?`Al terminar el vendaje, los demás aliados a ${r.healRange} m del paciente recuperan hasta ${r.healHp} PV. Interrumpir el vendaje anula ambas curas.`:`Finish a dressing to restore up to ${r.healHp} HP to each other ally within ${r.healRange} m of the patient. Interrupting the dressing cancels both heals.`
    case 'trickster':return es?`El primer paso falso crea humo durante ${r.smokeSeconds} s y tapa la visión de ambos equipos. Agáchate al usar la habilidad para emitir solo pasos. Destruir el emisor antes del primer paso impide el humo.`:`The first false step makes ${r.smokeSeconds} s of smoke that blocks both teams. Cast while crouched for footsteps alone. Breaking the emitter before the first step stops the smoke.`
  }
}

function prompt(p,es){
  switch(p.role){
    case 'scout':{
      const range=(roles.scout[p.matchXp.talent]??roles.scout.base).reach+rules.extraReach
      return (es?'Cono ':'Cone ')+range+' m · '+(es?'Flancos ':'Flanks ')+rules.flankRange+' m'
    }
    case 'warden':return (es?'Cura la oleada · ':'Heals the wave · ')+rules.repairRange+' m'
    case 'quartermaster':return (es?'Reparte munición · ':'Shares reserves · ')+rules.supplyRange+' m'
    case 'medic':return (es?'Cura en grupo · ':'Group heal · ')+rules.healRange+' m'
    case 'trickster':return p.crouched?(es?'Solo pasos · De pie, humo':'Steps only · Stand for smoke'):(es?'Humo · Agáchate para evitarlo':'Smoke · Crouch for steps only')
  }
}

function result(e,es){
  const n=e.amount,hp=es?' PV':' HP'
  if(e.target!==e.actor)return e.role==='medic'?(es?'Cura aliada +':'Ally heal +')+n+hp:(es?'Reserva aliada +':'Ally supply +')+n
  switch(e.role){
    case 'scout':return (es?'En el mapa · ':'Marked on map · ')+n
    case 'warden':return n?(es?'Oleada +':'Wave +')+n+hp:(es?'Sin súbditos heridos':'No wounded creeps in reach')
    case 'quartermaster':return n?(es?'Equipo +':'Squad +')+n+(es?' mun.':' rounds'):(es?'Sin recargas extra':'No extra refills')
    case 'medic':return n?(es?'Cura extra +':'Extra healing +')+n+hp:(es?'Sin curas extra':'No extra healing')
    case 'trickster':return (es?'Humo activo · ':'Smoke screen · ')+n+' s'
  }
}

export function signatureLine(state,p,es,view){
  if(state.phase!=='live'||p.hp<=0||p.id!==state.observerId)return null
  const support=supportLine(state,p,es,view)
  if(state.variant!=='ancient-assault'||p.toolChannel?.kind==='medic')return support
  const rally=rallyLine(state,p,es)
  if(rally)return rally
  const care=careHint(state,p,es,view)
  if(care&&p.support.care.kind!=='offer')return care
  const receipt=state.events?.findLast(e=>e.type==='signature'&&e.target===p.id&&e.t<=state.time&&
    state.time-e.t<3&&e.life===p.deaths)
  if(receipt){
    if(receipt.role==='medic'&&receipt.actor===p.id&&p.support?.dressing)return support
    return {text:result(receipt,es),gain:receipt.amount>0}
  }
  // The rank panel owns the beacon offer. Keep the unlocked role's
  // actual range here until the player trades their next cast for it.
  if(care&&!p.support.dressing)return care
  if(support)return support
  if(p.role==='trickster'&&p.toolReadyAt<=state.time&&!(p.matchXp?.level>=4)){
    if(view?.echoPreview)return {text:es?'◇ Inicio · Apunta a un lado':'◇ Start · Aim to one side',gain:false}
    if(view?.echoHelp&&state.time<22&&p.speed>.35)
      return {text:es?'Detente para ver la ruta del eco':'Stop to preview the Echo path',gain:false}
  }
  if(p.matchXp?.level>=4)return {text:prompt(p,es),gain:false}
  return null
}

export function showSignature(node,state,p,es,view){
  const row=signatureLine(state,p,es,view)
  if(row?.stamp){
    if(node.dataset.care!==row.stamp)node.dataset.care=row.stamp
  }else if(node.dataset.care)delete node.dataset.care
  const text=row?.text??''
  if(node.textContent!==text)node.textContent=text
  if(node.hidden!==!text)node.hidden=!text
  node.toggleAttribute('data-gain',!!row?.gain)
}
