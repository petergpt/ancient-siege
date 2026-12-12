import {duelCamera} from './river-duel.js';
import {localPlay,openMatchHost} from './match-host.js';
import {talentLevel} from '../game/hero-talents.js';
import {carePress} from './care-hints.js';
import {nextRoad} from './lane-record.js';
import {canBuyback} from './buyback.js';
import {createHoverSampler} from './overhead-hover.js';
import {firstFrameDelay} from './draw-recovery.js';
import {WEB_VERSION} from './web-version.js';
import {supplyName as utilityName} from './personal-supplies.js';
import {PROTOCOL,applyStateDelta} from '../game/wire.js';
import { createComms } from './comms.js';
import {ownerShotSpread} from './owner-shot-spread.js';
import {paintSpreadReticle} from './spread-reticle-art.js';
import { createUI, homeDefuseDuty } from './ui.js';
import { createLanePhaseClock, clearLaneContact, renderLaneContact } from './lane-contact.js';
import { displayedTowerChanged, presentTowerFireAim } from './tower-feedback.js';
import { createAudio } from './audio.js';
import { createFountainPressure } from './fountain-pressure.js';
import { createClockSignals } from './clock-warning.js';
import {heightAt} from '../game/map.js';
import {moveOperator} from '../game/neutrals.js';
import {isOpeningAssembly,openingCommand} from '../game/opening.js';
import {createPresentationRetry,needsInPageRetry} from './presentation-retry.js';
import {createScoreboardHold} from './scoreboard-hold.js';
import {createFireTrigger,createPresentedFireEdge} from './fire-trigger.js';
import {createWeaponSelection,createWheelSteps,wheelBinding} from './weapon-controls.js';
import {createCampAmmoHandoff} from './camp-ammo-handoff.js';
import {createSatchelEquipHandoff} from './recovery-choice.js';
import {createAimCapture} from './pointer-capture.js';
import {createTouchControls} from './touch-controls.js';
import {touchCamera} from './touch-camera.js';
import {isSoloMatch} from './solo-pause.js';
import {createSoloRematch,starterBasket} from './solo-rematch.js';
import {createConnectionWatch,recoveryCopy,resumeBlocked} from './match-interruption.js';
import {createAwardFeedback} from './award-feedback.js';
import {createAwardBatch,awardBatchText} from './award-batch.js';
import {observePriorCreepFinish} from './engagement-feedback.js';
import {createOwnerCombatFeedback} from './owner-combat-feedback.js';
import {mountOwnerCombatArt} from './owner-combat-art.js';
import {clearFinishPixel} from './finish-coin-handoff.js';
import {createOwnerHurtVignette} from './owner-hurt-vignette.js';
import {createArmoryReturn} from './armory-return.js';
import {returnPadWindow} from './reinforcement.js';
import {createReturnPadClock} from './return-pad-clock.js';
import {armoryConfirmation, ORDER_TIMEOUT_MS} from './armory-confirmation.js';
import {buyWindow} from './armory-savings.js';
import {createFrameInterpolator} from './frame-poses.js';
import {createOwnerWalk,walkAxes} from './owner-walk.js';
import {createOverheadPointer,createOverheadPress,createOverheadShotPoints,currentOverheadFrame,freshOverheadControls,overheadAxes} from './overhead-input.js';
import {createOverheadLook,overheadLookKeys,routeHeading,overheadMouseOrders,overheadWheelZoom} from './overhead-look.js';
import {createLaneTravel} from './lane-travel.js';
import {createOverheadWalk} from './overhead-walk.js';
import { takeReturningSeat,seatEntry,joinEntryRoom,writeSeat,seatStorageNotice } from './return-seat.js';
import { viewedOperator } from './perspective.js';
import { createAllyFollow } from './ally-follow.js';
import {createBoltLaunches} from './bolt-launch.js';
import {createDeathPresentation,unboundInspectArrows} from './death-presentation.js';

const canvas=document.querySelector('#game');
let touch=null;
let spreadReticle,laneContactElement,towerShieldElement,towerActionElement,receiptElement;
let wireState=null, state=null, previous=null, session=null, ws=null, opts=null, generation=0, reconnectTimer=0;
let view, settings={}, yaw=0,pitch=0,seq=0,firePress=0,firePressTick=0;
let pose=null, received=0,lastFrame=performance.now(),lastUI=0,lastSend=0;
const ownerWalk=createOwnerWalk();
const deathPresentation=createDeathPresentation();
const allyFollow=createAllyFollow();
const fountainPressure=createFountainPressure();
const returnPads=createReturnPadClock();
const lanePhases=createLanePhaseClock();
const boltLaunches=createBoltLaunches();
const silenceBoltLaunch=()=>false;
let connectionEpoch=0;
const satchelEquipHandoff=createSatchelEquipHandoff();
const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
let displayedPicture=null;
let ownerArt;
const arenaPointer=createOverheadPointer();
const hoverSampler=createHoverSampler();
const arenaLook=createOverheadLook();
const arenaWalk=createOverheadWalk();
const laneTravel=createLaneTravel();
let planOnMap=false;
let repair=0,keepDirectionsUntil=0,runAtHorn=false,deployRun=false,faceLane=false,stillUntil=0;
let arenaZoom=1;
const arenaPress=createOverheadPress();
const arenaShotPoints=createOverheadShotPoints();
let arenaEnabled=false,aimValid=false,arenaRenew=false,arenaReleaseAt=0;
let cursorShown=false,pointShown=false,arenaShown=false,shownX,shownY;
try{arenaEnabled=localStorage.getItem('siege.cameraView')==='overhead';}catch{}
function arenaCursor(show){
  const root=document.documentElement;
  if(show!==cursorShown){root.toggleAttribute('data-overhead-active',show);cursorShown=show;}
  const present=show&&arenaPointer.present;
  if(present!==pointShown){root.toggleAttribute('data-overhead-point',present);pointShown=present;}
  const {x,y}=arenaPointer.point;
  if(present&&(x!==shownX||y!==shownY)){
    root.style.setProperty('--arena-x',(x+1)*50+'%');
    root.style.setProperty('--arena-y',(1-y)*50+'%');
    shownX=x;shownY=y;
  }
}
function resetArena(keepLane=false){
  arenaLook.reset();arenaWalk.cancel();if(!keepLane)laneTravel.cancel();
  hoverSampler.reset();arenaShotPoints.clear();arenaPress.clear();arenaRenew=false;arenaReleaseAt=0;aimValid=false;arenaCursor(false);
  if(displayedPicture)displayedPicture.overhead=false;
}
function showArenaPicture(show){
  if(show!==arenaShown){
    document.documentElement.toggleAttribute('data-overhead-camera',show);
    arenaShown=show;
  }
  if(!show){
    arenaCursor(false);
    if(displayedPicture)displayedPicture.overhead=false;
  }
}
window.addEventListener('siege:camera-view',e=>{
  let selected=e.detail?.view;
  if(selected!=='overhead'&&selected!=='first-person'){
    try{selected=localStorage.getItem('siege.cameraView');}catch{return;}
  }
  const enabled=selected==='overhead';
  if(arenaEnabled===enabled)return;
  idleBackdrop=null;
  // A lane order is independent of camera aim. Keep it across a live switch
  // while dropping every held action, click destination and old depth sample.
  const now=performance.now();
  const keepLane=!!laneTravel.lane&&state?.phase==='live'&&!state.paused&&me()?.hp>0&&
    state.observerId===session?.playerId&&!suspended&&!ui.isOverlayOpen()&&
    !document.hidden&&document.hasFocus()&&currentOwnerConnection(now);
  arenaEnabled=enabled;ownerArt?.clearHandoff?.();resetArena(keepLane);clearHeld(false,keepLane);
  // Overhead uses the same absolute pointer as the menus. Going back to
  // first person needs a fresh lock inside this camera-switch gesture.
  if(session)ui.setMouseMode(!enabled&&dragLook?'drag':'native');
  if(enabled)unlock();
  else if(session&&firstDraw&&!suspended&&!ui.isOverlayOpen()&&me()?.hp>0){
    captureWhilePlaying(false);
  }
  if(session)flush(true);
});
function resetDeathPresentation(keepLane=false){
  resetArena(keepLane);
  ui.clearSocketInteraction();
  boltLaunches.reset();
  allyFollow.clear();
  satchelEquipHandoff.reset();
  audio.stopSpatial();
  clearPersonalFx();
  deathPresentation.clear();displayedPicture=null;view?.clearDeathView?.();
}
const campAmmoHandoff=createCampAmmoHandoff();
let creepViewEpoch=0, awaitingCreepBaseline=true;
function resetCreepView(){
  ownerArt?.clearHandoff?.();
  clearLaneContact(laneContactElement);
  presentTowerFireAim(towerActionElement,null);
  if(view){view.clearCasterCaption();ui.setCasterCaption(null);}
  ++creepViewEpoch;
  campAmmoHandoff.reset();
  view?.resetCreepDefeats?.();
}
let rtt=null,lastRttAt=0,measurementStart=0,measuring=false;
const presentedFrames=[];
let idleBackdrop=null;
function resetMeasurements(){
  idleBackdrop=null;
  presentedFrames.length=0;rtt=null;lastRttAt=0;measurementStart=performance.now();measuring=false;
  ui.updateDiagnostics?.(null,null);
}
function measuredFps(at){
  if(!measuring||document.hidden)return null;
  presentedFrames.push(at);
  // Retain the preceding interval at the two-second boundary, including slow frames.
  while(presentedFrames.length>3&&presentedFrames[1]<=at-2000)presentedFrames.shift();
  const elapsed=at-presentedFrames[0];
  return presentedFrames.length>=3&&elapsed>=350?(presentedFrames.length-1)*1000/elapsed:null;
}
function measuredLatency(now){return measuring&&lastRttAt&&now-lastRttAt<3000?rtt:null;}
const keys=new Set(), toggles={}, pulses={};
const fireTrigger=createFireTrigger(),fireEdge=createPresentedFireEdge();
const weaponSelection=createWeaponSelection(()=>sessionStorage),wheelSteps=createWheelSteps();
let suspended=false, resumePrompt=false, presentationFailed=false, deathCursor=false, captureAfterReturn=false;
let soloPauseIntent=null, pendingResume=null, resumeOnEscapeUp=false, pausedRun=null;
const link=createConnectionWatch();
let returnedSeat=false,stoppedRoute=false,interruptedRoute=false,interruptedHold=false;
let armoryReturn;
let openingLane=null, starterOrder=null, starterProblem=null, entryCapture=null, soloRematch=null;
function interruptEntryCapture(){
  if(!entryCapture)return;
  entryCapture.interrupted=true;
  suspended=true;resumePrompt=true;
  ui.setMouseMode(arenaEnabled?'native':'blocked');
}

function endStarterOrder(problem=null){
  if(!starterOrder)return;
  clearTimeout(starterOrder.timer);
  if(problem)starterProblem={items:starterOrder.items,text:problem};
  starterOrder=null;
  clearHeld();
}

