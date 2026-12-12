import { WEAPONS, UTILITIES, sightClear, eyeHeight } from '../game/combat.js'
import { FOUNTAINS, LANDMARKS, canStand } from '../game/map.js'
import {pickupAvailable} from '../game/lane-ammo.js'
import {loadoutEnabled} from '../game/loadout-rules.js'
import { CAMP_DRESSING_HP, ammoClaimRounds, campMagazinesPerClaim, ammoRecipient, nearbyFieldAction, recallRestriction } from '../game/equipment-interaction.js'
import { roadRoute, walkable } from '../game/bot-routes.js'
import { connectToTrail, groundLeg } from './trail-connector.js'
import { bearing } from './lesson-guide.js'
import { FOUNTAIN_BUY_RADIUS } from './armory-savings.js'
import { recallAdvice } from './armory-navigation.js'
import { spanishWeapons } from './sparse-wallet.js'
import { equipmentFeedback, interactHold } from './equipment-hint.js'
import { watcherGuidance } from './watcher-guidance.js'
import { campPreview } from './camp-banner.js'
import { CAMP_REACH } from '../game/encounters.js'

const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z)
const creditNumber = {
  en: new Intl.NumberFormat('en-US'),
  es: new Intl.NumberFormat('es-ES', {useGrouping: 'always'}),
}
const ammo = gun => (gun?.mag??0)+(gun?.reserve??0)

function equippedDry(me){
  const gun=me[me.slot]
  return gun ? gun.mag===0&&gun.reserve===0 : me.slot==='knife'&&[me.primary,me.sidearm].filter(Boolean).every(g=>ammo(g)===0)
}

export function replacementChoice(state,me,language='en') {
  if (!state || !me || state.phase!=='live' || state.paused || state.result || me.hp>0 || !me.respawnAt ||
      me.reviveAt>state.time || me.lostPrimary?.death!==me.deaths) return null
  const old=WEAPONS[me.lostPrimary?.id]
  if(!old||old.price<=0)return null
  const es=language==='es', credits=n=>creditNumber[es?'es':'en'].format(n)+' CR'
  const queue=me.queuedBuy??[],existing=queue.find(id=>WEAPONS[id]?.slot===old.slot)
  // The server replaces the whole pending order. Retain selected consumables and the other slot.
  const retain=queue.filter(id=>WEAPONS[id]?.slot!==old.slot)
  const retainedCost=retain.reduce((sum,id)=>sum+((WEAPONS[id]??UTILITIES[id])?.price??0),0)
  const budget=Math.max(0,me.credits-retainedCost)
  const funding=retainedCost
    ? es ? credits(budget)+' para el arma · '+credits(retainedCost)+' en cola · '+credits(me.credits)+' en total'
         : credits(budget)+' for the weapon · '+credits(retainedCost)+' queued · '+credits(me.credits)+' total'
    : es ? credits(budget)+' disponibles' : credits(budget)+' available'
  const shortfall=budget<old.price ? ' · '+(es?'faltan '+credits(old.price-budget):credits(old.price-budget)+' short') : ''
  const terms=(es?'Arma perdida · ':'Lost ')+old.name+' · '+credits(old.price)+' · '+funding+shortfall
  if(existing)return {terms,queued:true,weapon:old.id,status:(es?'En cola · ':'Queued ')+WEAPONS[existing].name}
  const pay=es?'Se cobra al volver.':'Charged on return.'
  if(old.price<=budget)return {terms,kind:'replace',weapon:old.id,items:[old.id,...retain],text:(es?'Reponer ':'Replace ')+old.name+' · '+credits(old.price),status:pay}
  const alternatives=Object.values(WEAPONS).filter(w=>w.slot==='primary'&&w.price>0&&w.price<=budget)
  const fallback=alternatives.sort((a,b)=>b.price-a.price)[0]
  if(fallback)return {terms,kind:'alternative',weapon:fallback.id,items:[fallback.id,...retain.filter(id=>WEAPONS[id]?.slot!=='primary')],text:(es?'Pedir ':'Queue ')+fallback.name+' · '+credits(fallback.price),status:pay}
  const canElect=!me.primary && !queue.some(id=>WEAPONS[id]?.slot==='primary') && (retainedCost<=me.credits?budget:me.credits)<WEAPONS.smg.price
  if(canElect){
    const pending=me.loanElection?.death===me.deaths&&me.loanElection.status==='pending'
    return {terms,kind:pending?null:'loan',weapon:'smg',text:es?'Pedir Compact SMG en préstamo · Gratis':'Request bound Compact SMG · Free',status:pending?(es?'Préstamo solicitado':'Bound Compact SMG loan requested'):(es?'Se comprueba al volver.':'Eligibility checked on return.')}
  }
  return {terms,weapon:old.id,status:es?'Pistola de servicio al volver':'Service pistol issued on return'}
}

