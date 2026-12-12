import {duelBoard,duelReview} from './river-duel.js'
import {touchLabel} from './touch-controls.js'
import {bellRules} from '../game/river-bell.js'
import {joinedRally} from '../game/wave-rally.js'
import {hireShortcut,vanguardShortcut} from './wave-rally.js'
import {bindBell,bellShortcut,bellPanel,bellRecap,bellSignal,syncBell} from './river-bell.js'
import {matchBoard,refreshBoard,fieldStatus,portrait} from './victory-path.js'
import {siegeResponse,siegeSignal,siegeComparisons,teamSignalLabel,activeTeamPing,repeatsLaneCard} from './siege-signal.js'
import {squadHud} from './squad-hud.js'
import {localPlay} from './match-host.js'
import {isSoloMatch} from './solo-pause.js'
import {connectionText,createReturnConnection,menuStatus,resumeBlocked} from './match-interruption.js'
import {towerRaceGoal,towerRaceBreakdown,matchClockValue,raceName,createRaceIntro} from './tower-race-hud.js'
import {buybackMarkup,createBuyback} from './buyback.js'
import {createReturnTrip} from './return-trip.js'
import {showTalents,offerTalent} from './hero-talents.js'
import {showSignature} from './hero-signatures.js'
import {dressingLabel,dressingFinish,mapPatient} from './support-feedback.js'
import {beaconName} from './reinforcements.js'
import {showAid,aidHud,aidMessage,aidHint} from './field-aid.js'
import {battleCryMarkup,showBattleCry,firstWaveHint} from './battle-cry-hud.js'
import {rankMarkup,rankNotes,showAssaultRank} from './assault-rank.js'
import {mountMatchXp,showMatchXp} from './match-xp.js'
import {weaponSlotsMarkup,createWeaponSlots,weaponSlotsOwner} from './weapon-slots.js'
import {eventSpanish} from './replay-text.js'
import { observedPlant, resultBeat, assaultEnding } from './result-beat.js'
import {laneRecord,roadPlay,roadChallenge,roadFormation,goalLine} from './lane-record.js'
import { resultOverview } from './result-presentation.js'
import { assaultMoments } from './assault-moments.js'
import { assaultObjective } from './ancient-assault.js'
import {settingsPanel, adjacentSettingsGroup, settingValue,previewCaptions} from './settings-panel.js'
import { watcherGuidance, watcherName } from './watcher-guidance.js'
import { createWatcherAlerts } from './watcher-alert.js'
import { replacementChoice, resupplyChoice, dryRecoveryAction, ammoPickupTerms, ammoBenefit, campAmmoHint, createRecoveryNavigation, campOption, supplyPlinths, supplyStock, supplyName, supplyStockText } from './recovery-choice.js'
import {unboundInspectArrows,returnProgress} from './death-presentation.js'
import {createLossDisplay,createLossHistory,lossMarkup} from './death-report.js'
import {overheadLookText,centerKeyLabel} from './overhead-look.js'
import {supplyName as personalSupplyName,shopItemName,carriedSupply,supplyCatalog} from './personal-supplies.js'
import {bindingDefaults, loadBindings} from './weapon-controls.js'
import {fieldManual,wireFieldManual} from './field-manual.js'
import {createBindingEditor} from './binding-editor.js'
import {walletCueCopy,spanishWeapons} from './sparse-wallet.js'
import { arrangeReturnArmory, restoreReturnFocus, returnControlFocus, returnKitPresentation, returnOrderBar, returnPadPresentation, returnCredits, updateReturnPresentation } from './return-armory.js'
import { armoryConfirmation, ORDER_TIMEOUT_MS } from './armory-confirmation.js'
import { fieldArmoryGuidance, fountainMapRecovery, shopApproachHint } from './armory-navigation.js'
import { FOUNTAIN_BUY_RADIUS, buyWindow, createSavingsTracker, savingsText } from './armory-savings.js'
import { beginReceiptSession, recapAttack, renderEngagementFeedback } from './engagement-feedback.js'
import {createTowerFeedback,guardBinding} from './tower-feedback.js'
import {createShotMarks} from './shot-marks.js'
import {openingMarkup, openingPresentation} from './opening-status.js'
import {openingPushText} from './opening-push.js'
import {towerPushText} from './tower-push.js'
import {isOpeningAssembly} from '../game/opening.js'
import {createFountainStatus, counterNotice, counterReceipt} from './fountain-status.js'
import { atRespawnShop, replacementOffer, respawnShopMarkup, refreshRespawnShop } from './respawn-shop.js'
import {sigilCue} from './weapon-purpose.js'
import { livingFountain, counterView, canBorrowAtFountain, awaitingFountainLoan, fountainLoanFeedback, fountainShop, refreshFountainShop, equipmentUse, supplyGlyph } from './fountain-shop.js'
import { deploymentScreen } from './deployment.js'
import { fountainLanding } from './fountain-landing.js'
import { rangeReadout } from './range-readout.js'
import { aegisHolderText } from './aegis-holder.js'
import { roomInvitePath } from './room-invite.js'
import { seatEntry,previousRoom,resumePrevious,seatStorageNotice } from './return-seat.js'
import { preparationPanel, refreshPreparation } from './preparation.js'
import { matchClockRule } from './clock-warning.js'
import {laneOrder} from './lane-travel.js'
import {rallyRunLabel} from './wave-rally.js'
import {atHomePost,laneLabel,orderLanes} from './lane-map.js'
import { roshanRouteText } from './roshan-route.js'
import { primingChasm, chasmLocation, chasmCountdown, chasmReadout } from './chasm-warning.js'
import { nearbyTwinGate } from './twin-gate.js'
import { equipmentFeedback, interactHold } from './equipment-hint.js'
import { AEGIS_ARMORY_LOCK, WEAPONS, ROLE_TOOLS, UTILITIES, itemPrice } from '../game/combat.js'
import { FOUNTAINS, LANDMARKS, MAP_REVISION } from '../game/map.js'
import { availableSocketAction, inSocketReach } from '../game/socket-action.js'
import { CREST, RETURN_ARMOR, armoredReturn } from '../game/encounters.js'
import { CAMP_DRESSING_HP, ammoRecipient, nearbyFieldAction } from '../game/equipment-interaction.js'
import { isLaneAmmoId, isSalvageId } from '../game/lane-ammo.js'
import { tacticalMap, positionLabel } from './map-hud.js'
import { mapOrders, syncMapOrders, bindMapOrders, bindOrderLink } from './map-orders.js'
import { defenseAssignment, homeDefense, defenseAction } from './home-defense.js'
import {createOuterDefense,regularTeamProgress} from './outer-defense.js'
import {operatorPicker, operatorRoleName, navigateProfile, profileHeading} from './operator-picker.js'
import { createCueCaptions } from './cue-captions.js'
import { padName, reinforcementLoanTerms, reinforcementLoan, reinforcementText, midArrivalText, plannerPadStatus, returnPadHint, returnPadChoice, recentReturn, mapLife } from './reinforcement.js'
import { lessonGuide } from './lesson-guide.js'
import { equippedReadout, sightMode, localKnifeResult } from './combat-readout.js'
import {isDrySmg} from './smg-exhaustion.js'
import {healingLotus} from './healing-lotus.js'
import { viewedOperator } from './perspective.js'

const patch = /^dota-(\d+\.\d+)-/.exec(MAP_REVISION)?.[1]
const battlefieldName = patch ? 'Dota battlefield' : 'The Confluence'
const terrainLabel = patch ? 'Patch ' + patch : 'Original terrain'

export function coveringDefuse(state, socket, player) {
  if (!socket || socket.team !== player.team || socket.armedAt == null || player.siegeChannel === 'defuse' ||
      socket.channel?.playerId === player.id || state.phase !== 'live' || state.result || state.paused ||
      state.lesson || player.hp <= 0 || player.connected === false) return false
  return (state.players || []).some(ally => ally.id !== player.id && ally.team === player.team &&
    ally.hp > 0 && ally.connected !== false && ally.siegeChannel === 'defuse')
}

export function matchPhase(time, language = 'en') {
  const es = language === 'es'
  if (time < 0) return es ? 'Preparación' : 'Assembly'
  if (Math.floor(time / 300) % 2) return es ? 'Noche' : 'Night'
  return es ? 'Día' : 'Day'
}

// Carry the action and socket until both HUD rows have chosen their instructions.
const instructionText = instruction => instruction?.text ?? instruction
function socketLanguage(element, language) {
  if (language) {
    if (element.lang !== language) element.lang = language
  } else if (element.lang) {
    element.removeAttribute('lang')
  }
}

const socketReasonsEs = new Map([
  ['armed', 'Carga armada'], ['inner towers', 'Torres interiores en pie'],
  ['clock expired', 'Tiempo de colocación agotado'], ['escort required', 'Se necesita escolta'],
])

// An enemy pose can carry equipment for 3D presentation. The overview
// deliberately uses only the permanent public roster for rival rows.
export function overviewRoster(state,me,team,es){
  const ours=team===me.team,language=es?'es':'en'
  const group=state.players.filter(p=>p.team===team)
  const alive=p=>p.alive??p.hp>0
  const status=p=>alive(p)?es?'Con vida':'Alive':es?'Caído':'Down'
  const heads=ours?[es?'Créditos':'Credits',es?'Equipo':'Loadout']:[es?'Estado':'Status',es?'Rol':'Role']
  const rows=group.map(p=>{
    const role=esc(operatorRoleName(p.role,language))
    const face='<i class="board-face'+(alive(p)?'':' out')+'" role="img" aria-label="'+role+' · '+status(p)+'" title="'+role+' · '+status(p)+'" style="background-position:'+portrait(p)+'"></i>'
    const badge=p.id===me.id?(es?'TÚ':'YOU'):p.bot?'BOT':''
    const bearer=p.id===state.aegisBearerId?' · '+(p.callsign&&p.callsign!==p.name?esc(p.callsign)+' · ':'')+(es?'Égida':'Aegis'):''
    const cells=ours?[p.credits==null?'—':returnCredits(p.credits,language),p.weapon?esc(es&&spanishWeapons[p.weapon]||WEAPONS[p.weapon]?.name||p.weapon):'—']:[status(p),role]
    const note=[badge,ours&&!alive(p)?status(p):''].filter(Boolean).join(' · ')
    return '<tr'+(p.id===me.id?' class="self"':'')+(alive(p)?'':' data-out')+'><td><div class="board-player">'+face+'<span>'+esc(p.name)+bearer+(note?'<small>'+note+'</small>':'')+'</span></div></td><td>'+
      [p.kills,p.deaths,p.assists].map(v=>Number.isSafeInteger(v)?v:0).join(' / ')+'</td><td>'+cells.join('</td><td>')+'</td></tr>'
  }).join('')
  const stats=es?'Bajas, muertes y asistencias':'Kills, deaths and assists'
  return '<table class="team-table" aria-label="'+(team===0?'Radiant':'Dire')+' · '+(es?'Escuadra':'Squad')+'"><thead><tr><th>'+(es?'Operador':'Operator')+'</th><th aria-label="'+stats+'" title="'+stats+'">'+(es?'B / M / A':'K / D / A')+
    '</th><th>'+heads.join('</th><th>')+'</th></tr></thead><tbody>'+rows+'</tbody></table>'
}

export function classicScore(state,es){
  const tally=regularTeamProgress(state)
  if(!tally)return ''
  const rule=es?'Torre rival +5 · Baja +1. Para ganar tu carga debe estallar en la base rival. Sin detonación a los 40 min hay empate.':
    'Enemy tower +5 · Kill +1. Win by detonating your charge at the enemy base. No detonation by 40:00 means a draw.'
  return '<p class="classic-score"><b>Radiant '+tally[0].points+' &nbsp;·&nbsp; Dire '+tally[1].points+'</b> '+rule+'</p>'
}

export function matchObjective(state, me, primaryKey, language = 'en', heldKeys = []) {
  return instructionText(matchGoal(state, me, primaryKey, language, heldKeys))
}

function matchGoal(state, me, primaryKey, language, heldKeys = [], onRoad = false, guideText) {
  const es = language === 'es'
  if (state.result?.reason === 'Ancient destroyed' && [0,1].includes(state.result.winner)){
    const side=teams[1-state.result.winner]
    return es ? 'Ancestro de '+side+' destruido' : side+' Ancient destroyed'
  }
  if (state.phase === 'ended' || state.result) return es ? 'Partida terminada' : 'Match complete'
  if (state.paused) {
    if (isSoloMatch(state.mode)) return es ? 'Partida en pausa' : 'Match paused'
    return es ? 'El anfitrión ha pausado la partida' : 'Match paused by host'
  }
  if (state.waitingFor > 0) return es ? 'Esperando jugadores' : 'Waiting for players'
  if (state.time < 0 && !state.lesson) return es ? 'Compra equipo en tu fuente' : 'Buy equipment at your fountain'
  if (state.duel) return (es?'Primero en lograr ':'First to ')+state.duel.target+(es?' bajas':' kills')
  if (state.towerRace) return towerRaceGoal(state, me.team, language, onRoad)
  if (state.range) {
    const {hits,shots,kills} = state.range
    const count=(n,label)=>n+' '+label+(n===1?'':'s')
    return es ? `Campo · ${count(hits,'impacto')} / ${count(shots,'disparo')} · ${count(kills,'baja')}`
      : `Range · ${count(hits,'hit')} / ${count(shots,'shot')} · ${count(kills,'elimination')}`
  }
  const guide = guideText??lessonGuide(state, me, primaryKey, language)
  if (guide) return guide.title
  const own = state.sockets[me.team],
    enemy = state.sockets[1 - me.team]
  if (own?.ancientMaxHp && own.exposed && own.shieldOpen && !enemy?.shieldOpen) return assaultObjective(own, true, language)
  if (enemy?.ancientMaxHp && enemy.exposed) return assaultObjective(enemy, false, language)
  if (own?.ancientMaxHp && own.exposed) return assaultObjective(own, true, language)
  if (own?.armedAt != null) {
    if (state.phase === 'live' && state.observerId === me.id && me.hp > 0 && me.connected !== false) {
      if (own.channel?.type === 'defuse' && own.channel.playerId === me.id) return ''
      if (coveringDefuse(state, own, me)) return es ? 'Cubre a quien desactiva la carga' : 'Cover the defuser'
      if (!own.channel && inSocketReach(own, me) && availableSocketAction(state, own, me) === 'defuse') {
        const hold = interactHold(me, primaryKey('interact'), heldKeys, language)
        return {socket: own, action: 'defuse', text: hold + (es ? ' para desactivar la carga' : ' to defuse the device')}
      }
    }
    return es ? 'Desactiva la carga de tu Ancestro' : 'Defuse your Ancient'
  }
  if (enemy?.armedAt != null) return es ? 'Defiende la carga armada' : 'Defend the armed device'
  if (state.phase === 'live' && me.hp > 0 && me.connected !== false &&
      enemy?.channel?.type === 'plant' && enemy.channel.playerId === me.id) return ''
  if (enemy?.exposed) {
    if (enemy.reason === 'clock expired') return es ? 'Se agotó el tiempo para armar la carga' : 'Too late to arm the device'
    if (!enemy.shieldOpen) return es ? 'Escolta una oleada hasta el punto de colocación enemigo' : 'Escort a wave to the enemy socket'
    if (state.phase !== 'live' || state.observerId !== me.id || me.hp <= 0 || me.connected === false)
      return es ? 'Ancestro enemigo expuesto' : 'Enemy Ancient exposed'
    if (availableSocketAction(state, enemy, me) === 'plant') {
      if (inSocketReach(enemy, me)) {
        const hold = interactHold(me, primaryKey('interact'), heldKeys, language)
        return {socket: enemy, action: 'plant', text: hold + (es ? ' para colocar la carga' : ' to plant the device')}
      }
      return {socket: enemy, action: 'plant', text: es ? 'Acércate al punto enemigo para colocar la carga' : 'Reach the enemy socket to plant'}
    }
    if (enemy.reason === 'ready' && !me.siegeChannel && inSocketReach(enemy, me) && me.rearmUntil > state.time)
      return es ? 'Espera para colocar la carga' : 'Wait to plant the device'
    return es ? 'Ancestro enemigo expuesto' : 'Enemy Ancient exposed'
  }
  const targets = state.structures.filter((s) => s.team !== me.team && s.hp > 0)
  const legal = targets.filter((x) => x.shieldOpen).sort((a, b) => dist(a, me) - dist(b, me))[0]
  if (legal) {
    if(legal.type==='tower'&&legal.tier===4)return es?'Torre interior rival · Escudo abierto':'Their inner tower shield is open'
    if (!es) return 'Their ' + cap(legal.lane) + ' ' + (legal.type === 'barracks' ? 'barracks' : 'tower') + ' shield is open'
    const lane = {top:'superior', mid:'central', bottom:'inferior'}[legal.lane] || legal.lane
    return (legal.type === 'barracks' ? 'Cuartel' : 'Torre') + ' ' + lane + ' rival · Escudo abierto'
  }
  if (state.time < 40) return es ? 'Escolta tu primera oleada' : 'Escort your opening wave'
  return es ? 'Escolta una oleada para abrir el escudo de una torre' : 'Escort a wave to open a tower shield'
}

export function homeDefuseDuty(state, player) {
  const home = state?.sockets?.[player?.team]
  if (home?.armedAt == null || state.phase !== 'live' || state.result || state.paused ||
      state.lesson || player.hp <= 0 || player.connected === false) return ''
  if (home.channel?.playerId === player.id || player.siegeChannel === 'defuse') return 'defusing'
  return coveringDefuse(state, home, player) ? 'cover' : 'available'
}

export function socketHint(state, socket, player, interactKey, hold, language = 'en') {
  if (!socket || socket.ancientMaxHp || Math.hypot(socket.x-player.x, socket.z-player.z) > 1.6) return ''
  if (state.observerId != null && state.observerId !== player.id) return ''
  const es = language === 'es'
  if (coveringDefuse(state, socket, player)) return es ? 'Un aliado está desactivando la carga · Cubre el punto' : 'Ally defusing · Cover the socket'
  const action = availableSocketAction(state, socket, player)
  if (action) {
    const plant = action === 'plant'
    if (!inSocketReach(socket, player)) return es ? 'Acércate para '+(plant?'colocar':'desactivar')+' la carga' : 'Move closer to ' + action + ' the device'
    return (hold ?? interactHold(player, interactKey, [], language)) + ' · ' +
      (es ? (plant ? 'Colocar la carga' : 'Desactivar la carga') : (plant ? 'Plant device' : 'Defuse device'))
  }
  if (socket.team === player.team || !socket.reason || socket.reason === 'ready') return ''
  if (!es) return 'Socket · ' + socket.reason
  const reason = socketReasonsEs.get(socket.reason)
  return reason ? 'Punto de colocación · ' + reason : ''
}

export function nearbyObjectiveHint(state, player, gate, interactKey, heldKeys = [], equipmentHint = '', campAmmo = null, language = 'en') {
  return instructionText(nearbyInstruction(state, player, gate, interactKey, heldKeys, equipmentHint, campAmmo, language))
}

export function contextualSupply(context, liveRecovery, selectedRoute, gearHint) {
  const hint = instructionText(context)
  if (!hint || !liveRecovery) return false
  const localEquipment = !liveRecovery.route && ['pickup','satchel'].includes(liveRecovery.kind) && gearHint === hint
  // A case already offering Interact takes precedence over an automatic trip home.
  const autoFountain = liveRecovery.kind === 'fountain' && selectedRoute !== 'fountain'
  return hint === liveRecovery.text || localEquipment || (autoFountain && !!context.ammoOffer)
}

export function nearbyInstruction(state, player, gate, interactKey, heldKeys = [], equipmentHint = '', campAmmo = null, language = 'en') {
  if (state.phase !== 'live' || state.paused) return ''
  if (player.rearmUntil > state.time) return equipmentHint
  if (player.hp>0 && (!state.observerId || state.observerId===player.id)) {
    const receipt=player.campDressing
    if(receipt && state.time>=receipt.at && state.time-receipt.at<1.25)return language==='es'?'Vendaje del campamento · +'+receipt.amount+' PS':'Camp dressing · +'+receipt.amount+' HP'
  }
  const rearm = player.equipmentInteractHeld && heldKeys.length > 0
  if (equipmentHint && !rearm) return equipmentHint
  const socketHold = interactHold(player, interactKey, heldKeys, language)
  let socketFallback = ''
  for (const socket of state.sockets || []) {
    if (socket.channel) continue
    const hint = socketHint(state, socket, player, interactKey, socketHold, language)
    if (!hint) continue
    const action = availableSocketAction(state, socket, player)
    const instruction = {socket, action, text: hint}
    if (action && inSocketReach(socket, player)) return instruction
    socketFallback ||= instruction
  }
  const site = nearbyFieldAction(state, player, WEAPONS)
  if (site) {
    if (!rearm && site.action === 'gate' && gate?.site.id === site.id) return gate.hint
    if (site.action === 'take' && isSalvageId(site.id)) {
      const es=language==='es',name=personalSupplyName(site.site.type,es)
      return interactHold(player,interactKey,heldKeys,language)+(es?' · Recoger ':' · Collect ')+name+(es?' · 0,75 s':' · 0.75s')
    }
    if (site.action === 'take' && site.site.type === 'dressing') {
      const amount=Math.min(CAMP_DRESSING_HP,player.maxHp-player.hp)
      return interactHold(player,interactKey,heldKeys,language)+(language==='es'?' · Vendaje del campamento · +'+amount+' PS · 0,75 s':' · Camp dressing · +'+amount+' HP · 0.75s')
    }
    if (site.action === 'take' && site.site.type === 'ammo') {
      if (site.site.charge <= 0) return equipmentHint || gate?.hint || socketFallback
      const pickupHold = interactHold(player, interactKey, heldKeys, language)
      const ownOffer = state.observerId === player.id || (!state.observerId && campAmmo?.id === site.id)
      if (ownOffer && (!isLaneAmmoId(site.id) || site.site.charge === 1) &&
          player.hp > 0 && player.connected !== false && !state.result) {
        const offer = ammoPickupTerms(site, player)
        if (offer) {
          const text = campAmmoHint(offer, pickupHold, language)
          if (state.observerId === player.id && site.site.charge > 0) return {text, ammoOffer:offer}
          return text
        }
      }
      return pickupHold + ' · ' + (language === 'es' ? 'Recoger munición' : site.label)
    }
    if(site.action==='watcher')return watcherGuidance(state,player,site.site,()=>interactKey,null,interactHold(player,interactKey,heldKeys,language),language)
    return interactHold(player, interactKey, heldKeys) + ' · ' + site.label
  }
  if (!gate && !socketFallback && !equipmentHint && player.hp>0 && state.observerId===player.id) {
    const crest=state.field?.find(f=>f.type==='crest' && f.kind==='pickup' && f.expires>state.time &&
      Math.hypot(f.x-player.x,f.z-player.z)<7)
    if (crest) {
      const es=language==='es', left=Math.ceil(crest.expires-state.time)
      if (crest.team!==-1 && crest.team!==player.team)
        return (es?'Emblema disponible en ':'Crest opens in ')+Math.max(1,left-CREST.lifetime+CREST.priority)+'s'
      if (player.crestReadyAt>state.time)
        return (es?'Próximo emblema en ':'Next crest in ')+Math.ceil(player.crestReadyAt-state.time)+'s'
      if (player.hp<100 || ammoRecipient(player,WEAPONS))
        return (es?'Pisa el emblema · Vida y munición · ':'Walk over crest · Health & ammo · ')+left+'s'
    }
  }
  return equipmentHint || gate?.hint || socketFallback
}

const icons = {
  flag: 'M5 22V3m0 1c5-5 9 5 15 0v10c-6 5-10-5-15 0',
  swords: 'M3 3l4 1 12 13-2 2L4 7zM4 20l4-4m8-8 4-5 1 1-4 6M3 17l4 4m10-18 4 4M15 19l5-5m-2 4 3 3',
  shield: 'M12 2 21 6v6c0 5-5 8-9 11-4-3-9-6-9-11V6zm0 4v12m-4-6 4-4 4 4',
  radio:
    'M8 9a6 6 0 0 0 0 7m8-7a6 6 0 0 1 0 7M5 5a11 11 0 0 0 0 15M19 5a11 11 0 0 1 0 15m-7-7v8m0-12a2 2 0 1 0 .1 0',
  settings: 'M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-7 0v6',
  keyboard: 'M2 5h20v14H2zM5 9h2m2 0h2m2 0h2m2 0h2M5 12h2m2 0h2m2 0h2m2 0h2M7 15h10',
  book: 'M3 4c3-1 6-1 9 2 3-3 6-3 9-2v15c-4-1-6-1-9 2-3-3-6-3-9-2zm9 2v15',
  arrow: 'm9 5 7 7-7 7',
  enter: 'M4 12h15m-6-6 6 6-6 6',
  close: 'm5 5 14 14M19 5 5 19',
  check: 'm4 12 5 5L20 6',
  scout: 'M2 12c5-8 15-8 20 0-5 8-15 8-20 0zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  warden: 'M4 20V5h4v15m8 0V5h4v15M8 10h8M8 15h8',
  quartermaster: 'M3 8h18v13H3zM8 8V4h8v4M3 13h18m-9-2v4',
  medic: 'M4 5h16v15H4zm8 3v9m-4-5h8',
  trickster: 'M3 14v-4m4 8V6m5 15V3m5 15V6m4 8v-4',
  compass: 'm12 2 8 18-8-4-8 4zM12 2v14',
  cross: 'M12 2v5m0 10v5M2 12h5m10 0h5m1 0a6 6 0 1 1-12 0 6 6 0 0 1 12 0z',
  tower: 'M5 3h3v3h3V3h2v3h3V3h3v6l-2 2 1 10H6l1-10-2-2z',
  fuse: 'M5 9h14v12H5zm7 3v4l3 1m-4-8c0-4 5-1 5-6m2 0 2-2',
  heart: 'M12 21 3 12C-1 4 8 1 12 7 16 1 25 4 21 12z',
  rifle: 'M2 9h13l3-2h4v3h-5l-2 4h-4l2 5h-3l-3-6H5l-3 2z',
  sidearm: 'M2 8h18v4H10l-2 8H4l2-8H2z',
  supply: 'M8 8h8l3 5v6l-4 3H9l-4-3v-6zm2-1V3h7l3 4',
  money: 'M4 6h16v12H4zm8 3 3 3-3 3-3-3z',
  sun: 'M12 1v3m0 16v3M1 12h3m16 0h3m-5-6 2-2M4 20l2-2m0-12L4 4m16 16-2-2m-2-6a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  moon: 'M20 15a9 9 0 0 1-11-12 9 9 0 1 0 11 12',
  map: 'm2 5 7-2 6 3 7-3v16l-7 3-6-3-7 2zm7-2v16m6-13v16',
  gate: 'M3 21h18M5 21V5l7-4 7 4v16m-10 0V8l3-2 3 2v13',
}
const icon = (name, cls = '') =>
  '<svg aria-hidden="true" class="icon ' +
  cls +
  '" viewBox="0 0 24 24"><path d="' +
  (icons[name] ?? icons.flag) +
  '"/></svg>'
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (k) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[k],
  )
const cap = (s) => String(s ?? '').replace(/^./, (c) => c.toUpperCase())
const clock = (s) =>
  Math.floor(Math.max(0, Math.abs(s || 0)) / 60) + ':' + String(Math.floor(Math.abs(s || 0)) % 60).padStart(2, '0')