function fundStarterAtFountain(owner){
  const order=starterOrder;
  if(!order)return;
  if(!order.seq){
    if(state.waitingFor>0 || state.paused)return;
    if(session.matchId!==state.matchId||owner.id!==session.playerId||owner.hp<=0||
        buyWindow(state,owner)!=='fountain'){
      endStarterOrder('Review your order in the armory at your fountain.');
      return;
    }
    // Send the ordinary basket command only once the newly allocated seat can buy.
    clearHeld();
    pulses.buy=order.items;
    order.matchId=state.matchId;order.ownerId=owner.id;
    order.revision=owner.armoryReceipt?.revision??0;
    order.seq=flush(true);
    if(!order.seq){
      delete pulses.buy;
      endStarterOrder('The order could not be sent. Check your equipment before retrying.');
      return;
    }
    order.timer=setTimeout(()=>{
      if(starterOrder===order)endStarterOrder('Order unconfirmed. Check your equipment before retrying.');
    },ORDER_TIMEOUT_MS);
    return;
  }
  const decision=armoryConfirmation(order,state,owner);
  if(decision)endStarterOrder(decision.accepted?null:decision.receipt?.message||'Order declined. Review your equipment.');
}
let firstSnapshot=false, firstDraw=false, joinTimer=0, lastPresented=0, lastDrawEnd=0;
let prepared=false,returningSeat=false,previewDrawn=false,recoveringGraphics=false;
let lastPreparationStep=0;
let reloadTarget=null;
const graphicsRetry=createPresentationRetry();
const restoring=document.querySelector('#restoring');
const recovery=document.querySelector('#seat-recovery');
const retrySeat=recovery.querySelector('[data-recovery=retry]');
const recoveryMessage=document.querySelector('#recovery-message');
function paintRecovery(reason,delay){
  const es=settings.subtitleLanguage==='es';
  const copy=recoveryCopy(es,session.room,session.savedInTab!==false,reason,delay);
  recovery.lang=es?'es':'en';
  document.querySelector('#recovery-title').textContent=copy.title;
  document.querySelector('#recovery-seat').textContent=copy.seat;
  recoveryMessage.textContent=copy.message;
  retrySeat.textContent=copy.retry;
  recovery.querySelector('[data-recovery=cancel]').textContent=copy.cancel;
}
const diagnostics={phase:'lobby',firstSnapshotTick:null,firstFrameTick:null,rendererError:null};
function transition(phase,extra={}){
  Object.assign(diagnostics,{phase},extra);
  window.dispatchEvent(new CustomEvent('siege:session-state',{detail:{...diagnostics}}));
}
function showSeatGraphicsFault(retrying=false){
  const issue=graphicsRetry.issue;
  if(!issue)return;
  ui.graphicsFailure(issue.stage+'. '+issue.reason+' Your seat in '+session.room+' is held in this tab. '+seatStorageNotice,retrying);
}
function memoryOnlySeat(){
  if(!needsInPageRetry(session,()=>seatEntry().seat))return false;
  session.savedInTab=false;
  return true;
}
function failPresentation(stage,error){
  resetDeathPresentation();
  if(presentationFailed&&!graphicsRetry.pending)return;
  ui.setReinforcementResume(null);
  armoryReturn?.cancel();
  resetCreepView();
  entryCapture=null;presentationFailed=true;clearTimeout(joinTimer);scoreboard.cancel();clearHeld();pending=[];firePress=0;
  restoring.hidden=true;recovery.close();suspended=true;resumePrompt=false;comms.release();flush(true);unlock();
  const reason=error?.message??String(error);
  transition('recoverable',{rendererError:reason});
  if(memoryOnlySeat()){
    graphicsRetry.failed(stage,reason);firstDraw=false;showSeatGraphicsFault();
  }else{
    const hint=session?.room?' Reload to rejoin your reserved seat.':' Reload to try again.';
    if(session?.token)ui.graphicsFailure(stage+'. '+reason+hint);
    else{ui.lobby();ui.showCapability(stage+'. '+reason+hint);}
  }
  console.error('Ancient Siege '+stage,error);
}
const buildReady=import('../game/release.js').then(m=>m.BUILD).catch(async error=>{
  if(localPlay)throw error;
  const health=await (await fetch('/health',{cache:'no-store'})).json();
  if(health.protocol)throw error;
  return health.build;
});
const aimButtons=new Set();
let selectedUtility=0, hadLock=document.pointerLockElement===canvas, dragLook=false, dragX=0, dragY=0, pending=[];
const audio=createAudio(eye=>ui.setListeningEye(eye));
const personalFx=createOwnerCombatFeedback();
const awardFeedback=createAwardFeedback(), awardBatch=createAwardBatch();
let personalFxActive=false;
function clearPersonalFx() {
  hurtVignette.clear();
  paintSpreadReticle(spreadReticle,null);
  personalFx.reset();
  awardFeedback.reset();
  awardBatch.clear();
  if (personalFxActive) window.dispatchEvent(new Event('siege:owner-combat-reset'));
  personalFxActive=false;
}
function canShowPersonalFx() {
  return prepared && firstSnapshot && firstDraw && !awaitingCreepBaseline && !returningSeat &&
    ws?.readyState===WebSocket.OPEN && session?.matchId===state?.matchId &&
    state?.phase==='live' && !state.paused && !document.hidden && document.hasFocus() &&
    !suspended && !ui.isOverlayOpen() && !recovery.open && !presentationFailed && !recoveringGraphics;
}
function presentPersonalFx(pass,now) {
  if (!canShowPersonalFx() || !['match','victim','neutral'].includes(pass)) {
    clearPersonalFx();
    return;
  }
  if (now-received>=500) {
    // The last frame still belongs to this owner. Discard obsolete effects but
    // retain the authoritative HP baseline for incoming same-life packets.
    personalFx.present();
    hurtVignette.clear();
    awardFeedback.reset();
    awardBatch.clear();
    if (personalFxActive) window.dispatchEvent(new Event('siege:owner-combat-reset'));
    personalFxActive=false;
    return;
  }
  const cue=personalFx.present(now),owner=me();
  hurtVignette.present(displayedPicture?.phase,cue,
    settings.reducedMotion || reduceMotion.matches ? 0 : settings.damageVignette,
    owner,displayedPicture,view?.overheadHurtAnchor);
  if (cue) {
    lastUI=-Infinity; // Paint the actual HP and its receipt in the same HUD frame.
    audio.ownerCombat(cue);
    window.dispatchEvent(new CustomEvent('siege:owner-combat',{detail:cue}));
  }
  if (pass==='match' && owner?.hp>0 && state.observerId===session.playerId) {
    const batch=awardBatch.present();
    if (batch) {
      lastUI=-Infinity;
      const detail={kind:'award',language:settings.subtitleLanguage,...batch,...awardBatchText(batch,state,settings.subtitleLanguage)};
      audio.ownerCombat(detail);
      window.dispatchEvent(new CustomEvent('siege:owner-award',{detail}));
    }
  } else awardBatch.clear();
}
const clockSignals=createClockSignals(stage=>audio.clockWarning(stage));
let comms,scoreboard;
function playingConnection() {
  return diagnostics.phase==='playing' && ws?.readyState===WebSocket.OPEN && !recovery.open && !returningSeat;
}
function currentOwnerConnection(now) {
  return playingConnection() && !link.waiting && now-received<500;
}
function waitForPicture(now,reason){
  const keepRouteNotice=interruptedRoute&&link.notice(now)==='restored';
  if(reason!=='gap')keepDirectionsUntil=0;
  if(!link.wait(now,reason))return;
  pausedRun=null;
  repair++;
  stillUntil=received+1700;
  const live=(reason==='gap'||reason==='expired'||reason==='delta')&&firstDraw&&!returningSeat&&
    !suspended&&!armoryReturn.pending&&!ui.isOverlayOpen()&&!document.hidden&&document.hasFocus()&&
    state?.phase==='live'&&!state.paused&&me()?.hp>0&&state.observerId===session?.playerId;
  // Retain an explicit lane destination only. A click point and all one-shot
  // actions die here. Steering stays neutral until the host answers this repair.
  const keepLane=live&&laneTravel.hold(received,now);
  keepDirectionsUntil=live&&reason==='gap'?received+1100:0;
  if(!keepLane&&laneTravel.lane&&!laneTravel.bell&&!laneTravel.engine&&!laneTravel.rally&&!laneTravel.road)laneTravel.pin(state,me(),laneTravel.lane);
  interruptedRoute=keepRouteNotice||!!(!keepLane&&laneTravel.lane||arenaWalk.destination);
  interruptedHold=!!(aimButtons.size||[...keys].some(k=>!movementKey(k))||Object.values(toggles).some(Boolean));
  clearHeld(now<keepDirectionsUntil,keepLane,reason==='gap'||reason==='expired');comms.release();armoryReturn.cancel();pending=[];ownerWalk.reset(seq);
  arenaShotPoints.clear();aimValid=false;ui.shotMarks.suspend(state);
  clearPersonalFx();resetCreepView();awaitingCreepBaseline=true;lastUI=-Infinity;
}
function checkPicture(now){
  if(!firstSnapshot||!playingConnection()||state?.phase==='ended'||document.hidden)return;
  if(now-received>=500)waitForPicture(now,'gap');
  if(link.waiting){
    const lane=laneTravel.bell||laneTravel.engine||laneTravel.rally||laneTravel.road?null:laneTravel.lane;
    if(laneTravel.expireHold(now)){
      if(lane)laneTravel.pin(state,me(),lane);
      interruptedRoute=true;
    }
  }
  if(link.retry(now))send({type:'resync',repair});
}
function returnPadPlan(frame,owner,language,now) {
  if (!currentOwnerConnection(now) || !owner || session?.playerId!==owner.id ||
      frame?.matchId!==session?.matchId || state?.matchId!==frame.matchId || document.hidden || !document.hasFocus()) return null;
  // A packet can land between painting a button and pressing it. Validate the
  // current owner of the displayed return, then use that seat's newest options.
  const current=me();
  if (!current || owner.hp>0 || current.team!==owner.team || current.deaths!==owner.deaths ||
      current.respawnAt!==owner.respawnAt) return null;
  if(current.buyback&&current.buyback.death===current.deaths)return null;
  const plan=returnPads.read(state,current,now);
  if (!plan) return null;
  const hit=plan.lanes.length ? fountainPressure.readForPads(state,current,plan.lanes,language,now) : null;
  return {...plan,hit};
}
const ui=createUI({join,action,finishSound:audio.finishSound,returnPadPlan,displayedPicture:()=>displayedPicture,campAmmoAtFeet:campAmmoHandoff.ready,
  isTouch:()=>!!touch?.active,triggerBlocked:()=>held('fire')&&!fireTrigger.held,
  cryCrouched,guardWitness:()=>view?.guardWitness?.(),
  interruption:now=>({still:document.documentElement.hasAttribute('data-field-still'),waiting:link.waiting,
    pausing:soloPauseIntent===true,notice:link.notice(now),returned:returnedSeat,route:stoppedRoute,resumeLane:pausedRun?.order.lane,interruptedRoute}),
  runAtHorn:()=>runAtHorn,teamOrdersReady:currentOwnerConnection,echoTurns:(s,p)=>view?.echoTurns?.(s,p),echoPreview:()=>view?.echoPreview?.(),laneTravel,travellingLane:()=>laneTravel.lane,
  fountainPressure:fountainPressure.read,
  openingPushReady:now=>currentOwnerConnection(now)&&!suspended&&!starterOrder&&!starterProblem,
  satchelEquipReady:satchelEquipHandoff.ready,supplyInCamera:(state,point)=>view?.supplyInCamera?.(state,point),towerInCamera:(state,tower)=>view?.towerInCamera(state,tower),towerEdge:tower=>view?.towerEdge(tower),escortTarget:()=>view?.escortTarget?.(),centerTowerId:state=>view?.centerTowerId(state),keyHeld:code=>keys.has(code),panelChanged(type){
    idleBackdrop=null;
    if(type!=='map')planOnMap=false;
    resumeOnEscapeUp=false;
    if(type){if(type!=='scoreboard')stoppedRoute||=!!(laneTravel.lane||arenaWalk.destination);pendingResume=null;arenaCursor(false);arenaShotPoints.clear();ui.shotMarks.suspend(state);boltLaunches.cancel();clearPersonalFx();resetCreepView();clearPanelInput(type);comms?.release();if(session)flush(true);}
    else if(!suspended){returnedSeat=false;stoppedRoute=false;}
    if(type!=='scoreboard')scoreboard?.cancel();
  },settings(v){idleBackdrop=null;Object.assign(settings,v);audio.set(settings);comms?.setVolume(settings.volume*settings.teamVolume);}});