export function fountainTarget(team) {
  return {id:'fountain-'+team,kind:'fountain',label:(team?'Dire':'Radiant')+' fountain',...FOUNTAINS[team],radius:FOUNTAIN_BUY_RADIUS}
}
export function routeTarget(site) {
  if(!site)return null
  if(site.type==='watcher'&&site.kind==='site')return {id:site.id,kind:'watcher',label:site.name||'Watcher',x:site.x,z:site.z,radius:2.5}
  if(site.type==='bounty'&&site.kind==='site')return {id:site.id,kind:'pickup',label:site.name||'Supply rune',x:site.x,z:site.z,radius:1.3}
  if(site.type==='ammo'&&site.kind==='pickup')return {id:site.id,kind:'pickup',label:'Field ammunition',x:site.x,z:site.z,radius:2}
  return null
}
function plan(from,target,structures,team,followingConnector) {
  const d=distance(from,target),r=Math.max(0,(target.radius??0)-.32)
  if(d<=target.radius)return [{x:from.x,z:from.z}]
  const heading=Math.atan2(from.z-target.z,from.x-target.x)
  const options=[0,Math.PI/4,-Math.PI/4,Math.PI/2,-Math.PI/2,Math.PI,3*Math.PI/4,-3*Math.PI/4]
    .map(a=>({x:target.x+Math.cos(heading+a)*r,z:target.z+Math.sin(heading+a)*r}))
  options.push({x:target.x,z:target.z})
  const goals=options.filter(goal=>canStand(goal.x,goal.z,.37,structures,team))
  function fromRoad(start,strict){
    const startRadius=canStand(start.x,start.z,.37,structures,team) ? .37 : .34
    const clear=strict?(a,b)=>groundLeg(a,b,structures,team,a===start?startRadius:.37):(a,b)=>walkable(a,b,structures,team)
    for(const goal of goals){
      const path=roadRoute(start,goal,structures,team)
      if(path.length&&path.every((p,i)=>clear(i?path[i-1]:start,p)))
        return path.map(({x,z})=>strict?{x,z,connector:true}:{x,z})
    }
    return null
  }
  const road=fromRoad(from,followingConnector)
  if(road||!(target.kind==='watcher'||target.kind==='fountain'))return road
  return connectToTrail(from,goals,structures,team,start=>fromRoad(start,true))
}

function distanceToLeg(p,a,b){
  const dx=b.x-a.x,dz=b.z-a.z,n=dx*dx+dz*dz
  const t=n?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/n)):0
  return Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz)
}

