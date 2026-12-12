import {assaultSupportRounds,lanePerks,SIGILS} from '../game/assault-support.js'
import {WEAPONS,semiAutomatic} from '../game/firearms.js'

// Only the selected or hovered item needs a handling comparison. Keep the
// catalog rows uncluttered and use the exact trigger and range from play.
export function firingStats(key,es) {
  const gun=WEAPONS[key]
  if (!gun) return null
  const semi=semiAutomatic(key)
  const mode=semi?'Semi':'Auto'
  const trigger=es ? (semi?'Semiautomática':'Automática') : (semi?'Semi-auto':'Automatic')
  const cadence=gun.rpm+(es?' dpm':' rpm')
  const range=gun.range+' m'
  return {mode,cadence,range,description:[trigger,cadence,range].join(' · ')}
}

export function assaultWeaponPurpose(entry,weapon,es) {
  if (!assaultSupportRounds(entry,weapon)) return ''
  return es ? 'Más daño a torres sin escudo · No atraviesa súbditos' :
    'Stronger against open towers · Stops at the first creep'
}

const uses = {
  pistol:['Issued sidearm','Pistola de dotación'],
  smg:['Rapid fire up close','Fuego rápido de cerca'],
  heavy:['High impact sidearm','Pistola de alto impacto'],
  scatter:['Eight pellets per shot','Ocho perdigones por disparo'],
  rifle:['Can pierce one creep','Puede atravesar un súbdito'],
  carbine:['Fast midrange fire','Ráfagas a media distancia'],
  support:['Sustained fire · Slow reload','Fuego sostenido · Recarga lenta'],
  marksman:['Long sightlines · Slow fire','Larga distancia · Disparo lento'],
  smoke:['12 s of cover','12 s de cobertura'],
  flare:['Flash up to 1.3 s','Destello de hasta 1,3 s'],
  orb:['3 m blast','Explosión de 3 m'],
  medpack:['+25 HP after 2 s without damage','+25 PV tras 2 s sin daño'],
  armor:['Absorbs up to 20 damage','Absorbe hasta 20 de daño'],
}
const specialties = {
  smg:[`Siphon · +${SIGILS.siphon} HP per creep finish`,`Drenaje · +${SIGILS.siphon} PV por súbdito abatido`],
  heavy:[`Bounty · +${SIGILS.bounty} CR per creep finish`,`Prima · +${SIGILS.bounty} CR por súbdito abatido`],
  scatter:[`Arc · Chains ${SIGILS.arc} damage to 2 creeps`,`Arco · ${SIGILS.arc} de daño a otros 2 súbditos`],
  carbine:[`Mend · Creep hits heal your wave +${SIGILS.mend}`,`Cura · Golpea a súbditos y sana a tu oleada +${SIGILS.mend}`],
  marksman:['×2 vs Vanguard, engines & elite camps','×2 contra vanguardia, máquinas y campamentos de élite'],
  orb:[`Direct hit · −${SIGILS.tower} HP on an open tower`,`Impacto · −${SIGILS.tower} PV a torre sin escudo`]
}
export function sigilCue(cue,es){
  if(!cue)return ''
  const n=cue.amount
  switch(cue.effect){
    case 'bounty':return (es?'Prima +':'Bounty +')+n+' CR'
    case 'siphon':return (es?'Drenaje +':'Siphon +')+n+(es?' PV':' HP')
    case 'mend':return (es?'Oleada +':'Wave +')+n+(es?' PV':' HP')
    case 'arc':return (es?'Arco ×':'Arc ×')+n
    case 'giant':return (es?'Coloso ×':'Giant ×')+n
    default:return ''
  }
}
export function equipmentUse(state, key, es) {
  if (lanePerks(state)&&Object.hasOwn(specialties,key))return specialties[key][es?1:0]
  if (key==='orb' && state.variant==='loadout') return es?'Explosión de 3 m · 42 PV a torre expuesta':'3 m blast · 42 HP on an exposed tower hit'
  return assaultWeaponPurpose(state,key,es) || uses[key]?.[es?1:0] || ''
}