spreadReticle=document.getElementById('crosshair');
laneContactElement=document.getElementById('lane-contact');
towerShieldElement=document.getElementById('local-tower-shield');
towerActionElement=document.getElementById('local-tower-action');
receiptElement=document.getElementById('engagement-receipt');
const hurtVignette=createOwnerHurtVignette(document.getElementById('hurt'));
ownerArt=mountOwnerCombatArt(document.getElementById('hud'),{receipts:true});
const screenPixelClear=pixel=>clearFinishPixel(document,pixel);
settings={...ui.settings};
let viewReady;
function loadView(){
  if(!viewReady)viewReady=import('./view.js').then(async({createViewAsync})=>{
    view=await createViewAsync(canvas,audio,{returning:returningSeat,illustratedLobby:true,
      progress(){lastPreparationStep=performance.now();},starterView(){
      const pref=document.documentElement.dataset;
      if(pref.entryDefault==='solo' && !session)
        return {team:pref.deploymentTeam==='dire'?1:0,reduced:settings.reducedMotion,fov:Math.max(55,Math.min(105,Number(settings.fov)||78))};
      return null;
    }});
    if(!returningSeat)document.documentElement.classList.add('siege-rendered');
    else if(firstSnapshot&&!firstDraw)present(performance.now(),true);
    return view;
  }).catch(error=>{viewReady=null;throw error;});
  return viewReady;
}
loadView().catch(error=>failPresentation('Could not start WebGL 2 graphics',error));
const send=o=>{
  if(ws?.readyState!==WebSocket.OPEN)return false;
  ws.send(localPlay?o:JSON.stringify(o));
  return true;
};
const me=()=>state?.players.find(p=>p.id===session?.playerId);
touch=createTouchControls(canvas,{
  ready:()=>!!session&&firstDraw&&!suspended&&!armoryReturn.pending&&!starterOrder&&!link.waiting&&
    !presentationFailed&&!recoveringGraphics&&!recovery.open&&!ui.isOverlayOpen()&&!state?.paused&&
    state?.phase!=='ended'&&!document.hidden&&document.hasFocus(),
  press(control,e){
    if(control.action==='fire'&&control.field!==arenaEnabled)return;
    onPress(control,e.isTrusted);flush(true);
  },
  release:releaseControl,
  point(e){
    if(!arenaEnabled||!e.isTrusted)return false;
    trackFieldPointer(e);
    return arenaPointer.present;
  },
  clearPoint(cancelled){
    if(cancelled)arenaPress.clear();
    arenaPointer.reset();
    if(cursorShown)arenaCursor(true);
  },
  route:orderArenaWalk,
  camera(start){
    const p=me();
    if(!arenaControls(p))return;
    const rect=canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    const scale=state.duel?duelCamera(state.duel,p,rect.width/rect.height,arenaLook.offset,1).zoom:1;
    const project=touchCamera(start,rect,arenaLook.offset,arenaZoom,scale);
    return point=>{
      if(!arenaControls(me()))return;
      if(!point){arenaLook.reset();arenaZoom=1;return;}
      const frame=project(point);
      arenaLook.offset.x=frame.x;arenaLook.offset.z=frame.z;arenaZoom=frame.zoom;
    };
  },
  moving(started,e){
    if(started)onPress({action:'forward'},e.isTrusted);
    flush(true);
  },
  look(dx,dy){
    if(arenaEnabled||!(me()?.hp>0))return;
    turnView(dx,dy*.72,Math.PI/Math.max(280,Math.min(500,innerWidth*.56)));
    flush();
  },
});
// Drag is a first-person fallback. Overhead always has a free cursor and
// must not turn on that fallback for the next first-person visit.
function freeMouse(){return arenaEnabled||dragLook||!!touch?.active;}
function mouseReady(){return arenaEnabled?!document.pointerLockElement:freeMouse()||document.pointerLockElement===canvas;}
function arenaControls(owner){
  return arenaEnabled&&owner?.hp>0&&displayedPicture?.overhead&&displayedPicture.ownerId===owner.id&&
    displayedPicture.matchId===state.matchId&&displayedPicture.deaths===owner.deaths&&state.observerId===owner.id&&
    firstSnapshot&&firstDraw&&!returningSeat&&!awaitingCreepBaseline&&ws?.readyState===WebSocket.OPEN&&
    !suspended&&!starterOrder&&!armoryReturn.pending&&!recovery.open&&!recoveringGraphics&&!presentationFailed&&
    !state.paused&&state.phase!=='ended'&&!ui.isOverlayOpen()&&!document.hidden&&document.hasFocus()&&
    mouseReady();
}
// The renderer validates its last submitted picture and its age on every
// request, including a physical down right after a pause in animation frames.
function arenaAim(owner,point=arenaPointer.point){
  if(point===arenaPointer.point&&!arenaPointer.present){aimValid=false;return false;}
  const {x,y}=point;
  const aim=view?.overheadAim?.(x,y,state,owner);
  aimValid=Number.isFinite(aim?.yaw)&&Number.isFinite(aim?.pitch);
  if(aimValid){yaw=aim.yaw;pitch=Math.max(-1.52,Math.min(1.52,aim.pitch));}
  return aimValid;
}
const binds=()=>settings.binds??settings.bindings??{};
const captureAim=createAimCapture(canvas);
function lock(){return state?.phase==='ended'?Promise.resolve(false):touch?.active?Promise.resolve(true):captureAim();}
let rematchCaptureFor=null;
function releaseResultPointer(){return state?.phase==='ended'&&rematchCaptureFor!==state.matchId;}
function unlock(){if(document.pointerLockElement)document.exitPointerLock();}
function setSoloPaused(paused){
  if(!state?.isHost||!isSoloMatch(state.mode)||session?.matchId!==state.matchId||state.phase==='ended')return;
  if((soloPauseIntent??state.paused)===paused)return;
  if(send({type:'pause',paused,matchId:state.matchId}))soloPauseIntent=paused;
}
// Resume can close the menu a frame before the worker confirms it. Camera
// choice is local, and directions can be held until the next live snapshot.
// No combat action or pre-pause key is carried across this boundary.
function acceptingSoloResume(){
  return soloPauseIntent===false&&isSoloMatch(state?.mode)&&state.isHost&&state.phase!=='ended'&&
    session?.matchId===state.matchId&&session.playerId===state.observerId&&me()?.hp>0&&
    firstDraw&&!suspended&&!returningSeat&&!link.waiting&&!ui.isOverlayOpen()&&!starterOrder&&
    !presentationFailed&&!recoveringGraphics&&!recovery.open&&!armoryReturn.pending&&
    !document.hidden&&document.hasFocus();
}
function openMatchPause(freeze){
  const order=freeze&&!suspended&&!link.waiting&&document.hasFocus()&&!document.hidden&&laneTravel.lane
    ? laneTravel.park(state,me()) : null;
  const turn=faceLane;
  suspend();
  if(!session||state?.phase==='ended')return;
  if(freeze)setSoloPaused(true);
  if(order&&soloPauseIntent===true){pausedRun={order,turn};stoppedRoute=false;}
  if(!ui.isOverlayOpen())ui.toggle('pause');
  unlock();
  resumePrompt=false;
}
function choosingReturnPad(){
  const p=me();
  return !!p?.lostPrimary && returnPadWindow(p,state.time);
}
armoryReturn=createArmoryReturn({
  lock, locked:()=>document.pointerLockElement===canvas, dragMode:freeMouse,
  canReturn:origin=>!!session&&firstSnapshot&&firstDraw&&ws?.readyState===WebSocket.OPEN&&
    !recovery.open&&!presentationFailed&&!recoveringGraphics&&!document.hidden&&document.hasFocus()&&
    !state?.paused&&state?.phase!=='ended'&&(origin==='armory'?ui.isArmoryOpen():!ui.isOverlayOpen()),
  shouldRelease:origin=>ui.isOverlayOpen()||deathCursor||origin==='hud'&&me()?.hp<=0||document.hidden||!document.hasFocus()||
    suspended||!session||recovery.open||presentationFailed||recoveringGraphics||state?.phase==='ended',
  unlock(origin){if(origin==='hud'&&me()?.hp<=0)deathCursor=true;unlock();},
  restore(drag,keepCursor){
    clearHeld();
    if(!arenaEnabled)dragLook=drag&&!touch?.active;
    suspended=false;resumePrompt=false;
    ui.close();ui.setMouseMode(!arenaEnabled&&dragLook?'drag':'native');
    deathCursor=keepCursor&&me()?.hp<=0;
    if(deathCursor)unlock();
    else if(!mouseReady()){
      // A queued dead order can settle after the owner already reinforced.
      dragLook=true;ui.setMouseMode('drag');
    }
    canvas.focus({preventScroll:true});
  },
});
// Holding Tab clears all action inputs, but preserves a deliberate lane run.
function clearPanelInput(panel){
  const board=panel==='scoreboard'
  clearHeld(false,board,board,board)
}
function clearHeld(keepMovement=false,keepLane=false,keepOpening=false,keepReturn=false){
  touch?.reset(keepMovement);
  if(!keepReturn)laneTravel.clearReturnRun();
  if(!keepOpening)runAtHorn=false;
  if(!keepLane)faceLane=false;
  arenaLook.reset();arenaWalk.cancel();if(!keepLane)laneTravel.cancel();
  arenaPress.clear();arenaRenew=false;arenaReleaseAt=0;
  if(keepMovement){
    for(const code of keys)if(!movementKey(code))keys.delete(code);
  }else keys.clear();
  fireEdge.clear();fireTrigger.clear();aimButtons.clear();wheelSteps.clear();weaponSelection.clearPending();
  for(const k in toggles) delete toggles[k];
  for(const k in pulses) delete pulses[k];
}
// Movement is sampled from the keys still physically down at GO. The server
// has received only neutral axes during assembly. Never replay an action.
function releaseOpeningActions(keepMovement){
  touch?.reset(keepMovement);
  arenaPress.clear();arenaRenew=false;arenaReleaseAt=0;
  const actions=['jump','fire','interact','useItem','recall','tool','cry','guard','throw','drop','reload'];
  for(const code of keys)if((!keepMovement&&movementKey(code))||actions.some(action=>bound(action,code)))keys.delete(code);
  fireTrigger.clear();fireEdge.clear();
  for(const action of ['tool','cry','throw','drop','reload'])delete pulses[action];
}
scoreboard=createScoreboardHold({
  canPlay:()=>!!session&&firstDraw&&!suspended&&!recoveringGraphics&&!recovery.open&&state?.phase!=='ended'&&!document.hidden&&document.hasFocus(),
  boardOpen:()=>ui.isScoreboardOpen(),
  locked:()=>document.pointerLockElement===canvas,
  open(){ui.toggle('scoreboard');},
  close(){clearPanelInput('scoreboard');ui.close();canvas.focus({preventScroll:true});},
  requestCapture:lock,
  abandonCapture(){if(suspended||document.hidden||!document.hasFocus()||ui.isOverlayOpen()||state?.phase==='ended')unlock();},
  pause(){ui.close();openMatchPause(document.hasFocus()&&!document.hidden);},
  blocked(){suspended=true;clearHeld();ui.setMouseMode('blocked');},
});
const textMuted=new Set(),voiceMuted=new Set();
function visibleState(frame){
  if(!frame || !textMuted.size)return frame;
  return {...frame,chat:(frame.chat??[]).filter(message=>!textMuted.has(message.actor))};
}
comms=createComms(send,()=>state?.players??[],me,msg=>ui.message(msg),status=>ui.setVoice?.(status));
comms.setVolume(settings.volume*settings.teamVolume);
function rememberSeat(info){
  if(localPlay)return;
  const wasSaved=info.savedInTab;
  info.savedInTab=writeSeat({token:info.token,room:info.room,playerId:info.playerId,opts,mutedVoice:[...voiceMuted],mutedText:[...textMuted]});
  if(firstDraw&&wasSaved!==false&&!info.savedInTab)ui.message(seatStorageNotice);
}
const framePoses=createFrameInterpolator();
function resetSession(){
  planOnMap=false;
  soloRematch=null;openingLane=null;deployRun=false;
  document.documentElement.removeAttribute('data-field-still');
  stillUntil=0;
  entryCapture=null;
  link.reset();returnedSeat=false;stoppedRoute=false;interruptedRoute=false;interruptedHold=false;
  returnPads.reset();
  soloPauseIntent=null;resumeOnEscapeUp=false;pendingResume=null;pausedRun=null;
  awardBatch.reset();
  endStarterOrder();starterProblem=null;
  resetDeathPresentation();
  armoryReturn.cancel();deathCursor=false;
  resetCreepView();awaitingCreepBaseline=true;
  framePoses.clear();graphicsRetry.clear();
  rematchCaptureFor=null;scoreboard.cancel();dragLook=false;captureAfterReturn=false;ui.setMouseMode('native');
  wireState=null;
  restoring.hidden=true;recovery.close();reloadTarget=null;
  returningSeat=false;previewDrawn=false;
  resetMeasurements();
  if(!localPlay)writeSeat(null);
  suspended=false;resumePrompt=false;presentationFailed=false;
  firstSnapshot=false;firstDraw=false;clearTimeout(joinTimer);transition('lobby',{firstSnapshotTick:null,firstFrameTick:null,rendererError:null});
  comms.reset();textMuted.clear();voiceMuted.clear();
  generation++;clearTimeout(reconnectTimer);
  if(ws){ws.onclose=null;ws.close();ws=null;}
  state=previous=pose=session=null;seq=0;firePress=0;pending=[];clearHeld();
  if(/^\/v\/[a-f0-9]+\/index\.html$/.test(location.pathname))history.replaceState(null,'','/'+location.search);
}
// The window focus event for an embedded Play click can be delivered after
// the click. Only that initial handoff gets a grace period. A real blur,
// visibility change or timeout still leaves the solo round paused.
function waitForEntryFocus(){
  return new Promise(resolve=>{
    const listening=new AbortController(),options={signal:listening.signal};
    function finish(){clearTimeout(timer);listening.abort();resolve();}
    const timer=setTimeout(finish,1500);
    window.addEventListener('focus',finish,options);
    window.addEventListener('blur',finish,options);
    document.addEventListener('visibilitychange',finish,options);
    if(document.hasFocus()||document.hidden)finish();
  });
}
async function join(options){
  resetSession();
  const {starterItems,formation,...joinOptions}=options;
  openingLane=joinOptions.mode==='practice'?formation:null;
  deployRun=!!(openingLane&&document.querySelector('#run-at-horn')?.checked);
  soloRematch=createSoloRematch(options,deployRun,arenaEnabled);
  opts=joinOptions.mode==='practice'?{...joinOptions,soloOpening:true}:joinOptions;
  // The chooser is local intent. Credentials and rejoin requests never carry a basket.
  if(!opts.room&&['practice','private','unranked'].includes(opts.mode))starterOrder=starterBasket(starterItems);
  const epoch=generation;
  const form=document.getElementById('starter-shop');
  const early=Array.isArray(starterItems) && form?.pendingStarterAim;
  if(early){delete form.pendingStarterAim;early.detach();}
  const focusPending=localPlay&&early?.focusPending&&!early.interrupted&&!document.hidden&&!document.hasFocus();
  const attempt={pending:true,interrupted:!!early?.interrupted||document.hidden||!document.hasFocus()&&!focusPending};
  entryCapture=attempt;
  if(!attempt.interrupted)canvas.focus({preventScroll:true});
  const granted=early?.ready??(attempt.interrupted||arenaEnabled ? Promise.resolve(!attempt.interrupted) : lock());
  const capture=granted.then(async captured=>{
    if(focusPending&&!attempt.interrupted)await waitForEntryFocus();
    if(epoch!==generation||entryCapture!==attempt||presentationFailed){
      if(captured&&!entryCapture&&(!session||presentationFailed))unlock();
      return;
    }
    attempt.pending=false;
    // Sandboxed embeds can deny pointer lock even inside a trusted click.
    // Fall back only for a focused launch. A real interruption must pause.
    if(localPlay&&!captured&&!arenaEnabled&&!touch?.active&&!attempt.interrupted&&!document.hidden&&document.hasFocus()){
      dragLook=true;ui.setMouseMode('drag');
    }else if(!captured||attempt.interrupted||document.hidden||!document.hasFocus()||!mouseReady()){
      interruptEntryCapture();
      if(captured)unlock();
    }
    if(firstDraw)entryCapture=null;
  });
  ui.setBusy?.(true);audio.unlock();
  try{
    // Fetch and compile the tab's worker while the renderer warms up. It
    // receives no join, owns no match and starts no clock until both are ready.
    const ready=prepareMatch();
    if(localPlay)connect(epoch,0,null,focusPending?Promise.all([ready,capture]):ready);
    await ready;
    if(!localPlay&&epoch===generation)connect(epoch,0);
  }catch(error){
    if(epoch!==generation)return;
    if(localPlay)ws?.close();
    failPresentation('Could not prepare the battlefield',error);
  }
}
async function prepareMatch(){
  await Promise.all([buildReady,window.siegeAssetsReady,loadView().then(v=>v.ready())]);
  prepared=true;
  if(firstSnapshot&&!firstDraw&&!presentationFailed&&!recovery.open)watchFirstFrame();
}
function watchFirstFrame(){
  clearTimeout(joinTimer);
  const started=performance.now(),socket=ws;
  function check(){
    if(socket!==ws||!firstSnapshot||firstDraw||presentationFailed||recovery.open)return;
    const delay=firstFrameDelay(performance.now(),started,prepared,lastPreparationStep);
    if(delay>0){joinTimer=setTimeout(check,Math.ceil(delay));return;}
    failPresentation(prepared?'The operator is ready but no battlefield frame was drawn':'Battlefield preparation stopped responding',
      new Error(prepared?'Graphics did not present a frame.':'No graphics preparation step finished in 45 seconds.'));
  }
  check();
}
function missingSeatSnapshot(epoch,retries,stage,reason){
  if(memoryOnlySeat())waitForSeat(epoch,retries,stage+'. '+reason);
  else failPresentation(stage,new Error(reason));
}
function rejoinSeat(epoch,retries){
  if(epoch!==generation||!session?.token)return;
  clearTimeout(reconnectTimer);
  retrySeat.disabled=true;
  paintRecovery();
  connect(epoch,retries);
}
function waitForSeat(epoch,retries,reason){
  pausedRun=null;
  soloRematch?.cancel();
  if(localPlay){
    resetSession();unlock();ui.lobby();ui.setBusy(false);
    ui.message(settings.subtitleLanguage==='es'?'La partida local se interrumpió. Inicia otra partida.':'The local match stopped. Start a new match to try again.');
    return;
  }
  stoppedRoute||=!!(laneTravel.lane||arenaWalk.destination||link.waiting&&interruptedRoute);
  pendingResume=null;resumeOnEscapeUp=false;link.reset();
  if(starterOrder?.seq)endStarterOrder('Connection restored. Check your equipment before retrying.');
  resetDeathPresentation();
  ui.cancelRespawnShop();
  ui.setReinforcementResume(null);
  armoryReturn.cancel();deathCursor=false;
  resetCreepView();awaitingCreepBaseline=true;
  clearTimeout(joinTimer);clearTimeout(reconnectTimer);
  if(ws){ws.onclose=null;ws.close();ws=null;}
  graphicsRetry.interrupt();
  if(graphicsRetry.issue)showSeatGraphicsFault();
  deployRun=false;firstDraw=false;firstSnapshot=false;wireState=null;pending=[];clearHeld();
  scoreboard.cancel();suspended=true;resumePrompt=true;restoring.hidden=true;unlock();
  // A former map, store or radio screen can otherwise absorb the return
  // prompt indefinitely. Keep result and pause screens in their own flow.
  if(state?.phase!=='ended'&&ui.isOverlayOpen()&&!ui.isPauseOpen())ui.close();
  comms.disconnect();resetMeasurements();transition('reconnecting');
  const delay=Math.min(8000,500*2**retries);
  paintRecovery(reason,retries<8?delay:0);
  retrySeat.disabled=false;
  if(!recovery.open)recovery.showModal();
  if(retries<8)reconnectTimer=setTimeout(()=>rejoinSeat(epoch,retries+1),delay);
}
retrySeat.onclick=()=>rejoinSeat(generation,0);
recovery.oncancel=event=>event.preventDefault();
recovery.querySelector('[data-recovery=cancel]').onclick=()=>{
  action('leave');ui.message(settings.subtitleLanguage==='es'?'Has salido de la partida.':'Reconnection cancelled.');
};
function connect(epoch,retries,returning=null,preparedMatch=null){
  const socket=returning?.socket??openMatchHost();
  ws=socket;
  let welcomed=false;
  if(session?.token)joinTimer=setTimeout(()=>{
    if(ws===socket&&epoch===generation&&!welcomed)waitForSeat(epoch,retries,'The match host took too long to respond.');
  },10000);
  if(!returning)ws.onopen=async()=>{
    // join() handles any preparation failure and closes the idle host.
    if(preparedMatch)try{await preparedMatch;}catch{return;}
    const build=await buildReady;
    if(epoch===generation&&ws===socket)send({type:'join',protocol:PROTOCOL,build,delta:true,...opts,webVersion:WEB_VERSION,...joinEntryRoom(session?.room||opts.room,opts.mode,Boolean(session)),...(session?{token:session.token,room:session.room,seatRecovery:1}:{})});
  };
  ws.onmessage=e=>{
    if(epoch!==generation||socket!==ws)return;
    let m;try{m=localPlay?e.data:JSON.parse(e.data);}catch{return;}
    if(m.type==='inputExpired'){waitForPicture(performance.now(),'expired');return;}
    if(m.type==='inputCurrent'){link.current();return;}
    const fullSnapshot=m.type==='state';
    if(m.type==='delta'){
      const current=applyStateDelta(wireState,m.delta);
      if(!current){
        const now=performance.now(),first=!link.waiting;
        waitForPicture(now,'delta');
        if(first){returnPads.reset();fountainPressure.reset();resetDeathPresentation(!!laneTravel.lane);audio.syncWeaponHandling(null);}
        if(link.retry(now))send({type:'resync',repair});
        return;
      }
      m={type:'state',state:current};
    }
    if(m.type==='welcome'){
      link.reset();returnedSeat=returningSeat||recovery.open;
      returnPads.reset();
      soloPauseIntent=null;resumeOnEscapeUp=false;pendingResume=null;pausedRun=null;
      ++connectionEpoch;
      clearHeld();
      resetDeathPresentation();
      audio.syncWeaponHandling(null);
      ui.cancelRespawnShop();
      fireEdge.welcome();
      armoryReturn.cancel();deathCursor=false;
      resetCreepView();awaitingCreepBaseline=true;
      resetMeasurements();
      if(entryCapture && (entryCapture.interrupted||document.hidden||!document.hasFocus()||
          !entryCapture.pending&&!mouseReady()))interruptEntryCapture();
      const resultRematch=state?.phase==='ended'&&session?.matchId!==m.matchId&&session?.room===m.room;
      const opening=soloRematch?.welcome(m);
      if(session?.matchId&&session.matchId!==m.matchId&&(!resultRematch||!opening))soloRematch=null;
      if(resultRematch){
        for(const dialog of document.querySelectorAll('#pose-replay[open],#replay-review[open],dialog.siege-support[open]'))dialog.close();
        rematchCaptureFor=null;
        suspended=document.hidden||!document.hasFocus()||!mouseReady();
        resumePrompt=suspended;
        if(opening){
          openingLane=opening.lane;
          deployRun=opening.run&&!suspended;
          starterOrder=opening.order;
        }
        ui.setMouseMode(arenaEnabled?'native':dragLook?'drag':suspended?'blocked':'native');
      }
      if(session?.matchId && session.matchId!==m.matchId){scoreboard.cancel();comms.disconnect();firePress=0;wireState=previous=state=pose=null;}
      const assetPath=new URL(import.meta.url).pathname.match(/^\/v\/[a-f0-9]+\//)?.[0];
      if(assetPath && !location.pathname.startsWith(assetPath))history.replaceState(null,'',assetPath+'index.html'+location.search);
      welcomed=true;pending=[];firstSnapshot=false;firstDraw=false;presentationFailed=!!graphicsRetry.issue;
      clearTimeout(joinTimer);
      if(!graphicsRetry.issue)transition('accepted');
      joinTimer=setTimeout(()=>{if(!firstSnapshot)waitForSeat(epoch,retries,'No battlefield snapshot arrived.');},10000);
      opts={...opts,mode:m.mode??opts.mode,variant:m.variant??opts.variant??'regular',roster:m.roster??opts.roster??'5v5'};
      rememberSeat(m);
      comms.configure(m.iceServers,[...(m.blocked??[]),...(m.voiceUnavailable??[])]);
      if (session?.matchId!==m.matchId || session?.playerId!==m.playerId) awardBatch.reset();
      session=m;seq=Math.max(seq,m.ack??0,m.inputFloor??0);ui.setSession?.({...m,mutedVoice:[...voiceMuted],mutedText:[...textMuted]},state);if(!starterOrder)ui.setBusy?.(false);
      if(resultRematch&&!suspended)canvas.focus({preventScroll:true});
    }else if(m.type==='state'){
      if(m.state.wireSeq)send({type:'receipt',seq:m.state.wireSeq});
      const now=performance.now();
      const firstWalkPacket=!firstSnapshot;
      checkPicture(now);
      previous=state;wireState=m.state;state=visibleState(wireState);received=now;
      if(state.phase==='ended')link.reset();
      const keptLane=!!laneTravel.lane;
      const lostKeys=now>=keepDirectionsUntil&&keys.size>0;
      const announce=previous?.phase==='live'&&!previous.soloOpeningPending&&firstDraw&&!suspended&&!ui.isOverlayOpen()&&(!keptLane||interruptedHold);
      const restored=link.receive(now,fullSnapshot&&m.repair===repair,announce,!!(interruptedHold||interruptedRoute||lostKeys));
      if(restored){
        const moving=now<keepDirectionsUntil&&!document.hidden&&document.hasFocus()&&!suspended&&!ui.isOverlayOpen();
        const resume=laneTravel.recover(now,state,me());
        if(resume)pose={x:me().x,y:me().y,z:me().z};
        clearHeld(moving,resume,true);pending=[];ownerWalk.reset(seq);lastUI=-Infinity;
      }
      clockSignals(state,!firstSnapshot);
      comms.roster();
      const p=me();
      if(!p){
        missingSeatSnapshot(epoch,retries,'Invalid battlefield snapshot','Your reserved operator is missing.');return;
      }
      if(firstWalkPacket){returnPads.reset();fountainPressure.reset();}
      returnPads.observe(state,p,now);
      fountainPressure.observe(state,p,now);
      if(firstWalkPacket || (fullSnapshot && awaitingCreepBaseline))audio.baselineStructureEvents(state,p.id);
      if(welcomed&&!link.waiting&&(fullSnapshot||restored))awaitingCreepBaseline=false;
      const lastOwner=previous?.players.find(q=>q.id===p.id);
      // End the previous owner's earned HUD immediately, even if the lethal
      // damage stamp was missed or an entire life passed between packets.
      if(lastOwner?.hp>0 && previous.observerId===p.id &&
         (p.hp<=0 || state.observerId!==p.id || lastOwner.deaths!==p.deaths)){
        awardBatch.clear();
        window.dispatchEvent(new Event('siege:owner-award-reset'));
      }
      const perspectiveBoundary=!previous||previous.observerId!==state.observerId||
        (lastOwner?.hp>0)!==(p.hp>0)||lastOwner?.deaths!==p.deaths||
        state.phase==='ended'&&previous.phase!=='ended';
      deathPresentation.receive(firstWalkPacket?null:previous,state,p,generation,now,settings.reducedMotion||reduceMotion.matches||settings.shake===0,
        firstDraw&&!returningSeat&&!suspended&&!presentationFailed&&!recoveringGraphics&&!document.hidden&&
        document.hasFocus()&&!ui.isOverlayOpen()&&!awaitingCreepBaseline,
        (id,scope)=>view?.captureDeathView?.(id,scope));
      if(perspectiveBoundary || previous.tick>state.tick || previous.time>state.time)ui.clearSocketInteraction();
      if(firstWalkPacket||perspectiveBoundary){resetArena();allyFollow.clear();boltLaunches.reset();}
      if(arenaEnabled){
        arenaPress.validate(state,p,now);
        if(p.flashUntil>state.time||state.paused||previous&&previous!==state&&previous.tick===state.tick){
          arenaPress.clear();arenaRenew=false;arenaReleaseAt=0;fireTrigger.clear();
        }
      }
      const hearingCurrentEye=displayedPicture?.viewedId===state.observerId&&
        (displayedPicture?.phase==='self'||displayedPicture?.phase==='ally');
      boltLaunches.receive(state,now,hearingCurrentEye&&canShowPersonalFx());
      allyFollow.receive(state,p,now);
      lanePhases.receive(state,now,!firstWalkPacket&&!perspectiveBoundary&&
        previous.tick<=state.tick&&previous.time<=state.time&&previous.paused===state.paused);
      if(perspectiveBoundary){framePoses.clear();lastUI=-Infinity;}
      // A death, camera change or correction can occur between two render frames.
      if(previous){
        const prior=previous.players.find(q=>q.id===p.id);
        if(previous.matchId!==state.matchId||previous.observerId!==state.observerId||
           previous.tick>state.tick||previous.time>state.time||previous.paused!==state.paused||
           prior?.deaths!==p.deaths||(prior?.hp>0)!==(p.hp>0)||
           (p.flashUntil>state.time)!==(prior?.flashUntil>previous.time))resetCreepView();
      }
      if (canShowPersonalFx()) {
        const ownPicture=displayedPicture?.phase==='self' && displayedPicture.ownerId===p.id &&
          displayedPicture.matchId===state.matchId;
        if(arenaEnabled){
          if(ownPicture&&arenaControls(p)&&!firstWalkPacket&&!perspectiveBoundary)arenaShotPoints.receive(previous,state,p);
          else arenaShotPoints.clear();
        }
        ui.shotMarks.receive(state,p,ownPicture,now);
        if(ownPicture && !firstWalkPacket && !perspectiveBoundary && observePriorCreepFinish(receiptElement,previous,state,p))
          lastUI=-Infinity;
        if (p.hp>0 && previous?.players.find(q=>q.id===p.id)?.hp<=0) clearPersonalFx();
        personalFx.receive(state,p,generation,now);
        const ownerPlaying=p.hp>0 && p.id===state.observerId;
        if (!ownerPlaying) awardBatch.clear();
        awardBatch.add(awardFeedback.sample(state,p.id,ownerPlaying));
        personalFxActive=true;
      } else {
        if(arenaEnabled)arenaShotPoints.clear();
        ui.shotMarks.suspend(state);
        clearPersonalFx();
      }
      campAmmoHandoff.receive(state,p);
      satchelEquipHandoff.receive(state,p);
      const formerOwner=previous?.players.find(q=>q.id===p.id);
      if(formerOwner && p.hp>0 && state.observerId===p.id){
        // The return-fire action and its magazine must agree on the same frame.
        const oldGun=formerOwner[formerOwner.slot],gun=p[p.slot];
        if(formerOwner.slot!==p.slot || formerOwner.weapon!==p.weapon ||
           oldGun?.mag!==gun?.mag || oldGun?.reserve!==gun?.reserve ||
           displayedTowerChanged(towerShieldElement.dataset.tower,previous,state))lastUI=-Infinity;
      }
      // The shop can stay open while rendering is throttled. Deliver the clock
      // with the received state so a presentation interval cannot swallow GO.
      if(firstDraw&&!presentationFailed&&!recoveringGraphics&&
          (isOpeningAssembly(state)||isOpeningAssembly(previous)||state.phase==='live'&&state.time<1.5)){
        ui.updateOpeningClock(state,p,now);
      }
      const openingBoundary=previous && isOpeningAssembly(previous)!==isOpeningAssembly(state);
      const launchHeld=openingBoundary&&state.phase==='live'&&!state.paused&&
        previous.matchId===state.matchId&&state.observerId===p.id&&p.hp>0&&
        firstDraw&&!firstWalkPacket&&!returningSeat&&!starterOrder&&!suspended&&!presentationFailed&&
        !recoveringGraphics&&!recovery.open&&!armoryReturn.pending&&!ui.isOverlayOpen()&&
        !document.hidden&&document.hasFocus();
      if(openingBoundary){
        releaseOpeningActions(launchHeld);
        if(!launchHeld)runAtHorn=false;
        // Present the new clock and control state together on the next frame.
        lastUI=-Infinity;
      }
      if(p.hp<=0||state.paused||state.phase==='ended')ui.setReinforcementResume(null);
      const returned=formerOwner?.hp<=0 && p.hp>0 && state.observerId===p.id;
      const fell=formerOwner?.hp>0 && previous.observerId===p.id && p.hp<=0;
      const continuousLife=(returned||fell) && !firstWalkPacket && previous.matchId===state.matchId &&
        previous.tick<=state.tick && previous.time<=state.time && previous.phase==='live' && !previous.paused &&
        firstDraw && !returningSeat && !suspended && !presentationFailed && !recoveringGraphics &&
        !recovery.open && !state.paused && state.phase==='live' && !document.hidden && document.hasFocus();
      const runOnReturn=returned&&continuousLife&&!armoryReturn.pending&&!ui.isOverlayOpen()&&
        !starterOrder&&currentOwnerConnection(now)&&!['forward','back','left','right','fire','interact','recall'].some(held)&&
        laneTravel.takeReturnRun(state,p);
      if(formerOwner && (formerOwner.deaths!==p.deaths || (formerOwner.hp>0)!==(p.hp>0) ||
          state.paused!==previous.paused)){
        if(state.paused)stoppedRoute||=!!(laneTravel.lane||arenaWalk.destination);
        // Remember physical directions through death and reinforcement. Dead
        // owners send neutral movement; a real keyup still deletes its direction.
        const resumed=previous.paused&&!state.paused&&!firstWalkPacket&&previous.matchId===state.matchId&&
          formerOwner.hp>0&&formerOwner.deaths===p.deaths&&acceptingSoloResume();
        clearHeld(resumed||continuousLife&&!ui.isOverlayOpen()&&!armoryReturn.pending);
      }
      fireTrigger.observe(p);
      if(returned&&continuousLife){
        if(ui.isArmoryOpen()){
          armoryReturn.cancel();
          ui.leaveArmory();
        }
        if(!ui.isOverlayOpen()){
          deathCursor=false;resumePrompt=false;pending=[];lastUI=-Infinity;
          if(!mouseReady()){
            // A respawn cannot request pointer lock. Use drag until the next
            // real movement or shot, then restore the player's normal aim.
            captureAfterReturn=!arenaEnabled;
            dragLook=true;
            ui.setMouseMode('drag');
          }
          canvas.focus({preventScroll:true});
        }
      }
      weaponSelection.observe(p,state.matchId,state.ack);
      if(!firstSnapshot){
        recovery.close();
        firstSnapshot=true;clearTimeout(joinTimer);
        if(returnedSeat)setSoloPaused(true);
        if(graphicsRetry.issue){
          showSeatGraphicsFault();transition('recoverable',{rendererError:graphicsRetry.issue.reason});
        }else{
          transition('synchronized',{firstSnapshotTick:state.tick});
          watchFirstFrame();
        }
      }
      if(starterOrder)fundStarterAtFountain(p);
      if(!starterOrder&&!prepared&&!presentationFailed&&(!lastUI||now-lastUI>=100)){
        ui.update(state,session.playerId,{session,locked:false});
        restoring.hidden=false;lastUI=now;
      }
      if(firstDraw && previous && !presentationFailed && !recovery.open &&
          (state.sockets[p.team]?.armedAt!=null || previous.sockets[p.team]?.armedAt!=null)){
        const prior=previous.players.find(q=>q.id===p.id);
        if(homeDefuseDuty(state,p)!==homeDefuseDuty(previous,prior))ui.update(state,p.id);
      }
      const ack=state.ack??0;
      measuring=!document.hidden;
      const sample=pending.find(v=>v.seq===ack);
      if(measuring&&sample&&sample.sent>=measurementStart){
        const elapsed=now-sample.sent;
        rtt=rtt===null?elapsed:rtt*.8+elapsed*.2;lastRttAt=now;
      }
      const inFlight=pending;
      pending=pending.filter(v=>v.seq>ack);
      const duelTransfer=state.duel && state.duel.transferTick!==previous?.duel?.transferTick;
      const transfer=duelTransfer || state.mode==='training' && state.lesson?.transferTick!=null && state.lesson.transferTick!==previous?.lesson?.transferTick;
      const earArrived=previous && state.events?.some(e=>e.actor===state.observerId && e.tick>previous.tick &&
        (e.type==='travel_arrived'||e.type==='respawn'||e.type==='aegis_revived'));
      if(transfer||earArrived)audio.stopSpatial();
      if(transfer){
        for(const code of keys)if(['forward','back','left','right','jump'].some(key=>bound(key,code)))keys.delete(code);
        if(duelTransfer){
          clearHeld();firePress=0;fireEdge.welcome();ownerWalk.reset(seq);
          // A stationary cursor on the old bank can make the player turn
          // away from the new crossing before they touch their mouse.
          arenaPointer.reset();hoverSampler.reset();arenaShotPoints.clear();aimValid=false;
        }
        pending=[];yaw=p.yaw;pitch=p.pitch;flush(true);
      }
      const jumped=firstWalkPacket||!pose||!previous||previous.tick>state.tick||Math.hypot(pose.x-p.x,pose.z-p.z)>2.5;
      if(jumped || (p.hp>0 && (previous?.players.find(q=>q.id===p.id)?.hp??100)<=0)){
        yaw=p.yaw;pitch=p.pitch;pose={x:p.x,y:p.y,z:p.z};
      }
      if(isOpeningAssembly(state)||openingBoundary){
        ownerWalk.reset(seq);
        if(state.phase==='live')ownerWalk.receive(state,p,now);
        pose.x=p.x;pose.y=p.y;pose.z=p.z;
      }else if(state.phase==='live'){
        const fresh=firstWalkPacket||jumped||transfer||previous?.phase!=='live'||
          previous?.paused!==state.paused||previous?.observerId!==state.observerId||
          formerOwner?.deaths!==p.deaths||(formerOwner?.hp>0)!==(p.hp>0);
        if(fresh || state.paused || p.hp<=0)ownerWalk.reset(seq);
        const before=!fresh&&!arenaEnabled&&!state.paused&&p.hp>0&&previous.tick<state.tick&&
          ownerWalk.sample(previous,formerOwner,now,inFlight);
        ownerWalk.receive(state,p,now,sample);
        pose=ownerWalk.sample(state,p,now,pending);
        ownerWalk.reconcile(before,pose,now);
      }else if(p.hp>0){
        let x=p.x,z=p.z;
        for(const v of pending){
          const pos=moveOperator(x,z,v.dx,v.dz,p.y-heightAt(p.x,p.z),p.crouched,state.structures,p.team,state.field);
          x=pos.x;z=pos.z;
        }
        pose.x+=(x-pose.x)*(jumped?1:.65);pose.z+=(z-pose.z)*(jumped?1:.65);
        pose.y=p.y;
      }
      if(runOnReturn)startLaneRun(p);
      if(pausedRun&&previous?.paused&&!state.paused){
        const {order,turn}=pausedRun;
        pausedRun=null;
        if(soloPauseIntent===false&&firstDraw&&!suspended&&!ui.isOverlayOpen()&&!arenaWalk.destination&&
            !returningSeat&&!armoryReturn.pending&&!presentationFailed&&!recoveringGraphics&&
            document.hasFocus()&&!document.hidden&&currentOwnerConnection(now)&&
            order.restore(state,p))faceLane=turn;
        lastUI=-Infinity;
      }
      if((!firstDraw||perspectiveBoundary)&&(prepared||returningSeat)&&!presentationFailed)present(now,true);
      if(runAtHorn&&state.phase==='live'&&!link.waiting){
        runAtHorn=false;
        if(state.time<3&&firstDraw&&!awaitingCreepBaseline&&!suspended&&!returningSeat&&
          p.hp>0&&!state.paused&&!ui.isOverlayOpen()&&document.hasFocus()&&!document.hidden)startLaneRun(p);
      }
      if(launchHeld&&['forward','left','right','back'].some(held))flush(true);
      if(returned&&continuousLife&&!ui.isOverlayOpen()&&['forward','left','right','back'].some(held))flush(true);
      if(state.phase==='ended'){scoreboard.cancel();if(releaseResultPointer())unlock();}
      if(state.paused && !previous?.paused){
        if(!isSoloMatch(state.mode)){suspend();unlock();}
        else if(firstWalkPacket){suspend();resumePrompt=true;unlock();}
      }
    }else if(m.type==='error'){
      if(!welcomed&&m.code==='BUILD_MISMATCH'&&typeof m.reloadPath==='string'){
        const next=/^\/v\/([a-f0-9]{20})\/index\.html(?:\?room=[A-F0-9]{6}(?:&mode=(?:regular|tower-race|lane-camp|ancient-assault|loadout(?:&roster=6v6)?))?)?$/.exec(m.reloadPath);
        if(next&&!new URL(import.meta.url).pathname.startsWith('/v/'+next[1]+'/')){
          generation++;ws.onclose=null;ws.close();clearHeld();unlock();recovery.close();
          clearTimeout(joinTimer);restoring.hidden=true;presentationFailed=true;
          graphicsRetry.clear();reloadTarget=m.reloadPath;
          ui.lobby();ui.showCapability(session?.savedInTab===false?'Your match uses an earlier battlefield. '+seatStorageNotice:session?.room?'Your match uses an earlier battlefield. Reload to recover your seat.':'A new battlefield is ready. Reload to deploy.');
          return;
        }
      }
      if(!welcomed&&session?.token&&m.code==='ROUTE_UNAVAILABLE'&&m.message!=='The reserved seat could not be recovered.'){
        waitForSeat(epoch,retries,m.message||'The match host is temporarily unavailable.');return;
      }
      if(!welcomed){resetSession();unlock();ui.lobby();}
      ui.setBusy?.(false);
      if (!welcomed && m.message === 'Private lobby code was not found.' && ui.correctRoom?.()) return;
      ui.message(m.message);
    }else if(m.type==='armoryDecision' && m.matchId===session?.matchId){
      if(starterOrder?.seq>0&&starterOrder.seq===m.seq&&starterOrder.matchId===m.matchId)endStarterOrder(m.message);
      else if(!ui.armoryRefused(m.matchId,m.seq,m.message))ui.message(m.message);
    }
    else if(m.type==='roleNotice'){ui.message(m.message);}
    else if(m.type==='voiceClosed'){if(m.blocked)comms.block(m.from);else comms.close(m.from);}
    else if(m.type==='voice'){comms.receive(m.from,m.data);}else if(m.type==='report_ack')ui.message('Report recorded · '+(m.caseId||m.matchId));
  };
  ws.onclose=event=>{
    if(generation!==epoch||socket!==ws)return;
    if(localPlay){waitForSeat(epoch,retries);return;}
    if(event.code===4001||event.reason==='Session resumed elsewhere'){resetSession();unlock();ui.lobby();ui.message('This seat is active in another tab.');return;}
    if(session?.token)waitForSeat(epoch,welcomed?0:retries,'Connection interrupted.');
    else{ui.setBusy?.(false);resetSession();unlock();ui.lobby();ui.message('Connection closed. Deploy to start a session.');}
  };
  if(returning){for(const message of returning.queued)socket.onmessage(message);returning.queued.length=0;}
}
async function retryGraphics(){
  // A rules/version handoff and startup failure retain their normal navigation.
  if(!graphicsRetry.issue){
    if(reloadTarget){location.replace(reloadTarget);return;}
    if(!presentationFailed||!memoryOnlySeat()){location.reload();return;}
    graphicsRetry.failed('Could not display the battlefield',diagnostics.rendererError||'Graphics unavailable.');
  }
  if(graphicsRetry.pending||!firstSnapshot||recovery.open||ws?.readyState!==WebSocket.OPEN)return;
  showSeatGraphicsFault(true);transition('restoring-graphics');
  try{
    const shown=await graphicsRetry.run(async()=>{
      await Promise.all([buildReady,window.siegeAssetsReady,(view??await loadView()).retryPresentation()]);
      prepared=true;
    },()=>{
      const before=view.stats().sequence;
      return present(performance.now(),false,true)==='match'&&view.stats().sequence>before;
    });
    if(!shown)return;
    presentationFailed=false;recoveringGraphics=false;returningSeat=false;previewDrawn=false;firstDraw=true;
    suspended=true;resumePrompt=false;clearTimeout(joinTimer);resetMeasurements();lastUI=0;
    restoring.hidden=true;document.documentElement.classList.add('siege-rendered');
    ui.showCapability('');ui.update(state,session.playerId,{session,locked:false});
    transition('playing',{firstFrameTick:state.tick,rendererError:null});
    if(state.phase!=='ended'&&!ui.isOverlayOpen())ui.toggle('pause');
  }catch(error){
    const reason=error?.message??String(error);
    presentationFailed=true;firstDraw=false;suspended=true;clearHeld();flush(true);unlock();
    graphicsRetry.failed('Could not restore the battlefield',reason);
    transition('recoverable',{rendererError:reason});showSeatGraphicsFault();
  }
}
async function openMatchDialog(name,play){
  const seat=session,matchId=state?.matchId,players=state?.players,epoch=generation;
  if(!seat?.token||!matchId||seat.matchId!==matchId)return;
  const stillHere=()=>generation===epoch&&session===seat&&state?.matchId===matchId;
  try{
    if(name==='watch-play'){
      if(state.phase!=='ended'||play?.matchId!==matchId||play.owner!==seat.playerId)return;
      const {openPlayback}=await import('./replay-player.js');
      if(stillHere())await openPlayback(seat,[],settings.subtitleLanguage,play);
    }else if(name==='replay'){
      const {openDebrief}=await import('./debrief.js');
      if(stillHere())await openDebrief(seat,players,settings.subtitleLanguage,settings.reducedMotion);
    }else{
      const {openSupport}=await import('./support.js');
      if(stillHere())openSupport({matchId,token:seat.token});
    }
  }catch(error){
    if(stillHere())ui.message(error.message);
  }
}
function selectCamera(value){
  const radio=document.querySelector('#starter-shop input[data-camera-view="'+value+'"]');
  if(radio){radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));}
}
function action(name,value){
  if(name==='skipDeath'&&me()?.hp<=0&&displayedPicture?.phase==='ally'){
    if(!state.paused&&!state.result)return send({type:'spectate'});
    return;
  }
  if(name==='skipDeath'||name==='spectate'&&state&&me()?.hp<=0&&deathPresentation.sample(state,me(),generation,performance.now())){
    const owner=me();
    if(!state||!owner||viewedOperator(state,owner)===owner||!deathPresentation.spectate(state,owner,generation))return;
    // Watching a teammate from the same death card leaves the chosen run intact.
    view?.clearDeathView?.();clearHeld(!suspended&&!document.hidden&&document.hasFocus()&&!ui.isOverlayOpen(),false,false,true);lastUI=-Infinity;
    present(performance.now(),true);return;
  }
  if(name==='finishBuy'){armoryReturn.finish(value);return;}
  if(name==='retryGraphics'){void retryGraphics();return;}
  if((recoveringGraphics||presentationFailed)&&['resume','retryCapture','dragLook'].includes(name)){
    ui.message(settings.subtitleLanguage==='es'?'Restableciendo los gráficos del campo.':'Restoring battlefield graphics.');return;
  }
  if(name==='replay'||name==='support'||name==='watch-play'){if(!localPlay)void openMatchDialog(name,value);return;}
  if(name.startsWith('result-')){
    if(state?.phase!=='ended'||state.matchId!==value||session?.matchId!==value)return false;
    if(name==='result-rematch'){
      if(!state.isHost||state.mode==='unranked'||rematchCaptureFor===value)return false;
      // Request first-person aim inside Play again's trusted gesture, as on first deployment.
      // The result must keep that lock only until the server acknowledges the next round.
      rematchCaptureFor=value;
      const camera=soloRematch?.request(session);
      if(camera&&arenaEnabled!==(camera==='overhead'))selectCamera(camera);
      const release=()=>{
        if(rematchCaptureFor!==value)return;
        rematchCaptureFor=null;
        if(releaseResultPointer())unlock();
      };
      const ready=freeMouse()?Promise.resolve(true):captureAim();
      void ready.then(captured=>{
        if(rematchCaptureFor!==value||state?.matchId!==value)return;
        if(localPlay&&!captured&&!freeMouse()&&!document.hidden&&document.hasFocus())dragLook=true;
        if(send({type:'reset'}))setTimeout(release,3000);
        else{soloRematch?.cancel();release();}
      });
      return true;
    }
    const home={mode:state.mode,variant:state.variant,roster:state.roster,singleLane:state.singleLane};
    if(name==='result-queue'&&state.mode==='unranked'){
      const next={...opts,...home,room:''};
      send({type:'leave'});ui.lobby();void join(next);return true;
    }
    if(name.startsWith('result-road-')){
      const road=nextRoad(state,me(),name.slice('result-road-'.length));
      if(!road)return false;
      send({type:'leave'});resetSession();unlock();ui.lobby({...home,road});return true;
    }
    if(name==='result-exit'){
      send({type:'leave'});resetSession();unlock();ui.lobby(home);return true;
    }
    return false;
  }
  if(name==='retry'){if(reloadTarget)location.replace(reloadTarget);else location.reload();return;}
  if(['resume','retryCapture','dragLook'].includes(name)&&state?.phase!=='ended'){
    checkPicture(performance.now());
    if(recovery.open||document.hidden||!document.hasFocus()||resumeBlocked(state,link.waiting)){
      if(!recovery.open&&firstDraw&&!ui.isPauseOpen())ui.toggle('pause');
      return;
    }
  }
  if(name==='dragLook'){
    if(!ui.mouseCaptureBlocked()||!session||!firstDraw)return;
    captureAfterReturn=false;
    pendingResume=null;setSoloPaused(false);
    dragLook=true;resumePrompt=false;suspended=false;clearHeld();
    audio.unlock();comms.unlock();ui.setMouseMode('drag');ui.close();canvas.focus();
    ui.message(settings.subtitleLanguage==='es'?'Alt + arrastrar con el botón izquierdo para mirar sin disparar.':'Alt + left drag to look without firing.');return;
  }
  // Resume is a request to play. A separate “Try mouse capture” request
  // still reports a failure so players can tell if capture became available.
  const allowDragResume=localPlay&&name==='resume';
  if(name==='retryCapture'){dragLook=false;name='resume';}
  if(name==='mapPace'){
    if(!ui.isMapOpen()||state?.mode!=='practice'||state.variant!=='ancient-assault'||state.phase!=='live'||
       state.paused||!currentOwnerConnection(performance.now()))return false
    planOnMap=!planOnMap
    flush(true)
    return true
  }
  if(name==='personalRoad'){
    const owner=me()
    if(!owner)return false
    if(laneTravel.pinned(state,owner)===value){
      laneTravel.pin(state,owner,null);lastUI=-Infinity;return true
    }
    if(!laneTravel.pin(state,owner,value))return false
    laneTravel.prepareReturn(null)
    if(!currentOwnerConnection(performance.now())){
      ui.message(settings.subtitleLanguage==='es'?'Carril guardado. Inicia la marcha cuando vuelva la conexión.':'Lane pinned. Start the run when the match updates.')
      lastUI=-Infinity;return true
    }
  }
  if(name==='resume'||name==='bellTravel'||name==='meetEngine'||name==='personalRoad'){
    const road=name==='personalRoad'?{match:state.matchId,life:me().deaths}:null;
    const bell=name==='bellTravel'||name==='meetEngine'?{opens:value,life:me()?.deaths,match:state?.matchId}:null;
    function afterCapture(){
      if(road){
        if(road.match===state?.matchId&&road.life===me()?.deaths&&laneTravel.pinned(state,me())===value&&
           !document.hidden&&document.hasFocus()&&currentOwnerConnection(performance.now()))startLaneRun(me());
        return;
      }
      if(!bell||bell.life!==me()?.deaths||bell.match!==state?.matchId||document.hidden||!document.hasFocus())return;
      const es=settings.subtitleLanguage==='es';
      if(!currentOwnerConnection(performance.now())){
        ui.message(es?'Marcha cancelada. Vuelve al mapa cuando se actualice la partida.':'Run cancelled. Reopen the map when the match updates.');
        return;
      }
      if(name==='meetEngine'){
        if(laneTravel.meetEngine(state,me(),pose,value)){
          faceLane=!arenaEnabled
          if(faceLane){yaw=routeHeading(pose,laneTravel.route)??yaw;pitch=.115}
          flush(true)
        }else if(!laneTravel.notice)ui.message(es?'La máquina ya no está disponible.':'Engine no longer available.')
        return
      }
      if(!laneTravel.toBell(state,me(),pose,bell.opens)){
        if(laneTravel.notice?.bell!==bell.opens)
          ui.message(es?'Sin ruta segura a la campana.':'No safe route to the bell.');
      }else {
        // Orient once when leaving the map. The player can look away freely.
        if(!arenaEnabled){yaw=routeHeading(pose,laneTravel.route)??yaw;pitch=.115;}
        flush(true);
      }
    }
    scoreboard.cancel();
    if(state?.phase==='ended'){unlock();ui.toggle('result');return;}
    const epoch=generation;
    pendingResume=null;
    clearHeld();resumePrompt=false;
    if(choosingReturnPad()){
      setSoloPaused(false);deathCursor=true;unlock();suspended=false;ui.close();canvas.focus({preventScroll:true});return;
    }
    if(freeMouse()){
      audio.unlock();comms.unlock();setSoloPaused(false);suspended=false;
      ui.setReinforcementResume(null);ui.close();canvas.focus();afterCapture();return;
    }
    const attempt={};pendingResume=attempt;
    const capture=lock();
    audio.unlock();comms.unlock();
    capture.then(captured=>{
      if(epoch!==generation||state?.phase==='ended')return;
      if(pendingResume!==attempt){
        if(captured&&!pendingResume&&(suspended||ui.isOverlayOpen()||document.hidden||!document.hasFocus()))unlock();
        return;
      }
      pendingResume=null;
      if(presentationFailed||recoveringGraphics||recovery.open||resumeBlocked(state,link.waiting)){
        if(captured)unlock();
        return;
      }
      if((captured||allowDragResume)&&document.hasFocus()&&!document.hidden){
        setSoloPaused(false);suspended=false;ui.setReinforcementResume(null);
        dragLook=!captured&&!arenaEnabled&&!touch?.active;
        ui.setMouseMode(dragLook?'drag':'native');ui.close();
        if(dragLook){
          captureAfterReturn=false;
          canvas.focus({preventScroll:true});
          ui.message(settings.subtitleLanguage==='es'?'Alt + arrastrar para mirar. Clic para disparar.':'Alt + drag to look. Click to fire.');
        }
        afterCapture();return;
      }
      if(captured)unlock();
      suspended=true;ui.setMouseMode('blocked');
    });
    return;
  }
  if(name==='roleSwap'){if(session)send({type:'roleSwap',matchId:session.matchId,value});return;}
  if(name==='leave'){
    const home = state && ['practice','private','unranked'].includes(state.mode)
      ? {mode:state.mode, variant:state.variant, roster:state.roster, singleLane:state.singleLane} : undefined;
    send({type:'leave'});resetSession();unlock();ui.lobby(home);return;
  }
  if(link.waiting&&!['muteVoice','muteText','block','report'].includes(name))return false;
  if(name==='muteVoice'||name==='muteText'||name==='block'){
    if(name==='block'){comms.block(value);send({type:'block',value});}
    else {
      const muted=name==='muteText'?textMuted:voiceMuted;
      if(muted.has(value))muted.delete(value);else muted.add(value);
      if(name==='muteVoice')comms.mute(value,muted.has(value));
      else state=visibleState(wireState);
      rememberSeat(session);
    }
    return;
  }
  if(['pause','reset','forfeit','spectate','report','chat','skipLesson'].includes(name))return send({type:name,value});
  if(name==='hireVanguard'){
    const offer=state?.vanguardHire,owner=me()
    if(!offer||!owner||offer.at!==value.at||state.time>=offer.at||offer.teams[owner.team]||
       !ui.isMapOpen()||!firstDraw||!currentOwnerConnection(performance.now())||
       owner.hp<=0||owner.credits-(offer.reserved??0)<offer.price||state.paused||document.hidden||!document.hasFocus())return
    pulses.hireVanguard=value
    const sent=flush(true)
    delete pulses.hireVanguard
    return sent
  }
  if(name==='fieldAid'){
    if(!state?.fieldAid||!session||!ui.isArmoryOpen()||!firstDraw||presentationFailed||recoveringGraphics||
       armoryReturn.pending||!(me()?.hp>0)||state.phase!=='live'||state.paused||
       document.hidden||!document.hasFocus()||ws?.readyState!==WebSocket.OPEN)return;
    clearHeld();
    pulses.fieldAid=value;
    const sent=flush(true);
    delete pulses.fieldAid;
    return sent;
  }
  if(name==='talent'){
    const owner=me();
    if(state?.variant!=='ancient-assault'||!session||!ui.isArmoryOpen()||!firstDraw||presentationFailed||recoveringGraphics||
        !(owner?.matchXp?.level>=talentLevel)||owner.hp<=0||state.phase!=='live'||state.paused||
        document.hidden||!document.hasFocus()||ws?.readyState!==WebSocket.OPEN)return;
    clearHeld();
    pulses.talent=value;
    const sent=flush(true);
    delete pulses.talent;
    return sent;
  }
  if(name==='matchXp'){
    const owner=me();
    if(state?.variant!=='loadout' || !session || !ui.isArmoryOpen() || !firstDraw || presentationFailed || recoveringGraphics ||
       !owner?.matchXp?.available || owner.hp<=0 || state.phase!=='live' || state.paused ||
       document.hidden || !document.hasFocus() || ws?.readyState!==WebSocket.OPEN)return;
    clearHeld();
    Object.assign(pulses,{xpChoice:value.xpChoice,xpGrant:value.xpGrant});
    const sent=flush(true);
    delete pulses.xpChoice;delete pulses.xpGrant;
    return sent;
  }
  if(name==='buy'||name==='quickLoan'||name==='fountainLoan'){
    if(armoryReturn.pending||!session||!firstDraw||!firstSnapshot||state?.phase==='ended'||
       presentationFailed||recoveringGraphics||recovery.open||document.hidden||
       !document.hasFocus()||ws?.readyState!==WebSocket.OPEN)return null;
    const origin=ui.isArmoryOpen()?'armory':'hud';
    if(origin==='hud'&&(ui.isOverlayOpen()||me()?.hp>0))return null;
    clearHeld();
    const pulse=name==='buy'?'buy':name==='fountainLoan'?'loan':'loanChoice';
    pulses[pulse]=name==='fountainLoan'?true:value;
    const sent=flush(true);
    if(!sent){delete pulses[pulse];return null;}
    armoryReturn.begin(sent,origin,choosingReturnPad());
    return sent;
  }
  if(name==='buyback'){
    const owner=me();
    if(!session||session.matchId!==state?.matchId||session.playerId!==owner?.id||
       !ui.isArmoryOpen()||!firstDraw||!firstSnapshot||presentationFailed||recoveringGraphics||
       armoryReturn.pending||starterOrder||!currentOwnerConnection(performance.now())||
       document.hidden||!document.hasFocus()||!canBuyback(state,owner,value))return;
    clearHeld();
    pulses.buyback={death:value.death};
    const sent=flush(true);
    delete pulses.buyback;
    return sent;
  }
  if(name==='deploy'||name==='routePad'){
    const quick=name==='routePad';
    if(quick?(ui.isOverlayOpen()||suspended||armoryReturn.pending||starterOrder||
        state?.variant!=='ancient-assault'||me()?.reinforcement?.destination!==value.from):!ui.isArmoryOpen())return;
    // The card and armory use the same current availability and cutoff.
    // A stale card cannot request a destination in a different life.
    const plan=returnPadPlan(quick?value.state:state,quick?value.me:me(),settings.subtitleLanguage,performance.now());
    const lane=quick?value.lane:value;
    if(!(lane==='fountain' ? plan?.fountain : plan?.lanes.includes(lane)))return;
    pulses.deploy=lane;
    const sent=flush(true);
    if(!sent)delete pulses.deploy;
    return sent;
  }
  if(name==='ping'||name==='loanChoice'||name==='squadReply'||name==='bellOrder'){
    pulses[name]=value??true;
    const sent=flush(true);
    if(!sent)delete pulses[name];
    return sent;
  }
  if(name==='loan'){pulses.loan=true;return flush(true);}
  if(['refund','drop'].includes(name)){pulses[name]=true;flush(true);}
}
function bound(key,code){
  if(typeof code!=='string')return code?.action===key;
  const b=binds()[key];return Array.isArray(b)?b.includes(code):b===code;
}
function canInspectFallenView() {
  const owner=me();
  return displayedPicture?.inspectFallen && displayedPicture.ownerId===owner?.id &&
    displayedPicture.matchId===state.matchId && displayedPicture.deaths===owner.deaths && owner.hp<=0 &&
    !suspended && !state.paused && !state.result && !recovery.open && !armoryReturn.pending &&
    !ui.isOverlayOpen() && !document.hidden && document.hasFocus() &&
    !settings.reducedMotion && !reduceMotion.matches && settings.shake!==0;
}