export function createRecoveryNavigation() {
  let cached=null
  return {reset(){cached=null},route(state,me,target){
    if(!target||!me||me.hp<=0||me.connected===false||state.paused||state.result||state.phase!=='live'||
       !Number.isFinite(target.x)||!Number.isFinite(target.z)){cached=null;return null}
    const destroyed=(state.structures??[]).filter(b=>b.hp<=0).map(b=>b.id).join(',')
    const key=[state.matchId,me.id,me.team,me.deaths,target.id,target.x,target.z,destroyed].join('|')
    // Follow the leg already shown. Re-enter the road graph only on a real
    // departure; re-planning every few metres can send the owner back along
    // a different road and into the edge of a collision cell while turning.
    const current=cached?.points?.[0]
    const followingConnector=cached?.key===key&&current?.connector
    // Keep the connector’s clearance checks through subsequent road turns and
    // replans. The body already in motion uses its actual radius on this leg.
    const currentLeg=followingConnector?groundLeg:walkable
    const offRoute=current?distanceToLeg(me,cached.from,current)>2.2||!currentLeg(me,current,state.structures,me.team,.34):cached&&distance(me,cached.from)>.1
    if(!cached||cached.key!==key||state.time<cached.time||offRoute){
      cached={key,time:state.time,from:{x:me.x,z:me.z},points:plan(me,target,state.structures??[],me.team,followingConnector)}
    }
    if(!cached.points)return null
    if(distance(me,target)<=target.radius)cached.points=[{x:me.x,z:me.z}]
    while(cached.points.length>1&&distance(me,cached.points[0])<1.7&&(cached.points[1].connector?groundLeg:walkable)(me,cached.points[1],state.structures,me.team)){
      cached.from={x:me.x,z:me.z};cached.points.shift()
    }
    const points=cached.points,next=points[0],destination=points.at(-1)
    const meters=points.reduce((sum,p,i)=>sum+distance(i?points[i-1]:me,p),0)
    return {...target,points,next,destination,distance:Math.ceil(meters),bearing:bearing(me,next)}
  }}
}

export function availableWatcher(state,id) {
  return state.field?.find(s=>s.id===id&&s.kind==='site'&&s.type==='watcher')??null
}

// The two plinths are permanent public map features. A visible cache being
// empty or full is a separate, short-lived observation.
export const supplyPlinths=LANDMARKS.filter(p=>p.kind==='bounty').map(p=>({
  id:'site-'+p.id, kind:'site', type:'bounty', x:p.x, z:p.z, name:p.name, side:p.side,
}))
const campsByTier = new Map(['small', 'medium', 'hard', 'ancient'].map(tier => [
  tier, LANDMARKS.filter(site => site.kind === 'camp' && site.tier === tier),
]))

export function campOption(state, me, tier, selected = 'auto', language = 'en') {
  const sites = campsByTier.get(tier)
  if ((tier==='hard'||tier==='ancient') && state?.variant!=='ancient-assault') return null
  if (!sites || !me || state?.observerId !== me.id || !(me.hp > 0) || me.connected === false ||
      state.delayed || state.phase !== 'live' || state.paused || state.result || state.range || state.lesson ||
      !Number.isFinite(me.x) || !Number.isFinite(me.z)) return null
  // Choose from registered landmarks only. Keep a pinned site as the player travels.
  const camp = sites.find(site => site.id === selected) ??
    sites.reduce((nearest, site) => distance(me, site) < distance(me, nearest) ? site : nearest)
  const ordinal = camp.name.split(' ').at(-1)
  const size = {small:'pequeño',medium:'mediano',hard:'difícil',ancient:'ancestral'}[tier]
  const label = language === 'es'
    ? 'Campamento ' + size + (camp.side === 'top' ? ' norte ' : ' sur ') + ordinal
    : camp.name
  return {id:camp.id, kind:'camp', label, x:camp.x, z:camp.z, radius:2}
}

export function mediumCampOption(state, me, selected, language) {
  return campOption(state, me, 'medium', selected, language)
}