const currency = (n) => Number(n || 0).toLocaleString('en-US')
const itemNames = (items = []) => items.map(k => WEAPONS[k]?.name || UTILITIES[k]?.name || k).join(', ')
function armoryText(event) {
  switch (event.type) {
    case 'notice': return event.message
    case 'reserved': case 'cancelled': return counterReceipt(event,'en')
    case 'queued': return 'Purchase queued for respawn'
    case 'purchase': return 'Purchased ' + itemNames(event.items)
    case 'refund': return 'Refunded ' + itemNames(event.items) + ' · +' + currency(event.delta) + ' credits' +
      (event.delta < event.cost ? ' (wallet limit 6,000)' : '')
    default: return ''
  }
}
function resultActions(state, es) {
  const guest = state.mode === 'private' && !state.isHost
  const queue = state.mode === 'unranked'
  const leave = es ? 'Volver al inicio' : 'Back to home'
  const review = es ? 'Ver repetición' : 'Review replay'
  const label = guest ? review : queue ? (es ? 'Buscar otra partida' : 'Find another match') : (es ? 'Volver a jugar' : 'Play again')
  return `<div class="panel-actions result-actions" lang="${es ? 'es' : 'en'}">
    ${guest ? '<p role="status">'+(es ? 'Esperando a que el anfitrión inicie otra partida.' : 'Waiting for the host to play again.')+'</p>' : ''}
    <button type="button" class="primary" id="result-primary" data-press="${guest ? 'replay' : queue ? 'result-queue' : 'result-rematch'}">${label}</button>
    ${guest || localPlay ? '' : menuBtn('replay', review)}
    <button type="button" class="secondary" data-press="result-exit">${leave}</button>
  </div>`
}
const modes = {
  practice: {
    name: 'Bot match',
    sub: 'Solo · Full rules',
    icon: 'swords',
    cta: 'Play bot match',
    copy: 'Escort your wave, break the high ground and arm the enemy Ancient.',
  },
  private: {
    name: 'Private lobby',
    sub: 'Friends · Bot fill',
    icon: 'shield',
    cta: 'Enter private lobby',
    copy: 'Rally your squad in a shared room. Unclaimed seats deploy as bots.',
  },
  unranked: {
    name: 'Unranked',
    sub: '10 players · PvP',
    icon: 'radio',
    cta: 'Find match',
    copy: 'Join ten human operators for a full siege. Both squads deploy together.',
  },
  training: {
    name: 'Lane drill',
    cta: 'Start lane drill',
    copy: 'Learn to move, fire and escort your lane in a guided exercise.',
  },
  range: {
    name: 'Aim range',
    cta: 'Enter aim range',
    copy: 'Test weapons, burst patterns and movement accuracy at the range.',
  },
}
const roleData = {
  scout: ['Finch', 'Rook', 'Reveal a visible enemy with a surface-mounted eye.'],
  warden: ['Lock', 'Latch', 'Cover a flank with a single-use trip chime.'],
  quartermaster: ['Pack', 'Mule', 'Place a satchel to resupply your squad.'],
  medic: ['Patch', 'Stitch', 'Restore health with a channeled field dressing.'],
  trickster: ['Cue', 'Echo', 'Draw attention with an emitter that plays footsteps.'],
}
const keyName = (k) =>
  String(k ?? '')
    .replace(/^Key|^Digit/g, '')
    .replace(/^(Control|Shift|Alt|Meta)Left$/, '$1')
    .replace(/^Mouse0$/, 'LMB')
    .replace(/^Mouse2$/, 'RMB')
    .replace(/^Mouse1$/, 'MMB')
    .replace(/^WheelUp$/, 'Wheel ↑')
    .replace(/^WheelDown$/, 'Wheel ↓')
    .replace(/^Mouse(\d+)$/, (_, n) => 'Mouse ' + (Number(n) + 1))
    .replace(/^ControlRight$/, 'R Ctrl')
    .replace(/^ShiftRight$/, 'R Shift')
    .replace(/^AltRight$/, 'R Alt')
    .replace(/^Control$/, 'Ctrl')
    .replace(/^Escape$/, 'Esc')
const defaultSettings = {
  binds: bindingDefaults,
  sensitivity: 1,
  sensitivityY: 1,
  scopeMultiplier: 0.65,
  dynamicRange: 'normal',
  voice: true,
  radioLanguage: 'en',
  subtitleLanguage: 'en',
  fov: 80,
  volume: 0.7,
  teamVolume: 1,
  viewmodelOffset: 0,
  bob: 0.55,
  shake: 0.4,
  reducedMotion: false,
  mono: false,
  flashDark: false,
  holdWalk: true,
  holdCrouch: true,
  holdScope: true,
  hudScale: 1,
  crosshair: '#dbf8be',
  reticle: 'cross',
  tooltips: true,
  focusedHud: false,
  rangeReadout: true,
  captions: true,
  captionScale: 1,
  captionContrast: true,
  damageVignette: 0.8,
  graphics: 'competitive',
}
function readStore(key) {
  try {
    return JSON.parse(localStorage.getItem('siege.' + key)) || {}
  } catch {
    return {}
  }
}
function save(key, value) {
  try {
    localStorage.setItem('siege.' + key, JSON.stringify(value))
  } catch {}
}
const teams = ['Radiant', 'Dire']
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const panelBtn = (id, label, mark = 'arrow') =>
  '<button class="menu-row" data-panel="' + id + '">' + label + icon(mark) + '</button>'
const menuBtn = (id, label) => '<button data-press="' + id + '" class="secondary">' + label + '</button>'

const feedCausesEs = new Map([
  ['tower', 'La torre'], ['melee', 'Un súbdito cuerpo a cuerpo'], ['ranged', 'Un súbdito a distancia'],
  ['siege', 'Un súbdito de asedio'], ['creep', 'Un súbdito'], ['roshan', 'Roshan'], ['tormentor', 'El Tormentor'],
  ['small', 'Una unidad neutral pequeña'], ['medium', 'Una unidad neutral mediana'],
  ['hard', 'Una unidad neutral grande'], ['ancient', 'Una unidad neutral ancestral'],
  ['neutral', 'Una unidad neutral'], ['battlefield', 'El campo de batalla'],
])

export function eliminationFeedRow(event, playerName, language = 'en', race) {
  const es = language === 'es'
  if(event.type==='buyback'){
    const text=(playerName(event.actor)||'')+' · '+(es?'Recompra':'Buyback')
    return '<div class="feedline">'+icon('flag')+esc(text)+'</div>'
  }
  if(race && event.type==='structure_destroyed'){
    const side=teams[event.team]
    return '<div class="feedline">'+icon('tower')+esc(side+(es?' · Torre':' · Tower'))+'<b class="feed-points">+'+race.towerValue+'</b></div>'
  }
  const credited = event.actor && playerName(event.actor)
  const otherFinisher = credited && event.source && event.source !== event.actor
  const cause = event.cause || 'Battlefield'
  const causeLabel = es ? feedCausesEs.get(cause.toLowerCase()) ?? cause : cap(cause)
  const source = otherFinisher ? causeLabel : credited || causeLabel
  const target = playerName(event.target) || (es ? 'un operador' : 'an operator')
  const mark = event.cause === 'tower' ? 'tower' : credited ? 'rifle' : 'swords'
  if(race){
    const direct=!!credited && event.actor===event.source
    const points=direct?'<b class="feed-points">+1</b>':'<b class="feed-points" data-zero>+0</b>'
    const credit=otherFinisher?' · '+credited:''
    return '<div class="feedline">'+icon(mark)+esc(source+' › '+target+credit)+points+'</div>'
  }
  const credit = otherFinisher ? (es ? ' · Crédito: ' : ' · Kill credit: ') + credited : ''
  return '<div class="feedline">' + icon(mark) + esc(source + (es ? ' eliminó a ' : ' eliminated ') + target + credit) + '</div>'
}

export function updateEliminationFeed(node, state, playerName, language, previous) {
  // In a duel the point card and score already identify the winner. A
  // five-second elimination list can outlive two exchanges on the river.
  const feed = state.duel ? [] : (state.events || []).filter(e => e.t > state.time - 5 &&
    (e.type==='elimination' || e.type==='buyback' ||
      (state.towerRace && e.type==='structure_destroyed' && e.building==='tower'))).slice(-4)
  const es = language === 'es'
  const sign = feed.length ? (es ? 'es:' : 'en:') + feed.map(e => e.id).join() : ''
  if (sign !== previous) {
    const heading = state.towerRace ? (es?'Puntos':'Score') : feed.some(e=>e.type==='buyback') ? (es?'En juego':'In play') : es ? 'Operadores caídos' : 'Operators down'
    node.lang = es ? 'es' : 'en'
    node.innerHTML = feed.length ? '<small>' + heading + '</small>' + feed.map(e => eliminationFeedRow(e, playerName, language,state.towerRace)).join('') : ''
  }
  return sign
}

export function buybackRecap(state,me,es){
  if(state.phase!=='ended'||state.variant!=='ancient-assault')return ''
  const rows=state.players.filter(p=>Number.isFinite(p.buyback?.at)).sort((a,b)=>a.buyback.at-b.buyback.at)
  if(!rows.length)return ''
  // An operator can change hands. Identify the side and time of the purchase.
  const list=rows.map(p=>{
    const side=p.team===me.team?(es?'Aliados':'Allies'):(es?'Rivales':'Rivals')
    return '<li>'+clock(p.buyback.at)+' · '+side+' · '+esc(p.callsign||p.id)+'</li>'
  })
  return '<h3 class="panel-section">'+(es?'Recompras':'Buybacks')+'</h3><ul class="copy">'+list.join('')+'</ul>'
}

export function formatMatchEvent(e, structures, playerName) {
  const target = structures.find((v) => v.id === e.entity)
  const socketTeam = /^socket([01])$/.exec(e.socket || e.entity || '')?.[1]
  const defender = target?.team ?? e.defender ?? (socketTeam === undefined ? undefined : Number(socketTeam))
  const side = teams[defender]
  const site = side ? side + ' Ancient' : 'Ancient'
  const team = teams[e.team] || 'Attackers'
  const player = e.player ? playerName(e.player) : team
  const structure = () => {
    if (socketTeam !== undefined) return site
    if (!target) return [side, cap(e.lane), e.building || 'structure'].filter(Boolean).join(' ')
    if (target.tier === 4) {
      const no = Number(target.id.split('-').at(-1))
      return side + ' inner tower' + (Number.isInteger(no) ? ' ' + (no + 1) : '')
    }
    return [
      side,
      target.lane,
      target.type === 'barracks' ? target.barracks + ' barracks' : 'tier ' + target.tier + ' tower',
    ]
      .filter(Boolean)
      .join(' ')
  }
  switch (e.type) {
    case 'shield':
      return structure() + ' shield ' + (e.open ? 'opened' : 'closed')
    case 'structure_destroyed':
      return structure() + ' destroyed'
    case 'planted':
      return player + ' armed the ' + site
    case 'defused':
      return player + ' defused the ' + site
    case 'detonation':
      return 'Device detonated at the ' + site
    case 'channel_cancel':
      return e.action ? player + ' · ' + e.action + ' interrupted' : 'Nearby interface interrupted'
    case 'purchase':
      return (
        playerName(e.actor) +
        ' purchased ' +
        (e.items || []).map((k) => WEAPONS[k]?.name || UTILITIES[k]?.name || k).join(', ')
      )
    case 'aegis_claimed':
      return playerName(e.actor) + ' of ' + team + ' claimed the Aegis'
    case 'boss-defeated':
      return cap(e.boss || e.entity || 'Boss') + ' defeated'
    case 'result':
      return teams[e.winner]
        ? teams[e.winner] + ' won by ' + String(e.reason || 'objective').replaceAll('-', ' ')
        : cap(e.reason)
    default:
      return cap(e.type.replace(/[_-]/g, ' '))
  }
}