function held(key){
  if(touch?.held(key))return true;
  const b=binds()[key];return Array.isArray(b)?b.some(v=>keys.has(v)):keys.has(b);
}
function cryCrouched(){return settings.holdCrouch===false?!!toggles.crouch:held('crouch');}
function movementKey(code){
  return ['forward','back','left','right'].some(action=>bound(action,code));
}
// A voluntary visit to the living counter can end on the movement gesture.
// Keyboard travel works immediately, including browsers that deny capture.
function leaveShopMoving(code){
  if(link.waiting)return false;
  const owner=me();
  // A direction held as the final countdown ends should carry through even
  // when the owner had opened the return planner. No actions are inherited.
  const preparing=owner?.hp<=0&&owner.respawnAt>state.time&&owner.respawnAt-state.time<=1.5;
  if(!movementKey(code)||!ui.isArmoryOpen()||!owner||!preparing&&(owner.hp<=0||state?.observerId!==session?.playerId)||
     state?.phase!=='live'||state.paused||suspended||document.hidden||!document.hasFocus()||
     !firstDraw||presentationFailed||recoveringGraphics||recovery.open)return false;
  armoryReturn.cancel();
  clearHeld();
  ui.leaveArmory();
  canvas.focus({preventScroll:true});
  keys.add(code);
  captureWhilePlaying(preparing);
  flush(true);return true;
}
function captureWhilePlaying(preparing){
  if(!freeMouse()&&document.pointerLockElement!==canvas){
    dragLook=true;
    ui.setMouseMode('drag');
    const epoch=generation,life=me().deaths;
    lock().then(captured=>{
      if(!captured)return;
      if(arenaEnabled||epoch!==generation||me()?.deaths!==life||(!preparing&&me()?.hp<=0)||suspended||document.hidden||
         !document.hasFocus()||ui.isOverlayOpen()||recovery.open||presentationFailed||recoveringGraphics){
        unlock();return;
      }
      dragLook=false;ui.setMouseMode('native');
    });
  }
}
function startLaneRun(owner){
  arenaWalk.cancel();
  faceLane=laneTravel.start(state,owner,owner);
  if(!faceLane&&!laneTravel.notice)ui.message(settings.subtitleLanguage==='es'?'Ruta no disponible. Muévete o elige un carril en el mapa.':'Route unavailable. Move manually or choose a lane on the map.');
  lastUI=-Infinity;
}
function onPress(code,trusted){
  if(armoryReturn.pending||starterOrder)return;
  if(!session||!firstDraw||presentationFailed||recoveringGraphics)return;
  checkPicture(performance.now());
  if(pausedRun&&!ui.isOverlayOpen()&&!suspended&&!bound('camera',code))pausedRun=null;
  if(movementKey(code)||bound('recall',code)||bound('interact',code))arenaWalk.cancel();
  // Placing a device doesn't require stopping. A medic's dressing channels in place.
  if(movementKey(code)||(bound('tool',code)&&me()?.role==='medic')||['recall','interact','jump','fire','scope','throw'].some(key=>bound(key,code))){runAtHorn=false;laneTravel.clearReturnRun();laneTravel.cancel();}
  if(state?.duel && ['buy','map','chat','voice','followLane','ping','drop','recall','throw'].some(key=>bound(key,code)))return;
  if(bound('chat',code)){ui.toggle(localPlay?'pings':'comms');unlock();return;}
  if(code==='Escape'||bound('pause',code)){
    if(!ui.isOverlayOpen())openMatchPause(true);
    else if(!ui.backToPause()){
      // Native Escape can release a pointer lock acquired during its keydown.
      // Finish this gesture after release, or leave Resume available in the menu.
      if(code==='Escape'&&isSoloMatch(state?.mode)&&!freeMouse()&&ui.isPauseOpen())resumeOnEscapeUp=true;
      else action('resume');
    }
    return;
  }
  if(bound('scoreboard',code)){
    if(!ui.isOverlayOpen())scoreboard.press(code,trusted,freeMouse()?'drag':document.pointerLockElement===canvas?'native':null);
    return;
  }
  if(bound('buy',code)||bound('map',code)){
    const panel=bound('buy',code)?'buy':'map';ui.toggle(panel);return;
  }
  if(link.waiting&&bound('followLane',code)){runAtHorn=false;laneTravel.cancel();}
  if(link.waiting||ui.isOverlayOpen()||suspended||armoryReturn.pending||state?.phase==='ended')return;
  if(state?.paused&&!(bound('camera',code)&&acceptingSoloResume()))return;
  if(trusted)link.dismiss();
  if(captureAfterReturn&&trusted&&dragLook&&!arenaEnabled&&!touch?.active&&me()?.hp>0&&
     (movementKey(code)||bound('followLane',code)||bound('fire',code)||bound('scope',code))){
    captureAfterReturn=false;dragLook=false;
    captureWhilePlaying(false);
  }
  if(bound('camera',code)){
    if(trusted&&me()?.hp>0&&firstSnapshot&&!returningSeat&&!awaitingCreepBaseline){
      const value=arenaEnabled?'first-person':'overhead';
      selectCamera(value);
    }
    return;
  }
  if(bound('followLane',code)){
    if(!trusted)return;
    if(laneTravel.lane){laneTravel.cancel();return;}
    if(me()?.hp<=0&&currentOwnerConnection(performance.now())){ui.toggleReturnRun();return;}
    if(!currentOwnerConnection(performance.now())||!pose||me()?.hp<=0)return;
    if(['forward','back','left','right','fire','interact','recall'].some(held))return;
    if(isOpeningAssembly(state)){
      if(!state.waitingFor&&!state.soloOpeningPending){runAtHorn=!runAtHorn;lastUI=-Infinity;}
    }else startLaneRun(me());
    return;
  }
  if(bound('recover',code)){
    if(trusted && me()?.hp<=0)ui.quickRecover();
    return;
  }
  // Both cries originate at the player. Keep a plotted route and never
  // sample an aim pixel or turn the camera to issue this command.
  if(bound('cry',code)||bound('guard',code)){
    if(trusted && state?.phase==='live' && state.variant==='ancient-assault' &&
       me()?.hp>0 && !returningSeat && !awaitingCreepBaseline &&
       document.hasFocus() && !document.hidden && currentOwnerConnection(performance.now())){
      pulses.cry=bound('guard',code)||cryCrouched()?'guard':'rush';
    }
    return;
  }
  if(state?.duel && (state.time<state.duel.readyAt||state.duel.nextRoundAt!=null))return;
  if(bound('fire',code)&&!isOpeningAssembly(state)){
    // Keep the physical serial on neutral frames as well. A held spectator
    // button never becomes a new press when the camera returns to its owner.
    firePress=seq+1;firePressTick=state.tick;
    const owner=me();
    if(!arenaEnabled)fireTrigger.press(code);
    else if(trusted&&arenaControls(owner)&&!(owner.flashUntil>state.time)&&
        freshOverheadControls(displayedPicture,state,received,performance.now())){
      if(currentOverheadFrame(displayedPicture,state,received,performance.now())){
        if(arenaAim(owner))fireTrigger.press(code);
      }else arenaPress.press(code,arenaPointer.point,state,owner,performance.now());
    }
    if(trusted&&fireTrigger.held&&ws?.readyState===WebSocket.OPEN&&!awaitingCreepBaseline&&
       !returningSeat&&!document.hidden&&document.hasFocus()&&performance.now()-received<500)
      fireEdge.press(state,me(),firePress,performance.now());
  }
  if(bound('voice',code)){if(!localPlay)comms.push();return;}
  for(const k of ['walk','crouch','scope'])if(bound(k,code)&&settings['hold'+k[0].toUpperCase()+k.slice(1)]===false)toggles[k]=!toggles[k];
  for(const k of ['reload','tool','drop','ping'])if(bound(k,code))pulses[k]=true;
  for(const action of ['primary','sidearm','knife','lastGun','nextWeapon','previousWeapon']){
    if(!bound(action,code))continue;
    const slot=weaponSelection.select(action,me(),seq+1);
    if(slot)pulses.slot=slot;
    break;
  }
  if(bound('utility1',code)||bound('utility2',code)){
    selectedUtility=bound('utility2',code)?1:0;
    const es=settings.subtitleLanguage==='es';
    const item=me()?.utility?.[selectedUtility];
    if(state?.variant==='loadout')ui.message(utilityName(item,es)??(es?'Ranura de consumible vacía':'Empty utility slot'));
    else ui.message(item??'Empty utility slot');
  }
  if(bound('throw',code)){
    const item=me()?.utility?.[selectedUtility];
    if(item || state?.variant!=='loadout')pulses.throw=item??true;
    else ui.message(settings.subtitleLanguage==='es'?'Ranura de consumible vacía':'Empty utility slot');
  }
}
// A native button can lose focus when checkout disables it. Keep that gesture
// out of chat, Resume and combat until its physical key has been released.
const orderActivationKeys=new Set();
window.addEventListener('keydown',e=>{
  if(!['Enter','NumpadEnter','Space'].includes(e.code))return;
  if(e.repeat&&e.target.closest?.('#seat-recovery,#match-resume,.field-pause')){
    e.preventDefault();e.stopImmediatePropagation();return;
  }
  if(armoryReturn.pending||starterOrder||e.repeat&&orderActivationKeys.has(e.code)){
    orderActivationKeys.add(e.code);e.preventDefault();e.stopImmediatePropagation();return;
  }
  if(e.target.closest?.('[data-buyback-action],[data-respawn-buy],[data-respawn-keep],[data-press="buy"],[data-recovery],#recovery-action,[data-starter-buy],[data-starter-free]'))
    orderActivationKeys.add(e.code);
},true);
window.addEventListener('keyup',e=>orderActivationKeys.delete(e.code),true);
window.addEventListener('blur',()=>orderActivationKeys.clear());
window.addEventListener('keydown',e=>{
  if(!session||recovery.open||e.target.closest?.('dialog[open]'))return;
  checkPicture(performance.now());
  if(e.target.closest?.('#reinforcement-resume')&&['Enter','NumpadEnter','Space'].includes(e.code))return;
  if(e.isTrusted&&!suspended&&!armoryReturn.pending&&!starterOrder&&currentOwnerConnection(performance.now())&&ui.returnTripKey?.(e)){
    e.preventDefault();return;
  }
  if(me()?.hp<=0 && !ui.isOverlayOpen() && !armoryReturn.pending){
    if(e.code.startsWith('Arrow') && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
       canInspectFallenView() && (e.target===canvas ||
       document.pointerLockElement===canvas && (e.target===document.body||e.target===document.documentElement))){
      const arrow=unboundInspectArrows(binds()).find(a=>a.code===e.code);
      if(arrow){
        e.preventDefault();
        if(!e.repeat)deathPresentation.look(arrow.dx,arrow.dy,performance.now());
        return;
      }
    }
    if(!e.repeat&&['Enter','NumpadEnter'].includes(e.code)&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&
       (e.target===canvas||e.target===document.body||e.target===document.documentElement)&&
       (displayedPicture?.phase==='ally'||deathPresentation.sample(state,me(),generation,performance.now()))){
      e.preventDefault();action('skipDeath');return;
    }
    const summary=document.getElementById('damage-summary');
    if(summary && summary.getClientRects().length){
      if(e.altKey && !e.metaKey && !e.ctrlKey && e.code==='KeyI'){
        // Chrome does not consistently activate summary access keys in pointer lock.
        e.preventDefault();
        if(!e.repeat){
          // Reading the retained victim picture is safe inside mouse capture.
          // Preserve the player's already-focused return and next fresh shot.
          if(document.pointerLockElement!==canvas || document.getElementById('hud').dataset.perspective!=='victim'){
            clearHeld();deathCursor=true;unlock();summary.focus({preventScroll:true});
          }
          summary.parentElement.open=!summary.parentElement.open;
        }
        return;
      }
      if(e.code==='Tab' && document.pointerLockElement!==canvas && (!dragLook||deathCursor)){
        // The combat canvas comes before the spectator controls in the document.
        // Enter the card directly, then preserve the browser's normal tab order.
        if(e.target===canvas || e.target===document.body || e.target===document.documentElement){
          e.preventDefault();(document.querySelector('#death-transition:not([hidden]) [data-death-skip]:not([hidden])')||summary).focus({preventScroll:true});
        }
        return;
      }
      if(e.target.closest?.('#death') && ['Space','Enter','NumpadEnter','Tab'].includes(e.code))return;
    }
  }
  if(e.code!=='Escape'&&(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||
      (ui.isOverlayOpen() && e.target.closest?.('button,a,summary') && ['Enter','NumpadEnter','Space'].includes(e.code))))return;
  if(e.isTrusted && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
     (e.code.startsWith('Arrow')||['Home','End','Numpad5'].includes(e.code)) &&
     state?.phase==='live' && (arenaControls(me()) || (!arenaEnabled && laneTravel.lane && me()?.hp>0 && !ui.isOverlayOpen() && !suspended && !state.paused)) && !(me().flashUntil>state.time) &&
     performance.now()-received<500 &&
     (e.target===canvas || e.target===document.body || e.target===document.documentElement)){
    const available=overheadLookKeys(binds());
    if(!arenaEnabled && e.code===available.center){
      e.preventDefault();
      const heading=routeHeading(pose,laneTravel.route);
      if(!e.repeat && heading!==null){faceLane=false;yaw=heading;pitch=-.13;flush(true);}
      return;
    }
    if(arenaEnabled && Object.values(available).includes(e.code)){
      e.preventDefault();
      if(!e.repeat)arenaLook.press(e.code,available);
      return;
    }
  }
  if(e.repeat)return;
  if(me()?.support?.care?.action&&!ui.isOverlayOpen()&&!starterOrder&&!suspended&&!armoryReturn.pending&&
      !presentationFailed&&!recoveringGraphics&&!awaitingCreepBaseline&&firstDraw&&document.hasFocus()&&!document.hidden&&
      currentOwnerConnection(performance.now())&&!e.target.closest?.('button,a,summary,[contenteditable=true]')){
    const hint=document.getElementById('signature-line');
    const request=carePress(state,me(),binds(),e,hint?.dataset.care);
    if(request&&hint.getClientRects().length&&(!hint.checkVisibility||hint.checkVisibility({visibilityProperty:true}))){
      e.preventDefault();
      pulses.care=request;
      flush(true);
      delete pulses.care;
      return;
    }
  }
  if(e.isTrusted && leaveShopMoving(e.code)){e.preventDefault();return;}
  if(e.code==='Escape'||Object.keys(binds()).some(k=>bound(k,e.code))){
    e.preventDefault();
    if(!link.waiting&&!state?.paused&&!ui.isOverlayOpen()&&!suspended&&!armoryReturn.pending)keys.add(e.code);
    else if(state?.paused&&e.isTrusted&&movementKey(e.code)&&acceptingSoloResume())keys.add(e.code);
    onPress(e.code,e.isTrusted);flush(true);
  }
});
function releaseControl(code,e){
  keys.delete(code);fireTrigger.release(code);aimButtons.delete(code);
  if(bound('voice',code))comms.release();
  if(scoreboard.release(code,e.isTrusted))e.preventDefault();
  if(session)flush(true);
}
window.addEventListener('keyup',e=>{
  if(arenaLook.release(e.code)){e.preventDefault();return;}
  if(e.code==='Escape'&&resumeOnEscapeUp){
    resumeOnEscapeUp=false;
    if(document.hasFocus()&&!document.hidden&&ui.isOverlayOpen()&&ui.isPauseOpen())action('resume');
  }
  if(!e.target.closest?.('dialog[open]'))releaseControl(e.code,e);
});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
window.addEventListener('mousedown',()=>scoreboard.mouseDown(),true);
function orderArenaWalk(e){
  laneTravel.cancel();
  link.dismiss();
  const p=me();
  if(e.isTrusted&&arenaPointer.present&&arenaControls(p)&&state.phase==='live'&&!(p.flashUntil>state.time)&&
     freshOverheadControls(displayedPicture,state,received,performance.now())){
    const point=view.overheadGround(arenaPointer.point.x,arenaPointer.point.y);
    if(point){
      if(!arenaWalk.order(state,p,point,pose))ui.message(settings.subtitleLanguage==='es'?'Sin ruta':'No path');
      flush(true);
    }
  }
}
canvas.addEventListener('mousedown',e=>{
  if(!session||!firstDraw||presentationFailed||recoveringGraphics||ui.isOverlayOpen()||recovery.open||armoryReturn.pending)return;
  checkPicture(performance.now());
  if(link.waiting){laneTravel.cancel();return;}
  if(me()?.hp<=0||state.paused||document.hidden||!document.hasFocus())return;
  if(suspended){e.preventDefault();action('resume');return;}
  const code='Mouse'+e.button,lookOnly=!arenaEnabled&&dragLook&&e.altKey&&e.button===0;
  if(!mouseReady()){
    // This physical press belongs entirely to recapture, regardless of its binding.
    e.preventDefault();clearHeld();action('resume');return;
  }
  // Capture-phase tracking sampled this exact press, even without a move.
  if(arenaEnabled&&!arenaPointer.present)return;
  if(arenaEnabled&&e.button===2&&!e.altKey&&overheadMouseOrders(binds())){
    e.preventDefault();
    orderArenaWalk(e);
    return;
  }
  if(!lookOnly&&bound('scoreboard',code)){
    e.preventDefault();onPress(code,e.isTrusted);flush(true);return;
  }
  if(e.button===1||lookOnly)e.preventDefault();
  view.unlockAudio?.();comms.unlock();aimButtons.add(code);dragX=e.clientX;dragY=e.clientY;
  if(!lookOnly){keys.add(code);onPress(code,e.isTrusted);flush(true);}
});
window.addEventListener('mouseup',e=>releaseControl('Mouse'+e.button,e),true);
canvas.addEventListener('wheel',e=>{
  if(!session||!firstDraw||suspended||armoryReturn.pending||presentationFailed||recoveringGraphics||recovery.open||
      ui.isOverlayOpen()||state?.paused||state?.phase==='ended'||me()?.hp<=0||
      !mouseReady())return;
  const controlHeld=keys.has('ControlLeft')||keys.has('ControlRight');
  const code=wheelBinding(e,controlHeld);
  if(code&&arenaEnabled&&arenaControls(me())&&overheadWheelZoom(binds())){
    e.preventDefault();
    const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1);
    arenaZoom=Math.max(.74,Math.min(1.52,arenaZoom*Math.exp(Math.max(-.17,Math.min(.17,pixels*.0013)))));
    return;
  }
  if(!code||!Object.keys(binds()).some(k=>bound(k,code)))return;
  e.preventDefault();
  if(wheelSteps.step(e,performance.now(),controlHeld)){onPress(code,e.isTrusted);flush(true);}
},{passive:false});
for(const type of ['click','auxclick'])window.addEventListener(type,e=>{
  if(scoreboard.consumeClick(e.button)){e.preventDefault();e.stopImmediatePropagation();}
},true);
// Sample even over menus. Their close button or the scoreboard release
// may be the last pointer position before the next keyboard command.
function trackFieldPointer(e){
  if(!arenaEnabled||document.pointerLockElement||document.hidden)return;
  // Preserve the chosen sightline when resuming an overhead duel. Clicking a
  // pause button should never aim the player at that corner of the arena.
  if(state?.duel&&ui.isOverlayOpen())return;
  if(e.type.startsWith('mouse')&&e.sourceCapabilities?.firesTouchEvents)return;
  arenaPointer.place(e.clientX,e.clientY,canvas.getBoundingClientRect());
  if(cursorShown)arenaCursor(true);
}
for(const type of ['mousemove','mousedown'])window.addEventListener(type,trackFieldPointer,true);
function leaveFieldPointer(){
  arenaPointer.reset();
  if(!arenaEnabled)return;
  if(cursorShown)arenaCursor(true);
  // A button released outside the window may never send mouseup here.
  arenaPress.clear();
  for(const code of aimButtons){
    keys.delete(code);fireTrigger.release(code);
    if(bound('voice',code))comms.release();
  }
  aimButtons.clear();
}
window.addEventListener('mouseout',e=>{if(!e.relatedTarget)leaveFieldPointer();});
window.addEventListener('blur',leaveFieldPointer);
window.addEventListener('mousemove',e=>{
  if(!session||suspended||link.waiting||ui.isOverlayOpen()||document.hidden||!document.hasFocus())return;
  if(me()?.hp<=0){
    if(canInspectFallenView() && (document.pointerLockElement===canvas||freeMouse()&&e.target===canvas&&(e.buttons&1)))
      deathPresentation.look(e.movementX,e.movementY,performance.now());
    return;
  }
  if(arenaEnabled)return;
  if(!(document.pointerLockElement||aimButtons.size))return;
  const dx=dragLook?e.clientX-dragX:e.movementX,dy=dragLook?e.clientY-dragY:e.movementY;
  dragX=e.clientX;dragY=e.clientY;
  turnView(dx,dy,.002);
});
function turnView(dx,dy,scale){
  const mult=me()?.scoped?(settings.scopeMultiplier??.65):1;
  const s=(settings.sensitivity??1)*scale*mult;
  if(dx||dy)faceLane=false;
  yaw+=dx*s;
  pitch=Math.max(-1.52,Math.min(1.52,pitch-dy*(settings.sensitivityY??settings.sensitivity??1)*scale*mult));
}
function suspend(){
  pausedRun=null;
  deployRun=false;
  stoppedRoute||=!!(laneTravel.lane||arenaWalk.destination);
  pendingResume=null;resumeOnEscapeUp=false;
  ui.cancelRespawnShop();
  resetDeathPresentation();
  ui.setReinforcementResume(null);
  armoryReturn.cancel();
  resetCreepView();
  interruptEntryCapture();
  if(!session)return;
  if(scoreboard.cancel()&&ui.isScoreboardOpen())ui.close();
  clearHeld();comms.release();suspended=true;resumePrompt=true;pending=[];flush(true);
}
function leaveField(){
  suspend();
  if(firstSnapshot&&!presentationFailed)setSoloPaused(true);
  unlock();
}
document.addEventListener('freeze',()=>{leaveField();resetMeasurements();});
document.addEventListener('resume',resetMeasurements);
document.addEventListener('visibilitychange',()=>{
  resetMeasurements();
  if(document.hidden)leaveField();
  else if(session&&firstSnapshot&&state.phase!=='ended'){
    const now=performance.now();
    waitForPicture(now,'return');checkPicture(now);resumePrompt=true;
  }
});
window.addEventListener('pagehide',()=>{suspend();comms.disconnect();});
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();suspend();unlock();
  ui.message(settings.subtitleLanguage==='es'
    ?'Se interrumpieron los gráficos. Mantén abierta esta pestaña mientras se restablecen.'
    :'Graphics interrupted. Keep this tab open while they recover.');
});
document.addEventListener('pointerlockchange',()=>{
  // An intentional switch to overhead releases capture without pausing,
  // cancelling a lane order or interrupting a pending deployment.
  if(arenaEnabled){
    hadLock=false;
    if(document.pointerLockElement===canvas)unlock();
    return;
  }
  if(document.pointerLockElement===canvas)arenaPointer.reset();
  if(document.pointerLockElement===canvas&&(releaseResultPointer()||presentationFailed||recoveringGraphics)){unlock();return;}
  if(!document.pointerLockElement&&hadLock)interruptEntryCapture();
  if(!document.pointerLockElement&&hadLock&&session&&!recovery.open&&state?.phase!=='ended'){
    if(!ui.isOverlayOpen()&&!deathCursor)openMatchPause(!suspended&&document.hasFocus()&&!document.hidden);
    else{clearPanelInput(ui.isScoreboardOpen()?'scoreboard':'');comms.release();flush(true);}
  }
  if(document.pointerLockElement===canvas){deathCursor=false;captureAfterReturn=false;ui.setReinforcementResume(null);}
  hadLock=!!document.pointerLockElement;
  scoreboard.pointerChanged();
});
window.addEventListener('blur',leaveField);
window.addEventListener('resize',()=>{
  idleBackdrop=null;
  view?.resize();
  arenaPointer.project(canvas.getBoundingClientRect());
  if(cursorShown)arenaCursor(true);
});
function input(shotPoint=null){
  const now=performance.now();
  checkPicture(now);
  if(link.waiting)return {mx:0,mz:0,yaw,pitch,fire:false};
  const owner=me(),arenaActive=arenaEnabled&&arenaControls(owner)&&
    freshOverheadControls(displayedPicture,state,received,now);
  const ownerActive=owner?.hp>0&&firstDraw&&!presentationFailed&&!recoveringGraphics&&!suspended&&!armoryReturn.pending&&state&&state.phase!=='ended'&&!ui.isOverlayOpen()&&!state.paused;
  const active=(!arenaEnabled||arenaActive)&&ownerActive;
  const read=k=>!!active&&held(k);
  const mode=k=>!!active&&(settings['hold'+k[0].toUpperCase()+k.slice(1)]===false?!!toggles[k]:held(k));
  const travelActive=ownerActive || (ui.isScoreboardOpen() && owner?.hp>0 && state.phase==='live' &&
    firstDraw && !presentationFailed && !recoveringGraphics && !suspended && !state.paused);
  if(laneTravel.lane&&!travelActive)laneTravel.cancel();
  // An explicit lane order needs the current owner and fresh world, but
  // never reads a depth pixel. Do not stutter between overhead draws.
  const travel=laneTravel.lane&&travelActive&&(!arenaEnabled||arenaControls(owner)||ui.isScoreboardOpen())&&
    currentOwnerConnection(now)&&laneTravel.steer(state,owner,pose);
  const steering=travel||(arenaActive&&arenaWalk.steer(state,owner,pose))||(active&&touch?.axes);
  const mx=steering?steering.mx:+read('right')-+read('left');
  const mz=steering?steering.mz:+read('forward')-+read('back');
  // Face the direction of travel when walking. A deliberate aim, attack or
  // ability still uses the last submitted depth pixel, with independent axes.
  // Sampling the GPU on every walking step made travel stutter on slower GPUs.
  const deliberate=shotPoint||read('fire')||mode('scope')||read('interact')||pulses.tool||pulses.throw||pulses.ping;
  const moving=arenaActive&&(mx||mz)&&!deliberate;
  if(moving){yaw=Math.atan2(mx,mz);pitch=0;aimValid=false;hoverSampler.reset();}
  const aimReady=!arenaEnabled||arenaActive&&!moving&&currentOverheadFrame(displayedPicture,state,received,now)&&
    (deliberate||hoverSampler.inspect(now,arenaPointer.point,arenaLook.offset,arenaZoom,owner))&&
    arenaAim(owner,shotPoint??arenaPointer.point);
  const command={...(arenaActive||travel?overheadAxes(mx,mz,yaw):{mx,mz}),yaw,pitch,
    fire:!!(aimReady&&(shotPoint||read('fire')&&fireTrigger.held)),...(firePress?{firePress,firePressTick}:{}),interact:read('interact'),recall:read('recall'),useItem:read('useItem'),walk:mode('walk'),scope:mode('scope'),crouch:mode('crouch'),jump:read('jump'),...pulses};
  // A starter purchase must have settled and the actual owner's first world
  // frame must have submitted before their solo countdown is allowed to run.
  if(state?.soloOpeningPending && active && prepared && !returningSeat && !awaitingCreepBaseline &&
      !starterOrder && !starterProblem && !document.hidden && document.hasFocus() &&
      mouseReady() && displayedPicture?.phase==='self' &&
      displayedPicture.matchId===session.matchId && displayedPicture.ownerId===session.playerId)
    command.soloReady=true;
  if(command.soloReady&&deployRun){runAtHorn=true;deployRun=false;lastUI=-Infinity;}
  if(command.soloReady && openingLane && !command.ping)command.ping=openingLane;
  if(state?.duel && (state.time<state.duel.readyAt||state.duel.nextRoundAt!=null))
    return {yaw,pitch,mx:0,mz:0,fire:false,...(command.soloReady?{soloReady:true}:{})};
  return isOpeningAssembly(state)?openingCommand(command):command;
}
function movement(i,dt){
  const haste=me()?.hasteUntil>Math.max(0,state?.time??0)?1.12:1;
  const speed=(i.crouch?1.5:i.walk?2.2:4.8)*haste*dt/Math.max(1,Math.hypot(i.mx,i.mz));
  return {dx:(i.mx*Math.cos(i.yaw)+i.mz*Math.sin(i.yaw))*speed,dz:(i.mx*Math.sin(i.yaw)-i.mz*Math.cos(i.yaw))*speed};
}
function flush(force=false,shotPoint=null){
  if(!session||!firstSnapshot||!state||state.phase==='ended'||ws?.readyState!==WebSocket.OPEN)return;
  const now=performance.now(),dt=Math.min(.08,(now-lastSend)/1000);
  if(!force&&dt<1/32)return;
  // A healthy receipt-to-picture gap is not a physical trigger release.
  // Renew the held command just after the next exact draw instead of
  // transmitting alternating releases and presses at the snapshot cadence.
  const owner=me();
  if(arenaEnabled&&!shotPoint&&arenaControls(owner)&&!(owner.flashUntil>state.time)&&
      freshOverheadControls(displayedPicture,state,received,now)&&!Object.keys(pulses).length){
    if(now<arenaReleaseAt)return;
    if(fireTrigger.held&&held('fire')&&!currentOverheadFrame(displayedPicture,state,received,now)){
      arenaRenew=true;return;
    }
  }
  arenaRenew=false;
  const i=input(shotPoint),sent=send({type:'input',matchId:session.matchId,seenWire:state.wireSeq,...(state.mode==='practice'?{repairing:link.waiting,planOnMap:planOnMap&&ui.isMapOpen()&&!link.waiting}:{}),input:{...i,seq:++seq,viewTime:state.time-.05,...(state.duel?{duelRound:state.duel.round}:{})}});
  if(sent&&i.ping)openingLane=null;
  if(sent&&arenaEnabled)arenaShotPoints.sent(seq,i.fire,shotPoint??arenaPointer.point);
  if(i.reload||i.slot||i.drop||i.tool||i.throw)fireEdge.equipment(seq);
  pending.push({seq,sent:now,axes:walkAxes(i),...movement(i,dt)});if(pending.length>32)pending.shift();
  lastSend=now;for(const k in pulses)delete pulses[k];
  return seq;
}
function present(now,immediate=false,retry=false,stamp=now){
  // The browser compositor retains a submitted canvas until its size changes.
  // Only reuse a confirmed solo pause or a settled debrief. A scoreboard,
  // an unanswered pause request, or the Ancient falling still needs live frames.
  const rest=firstDraw&&session&&state&&prepared&&!immediate&&!retry&&!returningSeat&&
    !starterOrder&&!resumePrompt&&!recovery.open&&!recoveringGraphics&&!presentationFailed&&
    !link.waiting&&ws?.readyState===WebSocket.OPEN&&isSoloMatch(state.mode)&&
    (state.phase==='ended'?ui.isResultOpen():state.paused&&ui.isOverlayOpen());
  if(idleBackdrop){
    if(rest&&idleBackdrop.id===state.matchId&&idleBackdrop.tick===state.tick&&
       idleBackdrop.phase===state.phase&&idleBackdrop.observer===state.observerId&&!view.needsResize()){
      lastPresented=stamp;lastDrawEnd=now;
      if(now-lastUI>=250){
        lastUI=now;
        try{ui.update(state,session.playerId,{fps:idleBackdrop.fps,ping:measuredLatency(now),locked:!!document.pointerLockElement,session});}
        catch(error){failPresentation('Could not display the battlefield',error);}
      }
      return;
    }
    presentedFrames.length=0;
    idleBackdrop=null;
  }
  // Keep the last submitted image briefly, visibly marked as frozen. Never
  // reconstruct positions from old rows, move the camera or enable picking.
  // Death, a changed viewpoint, menus and longer gaps discard the still.
  const old=displayedPicture,owner=me();
  const still=!!(arenaEnabled&&link.waiting&&performance.now()<stillUntil&&old?.overhead&&
    old.matchId===state?.matchId&&old.ownerId===owner?.id&&old.deaths===owner.deaths&&
    owner.hp>0&&state.observerId===owner.id&&!(owner.flashUntil>state.time)&&
    state.phase==='live'&&!state.paused&&!state.result&&!retry&&firstDraw&&
    !returningSeat&&!suspended&&!ui.isOverlayOpen()&&!recovery.open&&!recoveringGraphics&&
    !presentationFailed&&!document.hidden&&document.hasFocus());
  document.documentElement.toggleAttribute('data-field-still',still);
  if(still){
    arenaCursor(false);
    ui.setCasterCaption(null);audio.syncWeaponHandling(null,session.playerId);
    if(now-lastUI>=66){
      ui.update(state,session.playerId,{fps:null,ping:null,locked:!!document.pointerLockElement,session});
      lastUI=now;
    }
    return;
  }
  if((presentationFailed&&!retry)||recovery.open||!view||starterOrder&&!retry&&!state?.waitingFor&&!state?.paused)return;
  if(returningSeat&&!state)return;
  if(state&&!prepared&&(!returningSeat||previewDrawn))return;
  lastPresented=stamp;
  try{
  const dt=Math.min(.08,Math.max(.001,(now-lastFrame)/1000));lastFrame=now;
  const p=me();
  if(p && pose){
    const i=input();
    if(state.phase==='live'){
      pose=ownerWalk.sample(state,p,now,pending,i);
    }else if(p.hp>0&&!state.paused&&!isOpeningAssembly(state)){
      const d=movement(i,dt);
      const pos=moveOperator(pose.x,pose.z,d.dx,d.dz,p.y-heightAt(p.x,p.z),p.crouched,state.structures,p.team,state.field);
      pose.x=pos.x;pose.z=pos.z;
    }
    const t=Math.min(1,Math.max(0,now-received)/Math.max(16,1000*(state.time-(previous?.time??state.time))));
    // Look along the road while running. The first deliberate look hands
    // the camera back immediately. Never select or track another character.
    if(faceLane&&laneTravel.lane&&!arenaEnabled&&!link.waiting&&!reduceMotion?.matches&&
       !settings.reducedMotion&&currentOwnerConnection(performance.now())){
      const heading=routeHeading(pose,laneTravel.route);
      if(heading!==null){
        const turn=Math.atan2(Math.sin(heading-yaw),Math.cos(heading-yaw));
        const ease=1-Math.exp(-5*dt);
        yaw+=Math.max(-2.5*dt,Math.min(2.5*dt,turn*ease));
        pitch+=(.055-pitch)*ease;
      }
    }
    const beat=deathPresentation.sample(state,p,generation,performance.now());
    const observed=beat?p:viewedOperator(state,p);
    if(!beat&&['fall','fallback'].includes(displayedPicture?.phase))view.clearDeathView?.();
    const waiting=!beat&&p.hp<=0&&observed===p;
    const deathView=beat||(waiting?{ownerId:p.id,matchId:state.matchId,epoch:generation,neutralOnly:true,elapsedSeconds:0}:null);
    const previousOwner=previous?.players.find(member=>member.id===p.id);
    const samePerspective=previous?.observerId===state.observerId&&(p.hp>0)===(previousOwner?.hp>0);
    const visual=deathView||!samePerspective?state:framePoses.sample(state,previous,t);
    const body=observed===p&&!arenaEnabled&&!deathView&&state.phase==='live'&&!state.paused&&p.hp>0
      ?ownerWalk.present(pose,state,p,now):pose;
    const cam=observed===p?{...body,yaw,pitch}:{...observed,followCamera:allyFollow.sample(observed,now)};
    const renderingOwner=prepared&&firstSnapshot&&!returningSeat&&
      ws?.readyState===WebSocket.OPEN&&session.matchId===state.matchId&&p.id===state.observerId&&
      observed===p&&p.hp>0&&state.phase==='live'&&!state.paused&&
      !document.hidden&&document.hasFocus()&&!ui.isOverlayOpen()&&!suspended&&!presentationFailed&&!recoveringGraphics;
    const connectedOwner=renderingOwner&&!awaitingCreepBaseline;
    const ownedFrame=connectedOwner&&firstDraw;
    const ownView=ownedFrame&&!(p.flashUntil>state.time);
    const finishView=ownView&&!retry&&now-received<=100&&canShowPersonalFx();
    if(!finishView)ownerArt.clearHandoff?.();
    const creepDefeatScope=ownView?{ownerId:session.playerId,povId:observed.id,epoch:creepViewEpoch,receivedAt:received,
      onWitnessLost:finishView?ownerArt.handoff:undefined,onFinishShown:finishView?ownerArt.witnessed:undefined,screenPixelClear,
      creepFinishFor:!retry&&canShowPersonalFx()?awardBatch.creepFinishFor:undefined}:null;
    const ownFireView=ownedFrame&&!armoryReturn.pending&&now-received<500;
    // A local renderer can fall far enough behind to trigger picture repair.
    // Keep measuring those draws without enabling fire on a stale picture.
    cam.measureFrames=!retry&&(ownFireView||localPlay&&renderingOwner&&firstDraw&&!armoryReturn.pending);
    if(ownFireView){
      cam.fire=i.fire;
      cam.fireEdge=fireEdge.forFrame(state,p,now);
    }else fireEdge.clear();
    const victimFrameScope=connectedOwner&&!(p.flashUntil>state.time)&&now-received<500?{ownerId:p.id,povId:observed.id,matchId:state.matchId,epoch:generation,deaths:p.deaths,receivedAt:received}:null;
    const counter=firstDraw&&!retry&&!deathView?ui.fountainPresentation(state,p):null;
    const overhead=arenaEnabled&&!deathView&&observed===p&&p.id===state.observerId&&p.hp>0&&
      (state.phase==='assembly'||state.phase==='live');
    if(overhead){
      cam.overheadPrevious=previous;
      cam.overhead=true;cam.overheadPointer=arenaPointer.point;cam.overheadState=state;cam.overheadReceivedAt=received;
      cam.overheadOwnView=ownView&&!starterOrder&&!armoryReturn.pending&&!recovery.open&&!retry&&
        now-received<500&&mouseReady();
      if(cam.overheadOwnView&&arenaControls(p)){
        const panRange=arenaZoom*Math.min(6.65,6*canvas.clientWidth/Math.max(1,canvas.clientHeight));
        arenaLook.step(dt,arenaPointer.present?arenaPointer.point:null,!held('fire')&&!i.scope&&!i.interact,panRange);
        cam.overheadRoute=laneTravel.lane?laneTravel.route:arenaWalk.route;
      }
      else arenaLook.reset();
      if(state.duel){
        const frame=duelCamera(state.duel,p,canvas.clientWidth/Math.max(1,canvas.clientHeight),arenaLook.offset,arenaZoom)
        cam.overheadLook=frame.look;cam.overheadZoom=frame.zoom
      }else{cam.overheadLook=arenaLook.offset;cam.overheadZoom=arenaZoom;}
      if(!aimValid){cam.fire=false;cam.fireEdge=null;}
    }
    if(!overhead&&ownView&&!counter&&!retry&&!armoryReturn.pending&&now-received<500&&settings.tooltips&&laneTravel.lane)
      cam.laneRoute=laneTravel.route;
    const impactGeneration=prepared&&firstSnapshot&&!returningSeat&&ws?.readyState===WebSocket.OPEN&&
      session.matchId===state.matchId&&observed.id===state.observerId&&observed.hp>0&&
      state.phase==='live'&&!state.paused&&!state.result&&!deathView&&!recoveringGraphics&&
      !presentationFailed&&!document.hidden&&now-received<500?generation:null;
    const canHearLaunch=impactGeneration!==null&&firstDraw&&!awaitingCreepBaseline&&!retry&&
      !suspended&&!ui.isOverlayOpen()&&document.hasFocus()&&!(observed.flashUntil>state.time);
    const casterReceivedAt=canHearLaunch?received:null;
    const takeBoltLaunch=canHearLaunch?boltLaunches.take:silenceBoltLaunch;
    cam.escortTarget=ownView&&ownFireView&&!retry&&settings.tooltips&&!settings.focusedHud&&
      !towerShieldElement.hidden&&towerShieldElement.dataset.side==='attack'?towerShieldElement.dataset.tower:null;
    const priorGuard=view.guardWitness?.();
    const pass=view.render(visual,observed.id,{...settings,quality:settings.graphics,...cam,seatId:p.id,connectionEpoch,impactGeneration,takeBoltLaunch,casterReceivedAt,lanePhases,creepDefeatScope,victimFrameScope,deathView,counter},dt);
    if(priorGuard!==view.guardWitness?.())lastUI=-Infinity;
    showArenaPicture(overhead&&pass==='match');
    const showCaster=pass==='match'&&casterReceivedAt!==null&&settings.captions;
    if(pass!=='match'||casterReceivedAt===null)view.clearCasterCaption();
    ui.setCasterCaption(showCaster?view.readCasterCaption(state,visual,observed,performance.now()):null);
    const canShowSpread=pass==='match'&&ownFireView&&!retry&&!(p.flashUntil>state.time)&&
      !(p.scoped&&p.weapon==='marksman')&&!spreadReticle.classList.contains('dot');
    paintSpreadReticle(spreadReticle,canShowSpread?ownerShotSpread(state,p.id,view.shotProjection(cam.pitch)):null, p.crouched === true);
    const shown=pass==='match'||pass==='victim'||pass==='neutral';
    if(!shown || retry){
      hurtVignette.clear();
      clearLaneContact(laneContactElement);
      presentTowerFireAim(towerActionElement,null);
    }
    if(!shown)return pass;
    const phase=beat?(pass==='victim'?'fall':'fallback'):waiting?'waiting':observed===p?'self':'ally';
    const pictureChanged=displayedPicture?.phase!==phase||displayedPicture?.viewedId!==observed.id;
    displayedPicture={phase,yaw:cam.yaw,inspectFallen:phase==='fall'&&!beat.reducedMotion,coldDeath:!!beat&&!beat.observedLoss,viewedId:observed.id,ownerId:p.id,matchId:state.matchId,deaths:p.deaths,overhead:overhead&&pass==='match'};
    if(displayedPicture.overhead){
      displayedPicture.arenaState=state;
      displayedPicture.arenaSubmittedAt=performance.now();
    }
    if(overhead&&arenaControls(p)&&cam.overheadOwnView){
      const at=performance.now(),edge=arenaPress.take(state,p,at);
      if(edge&&arenaAim(p,edge)){
        const heldDown=keys.has(edge.code)||touch?.owns(edge.code);
        if(heldDown)fireTrigger.press(edge.code);
        fireEdge.press(state,p,firePress,at);
        if(flush(true,edge)&&!heldDown)arenaReleaseAt=at+1000/64;
      }else if(arenaRenew)flush(true);
    }
    arenaCursor(!!arenaControls(p));
    if (!retry) {
      const now = performance.now();
      if (phase==='self' && canShowPersonalFx() && now-received<500)
        ui.shotMarks.present(state,p,settings.subtitleLanguage,now,overhead?arenaShotPoints.impact:undefined);
      else ui.shotMarks.suspend(state);
      presentPersonalFx(pass,now);
    }
    audio.syncWeaponHandling(ownedFrame && pass==='match' && now-received<500 ? state : null,session?.playerId);
    // A live snapshot can arrive while the last displayed camera still belongs to an ally.
    if(ownView&&pass==='match'&&now-received<500)campAmmoHandoff.present(state,p,now,view.campCaseView,cam);
    else campAmmoHandoff.reset();
    if(pass==='match'){
      fireEdge.drawn();
      if(ownFireView)fireEdge.submitted(state,p,view.equippedFirearm?.(),view.fireReadyAt?.());
    }
    const firstOwnedFrame=pass==='match' && observed===p && fireTrigger.present(p);
    if(retry)return shown?'match':pass;
    if(shown&&returningSeat){
      document.documentElement.classList.add('siege-rendered');
      if(!prepared){previewDrawn=true;transition('restoring-graphics',{previewTick:state.tick});return;}
      returningSeat=false;
    }
    const fps=pass==='match'?measuredFps(performance.now()):null;
    if(!firstDraw&&shown){
      firstDraw=true;
      if(entryCapture&&!entryCapture.pending)entryCapture=null;
      restoring.hidden=true;clearTimeout(joinTimer);
      transition('playing',{firstFrameTick:state.tick});
      if(session.savedInTab===false)ui.message(seatStorageNotice);
    }
    if(immediate||counter==='settled'||pictureChanged||firstOwnedFrame||now-lastUI>=66){
      ui.update(state,session.playerId,{fps,ping:measuredLatency(now),locked:!!document.pointerLockElement,session});
      if(pass==='match'&&observed===p&&!deathView)ui.presentRespawnShop(state,p);
      lastUI=now;
      if(starterProblem&&firstDraw){
        const problem=starterProblem;starterProblem=null;
        resumePrompt=false;ui.reviewStarterOrder(problem.items,problem.text);unlock();
      }
      if(resumePrompt&&!document.hidden&&state.phase!=='ended'){
        resumePrompt=false;
        if(!ui.isOverlayOpen())ui.toggle('pause');
      }
    }
    const firstPersonAim=ownView&&pass==='match'&&!overhead&&!ui.isOverlayOpen();
    presentTowerFireAim(towerActionElement,firstPersonAim&&ownFireView?visual:null,view.centerTowerId);
    // The center label follows the submitted world camera, including stance and
    // recoil. A turn or a released bolt can change it between bulk HUD updates.
    if(firstPersonAim&&settings.tooltips){
      const contactAt=performance.now();
      renderLaneContact(laneContactElement,visual,p,view.laneContactPose(p),true,{
        towerFocus:!towerShieldElement.hidden,
        language:settings.subtitleLanguage,phaseClock:lanePhases,presentAt:contactAt,
        firearmReady:ownFireView&&contactAt-received<500&&view.equippedFirearm()===p.weapon&&contactAt>=view.fireReadyAt()
      });
    }else clearLaneContact(laneContactElement);
    if(pass==='match'&&phase==='self'&&canShowPersonalFx()&&performance.now()-received<500)
      personalFx.baselineLivingFrame(state,p,generation,received);
    // Never retain the transient victim camera. Wait for its legal successor.
    if(rest&&!beat)idleBackdrop={id:state.matchId,tick:state.tick,phase:state.phase,observer:state.observerId,fps};
  }else {view.render(null,null,null,dt);showArenaPicture(false);}
  }catch(error){if(retry)throw error;failPresentation('Could not display the battlefield',error);}
  finally{lastDrawEnd=performance.now();}
}
function frame(now){
  requestAnimationFrame(frame);
  if(touch?.active)touch.update(state,me(),arenaEnabled,!!(laneTravel.lane||runAtHorn),settings.subtitleLanguage==='es');
  // The browser's animation timestamp can predate a socket delivery or a
  // long task. Use it to deduplicate callbacks, then sample freshness now.
  if(now>=lastPresented)present(performance.now(),false,false,now);
}
requestAnimationFrame(frame);
// Embedded surfaces can keep receiving sockets and input while animation frames
// are suspended. Present authoritative state on a low-rate fallback in that case.
setInterval(()=>{
  const now=performance.now();
  // A long draw is itself activity. Let queued input and network callbacks
  // run instead of immediately submitting another expensive fallback draw.
  if(!document.hidden&&!presentationFailed&&now-lastDrawEnd>220)present(now);
},120);
canvas.addEventListener('siege:renderer-state',e=>{
  if(e.detail?.state==='lost'){
    recoveringGraphics=true;resetMeasurements();suspend();clearHeld();suspended=true;resumePrompt=true;unlock();
  }
  if(e.detail?.state==='ready'&&recoveringGraphics){
    recoveringGraphics=false;
    if(session&&suspended&&!presentationFailed){
      ui.message(settings.subtitleLanguage==='es'?'Gráficos restablecidos. Reanuda la partida.':'Graphics restored. Resume match.');
      resumePrompt=true;
    }
  }
  if(e.detail?.state==='failed')failPresentation('Graphics recovery failed',new Error(e.detail.message||'Context unavailable.'));
});