function campReadout(state, me, nav, target, tier, language) {
  const es = language === 'es'
  const path = nav.route(state, me, target)
  const route = path && es ? {...path, bearing:path.bearing.replace('W', 'O')} : path
  if(state.variant==='ancient-assault'){
    const condition=state.time<60?(es?'A partir de 1:00':'From 1:00'):
      (es?'Ayuda a despejar a ≤ ':'Help clear within ')+CAMP_REACH+' m'
    const direction=!route?(es?'Sin ruta':'No route'):route.distance===0?(es?'En el claro':'At the clearing'):route.distance+' m '+route.bearing
    return {kind:'camp', mapOnly:true, text:[direction,condition,campPreview({...target,tier},es)].join(' · '), route}
  }
  const details = [es ? 'Si hay botín al despejar' : 'If found after clearing']
  const recipient = ammoRecipient(me, WEAPONS)
  const gun = recipient ?? [me.primary, me.sidearm].find(g => WEAPONS[g?.id] && Number.isInteger(g.reserve) && g.reserve >= 0)
  if (gun) {
    const weapon = WEAPONS[gun.id]
    const name = es ? spanishWeapons[gun.id] : weapon.name
    const reserve = gun.reserve + '/' + weapon.reserve
    if (recipient) {
      const rounds = ammoClaimRounds(gun, WEAPONS, campMagazinesPerClaim(state,tier))
      const unit = es ? (rounds === 1 ? 'cartucho por uso' : 'cartuchos por uso') : (rounds === 1 ? 'round per claim' : 'rounds per claim')
      details.push(name + ' +' + rounds + ' ' + unit + ' (' + reserve + ')')
    } else {
      details.push(name + ' +0 · ' + (es ? 'Reserva llena ' : 'Reserve full ') + reserve)
    }
  } else {
    details.push(es ? 'Munición +0 · Sin arma de fuego' : 'Ammo +0 · No firearm')
  }
  if (loadoutEnabled({options:state}) && Number.isFinite(me.maxHp)) {
    const heal = Math.min(CAMP_DRESSING_HP, Math.max(0, me.maxHp - me.hp))
    details.push(es ? 'Vendaje +' + heal + ' PS' : 'Dressing +' + heal + ' HP')
  }
  if (!route) details.push(es ? 'Ruta a pie no disponible' : 'Walking route unavailable')
  else if (route.distance === 0) details.push(es ? 'En el claro' : 'At the clearing')
  else details.push(route.distance + ' m ' + route.bearing)
  return {kind:'camp', mapOnly:true, text:details.join(' · '), route}
}

export function supplyName(site,language) {
  if(language!=='es')return site.name
  return site.id==='site-bounty-top'?'Runa de suministros norte':'Runa de suministros sur'
}

export function supplyStockText(stock,language) {
  if(language!=='es')return stock
  return {'Ammo available':'Munición disponible',Empty:'Agotada','Stock unknown':'Disponibilidad desconocida'}[stock]
}

function directFieldSight(state,me,site,optics) {
  if(me.hp<=0 || me.flashUntil>state.time || distance(me,site)>=32 || !Number.isFinite(site.y))return false
  const point={x:site.x,y:site.y+.15,z:site.z}
  if(optics.inCamera)return !!optics.inCamera(state,point)
  const eye={x:me.x,y:me.y+eyeHeight(me),z:me.z}
  const pitch=me.pitch??0,yaw=me.yaw??0
  const fieldOfView=Math.max(55,Math.min(105,optics.fov||78))*(me.scoped&&me.weapon==='marksman'?.42:1)
  const tangent=Math.tan(fieldOfView*Math.PI/360)
  const dx=point.x-eye.x,dy=point.y-eye.y,dz=point.z-eye.z
  const horizontal=dx*Math.sin(yaw)-dz*Math.cos(yaw)
  const front=horizontal*Math.cos(pitch)+dy*Math.sin(pitch)
  const vertical=dy*Math.cos(pitch)-horizontal*Math.sin(pitch)
  const right=dx*Math.cos(yaw)+dz*Math.sin(yaw)
  return front>0&&Math.abs(vertical)<=front*tangent&&Math.abs(right)<=front*tangent*(optics.aspect||1.6)&&sightClear(state,eye,point)
}
export function supplyStock(state,me,plinth,optics={}) {
  if(!me||me.hp<=0||me.connected===false||state.result||state.paused||state.phase!=='live'||(state.observerId&&state.observerId!==me.id))return 'Stock unknown'
  const site=state.field?.find(e=>e.kind==='site'&&e.type==='bounty'&&e.id===plinth.id)
  if(site&&Number.isFinite(site.charge)&&directFieldSight(state,me,site,optics))return site.charge>0?'Ammo available':'Empty'
  // The owner's own touch proves consumption even while looking away, until a
  // fresh stock interval can begin. Never infer state from another actor.
  const taken=state.events?.some(e=>e.type==='rune_taken'&&e.effect==='supply'&&e.entity===plinth.id&&e.actor===me.id&&e.t<=state.time&&e.t>state.time-1&&Math.floor(e.t/180)===Math.floor(state.time/180))
  return taken?'Empty':'Stock unknown'
}
export function visibleFieldAmmo(state,me,optics={}){
  let nearest=null,near=32
  for(const e of state.field??[]){
    const rune=e.kind==='site'&&e.type==='bounty'&&e.charge>0
    if(!rune&&(e.kind!=='pickup'||e.type!=='ammo'||e.taken||!pickupAvailable(e,state.time)))continue
    const d=distance(e,me)
    if(d<near&&directFieldSight(state,me,e,optics)){nearest=e;near=d}
  }
  return nearest
}