export function createUI(callbacks = {}) {
  let towerFeedback = createTowerFeedback()
  const raceIntro=createRaceIntro(readStore('raceIntro')===true,()=>save('raceIntro',true))
  const outerDefense=createOuterDefense()
  const root = document.getElementById('ui')
  const pref = {
    mode: 'practice',
    team: 0,
    role: 'scout',
    backupRoles: [],
    name: '',
    room: '',
    difficulty: 'regular',
    ...readStore('profile'),
  }
  if (!Object.hasOwn(modes, pref.mode)) pref.mode = 'practice'
  pref.team = pref.team === 1 ? 1 : 0
  pref.name = typeof pref.name === 'string' ? pref.name.slice(0, 24) : ''
  pref.room = typeof pref.room === 'string' ? pref.room.slice(0, 12) : ''
  if (!['regular', 'recruit', 'veteran'].includes(pref.difficulty)) pref.difficulty = 'regular'
  if (!Object.hasOwn(roleData, pref.role)) pref.role = 'scout'
  const validBackups = roles => [...new Set(Array.isArray(roles) ? roles : [])].filter(role => Object.hasOwn(roleData, role) && role !== pref.role)
  pref.backupRoles = validBackups(pref.backupRoles)
  const entry=seatEntry()
  if(!entry.seat&&!entry.invite)pref.mode='practice'
  if(entry.invite){
    const savedMode=entry.seat&&!entry.conflict?entry.seat.opts.mode:null
    pref.mode=Object.hasOwn(modes,savedMode)?savedMode:'private'
    pref.room=pref.mode==='private'?entry.invite:''
  }
  const saved = readStore('settings')
  const settings = { ...defaultSettings, bindingVersion: 2, binds: loadBindings(saved.binds, saved.bindingVersion) }
  const ranges = {
    sensitivity: [0.1, 3],
    sensitivityY: [0.1, 3],
    scopeMultiplier: [0.1, 2],
    fov: [60, 100],
    volume: [0, 1],
    teamVolume: [0, 1],
    viewmodelOffset: [-60, 60],
    bob: [0, 1],
    shake: [0, 1],
    hudScale: [0.7, 1.5],
    captionScale: [0.8, 1.5],
    damageVignette: [0, 1],
  }
  for (const [key, [min, max]] of Object.entries(ranges)) {
    if (Number.isFinite(saved[key])) settings[key] = Math.min(max, Math.max(min, saved[key]))
  }
  for (const key of Object.keys(defaultSettings)) {
    if (typeof defaultSettings[key] === 'boolean' && typeof saved[key] === 'boolean') settings[key] = saved[key]
  }
  for (const [key, choices] of Object.entries({
    dynamicRange: ['normal', 'night'],
    radioLanguage: ['en', 'es'],
    subtitleLanguage: ['en', 'es'],
    graphics: ['competitive', 'low'],
    reticle: ['cross', 'dot'],
  })) {
    if (choices.includes(saved[key])) settings[key] = saved[key]
  }
  if (typeof saved.crosshair === 'string' && /^#[0-9a-f]{6}$/i.test(saved.crosshair))
    settings.crosshair = saved.crosshair
  let settingsGroup = 'controls'
  let manualTopic = 'objective'
  const pauseParents = []
  let focusBack = null,
    pendingBuy = false,
    lastArmoryWindow = '',
    lastArmoryWallet = null,
    voiceState = 'Off',
    build = '',
    region = 'This server',
    latency = null,
    capabilityIssue = '',
    probeRun = 0
  let state = null,
    me = null,
    session = {},
    panel = '',
    requestedPause = null,
    busy = false,
    isPlaying = false,
    uiState = {},
    lastHud = 0,
    miniPressureTower = null,
    lastBuy = '',
    fountainClaim = null,
    receiptRevision = 0,
    toastTimer,
    commerceToast,
    lastEvent = -1,
    latestKill = '',
    basket = [],
    fieldDraft = null,
    postSeen = false,
    assaultDebriefAt = 0, finishEntry = false,
    drillSkipped = false,
    lastTable = 0
  const recoveryNav=createRecoveryNavigation(), detourNav=createRecoveryNavigation()
  let selectedRoute='auto', navigationLife='', mapRecovery=null, liveRecovery=null
  const savings = createSavingsTracker(() => sessionStorage)
  let savingsView = {}
  const id = (k) => document.getElementById(k)
  const action = (name, value) => callbacks.action?.(name, value)
  const writeText = (e, value) => {
    if (e && e.textContent !== String(value ?? '')) e.textContent = value ?? ''
  }
  const set = (key, value) => writeText(id(key), value)
  const show = (key, yes) => {
    const element = id(key)
    if (element && element.hidden !== !yes) element.hidden = !yes
  }
  // Keep DOM state authoritative across overlays, reconnects and focus changes.
  const setAttributeIfChanged = (element, name, value) => {
    const next = String(value)
    if (element.getAttribute(name) !== next) element.setAttribute(name, next)
  }
  root.innerHTML = `
 ${deploymentScreen(roleData,modes,icon)}
 <section id="hud" class="hud" aria-label="Match HUD" hidden>
 <span class="lesson-mark" id="lesson-point" aria-hidden="true" hidden></span>
 <span class="lesson-mark" id="lesson-defence" aria-hidden="true" hidden></span>
 ${openingMarkup}
 <div class="map-hud"><canvas id="mini"></canvas><div class="map-label"><span id="location"></span><span id="wave-clock" hidden></span><span id="bell-clock" hidden></span><span id="map-action"></span><kbd id="map-key"></kbd></div><div id="squad-call" hidden><div id="squad-faces" aria-hidden="true"></div><div><b id="squad-plan"></b><span id="squad-names"></span></div><i id="order-bearing"></i></div><div id="lane-follow" hidden></div><div class="mini-roshan" id="mini-roshan" hidden><span id="roshan-place"></span><span id="roshan-next"></span></div><div id="arena-look-hint" hidden></div></div>
 <div class="hud-top"><div class="matchbar"><div class="seat-rack" id="rad-lineup" aria-hidden="true"></div><div class="rad" id="rad-progress" role="group" aria-label="Radiant"><small>Radiant</small><span class="team-headline"><strong id="rad-score"></strong> <span id="rad-score-label"></span></span><span id="rad-alive" class="team-detail" hidden></span><progress id="rad-race-bar" class="race-bar" aria-label="Radiant" max="1" value="0" hidden></progress></div><div class="time"><small id="phase"></small><strong id="clock"></strong></div><div class="dire" id="dire-progress" role="group" aria-label="Dire"><small>Dire</small><span class="team-headline"><strong id="dire-score"></strong> <span id="dire-score-label"></span></span><span id="dire-alive" class="team-detail" hidden></span><progress id="dire-race-bar" class="race-bar" aria-label="Dire" max="1" value="0" hidden></progress></div><div class="seat-rack" id="dire-lineup" aria-hidden="true"></div></div><div id="team-signal" class="team-signal" role="status" hidden></div><div id="regular-points-key" hidden></div><div id="clock-roshan" class="clock-roshan" role="status" hidden></div><div id="aegis-bearer" class="clock-roshan" role="status" aria-live="polite" hidden></div><div id="clock-chasm" class="clock-roshan" hidden><span id="clock-chasm-name" role="status"></span> · <span id="clock-chasm-time"></span></div><div id="clock-warning" class="clock-warning" role="status" hidden><strong id="clock-warning-title"></strong><span id="clock-warning-rule"></span></div><div id="match-goal" class="objective-line"><span id="ordinary-match-goal"></span><span id="outer-hit-notice" role="status" aria-atomic="true"></span></div><div id="lane-contact" class="objective-line" data-feel="contact" hidden></div><div id="tower-focus" hidden><div id="local-tower-shield" class="objective-line" data-feel="shield" hidden></div><div id="local-tower-action" class="objective-line" data-feel="action" hidden></div></div><div id="home-defense" class="home-defense" role="status" aria-live="polite" hidden><span id="defense-situation"></span><small id="defense-action"></small></div><div id="assembly-host" class="assembly-host" hidden></div><div id="swap-banner" class="role-offer-banner" role="status" hidden></div><div id="site-alert" class="site-alert" hidden></div>
 <div id="drill" class="drill-card" hidden><span class="drill-label" id="drill-label"></span><p id="drill-text"></p></div>
</div>
 <div id="feed" class="killfeed"></div><div id="opening-push" role="status" aria-atomic="true"></div><div id="optic-ring" aria-hidden="true" hidden></div><div class="match-reticle" id="crosshair"><i></i><i></i><i></i><i></i><span id="shield-impact" class="shield-impact" role="img" aria-label="Shot blocked by structure shield" hidden>${icon('shield')}<span id="shield-impact-label">Shielded</span></span></div>
 ${respawnShopMarkup}
 <div class="interaction-feedback"><div id="reinforcement-resume" hidden><span id="reinforcement-place"></span><button type="button" class="primary" data-press="resume" aria-describedby="reinforcement-place">Resume</button></div>
 <div id="pulse-warning" class="hud-hint" role="alert" hidden></div><div id="hud-hint" class="hud-hint" hidden><span id="context-hint"></span><span id="reinforcement-notice" role="status" hidden></span></div><div id="channel-box" class="channel-box" hidden><span id="channel" class="channel-label"></span><div class="channel-track"><i id="progress"></i></div></div><div id="gate-notice" class="hud-hint" role="status" hidden></div></div>
 <div id="duel-start" role="status" aria-atomic="true" hidden><span id="duel-note"></span><b id="duel-weapon"></b><strong id="duel-count"></strong></div>
 <div id="knife-outcome" role="status" hidden></div><div class="hud-bottom"><div id="health-block" class="statblock"><i id="field-face" aria-hidden="true"></i>${rankNotes}<div class="hud-meta" id="op-name"></div><div class="stat-main">${icon('heart')}<span id="return-armor" role="meter" aria-valuemin="0" aria-valuemax="${RETURN_ARMOR}" hidden></span><strong id="hp">100</strong><small id="hp-owner">HP</small></div><div id="hp-meter" class="health" role="meter" aria-valuemin="0" aria-valuemax="100"><i id="hp-bar"></i></div>${rankMarkup}<span id="aid-hud" hidden></span></div><div class="tool-chip" id="tool-state"><span id="tool-label"><kbd id="ability-key"></kbd> <span id="ability-name"></span> <b id="ability-state"></b></span><span id="signature-line" role="status" hidden></span>${battleCryMarkup}</div></div>
 <div id="voice-state" class="voice-hud" hidden>Voice · Off</div>
 <div class="hud-bottom right">${weaponSlotsMarkup}<div class="tool-chip" id="utility-state" hidden></div><div class="statblock"><div class="hud-meta" id="gun-name"></div><div class="stat-main"><strong id="ammo"></strong><span id="reserve"></span></div><div id="ammo-reload" hidden><span id="ammo-reload-label"></span><progress id="ammo-reload-progress" max="1"></progress></div><small class="cash" id="wallet"></small><span id="armory-key" hidden><kbd id="armory-bind"></kbd> <span id="armory-action"></span></span>
 <small id="match-xp-hud" hidden></small>
 <div id="lane-income" data-feel="bounty" data-kind="lane" data-state="earned" role="status" aria-atomic="false" hidden></div>
 <div id="savings-hud" data-feel="savings" hidden></div><div id="affordable-cue" data-feel="affordable" role="status" aria-live="polite" aria-atomic="true" hidden><span id="affordable-text" aria-hidden="true"></span><span id="affordable-detail" aria-live="polite"></span></div></div></div>
 <div id="death-announcement" aria-live="polite" aria-atomic="true"></div>
 <div id="keys" class="hintkeys"></div><div id="back-in-action"><div id="death" class="death-box" hidden><i id="death-face" aria-hidden="true"></i><strong id="death-title" class="caplabel"></strong><span id="death-owner-health"></span><h3 id="death-count" role="timer" aria-live="off"></h3><p id="death-source"></p>
 <div id="death-controls" hidden><div id="death-transition" hidden><span id="death-view-owner" hidden></span><span id="death-view-label" hidden></span><button type="button" id="death-view-skip" data-death-skip data-press="skipDeath" aria-describedby="death-view-owner" aria-keyshortcuts="Enter"></button></div><button type="button" id="death-equipment" data-panel="buy" hidden><span id="death-equipment-label"></span> <kbd id="death-equipment-key"></kbd></button><p id="death-next" hidden></p></div>
 ${lossMarkup}<details id="damage-details"><summary id="damage-summary" accesskey="i" aria-keyshortcuts="Alt+I">Damage details</summary><div id="loss-history" hidden></div><p id="death-cause"></p><p id="death-inspect" hidden></p><p id="death-pad" hidden></p></details>
 <div id="death-recovery" hidden><p id="death-recovery-terms"></p><button type="button" id="recovery-action" class="primary"><i data-recovery-part="icon" aria-hidden="true"></i><span data-recovery-part="name"></span> <span data-recovery-part="price"></span> <kbd data-recovery-part="key"></kbd></button><span id="death-recovery-state" role="status"></span><button type="button" id="return-pad-choice" data-panel="buy" hidden></button></div></div>
 <div id="resupply-guidance" class="hud-hint" hidden><i data-recovery-part="icon" aria-hidden="true"></i><span data-recovery-part="name"></span><span data-recovery-part="distance" hidden></span><kbd data-recovery-part="key" hidden></kbd></div></div>
 <div class="cue-stack"><div id="radio-subtitle" class="cue-caption" hidden></div><div id="sound-caption" hidden><small id="caption-perspective" class="cue-caption" hidden></small><div id="socket0-caption" class="cue-caption" hidden></div><div id="socket1-caption" class="cue-caption" hidden></div><div id="arrival-caption" class="cue-caption" hidden></div><div id="burst-caption" class="cue-caption" hidden></div><div id="caster-caption" class="cue-caption" hidden></div><div id="socket-interaction-caption" class="cue-caption" hidden></div><div id="ordinary-caption" class="cue-caption" hidden></div></div><div id="engagement-receipt" aria-live="off" hidden></div><div id="engagement-announcement" role="status" aria-live="polite" aria-atomic="true"></div></div>
 <div class="hurt-screen" id="hurt"></div><div class="flash-screen" id="flash" hidden></div></section>
 <div id="modal" class="modal-shell" hidden><section class="modalbox" role="dialog" aria-modal="true" aria-labelledby="panel-title"><header class="modal-head"><div><div class="caption" id="panel-tag">Siege command</div><h2 id="panel-title"></h2></div><div id="opening-panel-slot"></div>
  <span id="map-life" hidden><span id="map-life-label" role="status" aria-atomic="true"></span> <span id="map-life-value"></span></span>
  <button data-press="close" aria-label="Close panel" title="Close" class="keyicon"><span class="return-close-label">Return to play <kbd id="return-close-key" hidden></kbd></span>${icon('close')}</button></header>
 <p class="copy" id="reform-armory" role="status" hidden><strong id="reform-loadout">Aegis reform · 50 HP and Service pistol.</strong> <span id="reform-orders">Equipment orders reopen at your fountain or on your next ordinary death.</span></p>
 <section id="buy-pads" hidden>${returnPadPresentation()}${buybackMarkup}<h3 id="return-pads-title" class="panel-section">Reinforcement pad</h3><p class="copy" id="reinforcement-status" role="status" tabindex="-1"></p>
      <div class="panel-actions" id="pad-choices">${['fountain', 'top', 'mid', 'bottom'].map(lane => '<button class="secondary" data-pad="' + lane + '" aria-pressed="false">' + cap(lane) + '</button>').join('')}</div>${returnKitPresentation()}<div id="recovery-choice" hidden><p id="recovery-terms"></p><button type="button" id="planner-recovery-action" class="secondary"><i data-recovery-part="icon" aria-hidden="true"></i><span data-recovery-part="name"></span> <span data-recovery-part="price"></span></button><small id="planner-recovery-state"></small></div></section>
 <div id="panel-body"></div></section></div>
 <div id="toast" class="toast" role="status"></div>`
  const returnTrip=createReturnTrip(id('death'),callbacks.laneTravel,value=>action('routePad',value))
  const buyback=createBuyback(id,request=>action('buyback',request))
  const lossDisplay=createLossDisplay(id),lossHistory=createLossHistory()
  const returnConnection=createReturnConnection(document)
  const presentSquad=squadHud(id)
  const presentFront=fieldStatus(id)
  const modeDeploy = id('deploy')
  const starterForm = document.getElementById('starter-shop')
  const starter = fountainLanding(starterForm)
  if(starter?.botLevel)pref.difficulty=starter.botLevel()
  if(localPlay)for(const el of root.querySelectorAll('[data-mode=private],[data-mode=unranked],[data-press=observe],[data-press=support],[data-panel=comms]'))el.hidden=true
  const nextPush = roadChallenge()
  if (starter) {
    const focused = starterForm.contains(document.activeElement) ? document.activeElement : null
    if(starterForm.dataset.draftPick){
      pref.team=document.documentElement.dataset.deploymentTeam==='dire'?1:0
      pref.role=document.documentElement.dataset.deploymentRole
      pref.backupRoles=validBackups(pref.backupRoles)
    }
    id('lobby').prepend(starterForm)
    focused?.focus({preventScroll:true})
  }
  const opening = openingPresentation(root)
  const panelClose = root.querySelector('.modal-head .keyicon')
  const returnLabel = panelClose.querySelector('.return-close-label')
  const resumeLabel = document.createElement('span')
  function configurePanelClose(type) {
    const pause = type === 'pause'
    const spanish = settings.subtitleLanguage === 'es'
    panelClose.lang = spanish ? 'es' : 'en'
    const returnText = spanish ? 'Volver al juego ' : 'Return to play '
    if (returnLabel.firstChild.nodeValue !== returnText) returnLabel.firstChild.nodeValue = returnText
    if (pause) {
      const label = spanish ? 'Reanudar' : 'Resume'
      if (returnLabel.parentNode === panelClose) returnLabel.replaceWith(resumeLabel)
      if (resumeLabel.textContent !== label) resumeLabel.textContent = label
      panelClose.id = 'match-resume'
      panelClose.setAttribute('aria-label', label)
      panelClose.title = label
    } else {
      if (resumeLabel.parentNode === panelClose) resumeLabel.replaceWith(returnLabel)
      panelClose.removeAttribute('aria-disabled')
      panelClose.removeAttribute('aria-describedby')
      panelClose.removeAttribute('id')
      panelClose.setAttribute('aria-label', spanish ? 'Cerrar panel' : 'Close panel')
      panelClose.title = spanish ? 'Cerrar' : 'Close'
    }
    const parent = panelParent(type)
    if (parent) {
      const destination = parent === 'pause'
        ? (spanish ? 'Volver al menú de la partida' : 'Back to match menu')
        : parent === 'settings' ? (spanish ? 'Volver a ajustes' : 'Back to settings')
        : parent === 'help' ? (spanish ? 'Volver al manual de campo' : 'Back to field manual')
        : (spanish ? 'Atrás' : 'Back')
      panelClose.dataset.prefBack = spanish ? 'Atrás' : 'Back'
      panelClose.setAttribute('aria-label', destination)
      panelClose.title = destination
    } else delete panelClose.dataset.prefBack
    panelClose.hidden = type === 'result'
  }
  const shotMarks = createShotMarks(id('crosshair'),id('shield-impact'),id('shield-impact-label'))
  window.addEventListener('blur',()=>shotMarks.suspend(state))
  window.addEventListener('siege:session-state',event=>{
    if(event.detail.phase!=='playing')shotMarks.suspend(state)
  })
  const weaponSlots = createWeaponSlots(id('weapon-slots'),keyName)
  function clearOwnerReadouts() {
    show('match-xp-hud', false)
    set('match-xp-hud', '')
    weaponSlots.clear()
    set('opening-push', '')
    set('defense-action', '')
    if (miniPressureTower && state && me) {
      const subject = displayedOperator()
      const mapState = tacticalState()
      const schedule = callbacks.displayedPicture?.()?.overhead === true
      tacticalMap(id('mini'),mapState,subject,false,false,settings.subtitleLanguage,mapRecovery?.route,schedule)
      if (panel === 'map') tacticalMap(id('big-map'),mapState,subject,true,false,settings.subtitleLanguage,mapRecovery?.route,true,null,lossHistory.mark(state,me))
      miniPressureTower = null
    }
    if (id('match-goal').hasAttribute('data-outer-pressure')) {
      set('outer-hit-notice', '')
      id('match-goal').removeAttribute('data-outer-pressure')
      show('match-goal', false)
    }
  }
  window.addEventListener('blur',clearOwnerReadouts)
  window.addEventListener('siege:session-state',event=>{if(event.detail.phase!=='playing')clearOwnerReadouts()})
  const captions = createCueCaptions(root.querySelector('.cue-stack'))
  const feedNode = id('feed')
  const roomInput = id('room-code')
  roomInput.value = pref.room
  function clearInvitation() {
    pref.room = ''
    roomInput.value = ''
    const url = new URL(location.href)
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room')
      window.history.replaceState(null, '', url)
    }
  }
  function message(text, commerce = false) {
    commerceToast = commerce && text && me ? {match:state?.matchId, owner:me.id, death:me.deaths, alive:me.hp>0} : null
    clearTimeout(toastTimer)
    set('toast', text)
    // Short fields draw the same notice above the feed. Keep the one live
    // region for assistive technology and the original position in menus.
    if(text)feedNode.dataset.notice=text
    else delete feedNode.dataset.notice
    if (text) toastTimer = setTimeout(() => message(''), 3700)
  }
  function syncSettings() {
    captions.configure(settings)
    id('hud').style.setProperty('--hs', settings.hudScale)
    id('hud').toggleAttribute('data-quiet-motion',!!settings.reducedMotion)
    starterForm?.toggleAttribute('data-quiet-motion',!!settings.reducedMotion)
    id('hud').toggleAttribute('data-large-hud',settings.hudScale>1.15)
    id('hud').toggleAttribute('data-focus-hud',settings.focusedHud)
    id('hud').style.setProperty('--ret', settings.crosshair)
    id('crosshair').classList.toggle('dot', settings.reticle === 'dot')
    callbacks.settings?.(settings)
  }
  function drawLobby() {
    const prior=previousRoom()
    show('resume-previous',Boolean(prior&&!session.room&&!busy))
    if(prior)set('resume-previous','Resume previous match '+prior)
    const m = modes[pref.mode]
    set(
      'mode-copy',
      session.room && !isPlaying
        ? 'Seat reserved in ' + session.room + '. Synchronizing the battlefield…'
        : '',
    )
    const reserved = Boolean(session.room && !isPlaying)
    modeDeploy.querySelector('span').textContent = reserved ? 'Entering match…' : busy ? 'Deploying…' : m.cta
    modeDeploy.disabled = busy || reserved || Boolean(capabilityIssue)
    if (starter) {
      const route = seatEntry()
      // A local welcome can precede the first rendered frame. Keep the locked
      // draft in place instead of flashing the online seat reservation page.
      const shopping = ['practice','private','unranked'].includes(pref.mode) && !route.seat && (!reserved || localPlay) && !isPlaying && !capabilityIssue
      const side = pref.team === 1 ? 'Dire' : 'Radiant'
      id('lobby').classList.toggle('has-starter', shopping)
      document.documentElement.dataset.entryDefault = shopping ? 'solo' : 'other'
      modeDeploy.id = shopping ? 'mode-deploy' : 'deploy'
      starter.buy.id = shopping ? 'deploy' : 'starter-confirm'
      starter.update(shopping, busy || reserved, (items, entry) => start(entry?.mode ?? 'practice', items, entry), cap(pref.role), side, settings.subtitleLanguage, settings.hudScale)
    }
    show('cancel-join', !isPlaying && (busy || reserved))
    root
      .querySelectorAll('[data-quick-role]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.quickRole === pref.role)))
    starterForm?.querySelectorAll('[data-team]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.team)===pref.team)))
    root.querySelectorAll('[data-mode]').forEach((b) => {
      const selected = b.dataset.mode === pref.mode
      b.setAttribute('aria-pressed', selected)
      b.querySelector('.mode-check').hidden = !selected
    })
    const operator = pref.mode === 'unranked' ? cap(pref.role) : roleData[pref.role][pref.team] + ' / ' + cap(pref.role)
    document.documentElement.dataset.deploymentTeam = pref.team === 1 ? 'dire' : 'radiant'
    document.documentElement.dataset.deploymentRole = pref.role
    const faction = pref.mode==='unranked' ? 'Assigned at deployment' : pref.team===1?'Dire · T':'Radiant · CT'
    id('selected-op').innerHTML = '<span><small>'+esc(faction)+'</small><b>'+esc(operator)+'</b><em>'+icon(pref.role)+esc(ROLE_TOOLS[pref.role].name)+'</em></span>'+icon('arrow')
    id('selected-op').setAttribute('aria-label','Operators · '+operator+' · '+faction+' · '+ROLE_TOOLS[pref.role].name)
    roomInput.hidden = pref.mode !== 'private'
    show('observe-button', pref.mode === 'private')
    save('profile', pref)
  }
  function setConnection(info = {}) {
    if (typeof info.build === 'string') build = info.build
    if (typeof info.region === 'string') region = info.region
    if (Number.isFinite(info.latency) && info.latency > 0) latency = Math.round(info.latency)
    const active = Boolean(info.room || session.room)
    const suffix = latency === null ? (active ? 'Connected' : 'Online') : latency + ' ms'
    set('host-info', region + '  /  ' + suffix)
    id('host-info').dataset.connection = active ? 'joined' : 'online'
    if (build) set('build-info', terrainLabel + '  /  Build ' + build.slice(0, 8))
  }

  async function probe() {
    if (localPlay) {setConnection({region:'Local'});return}
    const run = ++probeRun,
      times = []
    for (let i = 0; i < 3; i++) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 8000)
      try {
        const at = performance.now()
        const response = await fetch('/health', { cache: 'no-store', signal: controller.signal })
        if (!response.ok) throw Error('Health status ' + response.status)
        const info = await response.json()
        if (run !== probeRun) return
        times.push(performance.now() - at)
        const sorted = [...times].sort((a, b) => a - b)
        setConnection({ ...info, latency: sorted[Math.floor(sorted.length / 2)] })
      } catch {
        if (run !== probeRun) return
        // A timed-out measurement cannot invalidate a confirmed seat or earlier good sample.
        if (session.room || times.length || id('host-info').dataset.connection === 'online') setConnection()
        else {
          id('host-info').dataset.connection = 'unmeasured'
          set('host-info', 'Latency unavailable · Measure again')
        }
        break
      } finally {
        clearTimeout(timer)
      }
    }
    if (panel === 'connection') drawPanel()
  }
  function setVoice(status) {
    voiceState = String(status || 'Off')
    set('voice-state', 'Voice · ' + voiceState)
    show('voice-state',voiceState !== 'Off')
    set('voice-status', voiceState)
  }
  function showCapability(text, retrying = false) {
    capabilityIssue = String(text || '')
    const el = id('capability')
    el.hidden = !text
    el.innerHTML = text ? esc(text) + (retrying ? ' <button data-press="retry-assets" disabled>Retrying graphics…</button>' : ' <button data-press="retry-assets">Retry loading</button>') : ''
    drawLobby()
  }
  function graphicsFailure(text, retrying = false) {
    opening.reset(state)
    if (state?.phase === 'ended') postSeen = false
    close(false)
    isPlaying = false
    show('hud', false)
    show('lobby', true)
    show('modal', false)
    showCapability(text, retrying)
  }
  function setBusy(value) {
    busy = !!value
    drawLobby()
  }
  let mouseMode='native'
  let respawnOffer=null
  function redrawRespawnShop() {
    if (panel==='respawn' && me && respawnOffer)
      refreshRespawnShop(id('respawn-shop'),me,respawnOffer.lost,pendingBuy,respawnOffer.status,settings.subtitleLanguage)
  }
  function beginRespawnShop(lost, owner, closingMap=false) {
    if (panel && panel!=='buy' && !(closingMap && panel==='map')) return false
    // A queued order can settle at the same instant as reinforcement. Keep
    // its owner receipt active while transitioning out of the dead planner.
    const carryOrder=pendingBuy && pendingBuy.matchId===state?.matchId &&
      pendingBuy.ownerId===owner.id && pendingBuy.death===owner.deaths && me?.hp<=0
    close(false,carryOrder)
    respawnOffer={lost,owner:owner.id,deaths:owner.deaths}
    panel='respawn'
    clearOwnerReadouts()
    setReinforcementResume(null)
    callbacks.panelChanged?.(panel)
    return true
  }
  function presentRespawnShop(next,owner) {
    if (panel!=='respawn') return
    if (!atRespawnShop(next,owner)||respawnOffer.owner!==owner.id||respawnOffer.deaths!==owner.deaths) { close(); return }
    redrawRespawnShop()
    const region=id('respawn-shop')
    if(region.hidden) {
      region.hidden=false
      region.querySelector('[data-respawn-keep]').focus({preventScroll:true})
    }
  }
  function setReinforcementResume(player) {
    const region=id('reinforcement-resume')
    if (!player) { region.hidden=true; return }
    const es=settings.subtitleLanguage==='es'
    const side=player.team===1?'Dire':'Radiant'
    const place=player.reinforcement.destination
    const lane={top:es?'superior':'Top',mid:es?'central':'Mid',bottom:es?'inferior':'Bottom'}[place]
    const label=lane ? (es?'Puesto '+lane+' de '+side:side+' '+lane.toLowerCase()+' pad') : (es?'Fuente de '+side:side+' fountain')
    set('reinforcement-place',label)
    const button=region.querySelector('button')
    button.textContent=es?'Reanudar':'Resume'
    region.hidden=false
    button.focus({preventScroll:true})
  }
  function setMouseMode(mode) {
    mouseMode=mode
    if(mode==='blocked' && isPlaying && panel!=='pause' && state?.phase!=='ended')openPanel('pause')
    else if(panel==='pause')drawPanel()
  }
  // Keep the draft available after a rejection or incomplete delivery. Release
  // only the input reservation that was made by this particular confirmation.
  const fountainStatus = createFountainStatus({
    getItem:key=>sessionStorage.getItem(key), setItem:(key,value)=>sessionStorage.setItem(key,value),
  })
  function finishOrder(accepted, text, receipt) {
    const order = pendingBuy
    if (!order) return
    pendingBuy = false
    clearTimeout(order.timer)
    if (accepted) { basket = []; fieldDraft = null }
    else if (!text) lastBuy = 'Check your equipment and queued order before retrying.'
    if (text) {
      lastBuy = text
      const currentLife = order.matchId === state.matchId && order.ownerId === me.id && order.death === me.deaths
      const scoped = currentLife && (me.hp <= 0 || order.kind === 'basket')
      if (scoped && !accepted) fountainStatus.problem(text,order.seq)
      if (order.origin==='armory' && panel==='respawn' && currentLife && !accepted)
        respawnOffer.status=counterReceipt(receipt,settings.subtitleLanguage)||counterNotice(text,settings.subtitleLanguage)||text
      if (currentLife && (panel!=='respawn'||accepted)) message(scoped ? counterReceipt(receipt,settings.subtitleLanguage) || counterNotice(text,settings.subtitleLanguage) : text,true)
    }
    if (panel === 'buy') {
      refreshBuy()
      if (!accepted && order.control?.isConnected && !order.control.disabled && document.activeElement===document.body)
        order.control.focus({preventScroll:true})
    }
    redrawRespawnShop()
    action('finishBuy', {seq:order.seq, accepted, origin:order.origin})
  }
  function syncMapPace(es,now){
    const life = mapLife(state, me, es)
    show('map-life', !!life)
    if (life) {
      const indicator = id('map-life')
      setAttributeIfChanged(indicator, 'lang', es ? 'es' : 'en')
      setAttributeIfChanged(indicator, 'data-state', life.kind)
      set('map-life-label', life.label)
      set('map-life-value', life.value)
    }
    const b=id('map-pace')
    if(!b)return
    b.hidden=state.phase!=='live'||!!state.paused
    if(b.hidden)return
    b.disabled=callbacks.teamOrdersReady?.(now)===false
    const slow=!!state.planning
    const label=slow?(es?'¼× · Volver a 1×':'¼× · Back to 1×'):(es?'Planear a ¼×':'Plan at ¼×')
    if(b.textContent!==label)b.textContent=label
    if(b.getAttribute('aria-pressed')!==String(slow))b.setAttribute('aria-pressed',String(slow))
    const help=es?'Solo. La partida vuelve a velocidad normal al cerrar el mapa.':'Solo only. Closing the map restores normal speed.'
    if(b.title!==help)b.title=help
  }
  function sendOrder(kind, items) {
    if (pendingBuy || !me || !state?.matchId || state.result || state.phase === 'ended' ||
        !(panel === 'buy' || panel==='respawn'&&atRespawnShop(state,me) || (!panel && me.hp <= 0))) return null
    fountainClaim=null
    if (me.hp <= 0 || kind==='basket' || livingFountain(state,me)) fountainStatus.edit()
    const request = kind === 'loan' ? {death:me.deaths,request:true} : [...items]
    const seq = action(kind === 'loan' ? 'quickLoan' : kind === 'fountain-loan' ? 'fountainLoan' : 'buy', request)
    if (!Number.isSafeInteger(seq) || seq < 1) {
      lastBuy = 'Order could not be sent. Check your connection and try again.'
      const scoped = me.hp <= 0 || kind==='basket' || livingFountain(state,me)
      if (scoped) fountainStatus.problem(lastBuy)
      message(scoped ? counterNotice(lastBuy,settings.subtitleLanguage) : lastBuy,true)
      refreshBuy()
      return null
    }
    const order = {kind, items:[...items], seq, matchId:state.matchId, ownerId:me.id, death:me.deaths,
      revision:me.armoryReceipt?.revision ?? 0, at:state.time, origin:panel === 'buy' || panel==='respawn' ? 'armory' : 'hud'}
    order.control=document.activeElement?.closest?.('[data-press="buy"],[data-press="loan"],[data-respawn-buy]')
    pendingBuy = order
    order.timer = setTimeout(() => {
      if (pendingBuy === order) finishOrder(false, 'Order unconfirmed. Check your equipment or queued order before retrying.')
    }, ORDER_TIMEOUT_MS)
    lastBuy = kind === 'loan' ? 'Submitting loan request…' : 'Submitting order…'
    if (panel==='respawn') redrawRespawnShop(); else refreshBuy()
    return seq
  }
  function submitOrder(items) {
    if (!Array.isArray(items) || !items.length) return null
    return sendOrder('basket', items)
  }
  function submitRecoveryLoan() {
    if (!me || !reinforcementLoan(me,state.time)?.choosing) return null
    return sendOrder('loan', [])
  }
  function armoryRefused(matchId, seq, text) {
    if(buyback.refused(matchId,seq))return true
    if (!pendingBuy || pendingBuy.matchId !== matchId || pendingBuy.seq !== seq) return false
    finishOrder(false, text)
    return true
  }
  function close(resume = false, carryOrder = false) {
    buyback.dismiss()
    if (!resume && panel==='respawn'){
      id('respawn-shop').hidden=true
      respawnOffer=null
    }
    fountainClaim = null
    if (postSeen && state?.phase === 'ended') {
      if (panel === 'result') return
      if (resume) {openPanel('result');return}
    }
    if (pendingBuy && !carryOrder) finishOrder(false)
    if (resume && backToPause()) return
    if (resume && isPlaying && state?.phase !== 'ended') {
      action('resume')
      return
    }
    // Some browsers retain a hidden select as the key target until the next paint.
    if (panel === 'map' && document.activeElement?.id === 'route-target') document.activeElement.blur()
    panel = ''
    pauseParents.length = 0
    opening.place(false)
    callbacks.panelChanged?.(panel)
    id('modal').hidden = true
    if (!isPlaying && focusBack?.isConnected) focusBack.focus({ preventScroll: true })
  }
  function lobby(resultHome) {
    nextPush.home(resultHome?.road)
    lossDisplay.clear()
    lossHistory.clear()
    pauseParents.length = 0
    clearOwnerReadouts()
    outerDefense.reset()
    fountainClaim=null
    set('death-announcement', '')
    requestedPause = null
    opening.reset(state)
    setReinforcementResume(null)
    shotMarks.start()
    captions.clear()
    history.length = 0
    previousResultView = resultParticipant = null
    finishOrder(false)
    setVoice('Off')
    mutedText.clear()
    mutedVoice.clear()
    blocked.clear()
    fountainStatus.reset()
    state = null
    me = null
    session = {}
    panel = ''
    isPlaying = false
    postSeen = false
    lastEvent = -1
    lastPublicEvent = -1
    clearEliminationFeed()
    lastBuy = ''
    receiptRevision = 0
    drillSkipped = false
    show('hud', false)
    show('lobby', true)
    show('modal', false)
    if (resultHome) pref.mode = ['private','unranked'].includes(resultHome.mode)&&!localPlay ? resultHome.mode : 'practice'
    showCapability('')
    message('')
    setBusy(false)
    setConnection()
    if (resultHome) {
      if (starter?.returnHome) {
        const lane=roadFormation(resultHome.road)
        if(lane){
          starterForm.elements.formation.value=lane
          starterForm.showLane?.()
        }
        starter.returnHome(resultHome)
        if(lane)starterForm.querySelector(resultHome.singleLane?'[data-starter-buy]':'.draft-plan summary')?.focus({preventScroll:true})
      }
      else {
        const options = id('match-options')
        options.open = true
        const control = options.offsetWidth ? options.querySelector('summary') : id('deploy')
        control?.focus({preventScroll:true})
      }
    }
  }
  function start(mode = pref.mode, starterItems, entryChoice) {
    if (busy || (!isPlaying && session.room) || capabilityIssue) return
    close(false)
    setBusy(true)
    // A private invite applies only to that mode, including when starting a lesson from its lobby.
    const room = mode === 'private' ? (entryChoice?.room ?? roomInput.value.trim()).toUpperCase() : ''
    const invite = new URLSearchParams(location.search).get('room')
    if (mode !== 'private' || (invite && invite.toUpperCase() !== room)) clearInvitation()
    pref.room = room
    save('profile', pref)
    const formation=entryChoice?.singleLane?'Mid lane':starterForm?.elements.formation?.value
    nextPush.deploy(mode,entryChoice?.variant,formation,entryChoice?.singleLane)
    callbacks.join?.({
      mode,
      team: Number(pref.team),
      role: pref.role,
      rolePreferences: [pref.role, ...pref.backupRoles],
      name: pref.name.trim(),
      room,
      difficulty: pref.difficulty,
      ...(entryChoice ? {variant:entryChoice.variant, roster:entryChoice.roster} : {}),
      ...(entryChoice?.singleLane ? {singleLane:true} : {}),
      ...(Array.isArray(starterItems) ? {starterItems,formation} : {}),
    })
  }
  const openPanel = (type, goingBack = false) => {
    buyback.dismiss()
    clearOwnerReadouts()
    if (panel==='respawn') close()
    if (type === panel) {
      close(true)
      return
    }
    if (!isPlaying && ['buy', 'scoreboard', 'map', 'pause', 'result'].includes(type)) return
    if (state?.duel && ['buy','map','pings','comms'].includes(type)) return
    fountainClaim=null
    if (pendingBuy) finishOrder(false)
    if (!panel) focusBack = document.activeElement
    setReinforcementResume(null)
    if (type === 'pause' || type === 'result') pauseParents.length = 0
    else if (!goingBack && (panel === 'pause' || pauseParents.length || type==='controls' && ['settings','help'].includes(panel))) {
      const visited = pauseParents.indexOf(type)
      if (visited < 0) pauseParents.push(panel)
      else pauseParents.length = visited
    }
    if(type==='help'&&!goingBack)manualTopic='objective'
    panel = type
    opening.place(type)
    callbacks.panelChanged?.(panel)
    // A field selection is only a draft. Keep it while the player closes
    // the planner, travels home or checks the map. Checkout is still manual.
    if (basket.length && !fieldDraft) basket = []
    if (document.pointerLockElement) document.exitPointerLock()
    id('modal').hidden = false
    drawPanel()
    const firstControl=type==='operators'?id('modal').querySelector('.operator-grid [aria-pressed=true]'):
      type==='settings'?id('pref-tab-'+settingsGroup):type==='controls'?id('bind-search'):
      type==='help'?id('panel-body').querySelector('[data-manual-topic][aria-selected=true]')??panelClose:
      type==='result'?id('result-primary'):id('modal').querySelector('button:not([hidden])')
    if(id('modal').querySelector('.modalbox[data-system]'))id('panel-body').scrollTop=0
    if(type==='buy' && offerTalent(id('panel-body'),state,me))return
    firstControl?.focus({ preventScroll: true })
  }
  function teamTable(t, es = false) {
    const squad=state.players.filter(p=>p.team===t)
    const labels=es ? ['Operador','Bajas','Muertes','Asist.','Créditos','Equipo'] :
      ['Operator','Kills','Deaths','Assists','Credits','Loadout']
    const rows=squad.map(p=>{
      const credits=p.credits==null?'—':returnCredits(p.credits,settings.subtitleLanguage)
      const loadout=p.weapon?esc((es&&spanishWeapons[p.weapon])||WEAPONS[p.weapon]?.name||p.weapon):'—'
      const badge=p.id===me.id?(es?'TÚ':'YOU'):p.bot?'BOT':''
      const aegis=p.id===state.aegisBearerId?' · '+(p.callsign!==p.name?esc(p.callsign)+' · ':'')+(es?'Égida':'Aegis'):''
      return `<tr class="${p.id===me.id?'self':''}"><td>${icon(p.role)}${esc(p.name)}${aegis}<small>${badge}</small>
        <span class="result-kit">${credits} ${es?'créditos':'credits'} · ${loadout}</span></td>
        <td>${p.kills||0}</td><td>${p.deaths||0}</td><td>${p.assists||0}</td><td>${credits}</td><td>${loadout}</td></tr>`
    })
    return `<h3 class="panel-section">${teams[t]} · ${squad.filter(life).length} ${es?'con vida':'alive'}</h3>
      <div class="result-roster"><table class="team-table"><thead><tr>${labels.map(label=>'<th scope="col">'+label+'</th>').join('')}</tr></thead>
      <tbody>${rows.join('')}</tbody></table></div>`
  }
  function refreshSquadBuys() {
    const showing=refreshPreparation(id('assembly-prep'), state, me)
    if(panel==='buy')show('buy-live-squad',!showing)
  }
  function plannerLanguage() {
    return settings.subtitleLanguage
  }
  function buyPanel() {
    const view=counterView(state,me)
    if(view)return fountainShop(settings.subtitleLanguage,icon,state.variant,view,canBorrowAtFountain(state,me))
    const range = state.mode === 'range'
    const language = plannerLanguage(), es = language === 'es'
    const amount = value => returnCredits(value,language)
    const items = { ...WEAPONS, ...UTILITIES }
    const group = (keys) =>
      '<div class="panel-grid">' +
      keys
        .map((k) => {
          const item = items[k]
          const detail = equipmentUse(state,k,es)
          return `<button class="equipment" data-item="${k}" aria-pressed="false">${WEAPONS[k] ? '<i class="fountain-gun" data-weapon="'+k+'" aria-hidden="true"></i>' : supplyGlyph(k)}<span class="item-name">${shopItemName(k,es)}<small>${detail}</small></span><b class="cost">${range ? 'FREE' : amount(item.price)}</b></button>`
        })
        .join('') +
      '</div>'
    return `${returnOrderBar(language)}<div id="armory-services"><section id="reinforcement-loan" aria-labelledby="loan-title" hidden><h3 class="panel-section" id="loan-title">${es?'Préstamo de Compact SMG':'Bound SMG loan'}</h3>
      <p class="copy" id="loan-election-status" role="status"></p><div class="panel-actions" id="loan-choices" role="group" aria-label="${es?'Préstamo para este refuerzo':'Loan for this reinforcement'}">
        <button class="secondary" data-loan-election="request" aria-pressed="false" aria-describedby="loan-terms">${es?'Solicitar préstamo':'Request loan'}</button>
        <button class="secondary" data-loan-election="decline" aria-pressed="false">${es?'Rechazar préstamo':'Decline loan'}</button>
      </div><p class="copy" id="loan-terms">${reinforcementLoanTerms(language)}</p></section>
      <div class="balance"><span>${es?'Créditos disponibles':'Available credits'} <small>/ ${amount(6000)}</small></span><strong id="buy-cash"></strong></div>
      <p class="copy" id="buy-location"></p>
      ${range?'':`<label class="form-line" for="savings-target">${es?'Ahorrar para':'Save for weapon'} <select id="savings-target"><option value="">${es?'Ninguna':'None'}</option>${Object.values(WEAPONS).filter(w=>w.price>0).map(w=>'<option value="'+w.id+'">'+shopItemName(w.id,es)+' · '+amount(w.price)+' CR</option>').join('')}</select></label><p id="armory-savings" class="copy" data-feel="savings" role="status" hidden></p>`}

      ${preparationPanel(false,es)}</div><div id="armory-catalog" lang="${language}"><h3 class="panel-section">${es?'Armas principales':'Primary weapons'}</h3>
      ${group(Object.keys(WEAPONS).filter((k) => WEAPONS[k].slot === 'primary'))}
      <h3 class="panel-section">${es?'Pistola y suministros':'Sidearm &amp; utility'}</h3>${group(['heavy', ...supplyCatalog(state.variant)])}</div>
      <div class="panel-actions" id="armory-actions"><button data-press="buy" class="primary"></button>${menuBtn('refund', es?'Reembolsar la última compra':'Refund recent buy')}${menuBtn('close', es?'Volver al juego':'Return to play')}${menuBtn('loan', es?'Solicitar Compact SMG en préstamo':'Claim loan SMG')}</div>
      <p class="copy" id="purchase-info" role="status"></p>
      <div id="buy-live-squad"><h3 class="panel-section">${es?'Equipo de la escuadra':'Squad equipment'}</h3><span class="copy" id="buy-squad"></span></div>`
  }

  function refreshSavings() {
    savingsView=savings.update(state,me)
    const {status,lane,cue}=savingsView
    for(const key of ['savings-hud','armory-savings']){
      const node=id(key)
      if(!node)continue
      const inPanel=key==='armory-savings'
      show(key, status && (inPanel || (!cue && status.status!=='equipped')))
      if(status){
        setAttributeIfChanged(node,'data-weapon',status.id)
        setAttributeIfChanged(node,'data-state',status.status)
        setAttributeIfChanged(node,'data-window',status.window)
        const language=inPanel?plannerLanguage():settings.subtitleLanguage
        const view=language==='es'?{...status,name:shopItemName(status.id,true)||status.name}:status
        set(key,savingsText(view,primaryKey('buy'),inPanel,language))
      }
    }
    show('affordable-cue',!!cue)
    if(cue){
      const node=id('affordable-cue')
      setAttributeIfChanged(node,'data-weapon',cue.id)
      setAttributeIfChanged(node,'data-source',cue.source)
      if(cue.creditId)node.dataset.creditId=String(cue.creditId)
      else delete node.dataset.creditId
      const copy=walletCueCopy(cue,status,lane,primaryKey('buy'),settings.subtitleLanguage)
      node.lang=copy.lang
      set('affordable-text',copy.visible)
      set('affordable-detail',copy.announcement)
    }else{
      set('affordable-text','')
      set('affordable-detail','')
    }
    const control=id('savings-target')
    if(control && control.dataset.trade!==String(me.tradeValue||0)){
      const language=plannerLanguage(), es=language==='es'
      control.dataset.trade=String(me.tradeValue||0)
      for(const option of control.options)if(option.value){
        const name=shopItemName(option.value,es)
        const owned=me.tradeValue && me.primary?.id===option.value
        option.textContent=name+' · '+(owned?(es?'En tu equipo':'Owned'):
          returnCredits(itemPrice(option.value,me.tradeValue),language)+' CR')
      }
    }
    if(control&&control.value!==savingsView.target)control.value=savingsView.target
  }

  function refreshSiegeRecap(es) {
    const region=id('siege-recap')
    if(!region)return
    const last=state.siegeReports?.at(-1)
    region.hidden=!last
    id('recap-jump').hidden=!last
    if(!last)return
    const stamp=[state.matchId,me.team,last.wave,state.siegeReports.length,es].join('/')
    if(region.dataset.report===stamp)return
    region.dataset.report=stamp
    region.innerHTML=siegeComparisons(state,me.team,es,true).map(siegeCard).join('')
  }
  function siegeCard(report){
    const {title,arrival,lines,note}=report
    return `<article class="siege-card"><strong>${esc(title)}</strong>
      ${arrival?`<span class="siege-arrival">${esc(arrival)}</span>`:''}
      ${lines.map(line=>`<div><b>${esc(line.label)}</b><span>${esc(line.hp)}</span>${line.open?`<span class="siege-open">${esc(line.open)}</span>`:''}</div>`).join('')}
      ${note?`<em>${esc(note)}</em>`:''}</article>`
  }
  // Update labels and button state in place, keeping the focused purchase control
  // mounted while the authoritative wallet, tower pad status or inventory changes.
  function refreshBuy() {
    if (panel !== 'buy' || !id('buy-cash')) return
    showTalents(id('panel-body'),state,me,settings.subtitleLanguage,choice=>action('talent',choice),primaryKey('tool'))
    showAid(id('panel-body'),state,me,settings.subtitleLanguage,order=>action('fieldAid',order),!!pendingBuy)
    const view=counterView(state,me), fountain=view==='fountain'
    const language = plannerLanguage(), es = language === 'es'
    const counter=id('fountain-shop') || id('away-shop')
    if (view !== (counter?.dataset.view ?? '') ||
        (counter ?? id('armory-catalog')).lang !== language) {
      const active = document.activeElement
      const recover = id('panel-body').contains(active)
      drawPanel()
      if (recover && !active.isConnected && document.activeElement === document.body) {
        id('modal').querySelector('.modal-head button').focus({ preventScroll:true })
      }
      return
    }
    const range = state.mode === 'range',
      dead = me.hp <= 0,
      reforming = dead && me.reviveAt > state.time
    const stoppedAssembly = state.phase === 'assembly' && (state.paused || state.waitingFor > 0)
    const window = buyWindow(state,me)
    lastArmoryWindow = window
    lastArmoryWallet = me.credits
    const available = ['range','fountain','reinforcement'].includes(window)
    const returnArmory = window === 'reinforcement' && me.respawnAt > 0
    const modalBox = id('modal').querySelector('.modalbox')
    const focused = returnControlFocus(modalBox)
    arrangeReturnArmory(id, returnArmory)
    modalBox.lang = fountain ? settings.subtitleLanguage : language
    const levelTitle = counter && id('hero-talents')?.hidden === false
      ? (es?'Niveles y talentos':'Levels & talents') : ''
    if (!fountain) {
      id('panel-title').lang = language
      set('panel-title', levelTitle || (reforming ? (es?'Reforma de la Égida':'Aegis reform') :
        dead ? (es?'Armería de refuerzo':'Reinforcement armory') :
        range ? (es?'Armería de práctica':'Practice armory') : (es?'Planificar equipo':'Equipment planner')))
    }
    refreshSavings()
    const cost = range ? 0 : basket.reduce((n, k) => n + itemPrice(k,me.tradeValue), 0)
    if (!counter) set('buy-cash', returnCredits(me.credits,language))
    const location = stoppedAssembly
        ? (state.paused ? (es?'Elige equipo. La armería se abre al reanudar la partida.':'Choose equipment now. Purchases open when the host resumes.') : (es?'Elige equipo. La armería se abre al completarse las escuadras.':'Choose equipment now. Purchases open when both squads are full.'))
        : reforming
        ? AEGIS_ARMORY_LOCK
        : range
        ? 'All chassis and utility are free in the range.'
        : dead
          ? (me.queuedBuy?.length ? (es?'Pedido para el refuerzo · ':'Queued for reinforcement · ') + me.queuedBuy.map(k=>shopItemName(k,es)||k).join(', ') : (es?'Elige equipo para tu próximo refuerzo.':'Queue equipment for your next deployment.'))
          : available
            ? 'Select equipment to purchase at the fountain.'
            : window === 'field'
              ? fieldArmoryGuidance(state, me, fieldAction('recall'),language)
              : state.result || state.phase === 'ended' ? (es?'Partida terminada.':'Match complete.') : (es?'Armería cerrada durante la pausa.':'Armory closed while play is paused.')
    const shortfall = cost - me.credits
    if (id('field-budget')) set('buy-location',location)
    const trade=basket.reduce((n,k)=>n+(WEAPONS[k]||UTILITIES[k]).price,0)-cost
    if (!counter) set('buy-location', (trade>0&&!range ? (es?'Canje · −':'Trade-in · −')+returnCredits(trade,language)+' CR' : location) + (shortfall > 0 && !reforming && !stoppedAssembly
      ? (es?' Faltan '+returnCredits(shortfall,language)+' CR.':' Need ' + currency(shortfall) + ' more CR for this selection.') : ''))
    show('reform-armory', reforming)
    if (reforming) {
      const retained=state.variant==='ancient-assault'&&me.primary?.id
      set('reform-loadout', retained ? (es?'Égida · 50 de salud y conservas el arma principal.':'Aegis reform · 50 HP, primary retained.') :
        (es?'La Égida te devuelve a la marca tras 3 s con 50 de salud y pistola de servicio (15/60).':'Aegis reform · 50 HP and Service pistol.'))
      const reformBuyback=me.buybackOffer?(es?' La recompra no está disponible.':' Buyback is unavailable during reform.'):''
      set('reform-orders', (es?'Sin coste. No se eligen puesto, equipo ni préstamo. Podrás hacer pedidos en tu fuente o tras la próxima muerte sin Égida.':'Equipment orders reopen at your fountain or on your next ordinary death.')+reformBuyback)
    }
    if (!counter) show('buy-location', !reforming)
    show('purchase-info', !reforming)
    const loanMessage=!pendingBuy&&fountainLoanFeedback(state,me,fountainClaim,settings.subtitleLanguage)
    set('purchase-info', loanMessage || (counter || returnArmory ? fountainStatus.text(pendingBuy,settings.subtitleLanguage) : lastBuy))
    set(
      'buy-squad',
      state.players
        .filter((p) => p.team === me.team)
        .map((p) => p.name + ' · ' + (shopItemName(p.weapon,es) || shopItemName('pistol',es)))
        .join('\n'),
    )
    for (const control of id('panel-body').querySelectorAll('button[data-item]')) {
      control.disabled = reforming || !!pendingBuy
      const item=control.dataset.item, weapon=WEAPONS[item], price=itemPrice(item,me.tradeValue)
      const equipped=weapon?me[weapon.slot]?.id===item&&!me[weapon.slot].loan:me.utility?.includes(item)||me.utility?.length>=2
      if(!counter && !range){
        const cell=control.querySelector('.cost')
        const held=weapon?.slot==='primary' && equipped && me.tradeValue
        const amount=held?(es?'En tu equipo':'Owned'):returnCredits(price,language)
        if(cell.textContent!==amount)cell.textContent=amount
        if(held && !basket.includes(item))control.disabled=true
      }
      control.dataset.affordable=String(available&&!equipped&&(range||me.credits>=price))
      control.dataset.savingFor=String(item===savingsView.target)
      const selected = basket.includes(control.dataset.item)
      control.classList.toggle('selected', selected)
      control.setAttribute('aria-pressed', String(selected))
    }
    const buy = id('panel-body').querySelector('[data-press=buy]')
    id('panel-body').querySelector('[data-press=refund]').disabled = stoppedAssembly || reforming || !!pendingBuy
    const cancelReservation=returnArmory && me.reservedBuy && !basket.length
    buy.disabled = stoppedAssembly || pendingBuy || (!basket.length && !cancelReservation) || cost > me.credits || !available
    const label = cancelReservation && !pendingBuy ? (es?'Cancelar reserva':'Cancel reservation') :
      returnArmory && !pendingBuy && !basket.length ? (es?'Hacer pedido':'Queue order') :
      reforming ? (es?'En reforma':'Reforming') : (pendingBuy ? (es?'Pendiente':'Pending') : dead ? (es?'Pedir':'Queue') : (es?'Comprar':'Purchase')) + ' · ' + returnCredits(cost,language)
    if (!counter && buy.textContent !== label) buy.textContent = label
    const loanButton = id('panel-body').querySelector('[data-press=loan]')
    // Hiding the pressed button makes the browser focus the document. Remember
    // the reason for that focus loss even if income arrives before the refusal.
    if (fountainClaim?.control === loanButton && document.activeElement === loanButton)
      fountainClaim.hadFocus = true
    const claiming = awaitingFountainLoan(state,me,fountainClaim)
    loanButton.disabled = !!pendingBuy || claiming
    loanButton.hidden = !canBorrowAtFountain(state,me)
    if (claiming) loanButton.setAttribute('aria-busy','true')
    else loanButton.removeAttribute('aria-busy')
    if (counter) {
      counter.toggleAttribute('data-submitting',Boolean(pendingBuy))
      id('panel-title').lang = es ? 'es' : 'en'
      if(fountain)set('panel-title', levelTitle || (es ? 'Armería de la fuente' : 'Fountain armory'))
      set('panel-tag', teams[me.team])
      counter.style.setProperty('--shop-scale', settings.hudScale)
      let focusCompact = false
      if (loanMessage && !fountainClaim.presented) {
        fountainClaim.presented = true
        const active = document.activeElement
        focusCompact = fountainClaim.control === loanButton && document.hasFocus() &&
          (active === loanButton || (active === document.body && fountainClaim.hadFocus))
      }
      refreshFountainShop(id,state,me,basket,savingsView.target,cost,pendingBuy,stoppedAssembly || !available,settings.subtitleLanguage,focusCompact)
    }
    refreshReinforcement()
    restoreReturnFocus(modalBox, focused)
  }
  let padTimer = 0, padRefreshAt = null
  function schedulePadRefresh(plan) {
    const at = plan?.nextChangeAt ?? null
    if (at === padRefreshAt) return
    clearTimeout(padTimer)
    padRefreshAt = at
    if (!Number.isFinite(at)) return
    // A held-open planner must cross the deadline even between two publications.
    padTimer = setTimeout(() => {
      padRefreshAt = null
      if (isPlaying && state && me?.hp <= 0) update(state,me.id)
    }, Math.max(0, Math.ceil(at - performance.now())))
  }
  function currentPadPlan(now = performance.now()) {
    return callbacks.returnPadPlan?.(state,me,settings.subtitleLanguage,now) ?? null
  }
  function refreshReinforcement() {
    if (panel !== 'buy' || !id('buy-pads')) return
    const language=settings.subtitleLanguage
    const modalBox = id('modal').querySelector('.modalbox')
    const focused = returnControlFocus(modalBox)
    const loan = reinforcementLoan(me, state.time,language)
    show('reinforcement-loan', !!loan)
    if (loan) {
      set('loan-election-status', loan.text)
      show('loan-choices', loan.choosing)
      show('loan-terms', loan.choosing)
      if (loan.choosing) for (const button of id('loan-choices').querySelectorAll('[data-loan-election]')) {
        const pressed = String(button.dataset.loanElection === loan.selected)
        if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed)
      }
    }
    const choosing = me.hp <= 0 && !(me.reviveAt > state.time)
    buyback.update(state,me,{es:language==='es',open:choosing,order:!!pendingBuy,
      connected:callbacks.teamOrdersReady?.(performance.now())!==false})
    if (id('return-order-bar')?.hidden === false) {
      const code = keyList('buy').find(code=>code && !/^(Mouse|Tab$|Space$|Enter$)/.test(code))
      updateReturnPresentation(id, set, me, state.time, basket, pendingBuy, code ? keyName(code) : '',language)
    }
    // The living fountain counter owns the full dialog. The HUD already
    // carries the arrival receipt when the player returns to the field.
    const visible = choosing || (!id('fountain-shop') && recentReturn(state, me))
    show('buy-pads', visible)
    if (!visible) { restoreReturnFocus(modalBox, focused); return }
    const paid=choosing&&me.buyback&&me.buyback.death===me.deaths
    show('pad-choices', choosing&&!paid)
    id('buy-pads').lang=language
    set('return-pads-title',language==='es'?'Puesto de refuerzo':'Reinforcement pad')
    const plan = choosing ? currentPadPlan() : null
    set('reinforcement-status', paid ? (language==='es'?'Fuente fijada para este regreso.':'Fountain locked for this return.') :
      choosing ? plannerPadStatus(me,plan,language) : reinforcementText(me.reinforcement,language))
    const destination = me.reinforcement?.destination || 'fountain'
    for (const button of id('pad-choices').querySelectorAll('[data-pad]')) {
      const lane = button.dataset.pad, label=padName(lane,language)
      button.hidden = lane !== 'fountain' && !orderLanes(state).includes(lane)
      if (button.textContent !== label) button.textContent=label
      button.disabled = !(lane === 'fountain' ? plan?.fountain : plan?.lanes.includes(lane))
      button.toggleAttribute('data-pad-pressure',plan?.hit?.lane === lane)
      if (button.disabled && button === focused) id('reinforcement-status').focus({preventScroll:true})
      const pressed = String(lane === destination)
      if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed)
    }
    restoreReturnFocus(modalBox, focused)
  }
  const mutedVoice = new Set(),
    mutedText = new Set(),
    blocked = new Set(),
    history = []
  let currentReport = ''
  const editor=createBindingEditor({
    get:()=>settings.binds,language:()=>settings.subtitleLanguage,keyName,esc,
    save:binds=>{settings.binds=binds;save('settings',settings);syncSettings()}
  })
  const keyList = (k) => (Array.isArray(settings.binds[k]) ? settings.binds[k] : [settings.binds[k]])
  const primaryKey = (k) => keyName(keyList(k)[0])
  const fieldAction = k => callbacks.isTouch?.() ? touchLabel(k,settings.subtitleLanguage==='es')??primaryKey(k) : primaryKey(k)
  const button = (text, attrs = '') => '<button class="secondary" ' + attrs + '>' + text + '</button>'
  function assemblyRoles() {
    return state && state.time < 0 && state.phase !== 'ended' && ['private','unranked'].includes(state.mode)
  }
  function updateRoleControls() {
    const group = id('role-controls')
    if (!group) return
    group.hidden = !assemblyRoles()
    if (group.hidden) return
    const allies = state.players.filter(p => p.team === me.team && p.id !== me.id && p.connected && !p.bot)
    const offer = state.roleOffer
    let content
    if (offer) {
      const incoming = offer.to === me.id
      const other = allies.find(p => p.id === (incoming ? offer.from : offer.to))
      if (!other) return
      const name = esc(other.name), role = esc(cap(other.role))
      const response = (action, label) => button(label, 'data-role-swap="' + action + '" data-offer="' + esc(offer.id) + '"')
      content = '<p class="copy">' + (incoming ? name + ' offers you ' + role + ' in exchange for ' + cap(me.role) + '.' : 'Offered ' + cap(me.role) + ' to ' + name + ' for ' + role + '.') + '</p><div class="panel-actions">' +
        (incoming ? response('accept','Accept swap') + response('decline','Decline') : response('cancel','Cancel offer')) + '</div>'
    } else {
      content = '<p class="copy">Your role is ' + cap(me.role) + '. ' +
        (allies.length ? 'Choose a teammate to offer an exchange.' : 'Another human teammate can join to trade roles before the horn.') + '</p>' +
        allies.map(p => button('Offer swap · ' + esc(p.name) + ' / ' + esc(cap(p.role)), 'data-role-swap="offer" data-seat="' + esc(p.id) + '"')).join(' ')
    }
    if (group.lastContent !== content) {
      const focused = group.contains(document.activeElement)
      group.innerHTML = '<h3 class="panel-section">Assembly role swaps</h3>' + content
      group.lastContent = content
      if (focused) group.focus({preventScroll:true})
    }
  }
  const seatName = (pid) => state?.players.find((p) => p.id === pid)?.name ?? pid
  function cameraChoice() {
    const es = settings.subtitleLanguage === 'es'
    const overhead = document.documentElement.dataset.cameraPreference === 'overhead'
    const title = es ? 'Vista de juego' : 'Field view'
    const help=callbacks.isTouch?.()
      ? (es?'Primera persona · Desliza para mirar. Arrastra el gatillo para disparar. Vista elevada · Toca para disparar. Con dos dedos, arrastra para mover la vista, pellizca para ampliar o toca para centrar.':
        'First person · Swipe to look. Drag the trigger to fire. Overhead · Tap to shoot. With two fingers, drag to pan, pinch to zoom or tap to reset.')
      : overheadLookText(settings.binds,settings.subtitleLanguage,true)
    return `<fieldset class="camera-choice field-camera-choice" lang="${es ? 'es' : 'en'}">
      <legend class="camera-choice-title">${title}</legend>
      <label>${icon('cross')}<span>${es ? 'Primera persona' : 'First person'}</span><input type="radio" name="settings-camera" value="first-person" data-camera-view="first-person" ${overhead ? '' : 'checked'}></label>
      <label>${icon('map')}<span>${es ? 'Vista elevada' : 'Overhead'}</span><input type="radio" name="settings-camera" value="overhead" data-camera-view="overhead" ${overhead ? 'checked' : ''}></label>
      <details id="pause-arena-look"><summary>${es?'Controles de cámara':'Camera controls'}</summary>
        <small>${esc(help)}</small></details>
    </fieldset>`
  }
  function pauseTitle() {
    const es = settings.subtitleLanguage === 'es'
    if (state?.paused && isSoloMatch(state.mode)) return es ? 'Partida en pausa' : 'Match paused'
    return es ? 'Menú de la partida' : 'Match menu'
  }
  function drawPanel() {
    const headings = {
      pause: pauseTitle(),
      operators: 'Operators',
      help: 'Field manual',
      settings: settings.subtitleLanguage === 'es' ? 'Ajustes' : 'Settings',
      controls: settings.subtitleLanguage === 'es' ? 'Asignación de teclas' : 'Key bindings',
      scoreboard: settings.subtitleLanguage==='es'?'Estado de la partida':'Match overview',
      buy: 'Fountain armory',
      map: settings.subtitleLanguage === 'es' ? 'Mapa táctico' : 'Tactical map',
      result: 'After action',
      comms: 'Squad radio',
      report: 'Player report',
      pings: settings.subtitleLanguage === 'es' ? 'Señales del equipo' : 'Team signals',
      connection: settings.subtitleLanguage==='es'?'Servicio de partida':'Match service',
    }
    if (!headings[panel]) return
    const modalBox = id('modal').querySelector('.modalbox')
    const returnFocus = panel === 'buy' ? returnControlFocus(modalBox) : null
    const returnScroll = returnFocus ? id('panel-body').scrollTop : null
    modalBox.classList.remove('return-armory')
    modalBox.removeAttribute('lang')
    modalBox.removeAttribute('data-finish-entry')
    if(['pause','settings','controls','help','connection'].includes(panel)){
      modalBox.dataset.system=panel
      modalBox.lang=settings.subtitleLanguage
    }else delete modalBox.dataset.system
    modalBox.toggleAttribute('data-match-clock',isPlaying&&['settings','help','controls'].includes(panel))
    id('result-decision')?.remove()
    if (panel !== 'buy') { show('buy-pads', false); show('reform-armory', false) }
    id('panel-title').lang = modalBox.dataset.system || ['result','map','scoreboard'].includes(panel) ? settings.subtitleLanguage : 'en'
    if (panel === 'pause' && isSoloMatch(state.mode)) id('panel-title').setAttribute('aria-live','polite')
    else id('panel-title').removeAttribute('aria-live')
    set('panel-title', headings[panel])
    configurePanelClose(panel)
    const techDetails = isPlaying && (panel === 'connection' || panel === 'report')
    const privatePause = isPlaying && panel === 'pause' && state.mode === 'private'
    const roomCode = session.room || state?.room || ''
    let tag = ''
    if (techDetails) tag = [roomCode, state?.matchId].filter(Boolean).join(' / ')
    else if (privatePause && roomCode) tag = (settings.subtitleLanguage === 'es' ? 'Sala ' : 'Room ') + roomCode
    if(modalBox.dataset.system){
      tag=tag||'Ancient Siege'
      const es=settings.subtitleLanguage==='es'
      panelClose.dataset.systemLabel=panelParent(panel)?(es?'Atrás':'Back'):(es?'Cerrar':'Close')
    }else delete panelClose.dataset.systemLabel
    set('panel-tag', tag)
    if (panel !== 'map') show('map-life', false)
    systemClock()
    id('modal').querySelector('.modalbox').classList.toggle('narrow', ['pause', 'report', 'pings'].includes(panel))
    let html = ''
    if (panel === 'connection') {
      const es=settings.subtitleLanguage==='es',na=es?'No disponible':'Unavailable'
      html='<dl class="system-connection">'+[
        [es?'Región':'Region',region==='This server'&&es?'Este servidor':region],
        [es?'Servidor':'Host',location.host],
        [es?'Latencia medida':'Measured latency',latency==null?na:latency+' ms'],
        [es?'Versión de la partida':'Match version',build||na],
      ].map(([name,value])=>'<div><dt>'+name+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>'+
        menuBtn('probe',es?'Volver a medir':'Measure again')
    } else if (panel === 'operators') {
      modalBox.lang = settings.subtitleLanguage
      id('panel-title').lang = settings.subtitleLanguage
      const selection = !isPlaying && starter && !starter.buy.closest('form').hidden
        ? {...pref, mode:starter.entry().mode,variant:starter.entry().variant} : {...pref,variant:state?.variant}
      id('panel-title').innerHTML=profileHeading(selection.mode==='unranked',settings.subtitleLanguage==='es')
      html = operatorPicker(selection, roleData, settings.subtitleLanguage, esc, icon,{tool:primaryKey('tool'),buy:primaryKey('buy')})
    } else if (panel === 'help') {
      const lang=settings.subtitleLanguage
      modalBox.lang=id('panel-title').lang=lang
      set('panel-title',lang==='es'?'Manual de campo':'Field manual')
      html=fieldManual({variant:isPlaying?state?.variant:starter?.entry()?.variant,
        singleLane:isPlaying?state?.singleLane:starter?.entry()?.singleLane,
        mode:isPlaying?state?.mode:null,touch:callbacks.isTouch?.()??matchMedia('(pointer:coarse)').matches,
        invited:!!starter?.entry()?.room,playing:isPlaying,lang,binds:settings.binds,holdCrouch:settings.holdCrouch,primaryKey:fieldAction,icon,topic:manualTopic})
    } else if (panel === 'settings') {
      const label = settings.subtitleLanguage === 'es' ? 'Asignación de teclas' : 'Key bindings'
      html = settingsPanel(settings, settingsGroup, cameraChoice(), panelBtn('controls', label, 'keyboard'))
    } else if (panel === 'controls') {
      html=editor.render()
    } else if (panel === 'scoreboard') {
      const es=settings.subtitleLanguage==='es'
      const radio=assemblyRoles()?(es?'Radio y cambios de rol':'Squad radio & role swaps'):(es?'Radio de equipo':'Squad radio')
      if(state.duel)set('panel-title',es?'Duelo del río':'River Duel')
      html=state.duel?duelBoard(state,me,es,clock(matchClockValue(state))):matchBoard(state,me,es,[0,1].map(t=>overviewRoster(state,me,t,es)),
        localPlay?button(es?'Señales':'Pings','data-panel="pings"'):button(radio,'data-panel="comms"'),goalLine(nextPush.current(state,me),es)+lossHistory.board(me.team,es,lossHistory.mark(state,me)&&keyList('map').length?primaryKey('map'):'')+(towerRaceBreakdown(state.towerRace,settings.subtitleLanguage,state.singleLane)||classicScore(state,es)),clock(matchClockValue(state)))
    }
    else if (panel === 'map') {
      const wisdom = state.wisdomSnapshot
      const mapLang = settings.subtitleLanguage === 'es' ? 'es' : 'en'
      const es = mapLang === 'es'
      const waypoint = `<label class="form-line recovery-route" lang="${mapLang}"><span>${es?'Destino':'Waypoint'}</span><select id="route-target" class="inline-input" aria-describedby="route-readout map-supply-guide"><option value="auto">${es?'Reabastecimiento automático':'Automatic resupply'}</option><option value="fountain">${es?'Tu fuente · Curación y compras':'Home fountain · Heal and buy'}</option><option data-camp-waypoint="small" disabled hidden></option><option data-camp-waypoint="medium" disabled hidden></option>${state.variant==='ancient-assault'?'<option data-camp-waypoint="hard" disabled hidden></option><option data-camp-waypoint="ancient" disabled hidden></option>':''}${supplyPlinths.map(p=>'<option value="supply:'+esc(p.id)+'">'+esc(supplyName(p,mapLang))+'</option>').join('')}${(state.field??[]).filter(s=>s.kind==='site'&&s.type==='watcher').map(s=>'<option value="watcher:'+esc(s.id)+'">'+esc(watcherName(s.name||s.id,settings.subtitleLanguage))+'</option>').join('')}</select></label><p class="copy" id="route-readout" lang="${mapLang}" hidden></p>`
      html = `<div class="tactical-board" lang="${mapLang}" data-team="${me.team}" style="--map-scale:${settings.hudScale}">
        <div class="map-atlas">
          <div class="legend"><span><b aria-hidden="true">▲</b> <span id="map-perspective">${esc(mapPerspective(displayedOperator(),es))}</span></span>
            <span class="rad-legend">Radiant</span><span class="dire-legend">Dire</span>${state.mode==='practice'&&state.variant==='ancient-assault'?'<button type="button" id="map-pace" hidden></button>':''}<time id="map-time"  role="timer" aria-live="off"></time></div>
          <div class="map-surface">
            <canvas class="tactical-map" id="big-map" lang="${mapLang}" aria-details="map-fuses" aria-label="${es?'Mapa táctico con carriles, estructuras, aliados y avistamientos compartidos':'Tactical map showing lanes, structures, allies and shared sightings'}"></canvas>
            <i id="map-post-preview" aria-hidden="true" hidden></i>
          </div>
          <div id="map-link" role="status"></div><div id="map-command-preview"></div>
        </div>
        <div class="tactical-side">
          <p class="map-lesson" id="map-lesson" hidden></p>
          ${preparationPanel(true,es)}
          ${mapOrders(es,state)}
          ${bellPanel()}
          <details class="map-history"><summary>${es?'Balance del asedio':'Siege recap'}</summary>
            <section id="siege-recap" tabindex="-1" aria-label="${es?'Balance del asedio':'Siege recap'}" hidden></section>
          </details>
          <div class="map-tools"><div class="panel-actions">${button(es?'Señales del equipo':'Team pings', 'data-panel="pings"')}${button(es?'Siguiente aliado':'Follow next teammate', 'id="map-follow" data-press="spectate"'+(me.hp>0?' hidden':''))}</div>
          <p class="copy" id="map-patient" hidden></p>
          ${waypoint}
          <ul id="map-fuses" lang="${mapLang}" aria-label="${es?'Temporizadores de los Ancestros armados':'Armed Ancient timers'}" hidden><li data-fuse-team="0" hidden><span></span> <span role="timer" aria-live="off"></span></li><li data-fuse-team="1" hidden><span></span> <span role="timer" aria-live="off"></span></li></ul><div class="map-roshan" id="map-roshan" lang="${mapLang}" hidden></div><div class="map-roshan" id="map-chasm" lang="${mapLang}" hidden></div>
          ${wisdom ? '<p class="copy">'+(es?'Informe de sabiduría disponible':'Wisdom snapshot available')+'</p>' : ''}
          <details class="map-key"><summary>${es?'Símbolos':'Map key'}</summary>
            <div id="map-supply-guide" class="map-supply-guide">
              <span><b>▣</b> ${es?'Suministros · Toca para recoger munición':'Supply · Touch for ammo'}</span>
              <span><b>◎</b> ${es?'Fuente · Cura y compra a 7 m':'Fountain · Heal and buy within 7 m'}</span>
              <span><b>△</b> ${es?'Tiendas · Solo referencias':'Shops · Landmarks only'}</span>
              ${state.variant==='ancient-assault'
                ? '<span><b>⚑</b> '+(es?'Desde 1:00, despeja campamentos para reforzar la infantería del carril cercano.':'From 1:00, clear camps to boost melee creeps in the nearest lane.')+'</span>'
                : '<span><b>●</b> '+(es?'Campamento · Pasa el cursor para ver la recompensa':'Camp · Hover for rewards')+'</span>'}
              <span><b>»</b> ${es?'Frente de oleada visible':'Sighted wave front'}</span>
              <span><b>◇</b> ${es?'Ancestro':'Ancient'}</span>
              <span><b>□</b> ${es?'Torre vulnerable':'Exposed tower'}</span>
              <span><b>T1–T3</b> ${es?'Torres del carril, de fuera hacia la base. T4 marca una torre interior.':'Lane towers, from the outer edge toward the base. T4 marks an inner tower.'}</span>
              <span><b>×</b> ${es?'Torre caída. En la barra del carril, tu equipo ya no tiene torres en ese carril.':'Fallen tower. On a lane bar, your team has lost all its towers in that lane.'}</span>
              <span>${es?'Las barras van de Radiant a Dire. Los rombos marcan los frentes de oleada conocidos.':'Lane bars run from Radiant to Dire. Diamonds mark known wave fronts.'}</span>
              <span>${es?'El color estima el control según las torres en pie.':'Lane colors estimate control from standing towers.'}</span>
            </div>
          </details>
        </div></div></div>`
    } else if (panel === 'buy') html = buyPanel()
    else if (panel === 'pause') {
      const es = settings.subtitleLanguage === 'es'
      const host = state.isHost && state.mode !== 'unranked'
      const recovery = mouseMode === 'blocked'
        ? '<div class="field-pause-recovery"><p class="copy" id="capture-status" role="status">' +
          (es ? 'El navegador bloqueó el puntero. Reintenta con Reanudar o apunta con Alt + arrastre izquierdo.'
              : 'Mouse capture blocked. Retry Resume or aim with Alt + left drag.') + '</p>' +
          menuBtn('dragLook', es ? 'Apuntar al arrastrar' : 'Use drag to aim') + '</div>'
        : mouseMode === 'drag' ? '<div class="field-pause-recovery"><p class="copy">'+
          (es?'Alt + arrastrar para mirar. Clic para disparar.':'Alt + drag to look. Click to fire.')+'</p>'+
          menuBtn('retryCapture', es ? 'Capturar el puntero' : 'Try mouse capture')+'</div>' : ''
      html = `<div class="field-pause" lang="${es ? 'es' : 'en'}">
        <div class="field-pause-state">
          <div id="match-status"><strong id="match-running" role="status"></strong><span id="match-place"></span> <span id="match-return" hidden></span></div>
          ${host && state.mode === 'private' ? '<button type="button" class="secondary" data-press="pause" id="host-pause-control"></button>' : ''}
        </div>
        <div class="pause-columns">
        <div class="field-pause-links">
          ${state.duel ? '' : panelBtn('buy', es ? 'Armería' : 'Armory', 'rifle')}
          ${state.duel ? '' : panelBtn('map', es ? 'Mapa táctico' : 'Tactical map', 'map')}
          ${state.duel ? '' : localPlay ? panelBtn('pings', es ? 'Señales' : 'Tactical pings', 'flag') : panelBtn('comms', es ? 'Radio de equipo' : 'Squad radio', 'radio')}
          ${panelBtn('settings', es ? 'Ajustes' : 'Settings', 'settings')}
          ${panelBtn('help', es ? 'Manual de campo' : 'Field manual', 'book')}
        </div>
        <div class="pause-view">${cameraChoice()}${recovery}</div>
        </div>
        ${localPlay ? '<p class="copy local-note">'+(es?'La partida termina al cerrar o recargar esta pestaña.':'Closing or reloading this tab ends the match.')+'</p>' : ''}
        ${uiState.session?.savedInTab === false ? '<p class="copy" id="seat-storage-warning" role="status">' + (es?'Esta pestaña no puede guardar tu plaza. Déjala abierta y no actualices la página.':seatStorageNotice) + '</p>' : ''}
        <div class="field-pause-footer">
          <details class="field-pause-details"><summary>${es ? 'Más opciones' : 'More options'}</summary>
            <p class="copy">${esc(state.room || session.room)} · ${esc(teams[me.team])} · ${esc(state.mapRevision)}<br>
              <span id="pause-clock"></span> · <span id="pause-fps"></span> · <span id="pause-latency"></span></p>
            <div class="panel-actions">
              ${state.mode === 'private' ? menuBtn('copy-invite', es ? 'Copiar invitación' : 'Copy invite link') : ''}
              ${host ? menuBtn('reset', es ? 'Reiniciar partida' : 'Reset match') : ''}
              ${state.mode === 'training' ? menuBtn('skipLesson', es ? 'Finalizar práctica' : 'Finish drill') : ''}
              ${state.mode === 'unranked' ? menuBtn('forfeit', es ? 'Votar rendición' : 'Vote forfeit') : ''}
            </div>
          </details>
          ${menuBtn('leave', es ? 'Salir de la partida' : 'Leave match')}
        </div>
      </div>`
    } else if (panel === 'pings') {
      const es = settings.subtitleLanguage === 'es'
      const signal = label => button(teamSignalLabel(label,null,es), 'data-ping="' + label + '"')
      const opening = state.phase === 'assembly'
      const signals = state.towerRace ? ['Danger','Rotate'] : state.variant === 'ancient-assault' ? ['Danger','Rotate','Roshan'] : ['Danger','Rotate','Plant','Defuse','Roshan']
      if(state.phase==='live')signals.push('Need ammo')
      html = (opening ? '<h3 class="panel-section" id="opening-lane-panel">' + (es ? 'Carril inicial' : 'Opening lane') +
        '</h3><div class="panel-grid">' + orderLanes(state).map(lane=>signal(laneLabel(lane,false)+' lane')).join('') + '</div>' : '') +
        '<div class="panel-grid">' + signals.map(signal).join('') + '</div>'
    } else if (panel === 'comms') {
      html = `<section id="role-controls" tabindex="-1" aria-live="polite" hidden></section><h3 class="panel-section">Team channel</h3><div id="chat-history" class="copy"></div><form id="chat-form" class="deploy-line"><input aria-label="Team chat message" autocomplete="off" class="inline-input" id="chat-text" maxlength="160" placeholder="Message teammates"><button class="secondary">Send</button></form><p class="copy">Voice <b id="voice-status">${esc(voiceState)}</b> · Hold ${esc(primaryKey('voice'))} to transmit.</p>
    <h3 class="panel-section">Player controls</h3><div class="responsive-scroll"><table class="team-table"><thead><tr><th>Operator</th><th>Voice</th><th>Text</th><th>Contact</th><th>Report</th></tr></thead><tbody>${state.players
      .filter((p) => p.id !== me.id)
      .map(
        (p) =>
          `<tr><td id="control-name-${esc(p.id)}">${esc(p.name)}</td>${[
            ['muteVoice', mutedVoice],
            ['muteText', mutedText],
            ['block', blocked],
          ]
            .map(
              ([k, set]) =>
                `<td><button data-user-action="${k}" data-seat="${esc(p.id)}">${k === 'block' ? (set.has(p.id) ? 'Blocked' : 'Block') : set.has(p.id) ? 'Unmute' : 'Mute'}</button></td>`,
            )
            .join('')}<td><button data-user-action="report" data-seat="${esc(p.id)}">Report</button></td></tr>`,
      )
      .join(
        '',
      )}</tbody></table></div><div class="panel-actions">${button('Tactical pings', 'data-panel="pings"')}${menuBtn('support', 'Report history & appeals')}</div>`
    } else if (panel === 'report') {
      html = `<form id="report-form"><p class="copy">Attach a report about ${esc(seatName(currentReport))} to match ${esc(state.matchId)}.</p><label class="form-line">Reason<input aria-label="Report reason" id="report-reason" maxlength="120" required></label><div class="panel-actions"><button class="primary">Send report</button></div></form>`
    } else if (panel === 'result') {
      const es = settings.subtitleLanguage === 'es', lang = es ? 'es' : 'en'
      const recap = id('result-recap')
      const recapOpen = recap?.open && recap.dataset.match === state.matchId
      const beat = resultBeat(state, me, history, lang, resultParticipant)
      set('panel-title', beat.title)
      set('panel-tag', teams[me.team]+'   ·   '+clock(beat.time))
      const decision=document.createElement('p')
      decision.id='result-decision'
      decision.lang=lang
      decision.textContent=beat.headline
      id('panel-title').after(decision)
      modalBox.lang=lang
      html = state.duel ? `<div class="result-record" lang="${lang}" data-outcome="${beat.outcome}" data-team="${me.team}" tabindex="0">
        <section id="result-beat" aria-labelledby="result-decision">${duelReview(state.duel,me.team,es)}</section>
      </div>${resultActions(state,es)}` : `<div class="result-record" lang="${lang}" data-outcome="${beat.outcome}" data-team="${me.team}" tabindex="0" role="region" aria-label="${es ? 'Resumen y cronología de la partida' : 'Match record and timeline'}">
        ${resultOverview(state,me,beat,es,{esc,clock,icon})}${towerRaceBreakdown(state.towerRace,lang,state.singleLane)}
        ${laneRecord(state,me,es,clock,nextPush.current(state,me))}
        <div class="result-details"><details id="result-recap" data-match="${esc(state.matchId)}"${recapOpen ? ' open' : ''}>
          <summary data-result-recap>${es ? 'Equipo y cronología' : 'Squad &amp; timeline'}</summary>
          ${teamTable(me.team, es)}
          ${bellRecap(state.bellHistory,me,es)}
          ${buybackRecap(state,me,es)}
          ${siegeComparisons(state,me.team,es).map(siegeCard).join('')}
        <h3 class="panel-section">${es ? 'Cronología de la partida' : 'Match timeline'}</h3>
        <ol class="event-log" lang="${lang}">${history.slice(-70).map(e => '<li><time>'+clock(e.t)+'</time>'+esc(es ? e.spanish : e.label)+'</li>').join('')}</ol></details>
        ${localPlay?'':`<details id="result-more"><summary>${es ? 'Jugadores y denuncias' : 'Players &amp; reports'}</summary><div class="panel-actions">${menuBtn('support', es ? 'Denuncias y apelaciones' : 'Report history & appeals')}${button(es ? 'Controles de jugadores' : 'Player controls', 'data-panel="comms"')}</div></details>`}</div>
      </div>${resultActions(state, es)}`
    }
    const body = id('panel-body'),
      active = document.activeElement
    const previousFocus = !returnFocus && body.contains(active) ? Object.entries(active.dataset) : null
    const preview = panel==='operators' && body.querySelector('.hero-book input:checked')?.id
    // A held board refreshes twice a second. Keep keyboard focus and the
    // reader's place when the totals change, and leave unchanged rows alone.
    const sameBoard=panel==='scoreboard'&&body.firstElementChild?.classList.contains('match-board')
    if(sameBoard&&body.lastBoard===html)return
    const scroll=sameBoard?modalBox.scrollTop:0
    body.lastBoard=panel==='scoreboard'?html:null
    if(sameBoard){
      refreshBoard(body.firstElementChild,html)
      modalBox.scrollTop=scroll
    }else body.innerHTML = html
    if(panel==='result'){
      for(const details of body.querySelectorAll('.result-details details')){
        details.addEventListener('toggle',()=>{
          if(details.open&&details.firstElementChild===document.activeElement)
            details.firstElementChild.scrollIntoView({block:'start'})
        })
      }
    }
    if(panel==='settings')previewCaptions(body,settings)
    if(panel==='controls')editor.mount(body)
    if(panel==='help')wireFieldManual(body,topic=>{manualTopic=topic})
    if(preview && id(preview))id(preview).checked=true
    if(panel==='buy' && state.variant==='loadout' && me?.matchXp){
      const host=body.querySelector('.fountain-services')??body.querySelector('#armory-services')??body
      mountMatchXp(host,settings.subtitleLanguage,choice=>action('matchXp',{xpChoice:choice,xpGrant:me.matchXp.nextGrant}))
      showMatchXp(id('match-xp-hud'),id('loadout-xp'),state,me,primaryKey('buy'),settings.subtitleLanguage)
    }
    if (previousFocus?.length) {
      const next = [...body.querySelectorAll('button,input,select,summary[data-result-recap]')].find((control) =>
        previousFocus.every(([key, value]) => control.dataset[key] === value),
      )
      if (next && !next.disabled) next.focus({ preventScroll: true })
    }
    if (panel === 'buy'||panel === 'map') refreshSquadBuys()
    if (panel === 'map') {
      refreshSiegeRecap(settings.subtitleLanguage==='es')
      for(const button of id('map-orders').querySelectorAll('[data-my-road]')){
        button.onclick=()=>action('personalRoad',button.dataset.myRoad)
      }
      bindMapOrders(id('big-map'),id('map-orders'),settings.subtitleLanguage==='es',camp=>{
        chooseWaypoint(selectedRoute===camp.id?'auto':camp.id)
      })
      bindOrderLink(id('map-orders'),()=>callbacks.teamOrdersReady?.(performance.now())!==false,settings.subtitleLanguage==='es')
      id('recap-jump').onclick=event=>{
        event.stopPropagation()
        const region=id('siege-recap')
        region.closest('details').open=true
        region.focus({preventScroll:true})
        region.scrollIntoView({block:'nearest'})
      }
      const pace=id('map-pace')
      if(pace)pace.onclick=()=>action('mapPace')
      syncMapPace(settings.subtitleLanguage==='es',performance.now())
      bindBell(id('river-bell'),action,()=>callbacks.teamOrdersReady?.(performance.now())!==false)
      syncBell(id('river-bell'),state,me,settings.subtitleLanguage==='es',callbacks.teamOrdersReady?.(performance.now())!==false)
      syncMapOrders(id('map-orders'),state,me,settings.subtitleLanguage==='es',callbacks.laneTravel,keyList('followLane').length&&primaryKey('followLane'))
      id('route-target').value=selectedRoute
      refreshRecovery()
      renderMapRoute(state.towerRace?null:roshanRouteText(state.roshan,settings.subtitleLanguage))
      tacticalMap(id('big-map'), tacticalState(), displayedOperator(), true, false, settings.subtitleLanguage,mapRecovery?.route,true,fountainMapPressure(),lossHistory.mark(state,me))
    }
    if (panel === 'pause') {
      updateHostPause()
      updateDiagnostics(uiState.fps, uiState.ping)
    }
    if (panel === 'buy') {
      refreshBuy()
      if (returnScroll !== null && modalBox.classList.contains('return-armory')) body.scrollTop = returnScroll
      restoreReturnFocus(modalBox, returnFocus)
    }
    if (panel === 'comms') { updateChat(); updateRoleControls(); for (const p of state.players) set('control-name-' + p.id, p.name) }
  }
  function updateChat() {
    const el = id('chat-history')
    if (!el) return
    const lines = (state.chat || []).filter((m) => !mutedText.has(m.actor) && !blocked.has(m.actor)).slice(-10)
    el.innerHTML = lines.length
      ? lines.map((m) => '<div><b>' + esc(m.name) + '</b> &nbsp;' + esc(m.text) + '</div>').join('')
      : 'No team messages yet.'
  }
  function panelParent(type) {
    if (state?.result) return ''
    if (pauseParents.length) return pauseParents.at(-1)
    if (type === 'settings' && isPlaying) return 'pause'
    return ''
  }
  function backToPause() {
    const parent = panelParent(panel)
    if (!parent) return false
    const child = panel
    pauseParents.pop()
    openPanel(parent, true)
    const selector = child === 'report' && parent === 'comms'
      ? '[data-user-action="report"][data-seat="' + currentReport + '"]'
      : '[data-panel="' + child + '"]'
    const opener = id('panel-body').querySelector(selector)
    if (opener) {
      const disclosure = opener.closest('details')
      if (disclosure) disclosure.open = true
      opener.focus()
    }
    return true
  }
  function selectSettingsGroup(group) {
    settingsGroup = group
    const body = id('panel-body')
    for (const tab of body.querySelectorAll('[data-pref-tab]')) {
      const current = tab.dataset.prefTab === group
      tab.setAttribute('aria-selected', String(current))
      tab.tabIndex = current ? 0 : -1
      id(tab.getAttribute('aria-controls')).hidden = !current
      if (current) tab.focus({preventScroll:true})
    }
  }
  window.addEventListener('blur',()=>{if(panel==='controls')editor.cancel(false)})
  const consumedKeys = new Set()
  window.addEventListener('keyup', event => consumedKeys.delete(event.code), true)
  window.addEventListener('blur', () => consumedKeys.clear())
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.repeat && consumedKeys.has(e.code)) {
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      if (e.target.closest?.('.result-actions button,[data-buyback-action]') && ['Enter','NumpadEnter','Space'].includes(e.code)) consumedKeys.add(e.code)
      // The fixed rematch buttons sit outside the scrollable match report.
      if (panel === 'result' && (e.key === 'PageDown' || e.key === 'PageUp') &&
          !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && e.target.closest?.('.result-actions')) {
        const record = id('panel-body').querySelector('.result-record')
        if (record && record.scrollHeight > record.clientHeight) {
          record.scrollTop += (e.key === 'PageDown' ? 1 : -1) * Math.ceil(record.clientHeight * .9)
          e.preventDefault()
          e.stopImmediatePropagation()
          return
        }
      }
      // Keep focus in the top dialog when the next native Tab would leave the page.
      const native = e.target.closest?.('dialog[open]') ??
        (e.code === 'Tab' && e.target === document.body ? [...document.querySelectorAll('dialog[open]')].at(-1) : null)
      if (native) {
        if (e.code === 'Tab') {
          const controls = [...native.querySelectorAll('button,input,select,textarea,a[href],[tabindex]')]
            .filter(el => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length > 0)
          const edge = e.shiftKey ? controls[0] : controls.at(-1)
          if (controls.length && (document.activeElement === edge || !native.contains(document.activeElement))) {
            e.preventDefault()
            ;(e.shiftKey ? controls.at(-1) : controls[0]).focus()
          }
        }
        return
      }
      if(panel==='controls'&&editor.keydown(e)){
        if(e.code!=='Tab')consumedKeys.add(e.code)
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      if (e.code === 'Escape' && !e.repeat && backToPause()) {
        consumedKeys.add(e.code)
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      if (panel === 'operators') {
        if (navigateProfile(e)) return
      }
      if (panel === 'settings' && e.target.dataset.prefTab) {
        const group = adjacentSettingsGroup(e.target.dataset.prefTab, e.key)
        if (group) {
          e.preventDefault()
          e.stopImmediatePropagation()
          selectSettingsGroup(group)
          return
        }
      }
      // Keep native button activation inside dialogs when Enter is also bound to team chat.
      if (panel && e.target.matches?.('button, .tactical-board summary, .field-manual summary, .assembly-prep > summary, #fountain-tools > summary, #hero-talents summary, #loadout-xp summary, #result-more > summary, #result-recap > summary, .field-pause-details > summary') && ['Enter', 'NumpadEnter', 'Space'].includes(e.code)) {
        if(e.target.closest?.('.modalbox[data-system]'))consumedKeys.add(e.code)
        // A held key can repeat after focus passes to a newly priced offer.
        if (e.repeat && (e.target.hasAttribute('data-respawn-buy') || e.target.hasAttribute('data-xp-choice'))) e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      if (panel && e.code === 'Tab' && panel !== 'scoreboard') {
        const controls = [
          ...id(panel==='respawn'?'respawn-shop':'modal').querySelectorAll(
            'button:not([disabled]),input:not([disabled]),select:not([disabled]),summary,a[href],.result-record[tabindex="0"],.field-manual [role=tabpanel][tabindex="0"]',
          ),
        ].filter((el) => el.offsetWidth > 0 && (!el.closest('[data-system]') ||
          el.tabIndex>=0 && (!el.matches('input[type=radio]')||el.checked)))
        if (controls.length) {
          e.stopImmediatePropagation()
          const ix = controls.indexOf(document.activeElement)
          if (ix === -1 || (e.shiftKey && ix === 0) || (!e.shiftKey && ix === controls.length - 1)) {
            e.preventDefault()
            controls[e.shiftKey ? controls.length - 1 : 0].focus()
          }
        }
      }
      if (panel && e.code === 'Escape' && !isPlaying) {
        e.preventDefault()
        close()
        return
      }
      if (panel && isPlaying && ['INPUT', 'SELECT'].includes(e.target.tagName) && e.code === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        close(true)
      }
    },
    true,
  )
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.target.closest?.('dialog[open]')) return
      if (panel && panel !== 'scoreboard' && e.code === 'Tab') e.stopImmediatePropagation()
    },
    true,
  )
  window.addEventListener(
    'mousedown',
    (e) => {
      if (panel==='controls'&&editor.pointer(e)) {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
    },
    true,
  )
  window.addEventListener('wheel', (e) => {
    if(panel!=='controls'||!editor.wheel(e))return
    e.preventDefault()
    e.stopImmediatePropagation()
  }, {capture:true, passive:false})
  root.addEventListener('contextmenu', (e) => {
    if (panel === 'controls') e.preventDefault()
  })
  root.addEventListener('input', (e) => {
    const target = e.target,
      k = target.dataset.setting
    if (k) {
      settings[k] =
        target.type === 'checkbox' ? target.checked : target.type === 'range' ? Number(target.value) : target.value
      const output = target.parentElement.querySelector('output')
      if (output && target.type === 'range') {
        output.textContent = settingValue(k, settings[k], settings.subtitleLanguage)
        target.setAttribute('aria-valuetext', output.textContent)
      }
      save('settings', settings)
      syncSettings()
      if ((k==='captionScale'||k==='captionContrast')&&panel==='settings')previewCaptions(id('panel-body'),settings)
      if (k === 'subtitleLanguage' && panel === 'settings') {
        drawPanel()
        id('panel-body').querySelector('[data-setting=subtitleLanguage]')?.focus()
      }
      else if (k === 'subtitleLanguage' && panel) configurePanelClose(panel)
      if (!isPlaying && (k === 'subtitleLanguage' || k === 'hudScale')) drawLobby()
    }
    if (target.id === 'bot-difficulty') {
      pref.difficulty = target.value
      starter?.setBotLevel?.(target.value)
      save('profile', pref)
    }
    if (target.id === 'room-code' || target.id === 'operator-handle') {
      pref[target.id === 'room-code' ? 'room' : 'name'] = target.value
      save('profile', pref)
    }
  })
  function chooseWaypoint(route){
    selectedRoute=route
    recoveryNav.reset()
    refreshRecovery()
    tacticalMap(id('big-map'),tacticalState(),me,true,false,settings.subtitleLanguage,mapRecovery?.route,true,fountainMapPressure(),lossHistory.mark(state,me))
  }
  root.addEventListener('change', e => {
    if(e.target.id==='route-target'){
      chooseWaypoint(e.target.value)
      return
    }
    if(e.target.id==='savings-target'){
      savings.select(e.target.value)
      refreshBuy()
      return
    }
    const idx = e.target.dataset.roleRank
    if (idx === undefined) return
    const rank = Number(idx), value = e.target.value
    const roles = [...pref.backupRoles], previous = roles.indexOf(value)
    if (!value) roles.splice(rank, 1)
    else if (previous >= 0 && roles[rank]) [roles[rank], roles[previous]] = [roles[previous], roles[rank]]
    else {
      if (previous >= 0) roles.splice(previous, 1)
      roles.splice(rank, 1, value)
    }
    pref.backupRoles = validBackups(roles)
    save('profile', pref)
    drawPanel()
    id('role-preferences').open = true
    id('role-preferences').querySelector('[data-role-rank="' + Math.min(rank,pref.backupRoles.length,3) + '"]')?.focus()
  })
  root.addEventListener('submit', (e) => {
    e.preventDefault()
    if (e.target.id === 'chat-form') {
      const v = id('chat-text').value.trim()
      if (v) action('chat', v)
      id('chat-text').value = ''
    }
    if (e.target.id === 'report-form') {
      action('report', { target: currentReport, reason: id('report-reason').value.trim() })
      if (!backToPause()) openPanel('comms')
    }
  })
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b || b.disabled) return
    const d = b.dataset
    if ('respawnKeep' in d || 'respawnBuy' in d || 'respawnMore' in d) {
      if (panel!=='respawn' || pendingBuy || !atRespawnShop(state,me)) return
      if ('respawnMore' in d) openPanel('buy')
      else if ('respawnKeep' in d) action('resume')
      else if (d.respawnBuy===replacementOffer(me,respawnOffer.lost)) {
        if (d.respawnBuy==='loan') sendOrder('fountain-loan',[])
        else if (me.credits>=WEAPONS[d.respawnBuy].price) submitOrder([d.respawnBuy])
      }
      return
    }
    if (b.hasAttribute('data-starter-modes')) {
      pref.mode = 'private'
      drawLobby()
      id('match-options').open = true
      roomInput.focus()
      return
    }
    if (d.botLevel) {
      pref.difficulty=starter.botLevel()
      save('profile',pref)
      return
    }
    if (d.quickRole) {
      pref.role = d.quickRole
      pref.backupRoles = validBackups(pref.backupRoles)
      drawLobby()
      return
    }
    if (d.mode) {
      pref.mode = d.mode
      id('match-options').open=false
      drawLobby()
      ;(d.mode==='private'?roomInput:id('deploy')).focus()
      return
    }
    if (d.start) {
      start(d.start)
      return
    }
    if (d.prefTab) {selectSettingsGroup(d.prefTab); return}
    if (d.panel) {
      // Browsers that leave pointer focus outside buttons and early queued opens
      // should still return to this exact launcher.
      if(!isPlaying&&!panel&&['settings','help','connection'].includes(d.panel))b.focus({preventScroll:true})
      openPanel(d.panel)
      return
    }
    if (d.team !== undefined || d.role) {
      if (d.role) {pref.role = d.role;pref.backupRoles = validBackups(pref.backupRoles)}
      else pref.team = Number(d.team)
      drawLobby()
      if(panel) drawPanel()
      return
    }
    if(panel==='controls'&&editor.click(b,e))return
    if (d.roleSwap) {
      if (d.roleSwap === 'offer') action('roleSwap', {action:'offer',to:d.seat})
      else if (String(state.roleOffer?.id) === d.offer) action('roleSwap', {action:d.roleSwap,id:state.roleOffer.id})
      return
    }
    if (d.userAction) {
      const type = d.userAction,
        seat = d.seat
      if (type === 'report') {
        currentReport = seat
        openPanel('report')
        return
      }
      const set = type === 'block' ? blocked : type === 'muteVoice' ? mutedVoice : mutedText
      if (type === 'block' && set.has(seat)) return
      set.has(seat) ? set.delete(seat) : set.add(seat)
      action(type, seat)
      drawPanel()
      return
    }
    if ('clearDraft' in d || 'saveItem' in d) {
      if (panel!=='buy' || !id('fountain-stock') || pendingBuy) return
      if ('clearDraft' in d) {
        basket=[]
        fieldDraft=null
        fountainStatus.edit()
        const toggle=id('fountain-catalog-toggle')
        const focus=id('fountain-tools').open ? id('fountain-tools').querySelector('summary') :
          toggle.hidden ? id('fountain-stock').querySelector('button:enabled') : toggle
        focus?.focus({preventScroll:true})
      } else if (d.order==='unreserve' && me.reservedBuy) {
        submitOrder(['unreserve'])
      } else if (d.order==='reserve' && basket.length===1 && basket[0]===d.saveItem && me.primary) {
        submitOrder(['reserve',d.saveItem,me.primary.id])
      } else if (basket.length===1 && basket[0]===d.saveItem) {
        savings.select(savingsView.target===d.saveItem ? '' : d.saveItem)
      }
      refreshBuy()
      return
    }
    if ('fountainCatalog' in d) {
      const control = id('fountain-catalog-toggle')
      control.setAttribute('aria-expanded', String(control.getAttribute('aria-expanded') !== 'true'))
      id('fountain-stock').scrollTop = 0
      refreshBuy()
      return
    }
    if (d.item) {
      const k = d.item
      if (basket.includes(k)) basket = basket.filter((x) => x !== k)
      else {
        if (WEAPONS[k]) basket = basket.filter((x) => WEAPONS[x]?.slot !== WEAPONS[k].slot)
        if (UTILITIES[k] && basket.filter((x) => UTILITIES[x]).length >= 2) {
          message(plannerLanguage()==='es'?'Elige hasta dos consumibles.':'Choose up to two utility items.')
          return
        }
        basket.push(k)
      }
      fieldDraft=basket.length && buyWindow(state,me)==='field' &&
        ['ancient-assault','tower-race'].includes(state.variant)
        ? {match:state.matchId,owner:me.id,death:me.deaths} : null
      fountainStatus.edit()
      refreshBuy()
      return
    }
    if (d.roadPlay!==undefined && panel==='result') {
      const play=roadPlay(state,me,d.roadPlay,settings.subtitleLanguage==='es')
      if(play)action('watch-play',{...play,owner:me.id,matchId:state.matchId,button:b,reducedMotion:settings.reducedMotion})
      return
    }
    if (d.finishPlay!==undefined && panel==='result') {
      const play=assaultEnding(state,me,settings.subtitleLanguage==='es').find(row=>row.key===d.finishPlay)
      if(play)action('watch-play',{...play,owner:me.id,matchId:state.matchId,button:b,reducedMotion:settings.reducedMotion})
      return
    }
    if (d.playTick!==undefined && panel==='result') {
      const play=assaultMoments(state,me,settings.subtitleLanguage==='es')?.rows.find(row=>row.tick===Number(d.playTick))
      if(play)action('watch-play',{...play,owner:me.id,matchId:state.matchId,button:b,reducedMotion:settings.reducedMotion})
      return
    }
    if (d.hireVanguard) {
      action('hireVanguard',{lane:d.hireVanguard,at:Number(d.hireAt)})
      return
    }
    if (d.squadReply) {
      action('squadReply',{call:Number(d.call),answer:d.squadReply,...(d.squadReply==='rally'?{rally:Number(d.rally),lane:d.lane}:{})})
      return
    }
    if (d.ping) {
      action('ping', d.ping)
      close(true)
      return
    }
    if (d.pad) {
      const plan = currentPadPlan()
      if (d.pad === 'fountain' ? plan?.fountain : plan?.lanes.includes(d.pad)) action('deploy', d.pad)
      else refreshReinforcement()
      return
    }
    if(d.recovery){quickRecover(d.recovery);return}
    if (d.loanElection) {
      if (me && reinforcementLoan(me, state.time)?.choosing) {
        action('loanChoice', { death: me.deaths, request: d.loanElection === 'request' })
      }
      return
    }
    const cmd = d.press
    if (!cmd) return
    if (cmd === 'operations' || cmd === 'close') {
      if (state?.phase === 'ended' && panel !== 'result') {
        openPanel('result')
      } else close(true)
      return
    }
    if(cmd==='resume-previous'){
      if(busy||session.room)return
      try{
        const path=resumePrevious()
        if(path){setBusy(true);location.replace(path)}
      }catch{message('Could not reopen the previous seat.')}
      return
    }
    if (cmd === 'deploy') {
      start()
      return
    }
    if (cmd === 'cancel-join') {
      action('leave')
      return
    }
    if (cmd === 'observe') {
      location.assign('/client/observer.html?room=' + encodeURIComponent(roomInput.value.trim()))
      return
    }
    if (cmd === 'buy') {
      submitOrder(me.hp<=0 && me.reservedBuy && !basket.length?['unreserve']:basket)
      return
    }
    if (cmd === 'probe') {
      probe()
      return
    }
    if (cmd === 'retry-assets') {
      action('retryGraphics')
      return
    }
    if (cmd === 'copy-invite') {
      const url = new URL(roomInvitePath(session), location.origin)
      const fallback = () => {
        const copy = document.createElement('input')
        copy.className = 'inline-input'
        copy.value = url.href
        copy.readOnly = true
        b.after(copy)
        copy.focus()
        copy.select()
        message('Select and copy the room link.')
      }
      if (navigator.clipboard?.writeText)
        navigator.clipboard
          .writeText(url.href)
          .then(() => message('Invite link copied.'))
          .catch(fallback)
      else fallback()
      return
    }
    if (cmd === 'reset') {
      const confirm = b.dataset.confirm
      if (!confirm) {
        b.dataset.confirm = '1'
        b.textContent = settings.subtitleLanguage==='es'?'Confirmar reinicio':'Confirm reset'
        return
      }
    }
    if (cmd === 'pause') {
      if (requestedPause !== null || !state?.isHost || state.mode === 'unranked') return
      requestedPause = !state.paused
      if (!action('pause')) requestedPause = null
      updateHostPause()
      return
    }
    if (cmd.startsWith('result-')) {
      if (panel !== 'result' || state?.phase !== 'ended') return
      if (cmd === 'result-exit' || cmd === 'result-queue') clearInvitation()
      if (action(cmd, state.matchId) && cmd === 'result-rematch') {
        b.disabled = true
        b.textContent = settings.subtitleLanguage === 'es' ? 'Iniciando partida…' : 'Starting round…'
      }
      return
    }
    if (cmd === 'leave' && session.room) clearInvitation()
    if(cmd==='loan'){
      if(panel!=='buy'||pendingBuy||!canBorrowAtFountain(state,me)||awaitingFountainLoan(state,me,fountainClaim))return
      // A standalone claim returns to the field on a confirmed grant. Keep
      // an existing draft open so borrowing never discards a separate order.
      const hadFocus=document.activeElement===b
      const seq=basket.length?action('loan'):sendOrder('fountain-loan',[])
      if(Number.isSafeInteger(seq)){
        fountainClaim={match:state.matchId,owner:me.id,death:me.deaths,seq,control:b,hadFocus}
        refreshBuy()
      }
      return
    }
    if (cmd === 'refund' && me.hp>0) fountainStatus.edit()
    action(cmd)
    if (cmd === 'skipLesson') drillSkipped = true
  })
  const life = (p) => p.alive ?? (Number.isFinite(p.hp) ? p.hp > 0 : true)
  window.addEventListener('siege:caption', event => {
    if (isPlaying) captions.receive(event.detail, performance.now())
  })
  const filteredEvents = new Set([
    'structure_destroyed',
    'shield',
    'planted',
    'defused',
    'detonation',
    'roshan_death',
    'tormentor_death',
    'boss-defeated',
    'aegis_claimed',
    'horn_used',
    'purchase',
    'channel_cancel',
    'result',
  ])
  let previousResultView = null, resultParticipant = null
  let lastPublicEvent = -1
  function recordEvent(e) {
    const existing = history.findIndex(v => v.id === e.id)
    const row = { id: e.id, t: e.t }
    let event = e, name = seatName
    if (e.type === 'planted') {
      const plant = observedPlant(e, history[existing]?.plant, previousResultView, state, resultParticipant)
      if (plant) row.plant = plant
      // Both timelines use the same witnessed occupant as the decisive beat.
      event = {...e, player:plant?.player}
      name = () => plant && plant.name + (plant.bot ? ' (bot)' : '')
    }
    row.label = formatMatchEvent(event, state.structures, name)
    const names = {}
    for (const key of [event.actor,event.player,event.target]) if (key) names[key] = name(key)
    row.spanish = eventSpanish(event,names,state.structures.find(s => s.id === event.entity))
    if (existing >= 0) history[existing] = row
    else if ((history.at(-1)?.id ?? -1) < e.id) history.push(row)
    else
      history.splice(
        history.findIndex((v) => v.id > e.id),
        0,
        row,
      )
    if (history.length > 600) history.shift()
  }
  function clearEliminationFeed() {
    feedNode.replaceChildren()
    latestKill = ''
  }
  const watcherAlert = createWatcherAlerts()
  function events() {
    latestKill = updateEliminationFeed(feedNode, state, seatName, settings.subtitleLanguage, latestKill)

    const publicRows = state.timeline || []
    const publicEnd = publicRows.at(-1)?.id ?? -1
    if (publicEnd !== lastPublicEvent) {
      for (const e of publicRows) if (e.id > lastPublicEvent) recordEvent(e)
      lastPublicEvent = publicEnd
    }
    const receipts = state.events || []
    const siegeMessages=[]
    for (const e of receipts) {
      if (e.id <= lastEvent) continue
      lastEvent = e.id
      if(e.type==='camp-cleared' && state.variant==='ancient-assault' && e.entity==='site-'+selectedRoute){
        selectedRoute='auto'
        recoveryNav.reset()
      }
      if(e.type==='siege_commit' || e.type==='notice'&&e.action==='siege'){
        const line=siegeResponse(e,me,settings.subtitleLanguage==='es')
        const rival=e.type==='siege_commit' && e.team!==me.team
        const alreadyShown=rival&&!panel&&siegeSignal(state,me,settings.subtitleLanguage==='es',primaryKey('map'),settings.tooltips)&&
          !state.events?.some(other=>other.inputSeq!==undefined&&activeTeamPing(state,me.team,other))
        if(!alreadyShown&&line && e.t>state.time-4 && state.phase==='live')siegeMessages.push(line)
        continue
      }
      if (filteredEvents.has(e.type)) {
        recordEvent(e)
      }
      if (e.actor === me.id) {
        if (['queued', 'purchase', 'notice', 'refund'].includes(e.type)) {
          const text = armoryText(e)
          // The submitting seat presents its correlated durable receipt below.
          if (!pendingBuy) {
            const scoped = e.type !== 'notice' || e.action === 'armory'
            const fresh = previousResultView?.matchId === state.matchId && e.t > previousResultView.time
            // A dead recipient can still receive a retained purchase from the lost life.
            const beforeLoss = me.hp <= 0 && (e.type === 'purchase' || e.type === 'refund' ||
              Number.isFinite(me.deathRecap?.at) && e.t < me.deathRecap.at)
            const inCounter=panel==='buy' && ((e.type==='queued' && me.hp<=0) ||
              (e.type==='purchase' && e.trade && fountainStatus.text(false,settings.subtitleLanguage)===counterReceipt(e,settings.subtitleLanguage,true)))
            if (!scoped || (fresh && !beforeLoss))
              message(inCounter ? '' :
                scoped ? counterReceipt(e,settings.subtitleLanguage) || text : text,e.type!=='notice'||e.action==='armory')
            if (e.type !== 'notice' || e.action === 'armory') {
              lastBuy = text
              if (panel === 'buy') refreshBuy()
            }
          }
        }
      }
      if((e.type==='field_aid'||e.type==='field_aid_heal')&&e.t>state.time-3&&state.phase==='live'){
        const line=aidMessage(e,me,settings.subtitleLanguage==='es',seatName)
        if(line)message(line)
      }
      if (e.type === 'dressing' && e.target === me.id && e.actor !== me.id) {
        const es = settings.subtitleLanguage === 'es'
        message((es?'Vendaje de ':'Dressing from ')+seatName(e.actor)+' · '+
          (e.amount>0?'+'+e.amount+(es?' PV':' HP'):(es?'Vida llena':'Already full')))
      }
      if (e.type === 'resupply' && (e.actor === me.id || e.supplier === me.id)) {
        const es = settings.subtitleLanguage === 'es'
        const rounds = Number.isFinite(e.amount)
          ? e.amount + (es ? (e.amount === 1 ? ' cartucho de reserva' : ' cartuchos de reserva') : (e.amount === 1 ? ' reserve round' : ' reserve rounds'))
          : (es ? 'munición de reserva' : 'reserve ammo')
        const gun = WEAPONS[e.weapon]
        const recipient = gun ? ' · ' + (es ? spanishWeapons[gun.id] : gun.name) : ''
        const suppliedByAlly = e.supplier && e.supplier !== me.id
        if (e.actor !== me.id) message(seatName(e.actor) + (es ? ' recogió ' : ' took ') + rounds + (es ? ' de tu bolsa' : ' from your satchel') + recipient)
        else if (es) message('Has recibido ' + rounds + (suppliedByAlly ? ' de ' + seatName(e.supplier) : ' de tu bolsa') + recipient)
        else message('Received ' + rounds + (suppliedByAlly ? ' from ' + seatName(e.supplier) : ' from your satchel') + recipient)
      }
      if (e.type === 'watcher_signal' && state.phase === 'live' && !state.paused) {
        const alert = watcherAlert(state, me.team, e)
        if (alert && !commerceToast) message(settings.subtitleLanguage === 'es' ? alert.es : alert.en)
      }
    }
    if(siegeMessages.length)message(siegeMessages.join('  /  '))
  }
  function quickRecover(expectedKind) {
    if(panel && panel!=='buy' || !state || !me || pendingBuy)return null
    const choice=replacementChoice(state,me,settings.subtitleLanguage)
    if(!choice?.kind || expectedKind && expectedKind!==choice.kind)return null
    return choice.kind==='loan' ? submitRecoveryLoan() : submitOrder(choice.items)
  }
  function refreshRecovery() {
    const own=!!me && state?.observerId === me.id
    const life=[state?.matchId,me?.id,me?.team,me?.deaths].join('|')
    const lostCampPin = selectedRoute.startsWith('camp-') && (!own || !(me.hp > 0) || me.connected === false || state.delayed)
    if (life !== navigationLife || lostCampPin) {
      navigationLife = life
      recoveryNav.reset()
      detourNav.reset()
      selectedRoute = 'auto'
      lastHud = -Infinity
      // The victim's minimap otherwise keeps its last living picture.
      if (lostCampPin && me && me.hp <= 0) {
        tacticalMap(id('mini'), tacticalState(), displayedOperator(), false, false, settings.subtitleLanguage, null, false)
      }
      const openPicker = id('route-target')
      if (openPicker) openPicker.value = selectedRoute
    }
    const choice=replacementChoice(state,me,settings.subtitleLanguage)
    const box=id('back-in-action')
    const optics={fov:settings.fov,language:settings.subtitleLanguage,inCamera:callbacks.supplyInCamera,campAmmoAtFeet:callbacks.campAmmoAtFeet,
      satchelEquipReady:callbacks.satchelEquipReady,heldKeys:own?heldInteractKeys():[]}
    mapRecovery=own?resupplyChoice(state,me,primaryKey,recoveryNav,selectedRoute,optics):null
    liveRecovery=mapRecovery?dryRecoveryAction(state,me,primaryKey,detourNav,selectedRoute,mapRecovery,optics):null
    const live=liveRecovery
    setAttributeIfChanged(box,'data-recovery-kind',choice?.kind??live?.kind??'')
    setAttributeIfChanged(box,'data-recovery-target',choice?.weapon??live?.route?.id??'')
    setAttributeIfChanged(box,'data-lost-weapon',choice?me.lostPrimary.id:'')
    for(const [container,terms,button,status] of [
      ['death-recovery','death-recovery-terms','recovery-action','death-recovery-state'],
      ['recovery-choice','recovery-terms','planner-recovery-action','planner-recovery-state']]){
      const section=id(container),control=id(button)
      if(!section)continue
      show(container,choice)
      setAttributeIfChanged(section,'data-recovery-target',choice?me.lostPrimary.id:'')
      setAttributeIfChanged(control,'data-recovery-target',choice?.weapon??'')
      if(!choice)continue
      set(terms,choice.terms);set(status,pendingBuy?(settings.subtitleLanguage==='es'?'Enviando…':'Submitting…'):choice.status??'')
      show(button,choice.kind)
      const disabled=!!pendingBuy||!choice.kind
      if(control.disabled!==disabled)control.disabled=disabled
      if(!choice.kind){delete control.dataset.recovery;continue}
      setAttributeIfChanged(control,'data-recovery',choice.kind)
      const [name,price]=choice.text.split(' · ')
      const compactLoan=button==='recovery-action'&&choice.kind==='loan'
      writeText(control.querySelector('[data-recovery-part=name]'),compactLoan?
        (settings.subtitleLanguage==='es'?'Préstamo SMG':'Borrow SMG'):name)
      if(button==='recovery-action')setAttributeIfChanged(control,'title',[choice.terms,choice.status].filter(Boolean).join(' · '))
      writeText(control.querySelector('[data-recovery-part=price]'),price)
      if(button==='recovery-action')writeText(control.querySelector('[data-recovery-part=key]'),primaryKey('recover'))
    }
    const guidance=id('resupply-guidance')
    const urgent=state?.sockets?.some(s=>s.armedAt!=null)||me?.fieldChannel||me?.toolChannel||me?.siegeChannel
    show('resupply-guidance',live && !live.mapOnly && !urgent && !(live.campAmmo&&me.rearmUntil>state.time))
    setAttributeIfChanged(guidance,'data-supply-action',live?.kind??'')
    guidance.toggleAttribute('data-satchel-equip', !!live?.satchelEquip)
    if(live){
      const meters=live.route?live.route.distance+' m '+live.route.bearing:''
      const parts=live.text.split(' · '),includesDistance=!!meters&&parts.includes(meters)
      writeText(guidance.querySelector('[data-recovery-part=name]'),parts.filter(p=>!includesDistance||p!==meters).join(' · '))
      const marker=guidance.querySelector('[data-recovery-part=icon]')
      writeText(marker,live.route?'◇':'')
      const key=guidance.querySelector('[data-recovery-part=key]')
      const skipKey=!live.route||live!==mapRecovery
      if(key.hidden!==skipKey)key.hidden=skipKey
      if(!key.hidden)writeText(key,primaryKey('map'))
      const distance=guidance.querySelector('[data-recovery-part=distance]')
      if(distance.hidden!==!includesDistance)distance.hidden=!includesDistance
      writeText(distance,includesDistance?meters:'')
      setAttributeIfChanged(distance,'data-metres',live.route?.distance??'')
    }
    const routeSelect=id('route-target')
    if(routeSelect){
      for (const option of routeSelect.querySelectorAll('[data-camp-waypoint]')) {
        const camp = campOption(state, me, option.dataset.campWaypoint, selectedRoute, settings.subtitleLanguage)
        option.hidden = option.disabled = !camp
        if (camp) {
          if (option.value !== camp.id) option.value = camp.id
          if (option.textContent !== camp.label) option.textContent = camp.label
        }
      }
      const visibleRoute = selectedRoute.startsWith('camp-') && !mapRecovery ? 'auto' : selectedRoute
      if (routeSelect.value !== visibleRoute) routeSelect.value = visibleRoute
      for(const site of supplyPlinths){
        const option=routeSelect.querySelector('[value="supply:'+site.id+'"]')
        const stock=supplyStock(state,me,site,{fov:settings.fov,inCamera:callbacks.supplyInCamera})
        const name=supplyName(site,settings.subtitleLanguage)+' · '+supplyStockText(stock,settings.subtitleLanguage)
        if(option&&option.textContent!==name)option.textContent=name
      }
      let mapText=mapRecovery?.text
      if(selectedRoute==='fountain' || (selectedRoute==='auto' && !mapRecovery)){
        const healing=fountainMapRecovery(state,me,fieldAction('recall'),settings.subtitleLanguage)
        if(healing){
          const route=mapRecovery?.route
          mapText=route ? route.label+' · '+route.distance+' m '+route.bearing+' · '+healing : healing
        }
      }
      show('route-readout',!!mapText);set('route-readout',mapText)
    }
  }
  function renderMapRoute(route) {
    show('map-roshan',!!route)
    if(route)set('map-roshan',[route.place,route.next].filter(Boolean).join(' · '))
    const warning=chasmReadout(primingChasm(state),state.time,settings.subtitleLanguage)
    show('map-chasm',!!warning)
    if(warning)set('map-chasm',warning)
  }
  function heldInteractKeys() {
    return me.equipmentInteractHeld ? keyList('interact').filter(code => callbacks.keyHeld?.(code)).map(keyName) : []
  }
  function contextual(gate, gearHint, heldKeys) {
    if (me.hp <= 0 || !settings.tooltips || state.lesson || state.phase === 'ended' || state.result) return ''
    const objectiveHint = nearbyInstruction(state, me, gate, fieldAction('interact'), heldKeys, gearHint, liveRecovery?.campAmmo, settings.subtitleLanguage)
    if (objectiveHint) return objectiveHint
    const window = buyWindow(state, me)
    if (state.variant === 'loadout' && window === 'fountain' && me.id === state.observerId) return fieldAction('buy') + (settings.subtitleLanguage === 'es'
      ? ' · Armería · Botiquín, blindaje y orbe' : ' · Armory · Health pack, armor and orb')
    if (window === 'fountain' && (!me.primary || state.time < 0)) return {
      fountainShop:true, text:fieldAction('buy') + (settings.subtitleLanguage === 'es' ? ' · Comprar equipo' : ' · Buy equipment'),
    }
    if(window==='fountain'&&state.fieldAid)return aidHint(state,me,settings.subtitleLanguage==='es',fieldAction('buy'))
    // A funded player running out of spawn doesn't need to turn back to shop.
    if (window === 'field' && me.primary && !savingsView?.id && state.time<20) return ''
    if (window === 'field') return shopApproachHint(state, me, fieldAction('buy'), fieldAction('recall'), settings.subtitleLanguage, callbacks.isTouch?.())
    return ''
  }
  function updateDiagnostics(fps, ping) {
    uiState = { ...uiState, fps, ping }
    if (panel !== 'pause') return
    set(
      'pause-fps',
      Number.isFinite(fps) && fps > 0
        ? (fps < 1 ? fps.toFixed(1) : Math.round(fps)) + ' FPS'
        : settings.subtitleLanguage==='es'?'Midiendo fotogramas…':'Collecting frames…',
    )
    set('pause-latency', Number.isFinite(ping) ? Math.max(1, Math.round(ping)) + ' ms' : settings.subtitleLanguage==='es'?'Midiendo latencia…':'Measuring latency…')
    if (isOpeningAssembly(state) && state.waitingFor > 0) {
      set('pause-clock', settings.subtitleLanguage === 'es' ? 'Esperando jugadores' : 'Waiting for players')
    } else if (state) {
      const es = settings.subtitleLanguage === 'es'
      const label = state.time < 0 ? (es ? 'Preparación' : 'Assembly') : (es ? 'Partida' : 'Match')
      set('pause-clock', label + ' ' + clock(matchClockValue(state)))
    }
  }
  function updateOpeningClock(snapshot, owner, now) {
    const locked = isOpeningAssembly(snapshot)
    const time = matchClockValue(snapshot)
    set('clock', locked && snapshot.waitingFor > 0 ? '—' : clock(time))
    const follow=!panel&&settings.tooltips&&keyList('followLane').length?primaryKey('followLane'):''
    return opening.update(snapshot, owner, now, primaryKey('buy'), settings.subtitleLanguage, panel,follow,callbacks.runAtHorn?.())
  }
  function systemClock(){
    if(!isPlaying||!state||!['settings','help','controls'].includes(panel))return
    const owner=state.players.find(p=>p.id===session.playerId)??me
    const status=menuStatus(state,owner,callbacks.interruption?.(performance.now())??{},settings.subtitleLanguage==='es','')
    if(status)set('panel-tag',status.status)
  }
  function updateHostPause() {
    const es = settings.subtitleLanguage === 'es'
    const interruption=callbacks.interruption?.(performance.now())??{}
    const owner=state.players.find(p=>p.id===session.playerId)??me
    const status=menuStatus(state,owner,interruption,es,owner?.hp>0?positionLabel(owner,settings.subtitleLanguage):'')
    const region=id('match-status')
    if(region&&status){
      set('match-running',status.status)
      set('match-place',status.where)
      set('match-return',status.note)
      show('match-return',!!status.note)
      region.dataset.team=String(status.team)
      panelClose.setAttribute('aria-describedby','match-status')
      if(resumeBlocked(state,interruption.waiting))panelClose.setAttribute('aria-disabled','true')
      else panelClose.removeAttribute('aria-disabled')
    }
    const control = id('host-pause-control')
    if (!control) return
    set('host-pause-control', state.paused ? (es ? 'Continuar la partida' : 'Unpause match') : (es ? 'Pausar partida' : 'Pause match'))
    if (requestedPause === null&&!interruption.waiting) control.removeAttribute('aria-disabled')
    else if (!control.hasAttribute('aria-disabled')) control.setAttribute('aria-disabled', 'true')
  }
  function mapPerspective(subject, es) {
    if (subject.id !== me.id) return (es ? 'Observando a ' : 'Viewing ') + subject.name
    if (me.hp > 0) return (es ? 'Tú' : 'You') + ' · ' + positionLabel(me, settings.subtitleLanguage)
    if (state.players.some(player => player.team === me.team && player.hp > 0)) return es ? 'Tu operador ha caído' : 'Your operator is down'
    return es ? 'Equipo caído' : 'Squad down'
  }
  function fountainMapPressure(now = performance.now()) {
    if ((panel && panel !== 'map') || document.hidden || !document.hasFocus() || !callbacks.teamOrdersReady?.(now)) return null
    const pressure = callbacks.fountainPressure?.(state,me,settings.subtitleLanguage,now)
    if (!pressure || state.sockets.some(s => s.armedAt != null || s.exposed) ||
        state.tormentorPulseUntil > state.time || homeDefense(state,me,settings.subtitleLanguage,defenseAssignment(state,me,false))) return null
    return pressure
  }
  function tacticalState() {
    // A dead receiver may already have an ally's private rows. Show the public
    // map while the victim stays put; that perspective requires an explicit choice.
    if(me.hp>0 || displayedOperator()!==me) {
      if(state.defenseAlly && (document.hidden || !document.hasFocus() || !callbacks.teamOrdersReady?.(performance.now())))
        return {...state,defenseAlly:null}
      return state
    }
    return {structures:state.structures,time:state.time,players:[me],field:[],observerId:me.id,singleLane:state.singleLane}
  }
  function displayedOperator() {
    const picture = callbacks.displayedPicture?.()
    if (me.hp <= 0 && picture?.ownerId === me.id && picture.matchId === state.matchId &&
        ['fall','fallback','waiting'].includes(picture.phase)) return me
    return viewedOperator(state,me)
  }
  function update(next, playerId, extra = uiState) {
    if (!next || !playerId) return
    const authorityChanged = next.mode === 'private' && state?.matchId === next.matchId && state.isHost !== next.isHost
    if(next.phase!=='ended' || state?.matchId!==next.matchId){assaultDebriefAt=0;finishEntry=false}
    if(next.phase==='ended'&&state?.phase==='live'&&state.matchId===next.matchId)finishEntry=!document.hidden
    if(next.phase==='ended' && state?.phase==='live' && state.matchId===next.matchId &&
        next.variant==='ancient-assault' && ['Ancient destroyed','Both Ancients destroyed'].includes(next.result?.reason) &&
        !panel && !document.hidden && next.observerId===playerId && next.players.some(p=>p.id===playerId&&p.hp>0)){
      // Keep the submitted battlefield visible through the core's public collapse.
      // A terminal-only rejoin goes straight to the normal result actions.
      if(!settings.reducedMotion&&!matchMedia('(prefers-reduced-motion: reduce)').matches)assaultDebriefAt=performance.now()+1200
    }
    if(next.duel && next.duel.transferTick!==state?.duel?.transferTick)captions.clear()
    state = next
    uiState = extra
    if (authorityChanged && (panel === 'pause' || panel === 'result')) {
      const details = panel === 'pause' ? '.field-pause-details' : '#result-more'
      const open = document.querySelector(details)?.open
      drawPanel()
      if (open) document.querySelector(details).open = true
    }
    if (requestedPause === state.paused || !state.isHost) requestedPause = null
    systemClock()
    if (panel === 'pause') {
      set('panel-title', pauseTitle())
      updateHostPause()
      updateDiagnostics(extra.fps, extra.ping)
    }
    if (panel === 'pings' && Boolean(id('opening-lane-panel')) !== (state.phase === 'assembly')) drawPanel()
    if (id('host-info').dataset.connection !== 'joined') setConnection({ ...next, latency: extra.ping })
    me = state.players.find((p) => p.id === playerId)
    if (fieldDraft && (!me || me.hp<=0 || me.deaths!==fieldDraft.death || me.id!==fieldDraft.owner ||
        state.matchId!==fieldDraft.match || state.result || state.phase==='ended' ||
        (me.armoryReceipt?.revision!==receiptRevision && ['purchase','refund','queued','reserved'].includes(me.armoryReceipt?.type)))) {
      basket=[]
      fieldDraft=null
    }
    lossHistory.observe(state,me)
    if (!me) {
      if (selectedRoute.startsWith('camp-')) {
        refreshRecovery()
        for (const canvas of [id('mini'), id('big-map')]) {
          if (!canvas) continue
          canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
          canvas.removeAttribute('aria-label')
        }
      }
      clearOwnerReadouts()
      return
    }
    if (!isPlaying) {
      isPlaying = true
      busy = false
      show('lobby', false)
      show('hud', true)
      drawLobby()
      show('modal', false)
      panel = ''
      id('deploy').blur()
    }
    if (commerceToast && (commerceToast.match !== state.matchId || commerceToast.owner !== me.id ||
        commerceToast.death !== me.deaths || commerceToast.alive !== (me.hp>0))) message('')
    showMatchXp(id('match-xp-hud'),id('loadout-xp'),state,me,primaryKey('buy'),settings.subtitleLanguage)
    fountainStatus.observe(state,me)
    events()
    previousResultView = state
    const decision = armoryConfirmation(pendingBuy, state, me)
    if (me.armoryReceipt && me.armoryReceipt.revision !== receiptRevision) {
      receiptRevision = me.armoryReceipt.revision
      if (!pendingBuy) {
        lastBuy = me.armoryReceipt.action==='fountain-loan'?'':armoryText(me.armoryReceipt)
        if (panel === 'buy') refreshBuy()
      }
    }
    if (panel==='respawn' && !atRespawnShop(state,me)) close()
    if (decision) finishOrder(decision.accepted, decision.fountainLoan ? '' : decision.loan ? reinforcementLoan(me,state.time,settings.subtitleLanguage)?.text : armoryText(decision.receipt), decision.receipt)
    redrawRespawnShop()
    const now = performance.now(),
      t = state.time,
      observed = displayedOperator(),
      watching = observed !== me,
      down = !state.duel && me.hp <= 0,
      w = WEAPONS[observed.weapon],
      gun = observed[observed.slot]
    const esHud=settings.subtitleLanguage==='es'
    const picture = callbacks.displayedPicture?.()
    const quietMap = state.phase==='live' && !picture?.overhead && !state.lesson && !state.range &&
      ['practice','private','unranked'].includes(state.mode??'practice')
    const race=state.towerRace, duel=state.duel
    id('hud').toggleAttribute('data-duel',!!duel)
    id('hud').toggleAttribute('data-drill',!!state.lesson)
    id('hud').toggleAttribute('data-range',!!state.range)
    const between=duel?.nextRoundAt!=null
    const duelFrozen=!!duel && (t<duel.readyAt || between)
    const ready=duelFrozen && !panel && !state.paused && !state.result
    id('hud').toggleAttribute('data-duel-frozen',duelFrozen)
    show('duel-start',ready)
    if(ready && between){
      const won=duel.lastWinner===me.team
      id('duel-start').dataset.point=won?'won':'lost'
      set('duel-note',(esHud?'Ronda ':'Round ')+duel.round)
      set('duel-weapon',won?(esHud?'Punto tuyo':'Your point'):(esHud?'Punto rival':'Rival scores'))
    }else if(ready){
      id('duel-start').removeAttribute('data-point')
      const point=duel.scores.some(n=>n===duel.target-1)?(esHud?'Punto de partida':'Match point'):''
      set('duel-note',(point?point+'  ·  ':'')+(esHud?'Ronda ':'Round ')+duel.round)
      set('duel-weapon',shopItemName(duel.weapon,esHud))
      set('duel-count',Math.max(1,Math.ceil(duel.readyAt-t)))
    }
    const progress=duel ? duel.scores.map(points=>({points})) : race ? race.totals.map((points,team)=>({points,taken:race.towers[team],kills:race.finishes[team]})) : regularTeamProgress(state)
    const aliveLabel=esHud?'con vida':'alive'
    presentSquad(state,me,picture,settings.subtitleLanguage,!!panel||watching||down,callbacks.laneTravel)
    presentFront(state,observed,esHud)
    show('regular-points-key',!!progress && !race && !duel && (t < 4 || panel === 'scoreboard'))
    set('regular-points-key',progress && !race && !duel ? (esHud?'Torre rival +5 · Baja acreditada +1':'Enemy tower +5 · Credited kill +1') : '')
    for(const [team,side] of ['rad','dire'].entries()){
      const alive=state.players.filter(p=>p.team===team&&life(p)).length
      const teamName=team===0?'Radiant':'Dire'
      const score=progress?.[team]
      set(side+'-score',score?score.points:alive)
      const pointLabel=esHud?(score?.points===1?'Punto':'Puntos'):(score?.points===1?'Point':'Points')
      set(side+'-score-label',duel?(me.team===team?(esHud?'Tú':'You'):'Rival'):score?pointLabel:aliveLabel)
      set(side+'-alive',score?alive+' '+aliveLabel:'')
      show(side+'-alive',!!score && !duel)
      const label=duel?teamName+' · '+score.points+' '+pointLabel:score?(esHud? `${teamName}. Puntos: ${score.points}. Torres rivales destruidas: ${score.taken}. ${race?'Bajas directas':'Bajas de operador acreditadas'}: ${score.kills}. Con vida: ${alive}.`:
        `${teamName}. Points: ${score.points}. Enemy towers destroyed: ${score.taken}. ${race?'Direct operator finishes':'Credited operator kills'}: ${score.kills}. Alive: ${alive}.`):teamName+' · '+alive+' '+aliveLabel
      const bar=id(side+'-race-bar')
      if (bar.hidden !== !race) bar.hidden = !race
      if(race){
        setAttributeIfChanged(bar,'max',Math.max(1,race.totals[0]+race.totals[1]))
        setAttributeIfChanged(bar,'value',race.totals[team])
        setAttributeIfChanged(bar,'aria-valuetext',score.points+' '+pointLabel)
      }
      const group=id(side+'-progress')
      group.toggleAttribute('data-counts-alive',!score)
      const front=id(side+'-lineup').dataset.front
      setAttributeIfChanged(group,'aria-label',front?label+' · '+front:label)
    }
    const openingView = updateOpeningClock(state, me, now)
    const pulseExposed = !down && Number.isFinite(state.tormentorPulseUntil) && state.tormentorPulseUntil > t
    show('pulse-warning',pulseExposed)
    if (pulseExposed) set('pulse-warning',settings.subtitleLanguage==='es'?'Pulso del Tormentor · Busca cobertura':'Tormentor pulse · Take cover')
    const route=state.towerRace?null:roshanRouteText(state.roshan,settings.subtitleLanguage)
    if (id('mini-roshan').lang !== settings.subtitleLanguage) id('mini-roshan').lang = settings.subtitleLanguage
    const chasm=!quietMap && primingChasm(state)
    show('clock-chasm',!!chasm)
    if(chasm){
      set('clock-chasm-name',chasmLocation(chasm,settings.subtitleLanguage))
      set('clock-chasm-time',chasmCountdown(chasm,t,settings.subtitleLanguage))
    }
    // Only a sighted boss row carries health. The bare public pit row is
    // sufficient for the tactical map, not a current encounter at this eye.
    const witnessedRoshan=!down && !watching && state.observerId===me.id &&
      !(me.flashUntil>t) && state.field?.some(b=>b.kind==='boss'&&b.type==='roshan'&&b.hp>0)
    if(route){
      set('roshan-place',route.place)
      set('roshan-next',quietMap?'':route.next)
      set('clock-roshan',route.alert)
      if (route.alert && id('clock-roshan').lang !== settings.subtitleLanguage) id('clock-roshan').lang = settings.subtitleLanguage
    }
    if (panel === 'map') {
      renderMapRoute(route)
      set('map-perspective', mapPerspective(observed,esHud))
      const wounded=mapPatient(state,me,esHud)
      set('map-patient',wounded)
      show('map-patient',!!wounded)
      const follow = id('map-follow')
      if (!down && document.activeElement === follow) id('route-target').focus({preventScroll:true})
      follow.hidden = !down
    }
    const clockRule=matchClockRule(state, settings.subtitleLanguage)
    show('clock-warning',Boolean(clockRule))
    if(clockRule){
      id('clock-warning').dataset.stage=clockRule.start
      set('clock-warning-title',clockRule.title)
      set('clock-warning-rule',clockRule.detail)
    }
    const language = settings.subtitleLanguage
    set('phase', duel ? (esHud?'Duelo del río':'River Duel') : race && t>=0 ? raceName(language,state.singleLane) : matchPhase(t,language))
    if (id('phase').lang !== language) id('phase').lang = language
    const bearer=state.players.find(p=>p.id===state.aegisBearerId)
    show('aegis-bearer',Boolean(bearer))
    set('aegis-bearer',aegisHolderText(bearer,settings.subtitleLanguage))
    show('caption-perspective', watching)
    set('caption-perspective', watching ? (settings.subtitleLanguage === 'es' ? 'Escuchando con ' : 'Listening with ') + observed.name : '')
    const pair = !panel && !watching && !document.hidden && document.hasFocus() && callbacks.teamOrdersReady?.(now)
      ? defenseAssignment(state,me,false) : null
    const defense=homeDefense(state,me,language,pair)
    const outer=outerDefense.update(state,me,language)
    const goalLanguage = language
    const drillGuide = state.lesson && !state.range ? lessonGuide(state,me,primaryKey,language,callbacks.isTouch?.()) : null
    if (id('match-goal').lang !== goalLanguage) id('match-goal').lang = goalLanguage
    const heldKeys=heldInteractKeys()
    const onRoad=!!(callbacks.travellingLane?.()||callbacks.laneTravel?.pinned(state,me)||joinedRally(state,me))
    const baseGoal=defense && state.sockets.every(s=>s.armedAt==null) ? defense.title : matchGoal(state,me,fieldAction,goalLanguage,heldKeys,onRoad&&!down&&!watching,drillGuide)
    show('home-defense',Boolean(defense))
    if(defense){
      set('defense-situation',defense.situation)
      set('defense-action',defense.assignment || defenseAction(state,me,FOUNTAINS,{map:fieldAction('map'),recall:fieldAction('recall')},language))
    }
    if (panel === 'comms') updateRoleControls()
    const incomingSwap = assemblyRoles() && state.roleOffer?.to === me.id
    show('swap-banner', incomingSwap)
    if (incomingSwap) set('swap-banner', seatName(state.roleOffer.from) + ' offered a role swap · ' + primaryKey('chat') + ' to review')
    show('assembly-host', t < 0 && !openingView)
    if (t < 0)
      set(
        'assembly-host',
        (state.region || region) +
          ' · ' +
          (Number.isFinite(uiState.ping) ? Math.max(1, Math.round(uiState.ping)) + ' ms' : 'Measuring latency…') +
          ' · Build ' +
          (state.build || build).slice(0, 8),
      )
    const armed = state.phase === 'live' && !state.result ? state.sockets.filter(s => s.fuseEnd != null) : []
    show('site-alert', !!armed.length && !state.lesson)
    const es = settings.subtitleLanguage === 'es'
    socketLanguage(id('site-alert'), armed.length ? language : null)
    set('site-alert', armed.map(s => {
      const side = teams[s.team], remaining = Math.max(0, s.fuseEnd - t).toFixed(1)
      return es ? 'Ancestro de ' + side + ' · ' + remaining.replace('.', ',') + ' s'
        : side + ' Ancient · ' + remaining + ' s'
    }).join(' / '))
    const readout = equippedReadout(observed, t)
    const fieldFocused=!panel && !document.hidden && document.hasFocus()
    const ownScene=fieldFocused && observed===me && weaponSlotsOwner(state,me,picture)
    weaponSlots.present(ownScene?me:null,settings.binds,settings.subtitleLanguage,state.time)
    const deathPhase = down && state.phase !== 'ended' && !state.result && picture?.matchId === state.matchId &&
      picture?.ownerId === me.id && ['fall','fallback','waiting'].includes(picture.phase) ? picture.phase : ''
    const victim = deathPhase === 'fall' || deathPhase === 'fallback'
    const transition = id('death-transition')
    const enteringOwnDeath = victim && !['fall','fallback'].includes(transition.dataset.phase)
    setAttributeIfChanged(transition, 'data-phase', deathPhase)
    setAttributeIfChanged(transition, 'data-owner-id', down ? me.id : '')
    const skipLosingFocus = !victim && document.activeElement === id('death-view-skip')
    const cycling = watching && down && state.phase==='live' && state.players.some(p=>p.team===me.team&&p.id!==observed.id&&p.hp>0)
    show('death-transition', !!deathPhase || cycling)
    const canSpectate = !state.paused && (cycling || victim && viewedOperator(state,me) !== me)
    show('death-view-skip', canSpectate)
    set('death-view-owner', deathPhase ? (me.name || me.callsign) + (es ? ' · Tu vista' : ' · Your view') : '')
    show('death-view-label', deathPhase === 'waiting')
    set('death-view-label', deathPhase === 'waiting' ? (es ? 'Esperando la vista del equipo' : 'Awaiting squad view') : '')
    const followLabel = (cycling ? (es ? 'Siguiente' : 'Next ally') : (es ? 'Observar' : 'Spectate')) +
      (callbacks.isTouch?.() ? '' : es ? ' · Intro' : ' · Enter')
    set('death-view-skip', canSpectate ? followLabel : '')
    setAttributeIfChanged(id('hud'), 'data-perspective', watching ? 'ally' : victim ? 'victim' : down ? 'down' : 'self')
    setAttributeIfChanged(id('hud'), 'data-viewed-id', observed.id)
    const sights = sightMode(observed, t)
    setAttributeIfChanged(id('hud'), 'data-aim', sights)
    show('optic-ring', sights === 'optic')
    const knife = localKnifeResult(state, me)
    show('knife-outcome', !!knife)
    setAttributeIfChanged(id('knife-outcome'), 'data-result', knife ?? '')
    set('knife-outcome', knife === 'hit' ? (es ? 'Cuchillo · Impacto' : 'Knife · Hit') :
      knife === 'miss' ? (es ? 'Cuchillo · Sin impacto confirmado' : 'Knife · No hit confirmed') : '')
    const healthLabel = watching ? (es ? 'Salud aliada' : 'Ally HP') : (es ? 'Tu salud' : 'Your HP')
    const rally = !watching && !down && me.rallyHeal
    const crest = !watching && !down && me.crestGain
    const gains = crest && [crest.heal && '+'+crest.heal+(es?' PS':' HP'),
      crest.rounds && '+'+crest.rounds+(es?' mun.':' ammo')].filter(Boolean).join('\n')
    set('hp-owner', gains || (rally ? (es ? 'Equipo +' : 'Squad +') + rally : healthLabel))
    id('health-block').toggleAttribute('data-rally', !!(rally || gains))
    id('hp-owner').toggleAttribute('data-crest', !!gains)
    setAttributeIfChanged(id('health-block'), 'data-health-owner', watching ? 'ally' : 'self')
    setAttributeIfChanged(id('health-block'), 'data-health-state', observed.hp <= 0 ? 'down' : observed.hp < 30 ? 'low' : 'healthy')
    setAttributeIfChanged(id('hp-meter'), 'aria-label', watching ? healthLabel + ' · ' + observed.name : healthLabel)
    setAttributeIfChanged(id('hp-meter'), 'aria-valuenow', Math.ceil(Math.max(0, observed.hp)))
    set('hp', Math.ceil(Math.max(0, observed.hp)))
    const armor = !watching && !down && armoredReturn(state) && me.armorRemaining
    show('return-armor', !!armor)
    if (armor) {
      set('return-armor', armor)
      setAttributeIfChanged(id('return-armor'), 'aria-label', es ? 'Armadura' : 'Armor')
      setAttributeIfChanged(id('return-armor'), 'aria-valuenow', armor)
    }
    id('hp-bar').style.width = Math.max(0, observed.hp) + '%'
    id('hp-bar').style.background = observed.hp < 30 ? 'var(--d)' : 'var(--r)'
    const rank=id('hero-rank'),voice=id('voice-state'),tool=id('tool-state')
    showAssaultRank(rank,state,me,es,primaryKey('buy'))
    // Keep the voice indicator in the same scaling context as the live meter.
    // Restore its independent position for other modes and spectator views.
    if(rank.hidden&&voice.parentElement===tool)tool.parentElement.after(voice)
    else if(!rank.hidden&&voice.parentElement!==tool)tool.append(voice)
    const aid=aidHud(state,me,es)
    show('aid-hud',!!aid)
    if(aid)set('aid-hud',aid)
    const ownRole = operatorRoleName(me.role, settings.subtitleLanguage)
    const ownTeam = teams[me.team]
    const ownHero = (es ? [ownRole, ownTeam] : [ownTeam, ownRole]).filter(Boolean).join(' ')
    set('op-name', watching ? (es ? 'Observando a ' : 'Watching ') + observed.name + '  /  ' + cap(observed.role) :
      down ? (victim ? me.name : (es ? 'Equipo caído' : 'Squad down')) : [me.callsign, ownHero].filter(Boolean).join(' · '))
    setAttributeIfChanged(id('op-name'),'title',!down && !watching ? [ownHero, me.faction || state.factions?.[me.team]].filter(Boolean).join(' / ') : '')
    const gunName = (gun?.loan ? (es ? 'Préstamo · ' : 'Bound ') : '') + ((es && spanishWeapons[observed.weapon]) || w?.name || (observed.weapon === 'knife' ? es ? 'Cuchillo' : 'Knife' : '—'))
    const waitingForKit = me.reviveAt > t ? (es ? 'Equipo al reformarte' : 'Equipment on reform') :
      (es ? 'Esperando refuerzos' : 'Awaiting reinforcement')
    const sigil=!watching&&!down&&sigilCue(me.lanePerk,es)
    id('gun-name').toggleAttribute('data-sigil',!!sigil)
    set('gun-name', sigil || (watching ? (es ? 'Aliado · ' : 'Ally · ') + gunName : down ? waitingForKit : gunName))
    id('gun-name').classList.toggle('issued-pistol', observed.weapon === 'pistol' && (!down || watching))
    set('ammo', readout.mag)
    set('reserve', readout.reserve)
    setAttributeIfChanged(id('ammo'), 'data-ammo-state', readout.state)
    id('ammo').toggleAttribute('data-low-ammo', !watching && !!readout.low)
    const emptySmg = state.phase === 'live' && !state.paused && !state.result &&
      state.observerId === playerId && observed === me && isDrySmg(me)
    show('ammo-reload', !!readout.reload || emptySmg)
    show('ammo-reload-progress', !!readout.reload)
    if (readout.reload) {
      const label = watching ? (es ? 'Aliado recargando' : 'Ally reloading') : (es ? 'Recargando' : 'Reloading')
      const remaining = (readout.reload.end - t).toFixed(1).replace('.',es?',':'.') + ' s'
      set('ammo-reload-label', label + ' · ' + remaining)
      const bar = id('ammo-reload-progress')
      bar.value = readout.reload.progress
      bar.setAttribute('aria-label', label)
      bar.setAttribute('aria-valuetext', remaining)
    } else set('ammo-reload-label', emptySmg ? (es ? 'Sin munición' : 'Out of ammo') : '')
    set('wallet', (down ? (es ? 'Tus créditos · ' : 'Your credits · ') : '') + returnCredits(me.credits || 0, settings.subtitleLanguage) + ' CR')
    refreshSavings()
    show('tool-state', !down)
    showSignature(id('signature-line'),state,me,es,{
      echoTurns:callbacks.echoTurns?.(state,me),echoPreview:ownScene&&callbacks.echoPreview?.(),
      echoHelp:ownScene&&settings.tooltips&&!settings.focusedHud,
      live:ownScene&&callbacks.teamOrdersReady?.(now),binds:settings.binds,tool:primaryKey('tool'),
      overhead:picture?.overhead,yaw:picture?.yaw
    })
    showBattleCry(id('battle-cry'),state,me,es,{
      cry:primaryKey('cry'),crouch:primaryKey('crouch'),guard:primaryKey('guard'),
      down:callbacks.cryCrouched?.()??me.crouched,toggle:settings.holdCrouch===false,
    })
    const recharge = Math.ceil(me.toolReadyAt - t)
    id('tool-state').toggleAttribute('data-wait',recharge>0)
    const call=me.matchXp?.reinforcement
    const waiting=call?.armed?call.issue:me.support?.choice&&!me.support.choice.target
    const name=call?.armed?beaconName(es):(es && {quartermaster:'Bolsa de munición',medic:'Vendaje',scout:'Ojo observador',warden:'Alarma',trickster:'Emisor de eco'}[me.role]) || ROLE_TOOLS[me.role]?.name || me.role
    setAttributeIfChanged(id('tool-state'),'data-ability',call?.armed?'beacon':me.role)
    set('ability-key',primaryKey('tool'))
    set('ability-name',name)
    set('ability-state',recharge>0?recharge+(es?' s':'s'):waiting?(es?'En espera':'Waiting'):es?'Listo':'Ready')
    id('tool-state').toggleAttribute('data-pending',!!waiting)
    const lotus = healingLotus(state, me, primaryKey('useItem'), settings.subtitleLanguage)
    const inventory = [
      ...(me.packHeal ? [(es?'Botiquín +':'Health pack +') + me.packHeal + (es?' PV':' HP')] : []),
      ...(me.utility || []).map((k,index) => carriedSupply(k,index,me,t,es,primaryKey)),
      ...(lotus ? [lotus] : []),
      ...(me.hornUntil > t && me.hornUntil > 0 ? ['Horn · ' + primaryKey('useItem')] : []),
      ...(me.aegisUntil > t && me.aegisUntil > 0 ? ['Aegis'] : []),
    ]
    id('utility-state').toggleAttribute('data-lotus', !!lotus)
    show('utility-state', !down && !!inventory.length)
    set('utility-state', inventory.join(' / '))
    refreshRecovery()
    const equipment = equipmentFeedback(state, me, fieldAction('interact'), settings.subtitleLanguage, heldKeys)
    const liveActions = state.phase !== 'ended' && !state.result
    const socketChannel = liveActions && state.sockets.find(s => s.channel?.playerId === me.id)?.channel
    const c = liveActions && (socketChannel || me.fieldChannel || me.toolChannel || equipment?.channel)
    const finished=!c&&dressingFinish(state,me,es)
    id('channel-box').toggleAttribute('data-dressing-result',!!finished)
    id('channel-box').toggleAttribute('data-healed',!!finished?.gain)
    socketLanguage(id('channel'), socketChannel && (socketChannel.type === 'plant' || socketChannel.type === 'defuse') ? language : null)
    if (c) {
      const start = c.start ?? c.at,
        end = c.end ?? c.until
      const es = settings.subtitleLanguage === 'es'
      let label = c.label || cap(c.type || c.kind)
      if(c===me.toolChannel&&c.kind==='medic')label=dressingLabel(state,me,es)
      if (es && c === socketChannel && c.type === 'plant') label = 'Colocando la carga'
      if (es && c === socketChannel && c.type === 'defuse') label = 'Desactivando la carga'
      if (c.action === 'take' && isSalvageId(c.id)) {
        const drop=state.field.find(site=>site.id===c.id)
        if(drop)label=(es?'Recogiendo ':'Collecting ')+personalSupplyName(drop.type,es)
      }
      if (c.action === 'take' && c.label === 'Collect ammo') {
        const site = state.field.find(row => row.id === c.id)
        const offer = state.observerId === me.id && ammoPickupTerms({ ...c, site }, me)
        label = offer ? (es ? 'Recogiendo ' : 'Collecting ') + ammoBenefit(offer, settings.subtitleLanguage)
          : es ? 'Recogiendo munición' : 'Collecting ammo'
      }
      if (c.action === 'lotus') label = es ? 'Curando con el loto' : 'Healing with Lotus'
      if (es && c.action === 'take' && c.label === 'Apply camp dressing') label = 'Aplicando vendaje del campamento'
      if (es && c.action === 'recall') label = 'Regreso a la fuente'
      if (es && c.action === 'watcher') {
        if (c.label === 'Claim Watcher') label = 'Activando el vigía'
        if (c.label === 'Disable Watcher') label = 'Desactivando el vigía'
      }
      const seconds = Math.max(0, end - t).toFixed(1)
      set('channel', label + ' · ' + (es ? seconds.replace('.', ',') + ' s' : seconds + 's'))
      id('progress').style.width = Math.max(0, Math.min(100, ((t - start) / (end - start)) * 100)) + '%'
    } else if (finished) {
      set('channel',finished.text)
    } else if (!liveActions) {
      set('channel', '')
      id('progress').style.width = '0%'
    }
    show('channel-box', !!c||!!finished)
    if (equipment?.channel && c === equipment.channel && liveRecovery?.kind === 'satchel') show('resupply-guidance', false)
    const arrival = recentReturn(state, me)
    const gate = nearbyTwinGate(state, me, fieldAction('interact'))
    // A held key can already be channeling the next attempt as the cancellation arrives.
    set('gate-notice', gate?.notice)
    show('gate-notice', !!gate?.notice)
    const gearHint = settings.tooltips && equipment?.hint
    const context = isOpeningAssembly(state) ? '' : !c && !readout.reload && !arrival ? contextual(gate, gearHint, heldKeys) : gearHint || ''
    const hint = instructionText(context)
    const supplyInContext = contextualSupply(context,liveRecovery,selectedRoute,gearHint)
    if(hint && liveRecovery){
      const localWatcher=liveRecovery.kind==='watcher'&&liveRecovery.route&&Math.hypot(me.x-liveRecovery.route.x,me.z-liveRecovery.route.z)<=2.5&&/Watcher|vigía/i.test(hint)
      if(liveRecovery.campAmmo||supplyInContext||localWatcher)show('resupply-guidance',false)
    }
    show('reinforcement-notice', arrival)
    if (arrival) {
      id('reinforcement-notice').lang = settings.subtitleLanguage
      const loan=reinforcementLoan(me,t,language)?.text
      const canRun=state.singleLane && settings.tooltips && !settings.focusedHud && !loan &&
        ownScene && !onRoad && !state.paused && !c && !me.crouched && !me.scoped &&
        me.lastDamaged<me.reinforcement.respawnAt && me.lastFired<me.reinforcement.respawnAt &&
        callbacks.laneTravel?.choice(state,me)?.lane==='mid'
      const note=canRun ? midArrivalText(me.reinforcement,language,keyList('followLane').length&&primaryKey('followLane'),callbacks.isTouch?.())
        : reinforcementText(me.reinforcement,language)
      set('reinforcement-notice', [note,loan].filter(Boolean).join(' '))
    }
    if (panel === 'buy') {
      if (buyWindow(state,me) !== lastArmoryWindow || me.credits!==lastArmoryWallet) refreshBuy()
      else refreshReinforcement()
    }
    show('crosshair', !down)
    show('death', down)
    const details = id('damage-details')
    if (down) {
      const reforming = me.reviveAt > t
      const lifeKey = [state.matchId, me.id, me.deaths, reforming, me.deathRecap?.at].join('/')
      if (details.dataset.life !== lifeKey) {
        details.open = false
        message('')
      }
      details.dataset.life = lifeKey
      const headline = watching ? (es?'Viendo a ':'Watching ')+observed.name :
        reforming ? (es ? 'Reforma de la Égida' : 'Aegis reform') : (es ? 'Has muerto' : 'You died')
      const tiles={scout:0,warden:25,medic:50,quartermaster:75,trickster:100}
      id('death-face').style.backgroundPosition=(tiles[observed.role]??0)+'% '+(observed.team?100:0)+'%'
      const expires=reforming?me.reviveAt:me.respawnAt
      const progress=returnProgress(t,expires,me.deathRecap?.at)
      id('death').style.setProperty('--return-fraction',progress+'%')
      set('death-title', headline.toLocaleUpperCase(es ? 'es' : 'en'))
      if (enteringOwnDeath && !panel && !callbacks.displayedPicture?.()?.coldDeath) {
        id('death-announcement').lang = es ? 'es' : 'en'
        set('death-announcement', headline)
      }
      show('death-owner-health', watching)
      set('death-owner-health', watching ? es ? 'Tu salud · 0' : 'Your HP · 0' : '')
      const cause = me.deathRecap ? me.deathRecap.name || recapAttack(me.deathRecap,settings.subtitleLanguage) : me.deathCause
      const summary = id('damage-summary')
      const detailsLabel = es ? 'Detalles del daño' : 'Damage details'
      const knownCause = !reforming && me.deathRecap && cause
      const touch=callbacks.isTouch?.()
      if(!lossDisplay.show(state,me,es,primaryKey('scoreboard'),primaryKey('map'),touch,!!picture?.overhead)){
        // Older recordings and incomplete returns have no measured loss.
        set('damage-summary', (knownCause ? (es ? 'Último golpe · ' : 'Final hit · ') + knownCause : detailsLabel)+(touch?'':'  ·  Alt+I'))
        const label = knownCause ? (es ? 'Último golpe · ' : 'Final hit · ') + knownCause + '. ' + detailsLabel : detailsLabel
        if (summary.getAttribute('aria-label') !== label) summary.setAttribute('aria-label',label)
        const shortcutTitle = detailsLabel + (touch?'':' · Alt+I')
        if (summary.title !== shortcutTitle) summary.title = shortcutTitle
      }
      set('death-source', cause ? (es ? 'Último golpe · ' : 'Final hit · ') + cause : '')
      show('death-source', !!cause)
      const inspectable = !touch && !!picture?.inspectFallen
      show('death-inspect', inspectable)
      if (inspectable) {
        const arrows = unboundInspectArrows(settings.binds).map(a => a.label).join('')
        const mouse = es ? 'Ratón' : 'Mouse'
        set('death-inspect', (es ? 'Explora tu última vista' : 'Inspect your last view') + ' · ' + [mouse, arrows].filter(Boolean).join(' / '))
      }
      const planner = fieldAction('buy')
      show('death-pad', !reforming)
      const plan = currentPadPlan(now)
      schedulePadRefresh(plan)
      const hit = !pendingBuy && !panel ? plan?.hit : null
      const choose = es ? 'Elegir puesto' : 'Choose pad'
      const routePrompt = hit ? hit.text + ' · ' + choose : ''
      const hasPadButton = !reforming && !pendingBuy && !panel && plan?.lanes.length &&
        !id('death-recovery').hidden && !victim && !watching
      const padChoice = hasPadButton ? (hit ? routePrompt + ' ' + planner :
        returnPadChoice(me, t, planner, settings.subtitleLanguage)) : ''
      const padButton = id('return-pad-choice')
      const oldAction = document.activeElement
      const equipmentButton = id('death-equipment')
      show('return-pad-choice', !!padChoice)
      set('return-pad-choice', padChoice&&me.buybackOffer?.ready?padChoice+(es?' · Recompra':' · Buyback'):padChoice)
      const receipt = me.buyback&&me.buyback.death===me.deaths?(es?'Recompra · Fuente fijada':'Buyback · Fountain locked'):reinforcementText(me.reinforcement,settings.subtitleLanguage)
      set('death-pad', reforming ? '' : padChoice || !plan?.lanes.length ? receipt : returnPadHint(me,t,planner,settings.subtitleLanguage))
      const equipmentAvailable = !reforming && !padChoice && !pendingBuy && !panel && liveActions
      show('death-equipment', equipmentAvailable)
      equipmentButton.toggleAttribute('data-pad-pressure', Boolean(hit && equipmentAvailable))
      const gear = plan?.lanes.length ? (es ? 'Equipo y puesto' : 'Gear & spawn') : (es ? 'Equipo' : 'Gear')
      const express=me.buybackOffer?.ready&&!state.paused
      const gearLabel=express?(es?'Equipo · Recompra':'Gear · Buyback'):gear
      set('death-equipment-label',routePrompt?routePrompt+(express?(es?' · Recompra':' · Buyback'):''):gearLabel)
      set('death-equipment-key', planner)
      const retained = state.variant==='ancient-assault' && me.primary && WEAPONS[me.primary.id] &&
        !me.queuedBuy?.some(key=>WEAPONS[key]?.slot==='primary')
      show('death-next', !!retained || reforming)
      set('death-next', retained ? (es?'Conservas · ':'Kept · ')+(es&&spanishWeapons[me.primary.id]||WEAPONS[me.primary.id].name) :
        reforming ? (es?'Vuelves a la marca':'Return at marker') : '')
      show('death-controls', !!deathPhase || cycling || equipmentAvailable || !!retained || reforming)
      const actionReplaced = (oldAction === equipmentButton && !equipmentAvailable) || (oldAction === padButton && !padChoice)
      if ((skipLosingFocus || actionReplaced) && !panel && !document.querySelector('dialog[open]')) {
        const next = padChoice ? padButton : equipmentAvailable ? equipmentButton : id('damage-summary')
        next.focus({preventScroll:true})
        // A focused pad can expire while the compact recap is scrolled down.
        const card = id('death')
        if (card.scrollHeight > card.clientHeight) {
          const top = card.getBoundingClientRect().top + card.clientTop
          const control = next.getBoundingClientRect()
          if (control.top < top + 3) card.scrollTop += control.top - top - 3
          else if (control.bottom > top + card.clientHeight - 3) card.scrollTop += control.bottom - top - card.clientHeight + 3
        }
      }
      const ends = reforming ? me.reviveAt : me.respawnAt
      set('death-count', (reforming ? es ? 'Regresas en ' : 'Reforming in ' : es ? 'Regresas en ' : 'Respawn in ') +
        Math.ceil(Math.max(0, (ends ?? t) - t)) + 's')
      if (!me.deathRecap) set('death-cause', cause || (es ? 'Sin más datos del daño.' : 'No additional damage details.'))
    } else if (details.dataset.life) {
      lossDisplay.clear()
      schedulePadRefresh(null)
      id('death-equipment').removeAttribute('data-pad-pressure')
      set('death-announcement', '')
      set('damage-summary', es ? 'Detalles del daño' : 'Damage details')
      id('damage-summary').removeAttribute('aria-label')
      id('damage-summary').removeAttribute('title')
      details.open = false
      delete details.dataset.life
      show('return-pad-choice', false)
      set('return-pad-choice', '')
      for (const key of ['death-title','death-source','death-owner-health','death-cause','death-count','death-next','death-pad']) set(key, '')
    }
    renderEngagementFeedback(state, me, primaryKey, settings.subtitleLanguage, {ownScene,announce:fieldFocused})
    const supplyProgress = c && (c === equipment?.channel || c.action === 'recall' || (c.action === 'take' && c.id === liveRecovery?.campAmmo?.id))
    const supplyShown = !id('resupply-guidance').hidden || supplyInContext || supplyProgress
    const priorityGoal = defense || state.sockets.some(s => s.armedAt != null || s.exposed)
    const guard=state.variant==='ancient-assault'&&settings.tooltips&&!settings.focusedHud&&
      ownScene&&!priorityGoal&&!pulseExposed&&!c&&callbacks.teamOrdersReady?.(now)?{
        bind:guardBinding(primaryKey,callbacks.cryCrouched?.()??me.crouched,settings.holdCrouch===false),
        witness:callbacks.guardWitness?.()
      }:null
    const localTower = towerFeedback.update(state, me, id('local-tower-shield'), id('local-tower-action'), callbacks.towerInCamera,
      observed === me && !down && !!readout.reload, settings.subtitleLanguage, primaryKey, supplyShown, callbacks.centerTowerId, callbacks.escortTarget?.(),picture?.overhead&&settings.tooltips&&fieldFocused?callbacks.towerEdge:null,guard)
    if (localTower?.drawSlot && liveRecovery?.kind === 'swap' && liveRecovery.key === primaryKey(localTower.drawSlot))
      show('resupply-guidance', false)
    // Give the player one ordinary tower to act on. A second lane can still
    // show its threatened post on the map. Keep personal danger, team pings
    // and a home emergency even while following a chosen route.
    const committed=onRoad&&state.variant==='ancient-assault'&&state.phase==='live'&&
      !state.paused&&!state.waitingFor&&!state.result&&!state.lesson&&!state.range&&!down&&!watching
    const outerGoal=outer && !priorityGoal && !pulseExposed && !c && !localTower && !committed
    const fieldRoshan=!!route&&(witnessedRoshan||!quietMap&&!localTower&&!committed)
    show('mini-roshan',fieldRoshan&&(!quietMap||!route.alert)&&(!callbacks.travellingLane?.()||!!route.alert||witnessedRoshan))
    show('clock-roshan',fieldRoshan&&!!route?.alert)
    id('match-goal').toggleAttribute('data-outer-defense',Boolean(outerGoal))
    const pressure = fountainMapPressure(now)
    const fieldPressure = pressure && ownScene && !outerGoal && !localTower && !c && !clockRule &&
      !incomingSwap && (!openingView || openingView.phase === 'go')
    // A press that began during a countdown must not become a free shot
    // when the banks open. Explain how to recover only to the affected player.
    const releaseFire=duel&&!duelFrozen&&ownScene&&callbacks.triggerBlocked?.()
    const tip = race && t >= 4 && t < 15 && raceIntro(state,me,language,{
      enabled:settings.tooltips && !settings.focusedHud && ownScene && !defense &&
        !localTower && !outerGoal && !priorityGoal && !fieldPressure && !c && !supplyShown,
      running:!!callbacks.travellingLane?.(), follow:primaryKey('followLane'), touch:callbacks.isTouch?.()
    })
    const goal = releaseFire ? (esHud?'Suelta y pulsa de nuevo para disparar':'Release fire, then press again') :
      outerGoal ? [outer.title,outer.shield,outer.action].join(' · ') : tip || baseGoal
    id('home-defense').toggleAttribute('data-exposed-socket', Boolean(defense && goal === defense.title && state.sockets.includes(defense.target) && !armed.length))
    const goalNode = id('match-goal')
    if (fieldPressure) goalNode.dataset.outerPressure = pressure.tower
    else goalNode.removeAttribute('data-outer-pressure')
    set('ordinary-match-goal',fieldPressure ? '' : instructionText(goal))
    set('outer-hit-notice',fieldPressure ? pressure.text : '')
    const holdingOwnDeath = down && !watching && state.phase === 'live' && !state.result
    const showGoal = !!goal && (!openingView || openingView.phase === 'go') &&
      (priorityGoal || (!holdingOwnDeath && !localTower && !committed))
    const latestSignal = state.events?.findLast(e => e.inputSeq!==undefined && activeTeamPing(state,me.team,e))
    const homeAlert=state.squadCall?.home&&['Contact','Danger'].includes(latestSignal?.label)
    const showSignal=!!latestSignal && !repeatsLaneCard(state,me,latestSignal,callbacks.travellingLane?.(),localTower?.tower) &&
      (homeAlert || id('squad-call').hidden || latestSignal.actor!==(state.squadCall?.actor??state.squadOrder?.actor))
    // While following a road, keep distant strategy prompts on the map.
    // Urgent local warnings, the Bell at hand and explicit teammate pings survive.
    const signalFree=!showSignal && fieldFocused && !priorityGoal && !pulseExposed && !c
    const dispatch=signalFree && !onRoad && !localTower && !outerGoal && !fieldPressure && siegeSignal(state,me,esHud,primaryKey('map'),settings.tooltips)
    const bellLine=signalFree && !dispatch && (!onRoad&&!localTower||callbacks.laneTravel?.bell||state.riverBell&&Math.hypot(me.x-state.riverBell.x,me.z-state.riverBell.z)<12) && bellSignal(state,me,esHud,primaryKey('map'))
    const siegeLine=dispatch||bellLine
    const bell=state.riverBell
    const closeBell=bellLine && bell && Math.hypot(me.x-bell.x,me.z-bell.z)<12
    // Don't ask someone holding the circle to leave it for a closed tower.
    // Keep threats and live openings visible.
    if((closeBell||callbacks.laneTravel?.bell) && localTower?.side==='attack' && !localTower.available &&
       !state.structures.some(b=>b.id===localTower.tower&&b.shieldOpen)){
      show('local-tower-shield',false)
      show('local-tower-action',false)
    }
    show('tower-focus',!id('local-tower-shield').hidden)
    // Only fold the duplicate score strip. Other exposed posts still matter.
    for(const side of ['rad-lineup','dire-lineup']){
      const row=id(side)
      row.toggleAttribute('data-local-post',!!localTower&&!id('tower-focus').hidden&&row.dataset.frontPost===localTower.tower)
    }
    const signal=id('team-signal')
    signal.toggleAttribute('data-bell',!!bellLine)
    if(bellLine){
      signal.style.setProperty('--held',Math.round(100*bell.progress/bellRules.hold)+'%')
      signal.style.setProperty('--ring',bell.contested?'#ffe4ac':bell.team===me.team?'#70e1c3':bell.team<0?'#e5bc6d':'#ff947d')
      // The clock and capture fraction change continuously.
      signal.setAttribute('aria-live','off')
    }else if(signal.hasAttribute('aria-live'))signal.removeAttribute('aria-live')
    const pushThreat = priorityGoal || outerGoal || fieldPressure || pulseExposed || localTower?.verb === 'cover' ||
      armed.length || clockRule || incomingSwap || c
    // Routine instructions yield to the fight. Keep the minimap, current
    // order, score, earned rewards, team calls and urgent defenses intact.
    const fighting=ownScene&&!state.lesson&&state.phase==='live'&&!state.paused&&
      (t-me.lastFired<2.8||t-me.lastDamaged<2.8)
    const tutorialGoal=!duel&&!race&&!state.lesson&&ownScene&&
      (fighting||t>=40&&!id('squad-call').hidden)
    const genericGoal = (siegeLine||tutorialGoal) && !pushThreat && !state.structures?.some(b=>b.hp>0&&b.shieldOpen)
    const trainingStep=state.lesson&&!state.range&&!drillSkipped&&state.phase==='live'&&!state.paused
    show('match-goal',duel ? !!releaseFire :
      !trainingStep&&Boolean(fieldPressure || showGoal && !genericGoal))
    const compactPush = (me.openingPush || me.towerPush) && matchMedia('(max-width:780px) and (max-height:520px)').matches
    const lastPush = me.towerPush?.completedAt ?? me.openingPush?.completedAt
    const completedPush = Number.isFinite(lastPush) && t >= lastPush && t < lastPush + 4
    id('opening-push').toggleAttribute('data-complete',completedPush)
    const showPush = (!pushThreat && !localTower && !(compactPush && latestKill)) || completedPush
    const pushText = showPush && fieldFocused && observed === me && callbacks.openingPushReady?.(now)
      ? openingPushText(state, me, picture, language) || towerPushText(state, me, picture, language) : ''
    if (pushText) {
      const node = id('opening-push')
      const anchor = id(compactPush && completedPush ? 'regular-points-key' : 'feed')
      if (node.previousElementSibling !== anchor) anchor.after(node)
      if (node.lang !== language) node.lang = language
    }
    let contract=pushText
    if(pushText && me.openingPush?.count<2) {
      contract=(esHud?'Remates':'Last hits')+'  '+me.openingPush.count+'/2  •  '+(esHud?'hasta':'up to')+' 100 CR'
    }
    if(contract && settings.tooltips && !latestKill && !completedPush)
      contract=firstWaveHint(state,me,esHud)||contract
    set('opening-push',contract)
    setAttributeIfChanged(id('opening-push'),'title',pushText)
    const sameAction = showGoal && goal.socket && goal.socket === context.socket && goal.action === context.action
    const contextText = sameAction ? '' : hint
    id('hud-hint').toggleAttribute('data-fountain-shop',!!context?.fountainShop && !arrival)
    show('hud-hint', !!contextText || arrival)
    socketLanguage(id('context-hint'), contextText && context.socket ? language : null)
    set('context-hint', contextText)
    const flashed = observed.hp > 0 && observed.flashUntil > Math.max(0, t)
    show('flash', flashed)
    id('flash').style.background = settings.flashDark ? '#242724' : '#deded1'
    const lesson = state.lesson
    const showLesson = !!lesson && !drillSkipped && (!state.range || settings.rangeReadout)
    show('drill', showLesson)
    if (panel === 'map') show('map-lesson', showLesson)
    if (showLesson) {
      setAttributeIfChanged(id('drill'), 'lang', goalLanguage)
      set('drill-label', state.range ? (esHud ? 'Campo de tiro' : 'Aim range') : lesson.step + ' / ' + lesson.total + ' · ' + (drillGuide.label||lesson.title))
      const text = state.range ? rangeReadout(me, w, state.range, state.time, esHud) : drillGuide.text
      if (panel === 'map') {
        setAttributeIfChanged(id('map-lesson'), 'lang', goalLanguage)
        set('map-lesson', text)
      }
      set('drill-text', text)
    }
    show('team-signal',showSignal||!!siegeLine)
    if(siegeLine)set('team-signal',siegeLine)
    if(showSignal){
      const signal=teamSignalLabel(latestSignal.label,latestSignal.lane,esHud)
      set('team-signal',seatName(latestSignal.actor)+' · '+signal)
    }
    set('map-key', primaryKey('map'))
    const lookHint = settings.tooltips && picture?.overhead && !callbacks.isTouch?.() && !down && !watching && !panel &&
      state.phase==='live' && !state.paused && !(me.flashUntil>state.time)
      ? overheadLookText(settings.binds,settings.subtitleLanguage) : ''
    show('arena-look-hint',!!lookHint && t<15)
    if(lookHint) {
      set('arena-look-hint',lookHint.split('\n')[0])
      id('arena-look-hint').lang=esHud?'es':'en'
    }
    const travelling=callbacks.travellingLane?.()
    const interruption=callbacks.interruption?.(now)
    const canFollow=(!interruption?.waiting||travelling)&&!down&&!watching&&!panel&&state.phase==='live'&&!state.paused&&!(me.flashUntil>state.time)
    const followKey=(callbacks.isTouch?.()||keyList('followLane').length)&&fieldAction('followLane')
    const tripOpen=returnTrip.render(state,me,{mapKey:keyList('map').length?fieldAction('map'):'',language:settings.subtitleLanguage,binds:settings.binds,touch:callbacks.isTouch?.(),
      plan:down&&!panel?currentPadPlan(now):null,
      followKey:followKey||'',available:fieldFocused&&callbacks.teamOrdersReady?.(now)})
    const laneChoice=!fighting&&!tripOpen&&canFollow&&followKey&&!travelling&&settings.tooltips&&(callbacks.laneTravel?.choice(state,me)??laneOrder(state,me))
    const rallyLabel=laneChoice?.rally?rallyRunLabel(state,me,laneChoice,esHud,callbacks.laneTravel):null
    const offer=canFollow&&followKey&&(travelling||laneChoice&&rallyLabel!==''&&!atHomePost(laneChoice,me)&&(laneChoice.personal||!id('squad-call').hidden))
    show('lane-follow',!!offer)
    const held=!!(offer&&travelling&&interruption?.waiting)
    id('lane-follow').toggleAttribute('data-held',held)
    id('lane-follow').toggleAttribute('data-active',!!(offer&&travelling&&!held))
    if(offer){
      const label=held?(esHud?'Cancelar ruta en espera':'Cancel paused route'):
        travelling&&callbacks.laneTravel?.escorting?(esHud?'Dejar de escoltar':'Stop escort'):
        travelling?((callbacks.laneTravel?.bell?(esHud?'Campana':'Bell'):laneLabel(travelling,esHud))+(esHud?' · Detener marcha':' · Stop running')):
        laneChoice.kind==='road'?(esHud?'Volver al carril · ':'Back to lane · ')+laneLabel(laneChoice.lane,esHud):
        laneChoice.continueLane?(esHud?'Seguir · ':'Continue · ')+laneLabel(laneChoice.lane,esHud)+(laneChoice.tower?' T'+laneChoice.tower.tier:''):
        laneChoice.rally?rallyLabel:
        laneChoice.home?(esHud?'Ir a defender':'Run to defend'):laneChoice.personal?
        (laneChoice.kind==='defend'?(esHud?'Defender ':'Defend '):laneChoice.counter?(esHud?'Avanzar por ':'Push '):(esHud?'Ir a ':'Run '))+laneLabel(laneChoice.lane,esHud):
        (esHud?'Seguir carril':'Follow lane')
      const center=travelling&&!held&&!picture?.overhead&&settings.tooltips&&centerKeyLabel(settings.binds,esHud)
      const face=center?'  '+center+(esHud?' · Mirar ruta':' · Face path'):''
      const node=id('lane-follow')
      const text=followKey+'  ·  '+label
      if(node.textContent!==text+face||!node.firstElementChild){
        const turn=document.createElement('span')
        turn.textContent=face
        node.replaceChildren(text,turn)
      }
    }
    show('location',!quietMap && id('squad-call').hidden&&!offer)
    set('location', positionLabel(observed, settings.subtitleLanguage))
    const keyActions = []
    const hints = settings.tooltips && liveActions && !panel
    const mapHint = hints ? (esHud?'Órdenes':'Orders') : ''
    const buyHint = hints && !down && !duel && (state.variant==='ancient-assault' || state.range || dist(me,FOUNTAINS[me.team]) <= 7)
      ? (esHud?'Armería':'Armory') : ''
    if (hints) {
      if (buyHint) keyActions.push(['buy',buyHint])
      if(!down && keyList('camera').length)keyActions.push(['camera',esHud?'Vista':'View'])
      if(!duel)keyActions.push(['map',mapHint])
      keyActions.push(['scoreboard',esHud?'Partida':'Match'],['pause',esHud?'Menú':'Menu'])
    }
    // Desktop carries the orders and shop bindings beside their own readouts.
    // Keep the same actions in the compact strip when those labels cannot fit.
    const bellHint=fieldFocused&&settings.tooltips&&!interruption?.waiting&&(bellShortcut(state,me,esHud)||hireShortcut(state,me,esHud)||vanguardShortcut(state,me,esHud))
    show('bell-clock',!!bellHint)
    if(bellHint)set('bell-clock',bellHint)
    set('map-action',mapHint)
    show('armory-key',!!buyHint)
    if(buyHint){
      set('armory-bind',primaryKey('buy'))
      set('armory-action',buyHint)
    }
    const keyStrip = id('keys')
    // Overhead drops unverified bodies during repair. Explain that on the
    // first affected frame, including a short gap that would normally be quiet.
    const fieldWaiting=picture?.overhead&&!down&&!watching&&interruption?.waiting
    const connectionNotice=fieldWaiting?'waiting':interruption?.notice
    const notice=returnConnection(!panel&&state.phase!=='ended'&&connectionNotice,esHud,interruption?.interruptedRoute,fieldWaiting)
    if(notice){
      if(keyStrip.dataset.connection!==notice){
        keyStrip.dataset.connection=notice
        keyStrip.setAttribute('role','status')
      }
      if(keyStrip.lang!==(esHud?'es':'en'))keyStrip.lang=esHud?'es':'en'
    }else if(keyStrip.hasAttribute('data-connection')){
      delete keyStrip.dataset.connection
      keyStrip.removeAttribute('role')
      keyStrip.removeAttribute('lang')
    }
    const frozen=esHud?'Imagen detenida · Actualizando':'Last view frozen · Updating'
    const saved=notice==='restored'&&interruption.interruptedRoute&&!travelling&&callbacks.laneTravel?.pinned(state,me)
    const savedText=saved&&[esHud?'Ruta guardada':'Route saved',laneLabel(saved,esHud),followKey&&(followKey+(esHud?' continuar':' resume'))].filter(Boolean).join(' · ')
    const dragHint=localPlay && hints && mouseMode==='drag' && !down && !picture?.overhead && t<12
    const keyMarkup = notice?esc(interruption.still?frozen:savedText||connectionText(notice,esHud,interruption.interruptedRoute,fieldWaiting)):
      dragHint?(esHud?'<span><kbd>Alt</kbd> + arrastrar para mirar · Clic para disparar</span>':'<span><kbd>Alt</kbd> + drag to look · Click to fire</span>'):
      keyActions.map(([binding,label]) =>
      '<span data-hud-key="'+binding+'"><kbd>'+esc(primaryKey(binding))+'</kbd> '+label+'</span>').join(' ')
    if (keyStrip.lastMarkup !== keyMarkup) {
      keyStrip.innerHTML = keyMarkup
      keyStrip.lastMarkup = keyMarkup
    }
    show('keys', Boolean(notice||dragHint||keyActions.length&&!fighting))
    const openingResult = state.phase === 'ended' && !postSeen && now>=assaultDebriefAt
    const markedTower = pressure?.tower ?? null
    if (openingResult || markedTower !== miniPressureTower || now - lastHud > 100) {
      if(panel==='buy'||panel==='map')refreshSquadBuys()
      if (!victim) tacticalMap(id('mini'), tacticalState(), observed, false, false, settings.subtitleLanguage,mapRecovery?.route,!quietMap,pressure)
      if (panel === 'map') {
        syncMapPace(esHud,now)
        syncBell(id('river-bell'),state,me,esHud,callbacks.teamOrdersReady?.(now)!==false)
        syncMapOrders(id('map-orders'),state,me,esHud,callbacks.laneTravel,followKey)
        refreshSiegeRecap(esHud)
        tacticalMap(id('big-map'), tacticalState(), observed, true, false, settings.subtitleLanguage,mapRecovery?.route,true,pressure,lossHistory.mark(state,me))
      }
      miniPressureTower = victim ? null : markedTower
      lastHud = now
    }
    if (openingResult) {
      postSeen = true
      openPanel('result')
      if(finishEntry&&!document.hidden){
        const record=id('modal').querySelector('.result-record')
        if(record){
          if(!settings.reducedMotion)record.closest('.modalbox').setAttribute('data-finish-entry','')
          callbacks.finishSound?.(record.dataset.outcome)
        }
      }
      finishEntry=false
    }
    if (now - lastTable > 500) {
      if (panel === 'scoreboard') drawPanel()
      if (panel === 'comms') { updateChat(); for (const p of state.players) set('control-name-' + p.id, p.name) }
      if (panel === 'buy') refreshBuy()
      lastTable = now
    }
    captions.expire(now)
  }
  function setSession(info, previousFrame = state) {
    nextPush.seat(info)
    clearOwnerReadouts()
    outerDefense.reset()
    const sameImpactOwner = info.matchId === session.matchId && info.room === session.room &&
      info.playerId === session.playerId
    shotMarks.start(sameImpactOwner,previousFrame)
    set('death-announcement', '')
    requestedPause = null
    opening.reset(state)
    // Reconnection of the same seat can retain an earlier personal witness.
    // An opaque marker carries continuity into the result. No credential is copied into history.
    previousResultView = null
    if (!info.token || session.token !== info.token || info.matchId !== session.matchId ||
        info.room !== session.room || info.playerId !== session.playerId) resultParticipant = info.token ? Symbol() : null
    beginReceiptSession(id('engagement-receipt'),state,info.playerId,info.matchId)
    if (session.matchId && info.matchId !== session.matchId) {
      towerFeedback = createTowerFeedback()
      captions.clear()
      postSeen = false
      lastEvent = -1
      lastPublicEvent = -1
      history.length = 0
      lastBuy = ''
      receiptRevision = 0
      lastHud = 0
      clearEliminationFeed()
      close(false)
    }
    fountainClaim=null
    // A new transport has no original confirmation gesture. Its first state
    // still restores the authoritative kit, queue and latest decision.
    const sameCustomer = sameImpactOwner && info.token && info.token === session.token
    if (pendingBuy) finishOrder(false, sameCustomer ? 'Connection restored. Check your equipment and queued order before retrying.' : '')
    if (!sameCustomer) {
      basket=[]
      fieldDraft=null
      lossDisplay.clear()
      lossHistory.clear()
      fountainStatus.reset()
      if (commerceToast) message('')
      lastBuy = ''
      receiptRevision = 0
    }
    session = { ...info }
    if (sameImpactOwner && panel === 'result' && id('result-primary')?.disabled) {
      drawPanel()
      id('result-primary').focus({preventScroll:true})
    }
    for (const id of info.blocked ?? []) blocked.add(id)
    for (const id of info.mutedVoice ?? []) mutedVoice.add(id)
    for (const id of info.mutedText ?? []) mutedText.add(id)
    ++probeRun
    setConnection(info)
    if (!isPlaying) drawLobby()
  }
  syncSettings()
  drawLobby()
  probe()
  return {
    update,
    returnTripKey:returnTrip.key,
    toggleReturnRun:returnTrip.toggleRun,
    shotMarks,
    updateOpeningClock,
    clearSocketInteraction: captions.clearSocketInteraction,
    setListeningEye: captions.setListeningEye,
    setCasterCaption: captions.setCaster,
    updateDiagnostics,
    quickRecover,
    setReinforcementResume,
    setMouseMode,
    mouseCaptureBlocked: () => mouseMode==='blocked',
    lobby,
    message,
    setVoice,
    setConnection,
    showCapability,
    graphicsFailure,
    toggle: openPanel,
    backToPause,
    close: () => close(false),
    setBusy,
    correctRoom: starter?.correctRoom,
    setSession,
    settings,
    isOverlayOpen: () => !!panel,
    isResultOpen: () => panel === 'result',
    isPauseOpen: () => panel === 'pause',
    isArmoryOpen: () => panel === 'buy' || panel === 'respawn',
    leaveArmory(){if(panel==='buy'||panel==='respawn')close(false,true)},
    isMapOpen: () => panel === 'map',
    beginRespawnShop,
    presentRespawnShop,
    cancelRespawnShop(){if(panel==='respawn') close()},
    fountainPresentation(next,owner) {
      if (panel!=='buy'||!id('fountain-shop')||!livingFountain(next,owner)) return null
      if (!pendingBuy) return 'browse'
      return armoryConfirmation(pendingBuy,next,owner)?'settled':'pending'
    },
    armoryRefused,
    reviewStarterOrder(items,text) {
      if (!state||state.phase==='ended') return
      if(panel!=='buy')openPanel('buy')
      basket=items.filter(item=>Object.hasOwn(WEAPONS,item)&&me[WEAPONS[item].slot]?.id!==item)
      lastBuy=text
      if (livingFountain(state,me)) fountainStatus.problem(text)
      refreshBuy()
      message(livingFountain(state,me) ? counterNotice(text,settings.subtitleLanguage) : text,true)
    },
    isScoreboardOpen: () => panel === 'scoreboard',
  }
}
