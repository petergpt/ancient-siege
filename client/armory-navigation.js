import { FOUNTAINS, LANDMARKS } from '../game/map.js'
import { RECALL_CHANNEL_SECONDS, recallRestriction } from '../game/equipment-interaction.js'
import { FOUNTAIN_BUY_RADIUS } from './armory-savings.js'
import { bearing } from './lesson-guide.js'

export const COURTYARD_RADIUS = 13
const shops = LANDMARKS.filter(site => site.kind === 'shop')
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const stallAt = player => shops.find(shop => distance(shop, player) < 7)
const walkIn = (player, home, meters) =>
  'Move ' + Math.ceil(meters - FOUNTAIN_BUY_RADIUS) + ' m ' + bearing(player, home) + ' toward your fountain to buy gear'

export function recallAdvice(state, player, key, language, fromMap = false) {
  const es = language === 'es'
  if (state.time < 0) return es ? 'El retorno se habilita al sonar el cuerno' : 'Recall opens at the horn'
  if (player.fieldChannel?.action === 'recall') return es ? 'Volviendo · Mantén pulsada ' + key : 'Recalling · Keep holding ' + key
  if (player.rearmUntil > state.time) return es ? 'Podrás volver al terminar de equiparte' : 'Recall available after rearming'
  if (player.siegeChannel || player.toolChannel || player.fieldChannel) return es ? 'Termina la acción actual para volver' : 'Finish your current action to Recall'
  switch (recallRestriction(state, player)) {
    case 'cooldown': return es ? 'Retorno disponible en ' + Math.ceil(player.recallUntil - state.time) + ' s' : 'Recall ready in ' + Math.ceil(player.recallUntil - state.time) + ' s'
    case 'ancient': return es ? 'Retorno bloqueado a menos de 15 m del sitio del Ancestro' : 'Recall unavailable within 15 m of an Ancient socket'
    case 'fountain': return es ? 'Retorno bloqueado a menos de 8 m de una fuente' : 'Recall unavailable within 8 m of a fountain'
    default:
      if (fromMap) return es
        ? 'Cierra el mapa. Sin moverte, mantén ' + key + ' durante ' + RECALL_CHANNEL_SECONDS + ' s. Disparar o recibir daño interrumpe el retorno.'
        : 'Close the map. Stand still and hold ' + key + ' for ' + RECALL_CHANNEL_SECONDS + ' s. Firing or taking damage interrupts Recall.'
      return es ? 'Quédate quieto y mantén ' + key + ' durante ' + RECALL_CHANNEL_SECONDS + ' s para volver' : 'Stand still and hold ' + key + ' for ' + RECALL_CHANNEL_SECONDS + ' s to Recall'
  }
}

// Read only the living owner's fountain and Recall state while inspecting the map.
export function fountainMapRecovery(state, player, key, language) {
  if (state.phase !== 'live' || state.paused || state.result || state.range || state.lesson ||
      state.time < 0 || !player || state.observerId !== player.id || player.connected === false ||
      !(player.hp > 0 && player.hp < 100)) return null
  const es = language === 'es'
  if (distance(player, FOUNTAINS[player.team]) <= FOUNTAIN_BUY_RADIUS)
    return es ? 'En tu fuente recuperas hasta 25 PV por segundo.' : 'Your fountain restores up to 25 HP each second.'
  if (player.fieldChannel?.action === 'recall')
    return es ? 'Volviendo a la fuente para recuperar salud.' : 'Recalling to your fountain to heal.'
  const purpose = es ? 'Recupera salud en tu fuente.' : 'Heal at your fountain.'
  return key ? purpose + ' ' + recallAdvice(state, player, key, language, true) : purpose
}

// The armory stays useful anywhere. Only a courtyard or stall uses the ordinary proximity prompt.
export function fieldArmoryGuidance(state, player, recallKey, language) {
  const home = FOUNTAINS[player.team], meters = distance(player, home)
  const shop = stallAt(player)
  if (language === 'es') {
    const heading=bearing(player, home).replace('W','O')
    const walk=meters<=COURTYARD_RADIUS
      ? 'Avanza '+Math.ceil(meters-FOUNTAIN_BUY_RADIUS)+' m hacia el '+heading+' para comprar equipo en tu fuente'
      : 'Compra en tu fuente '+(player.team?'Dire':'Radiant')+' · '+Math.round(meters)+' m '+heading
    return (shop?'Este puesto solo sirve de referencia. ':'')+walk+'. '+recallAdvice(state,player,recallKey,language)+'.'
  }
  const local = shop ? shop.name + ' is a landmark. ' : ''
  const route = meters <= COURTYARD_RADIUS
    ? walkIn(player, home, meters)
    : 'Buy at your ' + (player.team ? 'Dire' : 'Radiant') +
      ' fountain · ' + Math.round(meters) + ' m ' + bearing(player, home)
  return local + route + '. ' + recallAdvice(state, player, recallKey) + '.'
}

export function shopApproachHint(state, player, armoryKey, recallKey, language, touch=false) {
  const home = FOUNTAINS[player.team], meters = distance(player, home)
  if(touch&&meters<=COURTYARD_RADIUS){
    const heading=bearing(player,home),steps=Math.ceil(meters-FOUNTAIN_BUY_RADIUS)
    return language==='es'?'Tienda · A '+steps+' m al '+heading.replace('W','O'):'Shop · '+steps+' m '+heading
  }
  if(language==='es'){
    const heading=bearing(player,home).replace('W','O')
    if(meters<=COURTYARD_RADIUS)return 'Equipo en la fuente · '+Math.ceil(meters-FOUNTAIN_BUY_RADIUS)+' m '+heading+' · '+armoryKey+' armería'
    return stallAt(player)?'Equipo en la fuente. '+recallAdvice(state,player,recallKey,language):''
  }
  if (meters <= COURTYARD_RADIUS) return walkIn(player, home, meters) + ' · ' + armoryKey + ' armory'
  if (!stallAt(player)) return ''
  return 'Shop landmark · ' + recallAdvice(state, player, recallKey) + (touch?'':' · ' + armoryKey + ' armory')
}