export function ammoPickupTerms(field, player) {
  if (field?.action !== 'take' || field.site?.type !== 'ammo') return null
  const gun = ammoRecipient(player, WEAPONS)
  if (!gun) return null
  return {id:field.id, weapon:gun.id, rounds:ammoClaimRounds(gun, WEAPONS, field.site.magazinesPerClaim), duration:field.duration}
}

export function ammoBenefit(pickup,language='en') {
  const single = pickup.rounds === 1
  if(language==='es')return pickup.rounds+(single?' cartucho':' cartuchos')+' de reserva · '+spanishWeapons[pickup.weapon]
  return pickup.rounds+' '+WEAPONS[pickup.weapon].name+(single?' reserve round':' reserve rounds')
}

export function campAmmoHint(pickup,hold,language='en') {
  const duration = language==='es' ? ' durante '+String(pickup.duration).replace('.',',') : ' for '+pickup.duration
  return hold+duration+' s · '+ammoBenefit(pickup,language)
}

// A completed grant belongs to the recipient's inventory. The case can leave
// interaction range, or a busy packet can evict the event, before the gun is drawn.
export function createSatchelEquipHandoff() {
  let match, seat, team, life, through = -Infinity
  let primed = false, weapon = null, expires = 0
  function reset() {
    primed = false
    weapon = null
  }
  function receive(state, owner) {
    if (!state || !owner || !Number.isFinite(state.time)) { reset(); return }
    if (match !== state.matchId || seat !== owner.id) {
      match = state.matchId
      seat = owner.id
      through = -Infinity
      reset()
    }
    if (state.time < through) { reset(); return }
    const since = through
    through = state.time
    if (team !== owner.team || life !== owner.deaths) reset()
    team = owner.team
    life = owner.deaths
    if (state.observerId !== seat || !(owner.hp > 0) || owner.connected === false ||
        state.phase !== 'live' || state.paused || state.result) { reset(); return }
    const gun = owner.primary
    const needsDraw = owner.slot === 'knife' && gun?.mag === 0 && gun.reserve > 0 &&
      WEAPONS[gun.id]?.slot === 'primary'
    if (!needsDraw || weapon !== gun.id || through >= expires) weapon = null
    if (primed && needsDraw && through > since) {
      for (const event of state.events ?? []) {
        if (event.actor !== seat || !(event.t > since && event.t <= through)) continue
        // Several slot changes can occur between two received knife poses.
        if (event.type === 'equip') weapon = null
        if (event.type === 'resupply' && event.weapon === gun.id &&
            event.amount > 0 && through - event.t < 2) {
          weapon = gun.id
          expires = event.t + 2
        }
      }
    }
    primed = true
  }
  function ready(state, owner) {
    return weapon !== null && state.matchId === match && state.observerId === seat &&
      owner.id === seat && owner.team === team && owner.deaths === life && owner.hp > 0 && owner.connected !== false &&
      owner.slot === 'knife' && owner.primary?.id === weapon && owner.primary.mag === 0 &&
      owner.primary.reserve > 0 && state.time === through && state.time < expires
  }
  return { receive, ready, reset }
}