// Keep command renewal independent of render rate. Inactive documents send a neutral release.
setInterval(()=>{
  if(document.hidden)return;
  const now=performance.now();
  checkPicture(now);
  if(link.expired(now)&&playingConnection()&&state?.phase!=='ended'){
    waitForSeat(generation,0,'The match stopped sending updates.');
    return;
  }
  // Acknowledge the paused local host's 200 ms heartbeats without renewing
  // controls 30 times a second. Direct actions and resume still go immediately.
  if(localPlay&&state?.paused&&soloPauseIntent!==false&&now-lastSend<150)return;
  flush(true);
},1000/30);
try{
  const {seat:previousSeat,conflict}=seatEntry();
  if(previousSeat&&!conflict){
    for(const id of previousSeat.mutedVoice??[])if(/^p(?:[0-9]|1[01])$/.test(id)){voiceMuted.add(id);comms.mute(id,true);}
    for(const id of previousSeat.mutedText??[])if(/^p(?:[0-9]|1[01])$/.test(id))textMuted.add(id);
    opts=previousSeat.opts;session=previousSeat;suspended=true;returningSeat=true;resumePrompt=true;ui.setBusy(true);
    const epoch=generation;
    connect(epoch,0,takeReturningSeat(previousSeat));
    prepareMatch().then(()=>{if(epoch===generation&&firstSnapshot&&!firstDraw)present(performance.now(),true);}).catch(error=>{
      if(epoch===generation)failPresentation('Could not restore the battlefield',error);
    });
  }
}catch{}