export function resupplyChoice(state,me,key,nav,selected='auto',optics={}){
  if(!state||!me||me.hp<=0||me.connected===false||state.phase!=='live'||state.paused||state.result||state.lesson||state.range||
    (state.observerId&&state.observerId!==me.id))return null
  if (selected.startsWith('camp-')) {
    const tier = selected.split('-')[1]
    const target = campOption(state, me, tier, selected, optics.language)
    if (target?.id === selected) return campReadout(state, me, nav, target, tier, optics.language)
    selected = 'auto'
  }
  const gun=me[me.slot],otherSlot=me.slot==='primary'?'sidearm':'primary',other=me[otherSlot]
  const dry=equippedDry(me),explicit=selected!=='auto',es=optics.language==='es'
  const gear=me.equipmentInteraction,primary=me.primary
  if(!explicit && key('primary') && optics.satchelEquipReady?.(state,me)){
    const weapon=es?spanishWeapons[primary.id]:WEAPONS[primary.id].name
    return {kind:'swap',satchelEquip:true,key:key('primary'),text:key('primary')+' · '+(es?'Equipa ':'Equip ')+weapon}
  }
  if(!dry&&!explicit)return null
  if(dry&&!explicit){
    if(gear?.kind==='satchel'&&['ready','holding'].includes(gear.status)&&key('interact')){
      const feedback=equipmentFeedback(state,me,key('interact'),optics.language,optics.heldKeys)
      const text=feedback?.hint??feedback?.channel?.label
      if(text)return {kind:'satchel',key:key('interact'),text}
    }
    const field=nearbyFieldAction(state,me,WEAPONS)
    const campAmmo=ammoPickupTerms(field,me)
    if(campAmmo&&key('interact')&&(me.slot!=='knife'||directFieldSight(state,me,field.site,optics)||optics.campAmmoAtFeet?.(state,me,field.id))){
      const hold=interactHold(me,key('interact'),optics.heldKeys,optics.language)
      return {kind:'pickup',key:key('interact'),campAmmo,text:campAmmoHint(campAmmo,hold,optics.language)}
    }
    if(gun&&ammo(other)>0&&key(otherSlot))return {kind:'swap',key:key(otherSlot),text:key(otherSlot)+' · '+(es?'Equipa '+spanishWeapons[other.id]:'Equip '+WEAPONS[other.id].name)}
    if(gear?.kind==='drop'&&gear.status==='ready'&&(gear.mag+gear.reserve)>0)return {kind:'pickup',key:key('interact'),text:key('interact')+' · Recover '+WEAPONS[gear.weapon].name+' · '+gear.mag+'/'+gear.reserve}
  }
  const atHome=distance(me,FOUNTAINS[me.team])<=FOUNTAIN_BUY_RADIUS
  const watcherPinned=selected.startsWith('watcher:')
  let site=watcherPinned?availableWatcher(state,selected.slice(8)):null
  if(watcherPinned&&!site)return null
  if(selected.startsWith('supply:'))site=supplyPlinths.find(p=>p.id===selected.slice(7))
  if(selected==='auto'&&dry)site=visibleFieldAmmo(state,me,optics)
  if(dry&&!explicit&&!atHome){
    const freeAmmoHere=site && distance(me,site)<=(site.type==='bounty'?1.3:2)
    const canRefill=primary?.mag===0 && WEAPONS[primary.id]?.slot==='primary' && Number.isInteger(primary.reserve) && primary.reserve>=0 && primary.reserve<WEAPONS[primary.id].reserve
    if(!freeAmmoHere && canRefill && me.role==='quartermaster' && !me.matchXp?.reinforcement?.armed && Number.isFinite(me.toolReadyAt) &&
       me.toolReadyAt<=state.time && !(me.rearmUntil>state.time) && !me.toolChannel &&
       !me.fieldChannel && !me.siegeChannel && key('tool')){
      const name=es?spanishWeapons[primary.id]:WEAPONS[primary.id].name
      const action=es?'Despliega la bolsa de munición para '+name:'Deploy ammo satchel for '+name
      return {kind:'satchel',key:key('tool'),text:key('tool')+' · '+action}
    }
    if(!freeAmmoHere && gun && key('knife') && (state.creeps??[]).some(c=>c.hp>0&&c.team!==me.team&&distance(c,me)<1.7&&
      sightClear(state,{x:me.x,y:me.y+1.15,z:me.z},{x:c.x,y:c.y+.7,z:c.z})))
      return {kind:'swap',key:key('knife'),text:key('knife')+' · '+(es?'Saca el cuchillo para luchar de cerca':'Draw knife for close combat')}
  }
  if(!site&&atHome&&!explicit)return dry?{kind:'fountain',text:es?'Fuente · La reserva se repone cada segundo':'Fountain · Reserve refills each second'}:null
  let target=routeTarget(site)??fountainTarget(me.team)
  let route=nav.route(state,me,target)
  if(!route&&target.kind==='pickup'&&!explicit){target=fountainTarget(me.team);route=nav.route(state,me,target)}
  if(!route&&target.kind==='watcher'){
    let text=watcherGuidance(state,me,site,key,null,null,optics.language)
    if(distance(me,site)>target.radius)text+=' · '+(es?'Ruta a pie no disponible':'Walking route unavailable')
    return {kind:'watcher',text}
  }
  if(!route)return target.kind==='fountain'?{kind:'fountain',text:recallAdvice(state,me,key('recall'),optics.language)}:null
  if(es){
    let label=route.label
    if(route.kind==='fountain')label=me.team?'Fuente Dire':'Fuente Radiant'
    else if(site?.type==='ammo')label='Munición de campo'
    else if(site?.type==='bounty')label=supplyName(site,optics.language)
    route={...route,label,bearing:route.bearing.replace('W','O')}
  }
  let text=route.label+' · '+route.distance+' m '+route.bearing
  if(route.kind==='watcher')text=watcherGuidance(state,me,site,key,route,null,optics.language)
  if(site?.type==='bounty'&&route.kind==='pickup'){
    const stock=supplyStock(state,me,site,optics)
    const stockLabel=supplyStockText(stock,optics.language)
    const instruction=stock==='Ammo available'?(es?'Toca la ':'Touch '):''
    text=instruction+(es&&instruction?route.label.toLowerCase():route.label)+' · '+route.distance+' m '+route.bearing+' · '+stockLabel
    return {kind:route.kind,text,route:{...route,stock,stockLabel},mapOnly:explicit&&!(dry&&route.distance>0)}
  }
  if(route.kind==='fountain'){
    const zone=es?route.label+' · Zona de compra':route.label+' buy zone'
    text=zone+' · '+(atHome?(es?'Dentro de 7 m':'Inside 7 m'):route.distance+' m '+route.bearing)
    if((dry||selected==='fountain')&&!atHome&&key('recall'))text+=' · '+recallAdvice(state,me,key('recall'),optics.language)
  }
  return {kind:route.kind,text,route}
}

// An explicit plinth remains the map destination. Its actionable HUD hint may
// diverge only on a local stock observation or already reaching it while dry.
export function dryRecoveryAction(state,me,key,nav,selected,pin,optics={}) {
  // A public camp waypoint is for planning. Its selection leaves the field actions on automatic.
  if (pin?.kind === 'camp') return resupplyChoice(state, me, key, nav, 'auto', optics)
  const site=pin?.route
  if(!site?.stock||!selected.startsWith('supply:')||!equippedDry(me))return pin
  if(site.stock!=='Empty'&&!(site.stock==='Stock unknown'&&site.distance===0))return pin
  const fallback=resupplyChoice(state,me,key,nav,'auto',optics)
  if(!fallback||fallback.kind!=='fountain')return fallback
  if(distance(me,FOUNTAINS[me.team])<=FOUNTAIN_BUY_RADIUS)return fallback
  const recallKey=key('recall')
  const restricted=recallRestriction(state,me)||me.rearmUntil>state.time||
    me.siegeChannel||me.toolChannel||me.fieldChannel
  if(recallKey&&!restricted)return {...fallback,text:recallAdvice(state,me,recallKey,optics.language)}
  if(fallback.route){
    const r=fallback.route
    const advice=recallKey&&restricted?' · '+recallAdvice(state,me,recallKey,optics.language):''
    return {...fallback,text:(optics.language==='es'?'Camina hacia la ':'Walk to ')+r.label+' · '+r.distance+' m '+r.bearing+advice}
  }
  return {kind:'map',text:[key('map'),optics.language==='es'?'Elige otro suministro en el mapa táctico':'Choose another supply on the tactical map'].filter(Boolean).join(' · ')}
}
