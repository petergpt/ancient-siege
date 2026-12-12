import {captionDirection,COUNTER_DRAW_RANGE} from './caster-caption.js';
import {createWatcherAlerts} from './watcher-alert.js';
import {playTowerFall} from './tower-fall-audio.js';
import {playRiverBell} from './river-bell-audio.js';
import {playStructureConsequence} from './structure-consequence-art.js';
import {playSurfaceImpact} from './surface-impact-art.js';
import {createStructureReceipts} from './structure-report.js';
import {RADIO_CUES} from './radio-cues.js';
import {createDressingAudio} from './dressing-audio.js';
import {createCryAudio} from './cry-audio.js';
import {createRifleReloadTracker} from './rifle-reload-audio.js';
import {playOwnerAwardSound} from './owner-award-sound.js';
import {playOwnerCombatSound} from './owner-combat-sounds.js';
import {createSmgExhaustionTracker} from './smg-exhaustion.js';
import {chasmRadioKey} from './chasm-warning.js';
import {aegisVoiceKey} from './aegis-holder.js';
import {RADIO_CUES as SPANISH_CUES} from './radio-cues-es.js';
const speechPacks={
  en:{cues:RADIO_CUES,url:new URL('../assets/siege-radio.mp3',import.meta.url)},
  es:{cues:SPANISH_CUES,url:new URL('../assets/siege-radio-es.mp3',import.meta.url)}
};
import { rayCover,heightAt,WATER_HEIGHT } from '../game/map.js';
import {createRiverStride,dryBasin,playWaterContact,waterDepth} from './river-audio.js';
const soundWords = {
  step: ['Footsteps', 'Pasos', 17, 'movement'],
  land: ['Landing', 'Aterrizaje', 21, 'movement'],
  'river-enter': ['Entering water', 'Entras en el agua', 1, 'movement'],
  'river-exit': ['Back on land', 'Vuelves a tierra', 1, 'movement'],
  'water-step': ['Splashing footsteps', 'Pasos en el agua', 17, 'movement'],
  'water-land': ['Landing in water', 'Caída al agua', 21, 'movement'],
  shot: ['Gunfire', 'Disparos', 95, 'weapon'],
  reload: ['Reload', 'Recarga', 14, 'weapon'],
  equip: ['Equip', 'Arma equipada', 14, 'weapon'],
  wave: ['Lane wave', 'Oleada en el carril', 500, 'objective'],
  horn: ['Opening horn', 'Cuerno de inicio', 500, 'objective'],
  shield: ['Structure shield', 'Escudo de estructura', 26, 'objective'],
  'tower-threat': ['Our tower exposed', 'Nuestra torre vulnerable', 26, 'objective'],
  'tower-open': ['Enemy tower exposed', 'Torre enemiga vulnerable', 26, 'objective'],
  'tower-closed': ['Tower shield restored', 'Escudo de torre restaurado', 26, 'objective'],
  tower_shot: ['Tower bolt', 'Proyectil de torre', 36, 'objective'],
  creep_attack: ['Wave clash', 'Choque de oleadas', 19, 'creep'],
  creep_shot: ['Wave bolt', 'Proyectil de la oleada', 19, 'creep'],
  'boss-windup': ['Boss windup', 'El jefe prepara un ataque', 45, 'objective'],
  'boss-roar': ['Boss growl', 'Gruñido del jefe', 45, 'objective'],
  'boss-impact': ['Boss impact', 'Impacto del jefe', 45, 'objective'],
  plant_start: ['Arming interface', 'Activación de la carga', 12, 'objective'],
  defuse_start: ['Disarming interface', 'Desactivación de la carga', 12, 'objective'],
  channel_cancel: ['Interface released', 'Interacción interrumpida', 12, 'objective'],
  throw: ['Utility thrown', 'Equipo lanzado', 17, 'weapon'],
  defused: ['Charge disarmed', 'Carga desactivada', 500, 'objective'],
  planted: ['Charge armed', 'Carga armada', 500, 'objective'],
  detonation: ['Detonation', 'Detonación', 500, 'objective'],
  chime: ['Trip chime', 'Alarma de paso', 28, 'objective'],
  tool: ['Operator tool', 'Herramienta de operador', 28, 'movement'],
  burst: ['Utility burst', 'Estallido de equipo', 45, 'weapon'],
  ping: ['Team signal', 'Señal del equipo', 28, 'voice'],
  'wave-step': ['Wave approaching', 'Se acerca una oleada', 14, 'creep'],
  ranged_windup: ['Enemy ranged creep drawing a bolt', 'Súbdito enemigo prepara un disparo', 16, 'creep'],
  counterfire_windup: ['Caster aiming at you · Sidestep', 'Te apunta un lanzador · Muévete a un lado', COUNTER_DRAW_RANGE, 'creep'],
  gate_flare: ['Gate priming', 'Portal en activación', 27, 'objective'],
  travel_arrived: ['Arrival', 'Llegada', 25, 'objective'],
  arrival: ['Reinforcement incoming', 'Se acerca un refuerzo', 38, 'objective'],
  watcher_claimed: ['Watcher online', 'Vigía activado', 22, 'objective'],
  watcher_dark: ['Watcher dark', 'Vigía desactivado', 22, 'objective'],
  watcher_signal: ['Watcher reports movement', 'El vigía detecta movimiento', 500, 'voice'],
  rune_taken: ['Rune collected', 'Runa recogida', 16, 'objective'],
  'roshan-breath': ['Pit breathing', 'Respiración en el foso', 20, 'creep'],
  'roshan-foot': ['Heavy stone footfall', 'Pisada de piedra', 24, 'creep'],
  'camp-bolt': ['Camp projectile released', 'Disparo del campamento', 19, 'creep'],
  'camp-idle': ['Camp call', 'Sonido del campamento', 18, 'creep'],
  lotus_gathered: ['Lotus gathered', 'Loto recogido', 12, 'movement'],
  lotus_used: ['Lotus used', 'Loto usado', 12, 'movement'],
  horn_windup: ['Horn building', 'El cuerno empieza a sonar', 42, 'objective'],
  horn_used: ['Horn of Battle', 'Cuerno de batalla', 500, 'objective'],
  aegis_claimed: ['Aegis claimed', 'Égida recogida', 500, 'objective'],
  aegis_spent: ['Aegis reforming', 'Reforma de la Égida', 36, 'objective'],
  aegis_revived: ['Bearer restored', 'Portador revivido', 36, 'objective'],
};

const soundVariants = {
  'boss-windup': {slam:['Roshan raises both arms','Roshan levanta ambos brazos'],sweep:['Roshan winding up a sweep','Roshan prepara un barrido'],pulse:['Tormentor pulse charging','El Tormentor carga un pulso']},
  'boss-impact': {slam:['Roshan slam','Golpe de Roshan'],sweep:['Roshan sweep','Barrido de Roshan'],pulse:['Tormentor pulse','Pulso del Tormentor']},
  tool: {medic:['Field dressing','Cura de campaña']},
  rune_taken: {water:['Water rune','Runa de agua'],haste:['Haste rune','Runa de celeridad'],regeneration:['Regeneration rune','Runa de regeneración'],illusion:['Illusion rune','Runa de ilusión'],supply:['Supply rune','Runa de suministros']},
  'camp-idle': {small:['Small camp croak','Croar del campamento'],medium:['Prowler call','Llamada del acechador'],hard:['Armored beast grunt','Gruñido de bestia acorazada'],ancient:['Ancient stone call','Llamada de piedra ancestral']},
};

// Deterministic, local synthesis. Cue range and spatial attenuation precede mix settings.
const profiles={
  pistol:[185,.12,.47,2700],heavy:[115,.24,.70,2300],smg:[225,.10,.38,3500],
  scatter:[83,.33,.88,1550],carbine:[151,.17,.59,2800],rifle:[117,.23,.69,2350],
  support:[101,.26,.68,2000],marksman:[66,.39,.89,3000]
};
const runeNotes={
  water:[[535,375,.13,0],[730,430,.15,.11]],
  haste:[[440,580,.09,0],[585,790,.09,.08],[775,1045,.14,.16]],
  regeneration:[[384,485,.31,0],[574,717,.36,.21]],
  illusion:[[677,859,.12,0],[852,681,.14,.15],[681,846,.12,.28]],
  supply:[[366,235,.08,0],[545,360,.095,.10]]
};
const categories=['weapon','equipment','utility','movement','creep','alliedCreep','hostileCreep','objective','voice','ambience'];
const maskedBuses=['alliedCreep','hostileCreep','creep','equipment','utility','ambience'];
const socketNames={socket0:'Radiant Ancient',socket1:'Dire Ancient'};
const socketActions={planted:'armed',defused:'disarmed',detonation:'detonated'};
const publicSounds=new Set(['wave','horn','planted','defused','detonation','horn_used','watcher_signal','aegis_claimed']);
export function createAudio(onListeningEye) {
  const cries=createCryAudio(place,pitched,hiss);
  let ctx,master,compressor,noise,buses={},ambient,water,waterFilter,windFilter,dressingAudio;
  let opts={volume:.65,mono:false,muted:false,dynamicRange:'normal',radioLanguage:'en',subtitleLanguage:'en'};
  let listener={x:0,y:0,z:0,yaw:0},listenerYaw=0;
  let radioBank,radioSource,radioKey,radioSequence=0,radioPriority=0,lastHorn=null;
  const siteReceipts=new Map(),fuseBeats=new Map(),siteLines=[];
  let activeSiteLine=null,siteRetryAt=0;
  const structureReceipts=createStructureReceipts();
  let structureOutput=null,siteSignalUntil=0;
  let chasmLine=null;
  let aegisLine=null;
  const spatialRoutes=new Map(),captionTimes=new Map(),localCaptionTimes=new Map();
  let listeningEye=null,lastListenTime=null;
  const watcherAlert=createWatcherAlerts();
  let currentField=[];
  let impactGeneration=null,impactAfter=Infinity,cryAfter=Infinity,promotionAfter=Infinity;
  const rifleReload=createRifleReloadTracker();
  const smgExhaustion=createSmgExhaustionTracker();
  let currentStructures=[],lastCampCheck=-1,lastCampCall=-20,lastAmbience=-1,riverMix=0,protectionAt=-1;
  const recentWaveContacts=[];
  const stride=createRiverStride();
  let towerAfter=-Infinity,towerId=-1;
  function set(options={}) {
    for (const k of ['volume','mono','muted','dynamicRange','voice','captions','reducedMotion']) if(options[k]!==undefined)opts[k]=options[k];
    if(Object.hasOwn(speechPacks,options.subtitleLanguage))opts.subtitleLanguage=options.subtitleLanguage;
    if(Object.hasOwn(speechPacks,options.radioLanguage) && options.radioLanguage!==opts.radioLanguage){
      stopRadio();activeSiteLine=null;radioBank=null;opts.radioLanguage=options.radioLanguage;
    }
    if(!ctx)return;
    const volume=Math.max(0,Math.min(1,+opts.volume||0));
    if(opts.muted)dressingAudio?.clear();
    if(opts.muted||volume===0)for(const [out,route] of spatialRoutes)if(route.towerFall||route.riverBell)releaseRoute(out,route);
    master.gain.setTargetAtTime(opts.muted?0:volume*.82,ctx.currentTime,.04);
    compressor.threshold.value=opts.dynamicRange==='night'?-31:-15;
    compressor.ratio.value=opts.dynamicRange==='night'?8:3;
    if(opts.muted||!opts.voice){stopRadio();activeSiteLine=null;siteLines.length=0;}else loadRadio();
  }
  function unlock(){
    if(!ctx){
      const C=globalThis.AudioContext??globalThis.webkitAudioContext;
      if(!C)return;
      ctx=new C({latencyHint:'interactive'});
      master=ctx.createGain();compressor=ctx.createDynamicsCompressor();compressor.connect(master);master.connect(ctx.destination);
      for(const c of categories){buses[c]=ctx.createGain();buses[c].connect(compressor);}
      noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
      const data=noise.getChannelData(0);let seed=536943;
      for(let i=0;i<data.length;i++){seed=(Math.imul(1664525,seed)+1013904223)>>>0;data[i]=(seed/2147483648-1);}
      function loop(type,freq,gain){
        const src=ctx.createBufferSource(),f=ctx.createBiquadFilter(),v=ctx.createGain();
        src.buffer=noise;src.loop=true;f.type=type;f.frequency.value=freq;f.Q.value=.3;
        src.connect(f);f.connect(v);v.connect(buses.ambience);v.gain.value=gain;src.start();return [v,f];
      }
      [ambient,windFilter]=loop('lowpass',640,0);[water,waterFilter]=loop('bandpass',1550,0);
      set();
    }
    if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  }
  function location(origin,range) {
    if(!origin||!Number.isFinite(origin.x))return {gain:1,pan:0,vertical:0,front:1,blocked:false};
    const x=origin.x-listener.x,z=origin.z-listener.z;
    const sourceY=origin.y??heightAt(origin.x,origin.z)+.8;
    const y=sourceY-listener.y;
    const d=Math.hypot(x,y,z),norm=Math.max(.001,d);
    const right=x*Math.cos(listenerYaw)+z*Math.sin(listenerYaw);
    const front=x*Math.sin(listenerYaw)-z*Math.cos(listenerYaw);
    if(d>=range)return {gain:0,pan:0,front:0,vertical:0};
    // An anonymous Horn bearing can land on the clear side of the actual wall.
    const coveredHorn=origin.type==='horn_windup'&&origin.occluded===true&&typeof origin.covered==='boolean';
    const cover=!coveredHorn&&d>1.2&&rayCover(listener,{x:x/norm,y:y/norm,z:z/norm},Math.max(0,d-.45),currentStructures);
    const blocked=coveredHorn?origin.covered:!!cover&&!(origin.towerFace&&cover.buildingId===origin.towerFace);
    let pan=right/norm;
    if(listener.displayed){
      const eye=listener.displayed,dx=origin.x-eye.x,dz=origin.z-eye.z;
      pan=(dx*Math.cos(eye.yaw)+dz*Math.sin(eye.yaw))/Math.max(.001,Math.hypot(dx,sourceY-eye.y,dz));
    }
    return {gain:(1-d/range)**1.3/(1+.016*d)*(blocked?.65:1),pan:Math.max(-.94,Math.min(.94,pan)),
      vertical:y/norm,front:front/norm,blocked};
  }
  function place(category,origin,range,gain){
    if(!ctx||ctx.state!=='running'||opts.muted)return null;
    const position=location(origin,range);
    if(!position.gain)return null;
    const output=ctx.createGain();output.gain.value=gain*position.gain;
    const nodes=[output];let tail=output;
    const append=node=>{tail.connect(node);tail=node;nodes.push(node);};
    // Keep a spectral front/back and elevation cue in both stereo and folded mono.
    // High-frequency shadow is strongest behind the head or through solid geometry.
    if(origin){
      const rear=Math.max(0,-position.front),shadow=ctx.createBiquadFilter();
      shadow.type='lowpass';shadow.Q.value=.66;
      shadow.frequency.value=position.blocked?1280:15000/(1+3.5*rear);
      append(shadow);
      if(Math.abs(position.vertical)>.06){
        const height=ctx.createBiquadFilter();height.type='peaking';height.Q.value=1.9;
        height.frequency.value=3300+2100*position.vertical;height.gain.value=position.vertical*8;append(height);
      }
    }
    if(ctx.createStereoPanner){
      const p=ctx.createStereoPanner();p.pan.value=opts.mono?0:position.pan;append(p);
    }
    tail.connect(buses[category]);
    if(origin)spatialRoutes.set(output,{notes:new Map(),releasing:false});
    setTimeout(()=>{spatialRoutes.delete(output);for(const node of nodes)node.disconnect();},1550);
    return output;
  }
  // Future notes have emitted no samples. Already audible notes get a short
  // release on the old route, independently of any newly created route.
  function releaseRoute(output,route){
    const now=ctx.currentTime,end=now+.004;
    let sounding=false;
    route.releasing=true;
    for(const [source,note] of route.notes){
      if(note.start>=now || note.end<=now || ctx.state!=='running'){
        source.disconnect();
        if(note.end>now)source.stop(now);
      }else{
        sounding=true;
        source.stop(Math.min(note.end,end));
      }
    }
    if(sounding){
      output.gain.setValueAtTime(output.gain.value,now);
      output.gain.linearRampToValueAtTime(0,end);
    }else output.disconnect();
    spatialRoutes.delete(output);
  }
  function stopSpatial(participantOnly=false){
    for(const [output,route] of spatialRoutes){
      if(participantOnly&&!route.participant)continue;
      releaseRoute(output,route);
    }
    if(participantOnly)return;
    impactGeneration=null;
    impactAfter=Infinity;
    stride.reset();towerAfter=-Infinity;towerId=-1;
    recentWaveContacts.length=0;
    dressingAudio?.clear(true);
  }
  function onVoiceEnd(output,source,nodes,start,end){
    const route=spatialRoutes.get(output);
    route?.notes.set(source,{start,end});
    source.onended=()=>{
      route?.notes.delete(source);
      if(route?.releasing && !route.notes.size)output.disconnect();
      for(const node of nodes)node.disconnect();
    };
  }
  function envelope(dest,src,start,duration,level,attack=.003){
    const gain=ctx.createGain(),t=ctx.currentTime+start;
    gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(Math.max(.001,level),t+attack);
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    src.connect(gain);gain.connect(dest);src.start(t);src.stop(t+duration+.015);
    onVoiceEnd(dest,src,[src,gain],t,t+duration+.015);
  }
  function pitched(out,wave,from,to,dur,amp,start=0,attack=.003){
    if(!out)return;const o=ctx.createOscillator(),t=ctx.currentTime+start;
    o.type=wave;o.frequency.setValueAtTime(from,t);o.frequency.exponentialRampToValueAtTime(Math.max(15,to),t+dur);
    envelope(out,o,start,dur,amp,attack);
  }
  // The same low D underpins three different endings. Let the last bell
  // ring out inside the existing, volume-controlled objective bus lifetime.
  function finishSound(outcome){
    const notes={victory:[293.66,440,587.33,739.99],defeat:[349.23,293.66,220,146.83],
      draw:[293.66,220,329.63,293.66]}[outcome];
    if(!notes||opts.volume<=0)return;
    const out=place('objective',null,1,.65);
    if(!out)return;
    pitched(out,'sine',73.42,73.42,1.48,.32,0,.07);
    notes.forEach((hz,i)=>{
      const at=[0,.19,.36,.57][i],duration=i===3?.9:.78;
      pitched(out,'triangle',hz,hz,duration,.17,at,.034);
      pitched(out,'sine',hz*2.01,hz*2,.48,.085,at,.012);
    });
  }
  function hiss(out,from,to,dur,amp,start=0,filter='lowpass',offset){
    if(!out)return;
    const src=ctx.createBufferSource(),f=ctx.createBiquadFilter(),t=ctx.currentTime+start;f.type=filter;
    f.frequency.setValueAtTime(from,t);f.frequency.exponentialRampToValueAtTime(Math.max(40,to),t+dur);f.Q.value=.65;
    src.buffer=noise;src.connect(f);
    const gain=ctx.createGain();gain.gain.setValueAtTime(.0001,t);gain.gain.linearRampToValueAtTime(amp,t+.002);gain.gain.exponentialRampToValueAtTime(.0001,t+dur);
    f.connect(gain);gain.connect(out);src.start(t,offset??Math.random());src.stop(t+dur+.01);
    onVoiceEnd(out,src,[src,f,gain],t,t+dur+.01);
  }
  function syncRifleReload(state,ownerId){
    const phase=rifleReload(state,ownerId);
    if(!phase)return;
    const out=place('equipment',null,1,.60);
    if(phase==='withdraw'){
      hiss(out,3100,700,.135,.63,0,'bandpass',.27);
    }else if(phase==='seat'){
      hiss(out,3800,760,.065,.84,0,'lowpass',.64);
      pitched(out,'triangle',270,91,.093,.58);
    }else{
      hiss(out,2150,520,.054,.49,0,'bandpass',.81);
      pitched(out,'triangle',915,390,.048,.30);
    }
  }
  function syncWeaponHandling(state,ownerId){
    syncRifleReload(state,ownerId);
    if(!smgExhaustion(state,ownerId))return;
    const out=place('equipment',null,1,.60);
    hiss(out,4100,1230,.062,.75,0,'bandpass',.36);
    pitched(out,'triangle',765,315,.059,.42,.028);
  }
  function campMask(source){
    if(!source)return 1;
    const distance=Math.hypot(source.x-listener.x,source.z-listener.z);
    return 1-.58*riverMix*Math.max(0,Math.min(1,(distance-4)/12));
  }
  function makeRoomForCue(){
    const now=ctx.currentTime;
    if(now-protectionAt<.065)return;
    protectionAt=now;
    for(const name of maskedBuses){
      const gain=buses[name].gain;
      if(typeof gain.cancelAndHoldAtTime==='function')gain.cancelAndHoldAtTime(now);
      else{gain.cancelScheduledValues(now);gain.setValueAtTime(gain.value,now);}
      gain.linearRampToValueAtTime(name==='ambience'?.62:.30,now+.004);
      gain.setValueAtTime(name==='ambience'?.62:.30,now+.085);
      gain.linearRampToValueAtTime(1,now+.20);
    }
  }
  function shot(id,origin){
    const [pitch,tail,level,cut]=profiles[id]??profiles.rifle;
    const out=place('weapon',origin,95,level);
    pitched(out,'triangle',pitch,pitch*.26,tail,.80);
    hiss(out,10300,3700,.043,1);
    hiss(out,cut,160,tail,1.08,.009);hiss(out,1000,180,tail*.87,.20,.045);
  }
  function siteSignal(out,rising=false){
    pitched(out,'sine',rising?230:555,rising?302:460,.30,.28);
    pitched(out,'triangle',rising?345:698,rising?448:492,.52,.17,.13);
  }
  function caption(event,source,watcher){
    const entry=soundWords[event.type];
    if(!Array.isArray(entry)||opts.captions===false)return;
    // A camp release supplies its emission point. Older rows without it
    // cannot establish which ear was in range or provide a bearing.
    if(event.type==='camp-bolt'&&(!Number.isFinite(event.x)||!Number.isFinite(event.z)||source!==event))return;
    const [, ,range,category]=entry;
    const dx=source?source.x-listener.x:0,dz=source?source.z-listener.z:0,d=Math.hypot(dx,dz);
    const audible=location(source,range).gain*(event.type==='camp-idle'?campMask(source):1);
    if(!Number.isFinite(d)||!audible)return;
    const heardDirection=captionDirection(dx,dz,listenerYaw);
    const key=event.type+(watcher?event.site:event.attack??'')+heardDirection,now=performance.now();
    const local=!publicSounds.has(event.type),times=local?localCaptionTimes:captionTimes;
    // Each owner-targeted countercast is already consumed once by its caster
    // and deadline. A second caster on the same bearing still gets its onset.
    if(!watcher&&event.type!=='counterfire_windup'&&now-(times.get(key)??-1e4)<(category==='creep'?1550:720))return;
    times.set(key,now);
    // Both labels describe exactly the acoustic cue that passed this listener's gates.
    const variantKey=event.type==='tool'?event.role:event.type==='rune_taken'?event.effect:event.type==='camp-idle'?event.tier:event.attack;
    const variant=soundVariants[event.type]?.[variantKey];
    const [text,spanishText]=watcher?[watcher.en,watcher.es]:Array.isArray(variant)?variant:entry;
    const eye=listener.displayed;
    const direction=eye && heardDirection ? captionDirection(source.x-eye.x,source.z-eye.z,eye.yaw) : heardDirection;
    const detail={soundType:event.type,text,spanishText,direction,intensity:audible,category};
    if(local&&listeningEye)detail.listeningEye=listeningEye;
    if(event.type==='arrival')detail.duration=1500;
    window.dispatchEvent(new CustomEvent('siege:caption',{detail}));
    return detail;
  }
  function siteReceipt(slot,token,write=false){
    if(!siteReceipts.has(slot)){
      let saved=null;
      try{saved=sessionStorage.getItem('siege.site.'+slot);}catch{}
      siteReceipts.set(slot,saved);
    }
    if(!write)return siteReceipts.get(slot)===token;
    siteReceipts.set(slot,token);
    try{sessionStorage.setItem('siege.site.'+slot,token);}catch{}
  }
  function siteNotice(e,seat,match){
    const name=socketNames[e.socket],action=socketActions[e.type];
    if(!name||!action)return false;
    const key=name+' '+action,slot=e.socket+'.'+action;
    // The fuse endpoint identifies the same plant in the event and in a fresh live snapshot.
    const token=match+'/'+seat+'/'+(action==='armed'?e.fuseEnd:e.id);
    if(!siteReceipt(slot+'.notice',token)){
      siteReceipt(slot+'.notice',token,true);
      stopStructureSignal();
      siteSignalUntil=performance.now()+(action==='detonated'?1250:650);
      if(opts.captions!==false){
        const text=speechPacks[opts.subtitleLanguage].cues[key]?.line??key;
        window.dispatchEvent(new CustomEvent('siege:caption',{detail:{soundType:e.type,site:e.socket,text,
          direction:'',intensity:1,category:'objective',duration:2400}}));
      }
      const out=place('objective',null,1,.86),radiant=e.socket==='socket0';
      if(action==='armed'){
        pitched(out,'sine',radiant?555:370,radiant?698:294,.30,.28);
        pitched(out,'triangle',radiant?698:294,radiant?831:247,.52,.17,.13);
      }else{
        siteSignal(out,action==='disarmed');
        if(action==='detonated'){hiss(out,2200,150,1.25,1);pitched(out,'sine',93,26,1.1,.84);}
      }
    }
    if(opts.voice&&!opts.muted&&!siteReceipt(slot+'.voice',token)&&!siteLines.some(n=>n.slot===slot&&n.token===token)){
      siteLines.push({key,slot,token});
      playSiteLine();
    }
    return true;
  }
  function playSiteLine(){
    if(activeSiteLine||!siteLines.length||ctx?.state!=='running'||!opts.voice||opts.muted||performance.now()<siteRetryAt)return;
    const line=siteLines[0];
    activeSiteLine=line;
    announce(line.key,line).then(started=>{
      if(activeSiteLine!==line||started)return;
      activeSiteLine=null;siteRetryAt=performance.now()+2000;
    });
  }
  function liveFuses(sockets,time,match,seat){
    for(const socket of sockets){
      const end=socket.fuseEnd,id=socket.id;
      if(!Number.isFinite(end)||end<=time){fuseBeats.delete(id);continue;}
      const previous=fuseBeats.get(id),left=end-time,rate=left<=5?3:left<=12?2:1,beat=Math.ceil(left*rate);
      if(!previous||previous.end!==end)siteNotice({type:'planted',socket:id,fuseEnd:end},seat,match);
      if(!previous||previous.end!==end||previous.rate!==rate||previous.beat!==beat){
        fuse(left<=5,id);
        fuseBeats.set(id,{end,rate,beat});
      }
    }
    playSiteLine();
  }
  function clearSiteMix(){
    fuseBeats.clear();siteLines.length=0;siteRetryAt=0;
    if(activeSiteLine){activeSiteLine=null;stopRadio();}
    syncChasm(null);
    syncAegis(null);
  }
  function namedAegis(e,holder,match,seat){
    const key=aegisVoiceKey(holder,e.team);
    if(!match||!seat||!key||!speechPacks.en.cues[key])return false;
    const token=match+'/'+seat+'/'+e.id;
    if(!siteReceipt('aegis.notice',token)){
      if(opts.captions!==false){
        const subtitle=speechPacks[opts.subtitleLanguage].cues[key];
        window.dispatchEvent(new CustomEvent('siege:caption',{detail:{soundType:'aegis_claimed',
          text:subtitle.line,category:'voice',direction:'radio',radio:true,priority:3,
          duration:Math.max(2400,subtitle.duration*1000+280),intensity:1}}));
      }
      siteReceipt('aegis.notice',token,true);
    }
    if(aegisLine?.token!==token)aegisLine={actor:e.actor,key,token,pending:false,retryAt:0};
    return true;
  }
  function syncAegis(bearer){
    const line=aegisLine;
    if(!line)return;
    if(bearer!==line.actor){
      if(radioKey===line.key)stopRadio();
      aegisLine=null;
      return;
    }
    if(line.pending||radioPriority>=2||activeSiteLine||siteLines.length||!opts.voice||opts.muted||
        ctx?.state!=='running'||siteReceipt('aegis.voice',line.token)||performance.now()<line.retryAt)return;
    line.pending=true;
    announce(line.key,null,false).then(started=>{
      line.pending=false;
      if(!started)line.retryAt=performance.now()+500;
    });
  }
  function syncChasm(site,match,seat){
    const token=site&&match&&seat?match+'/'+seat+'/'+site.side+'/'+site.previewAt:null;
    if(chasmLine&&chasmLine.token!==token){
      if(radioKey===chasmLine.key)stopRadio();
      chasmLine=null;
    }
    if(!token)return;
    const line=chasmLine??={token,key:chasmRadioKey(site),pending:false,retryAt:0};
    if(opts.captions!==false&&!siteReceipt('chasm.notice',token)){
      const text=speechPacks[opts.subtitleLanguage].cues[line.key]?.line??line.key;
      window.dispatchEvent(new CustomEvent('siege:caption',{detail:{soundType:'chasm_priming',text,
        category:'voice',direction:'radio',radio:true,priority:3,duration:2200,intensity:1}}));
      siteReceipt('chasm.notice',token,true);
    }
    if(line.pending||activeSiteLine||siteLines.length||!opts.voice||opts.muted||ctx?.state!=='running'||
        siteReceipt('chasm.voice',token)||performance.now()<line.retryAt)return;
    line.pending=true;
    announce(line.key,null,false).then(started=>{
      if(chasmLine!==line)return;
      line.pending=false;
      if(!started)line.retryAt=performance.now()+500;
    });
  }
  function ownerCombat(cue) {
    if (!cue || !['hurt','death','award'].includes(cue.kind) || opts.volume <= 0) return;
    const reduced = !!opts.reducedMotion || !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const out = place('equipment', null, 1, .8);
    if (!out) return;
    const play=cue.kind==='award' ? playOwnerAwardSound : playOwnerCombatSound;
    play(cue, {out, hiss, pitched, reduced});
  }
  // One centered rising interval for a new level. The signature and beacon
  // each add a note. Consume silent receipts as well so unmuting is quiet.
  function promotionSound(owner,time) {
    const rank=owner?.matchXp,at=rank?.promotedAt;
    if(!(at>promotionAfter&&at<=time))return;
    promotionAfter=at;
    if(owner.hp<=0||time-at>.48||opts.volume<=0||opts.muted)return;
    const reduced=opts.reducedMotion||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const out=place('equipment',null,1,reduced?.34:.56);
    const notes=[369.99,587.33,880,1174.66];
    const count=reduced?2:rank.level===5?4:rank.level===4?3:2;
    for(let i=0;i<count;i++)pitched(out,'sine',notes[i],notes[i],.4,.22-i*.025,i*.088,.009);
  }
  function freshLocal(e,me,matchId,seatId,after=impactAfter){
    return impactGeneration!==null && listeningEye?.matchId===matchId && listeningEye.ownerId===seatId &&
      listeningEye.eyeId===me?.id && me.hp>0 && Number.isSafeInteger(e.id) &&
      Number.isFinite(e.t) && e.t>after && e.t<=lastListenTime && lastListenTime-e.t<=.48;
  }
  function participantCue(category,source,range,amp){
    const out=place(category,source,range,amp);
    if(out)spatialRoutes.get(out).participant=true;
    return out;
  }
  function towerFall(site,age,reduced){
    if(impactGeneration===null||opts.volume<=0)return;
    const out=participantCue('objective',{x:site.x,y:site.y+1.1,z:site.z},38,.87);
    if(out)spatialRoutes.get(out).towerFall=true;
    playTowerFall(out,age,reduced,pitched,hiss);
  }
  function riverBell(cue){
    if(impactGeneration===null||opts.volume<=0)return;
    // A short, centered public announcement. Track the notes so a mute,
    // handoff or disconnect can also cancel the delayed answer.
    const out=place('objective',null,1,.66);
    if(!out)return;
    spatialRoutes.set(out,{notes:new Map(),participant:true,riverBell:true});
    playRiverBell(out,cue,pitched,hiss);
  }
  function towerNotice(e,tower,me){
    if(e.id<=towerId || e.t<towerAfter || !(tower.hp>0) || e.team!==tower.team ||
       e.open!==tower.shieldOpen || ![0,1].includes(me.team) || !Number.isFinite(tower.y))return;
    const source={x:e.x,y:tower.y+2.25,z:e.z,towerFace:tower.id};
    if(!location(source,26).gain)return;
    towerId=e.id;towerAfter=e.t+.58;
    const defending=me.team===tower.team;
    const type=!e.open?'tower-closed':defending?'tower-threat':'tower-open';
    const detail=caption({type},source);
    const o=participantCue('objective',source,26,e.open?.86:.53);
    if(!o)return detail;
    if(!e.open){
      hiss(o,1980,480,.19,.31,0,'bandpass',.61);
      pitched(o,'sine',345,181,.28,.32,.024);
    }else{
      // Keep opposing openings distinct in mono. A descending double toll
      // asks for defense. An ascending interval signals an attack window.
      makeRoomForCue();
      const a=defending?466:392,b=defending?294:587;
      hiss(o,3100,910,.125,.38,0,'bandpass',.37);
      pitched(o,'triangle',a*1.03,a,.204,.33,.009,.006);
      pitched(o,'sine',b*1.02,b,.32,.33,.146,.009);
      pitched(o,'triangle',b*2,b*1.987,.219,.077,.151,.008);
    }
    return detail;
  }
  function event(e,me,lookup=()=>null,matchId,seatId=me?.id) {
    if(e.type==='battle_cry'||e.type==='guard_block'){
      if(opts.volume>0&&!opts.muted&&me?.id===seatId&&freshLocal(e,me,matchId,seatId,cryAfter))cries.play(e,seatId);
      return;
    }
    if(e.type==='signature'){
      // The personal HUD gives the exact gain. Confirm a successful transfer
      // without a world bearing. Eyes and echoes already have their own cues.
      if(!freshLocal(e,me,matchId,seatId)||me.id!==seatId||e.target!==seatId||e.life!==me.deaths||
        !(e.amount>0)||!['warden','quartermaster','medic'].includes(e.role)||opts.volume<=0)return;
      const out=place('equipment',null,1,.42);
      if(!out)return;
      if(e.role==='quartermaster'){
        hiss(out,3700,900,.07,.4,.04,'bandpass',.27);
        pitched(out,'triangle',680,410,.11,.24,.1);
      }else{
        const root=e.role==='warden'?330:440;
        pitched(out,'sine',root,root,.18,.27,0,.016);
        pitched(out,'sine',root*1.5,root*1.5,.27,.24,.09,.016);
      }
      return;
    }
    let watcher;
    if(e.type==='watcher_signal'){
      watcher=watcherAlert({matchId,time:lastListenTime,field:currentField},me?.team,e);
      if(!watcher)return;
    }
    if(e.type==='siege_commit'){
      // A public order has no acoustic origin. Two descending bronze notes
      // announce the rival commitment. The HUD carries the exact lanes.
      if(!freshLocal(e,me,matchId,seatId) || me.id!==seatId || e.team===me.team || opts.volume<=0)return;
      const out=place('objective',null,1,.55);
      if(!out)return;
      for(const [start,f] of [[0,330],[.19,220]]){
        hiss(out,1940,480,.055,.23,start,'bandpass',.42);
        pitched(out,'sine',f*1.01,f,.49,.32,start,.006);
        pitched(out,'sine',f*2.71,f*2.7,.26,.093,start,.003);
        pitched(out,'triangle',f*.5,f*.5,.32,.14,start,.01);
      }
      return;
    }
    if(e.type==='impact'){
      // A surface belongs to the scoped contact point, including on our own shots.
      if(impactGeneration===null||listeningEye?.eyeId!==me?.id||listeningEye?.ownerId!==seatId||
          listeningEye?.matchId!==matchId||!(me.hp>0)||!Number.isSafeInteger(e.id)||typeof e.actor!=='string'||!e.actor||
          !(e.t>impactAfter&&e.t<=lastListenTime&&lastListenTime-e.t<=.48)||
          e.occluded||![e.x,e.y,e.z].every(Number.isFinite)||
          !['wood','trunk','stone'].includes(e.material)||opts.volume<=0)return;
      const out=participantCue('weapon',e,38,.85);
      if(out){
        const reduced=!!opts.reducedMotion||!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        playSurfaceImpact(e.material,{out,pitched,hiss,reduced});
      }
      return;
    }
    if(e.type==='knife_swing'){
      // This personal receipt is never spatialized to another operator or followed ally.
      if(!me || e.actor!==seatId || me.id!==seatId || me.hp<=0 || e.weapon!=='knife' || typeof e.hit!=='boolean')return;
      if(ctx&&!opts.muted){
        const out=place('equipment',null,1,.7);
        hiss(out,e.hit?2600:3600,e.hit?650:1050,e.hit?.085:.17,.58);
        if(e.hit){pitched(out,'triangle',207,62,.13,.6,.045);hiss(out,1850,330,.065,.52,.045);}
      }
      return;
    }
    if(socketActions[e.type]&&siteNotice(e,seatId,matchId))return;
    if(e.type==='horn_windup'&&matchId&&me?.id&&Number.isSafeInteger(e.id)){
      const key=matchId+'/'+me.id+'/'+e.id;
      if(lastHorn===key)return;
      try{
        if(sessionStorage.getItem('siege.hornOnset')===key){lastHorn=key;return;}
        sessionStorage.setItem('siege.hornOnset',key);
      }catch{}
      lastHorn=key;
    }
    const actor=e.actor??e.player;
    const namedClaim=e.type==='aegis_claimed'&&namedAegis(e,lookup(e.actor),matchId,seatId);
    const positioned=Number.isFinite(e.x)&&Number.isFinite(e.z);
    if(e.type==='shield'){
      // Read only an admitted transition at this ear. The global building
      // table alone says nothing about whether an onset was heard here.
      if(!positioned || e.occluded || typeof e.open!=='boolean' || !freshLocal(e,me,matchId,seatId))return;
      const b=currentStructures.find(s=>s.id===e.entity)??(e.entity===('socket'+e.team)?lookup(e.entity):null);
      if(!b || !['tower','socket','barracks'].includes(b.type) || b.shieldOpen!==e.open ||
         !(Math.hypot(e.x-b.x,e.z-b.z)<.05))return;
      if(b.type==='tower')return towerNotice(e,b,me);
    }
    const footstep=e.type==='step'||e.type==='land';
    if(footstep&&!positioned)return;
    const depth=footstep&&!e.occluded&&freshLocal(e,me,matchId,seatId)?waterDepth(e):0;
    const ownFoot=actor===me?.id && me?.id===seatId;
    // A freshly crossed bank already provided this foot plant.
    const side=depth&&ownFoot?stride.foot(e.t):e.tick&1;
    if(depth&&side==null)return;
    const contact=depth?{type:e.type==='land'?'water-land':'water-step',depth,side}:null;
    if(e.type==='arrival'&&!positioned)return;
    const fixedSource=(e.type==='burst'||e.type==='arrival')&&positioned;
    const source=fixedSource?e:actor&&actor===me?.id?null:(Number.isFinite(e.x)?e:lookup(actor??e.target??e.socket??e.entity));
    if(e.type==='wave-step'&&ctx&&source){
      const now=ctx.currentTime;
      if(recentWaveContacts.some(c=>now-c.t<.14 && c.team===e.team && Math.hypot(c.x-source.x,c.z-source.z)<4.5))return;
      recentWaveContacts.push({t:now,x:source.x,z:source.z,team:e.team});if(recentWaveContacts.length>12)recentWaveContacts.shift();
    }
    const acceptedCaption=!namedClaim&&(e.type!=='step'||actor!==me?.id) ?
      caption(contact??e,publicSounds.has(e.type)?null:source,watcher):null;
    const cue=(group,range,amp)=>place(group,source,range,amp);
    if(!ctx||opts.muted)return acceptedCaption;
    const nearby=source&&Math.hypot(source.x-listener.x,(source.y??listener.y)-listener.y,source.z-listener.z)<(e.type==='step'?17:15);
    if(nearby){
      const threat=(e.type==='step'||e.type==='shot')&&actor!==me?.id&&(e.occluded||((e.team??lookup(actor)?.team)!==me?.team));
      const objective=e.type==='boss-windup'||e.type==='plant_start'||e.type==='defuse_start'||e.type==='arrival';
      if(threat||objective)makeRoomForCue();
    }
    switch(e.type){
      case 'shot':shot(e.weapon,source);break;
      case 'step':case 'land':case 'echo-step':case 'wave-step':{
        if(contact){
          // A centered listener route can still be released on a camera cut.
          const out=participantCue('movement',source??listener,e.type==='land'?21:17,ownFoot?.48:.72);
          playWaterContact(contact,out,pitched,hiss);
          break;
        }
        const wave=e.type==='wave-step',o=cue(wave?(e.team===me?.team?'alliedCreep':'hostileCreep'):'movement',wave?14:e.type==='land'?21:17,wave?.19:.65);
        const river=!e.occluded && waterDepth(positioned?e:source??listener)>0;
        pitched(o,'sine',river?104:145,43,.085,.37);
        hiss(o,river?2500:1400,180,.13,.42);
        if(wave){
          hiss(o,2250,730,.10,.22,.018,'bandpass');
          pitched(o,'triangle',e.team===0?674:581,382,.052,.15,.045);
        }
        break;
      }
      case 'reload':case 'equip':{
        const o=cue('equipment',14,.54);
        const sidearm=e.weapon==='pistol'||e.weapon==='heavy',scope=e.weapon==='marksman';
        hiss(o,sidearm?6300:scope?2700:4200,sidearm?1450:520,sidearm?.057:.10,sidearm?.55:.70);
        pitched(o,'triangle',sidearm?705:scope?280:452,sidearm?245:125,.065,.22,.035);
        if(scope)pitched(o,'sine',1110,740,.10,.13,.12);
        if(e.type==='reload'){
          hiss(o,3400,710,.12,.64,.25);
          pitched(o,'triangle',sidearm?790:490,210,.065,.20,.39);
        }
        break;
      }
      case 'shield':case 'shield_hit':siteSignal(cue('objective',26,.44),!!e.open);break;
      case 'horn':case 'wave':{
        const o=place('objective',null,500,e.type==='horn'?.70:.26);
        pitched(o,'sawtooth',98,108,.90,.18,0,.11);
        pitched(o,'triangle',149,165,1.05,.28,.08,.16);break;
      }
      case 'plant_start':case 'defuse_start':case 'channel_cancel':{
        const o=cue('objective',12,.55);
        if(e.type==='plant_start'){
          hiss(o,4100,560,.11,.63);pitched(o,'triangle',368,491,.085,.24,.065);pitched(o,'sine',491,643,.11,.22,.19);
        }else if(e.type==='defuse_start'){
          pitched(o,'sine',824,650,.11,.25);pitched(o,'triangle',648,432,.16,.25,.14);hiss(o,2600,580,.095,.47,.03);
        }else{hiss(o,3200,725,.065,.63);pitched(o,'triangle',292,138,.085,.21,.025);}
        break;
      }
      case 'throw':{
        const o=cue('equipment',17,.45);hiss(o,4900,1150,.085,.52);pitched(o,'triangle',728,435,.043,.17,.01);break;
      }
      case 'planted':case 'defused':case 'detonation':
        siteSignal(place('objective',null,500,.86),e.type==='defused');
        if(e.type==='detonation'){const o=place('objective',null,500,.92);hiss(o,2200,150,1.25,1);pitched(o,'sine',93,26,1.1,.84);}
        break;
      case 'ranged_windup':case 'counterfire_windup':{
        const draw=cue('hostileCreep',soundWords[e.type][2],.46);
        pitched(draw,'triangle',270,650,.20,.39);
        hiss(draw,1150,3200,.13,.18);
        if(e.type==='counterfire_windup')pitched(draw,'sine',750,910,.12,.28,.075);
        break;
      }
      case 'creep_attack':case 'creep_strike':case 'creep_shot':case 'creep-hit':case 'camp-bolt':{
        const o=cue(e.team===undefined?'creep':e.team===me?.team?'alliedCreep':'hostileCreep',19,.31);
        if(e.type==='creep_shot'||e.type==='camp-bolt'){
          pitched(o,'sine',416,236,.13,.42,.01);hiss(o,2300,890,.075,.27);
        }else{hiss(o,1850,410,.085,.43);pitched(o,'triangle',520,155,.09,.32);}
        break;
      }
      case 'tower_shot':case 'tower_fire':{
        const o=cue('objective',36,.64);pitched(o,'sawtooth',238,69,.25,.23);hiss(o,3100,840,.17,.53);break;
      }
      case 'camp-idle':{
        const o=cue('ambience',18,.34*campMask(source));
        if(e.tier==='small'){
          for(const t of [0,.17]){pitched(o,'triangle',271,135,.12,.22,t,.025);hiss(o,940,445,.10,.22,t,'bandpass');}
        }else if(e.tier==='medium'){
          pitched(o,'sawtooth',540,405,.35,.061,0,.095);pitched(o,'sine',785,652,.28,.18,.06,.05);
        }else if(e.tier==='hard'){
          pitched(o,'triangle',134,47,.48,.36,0,.055);hiss(o,970,310,.40,.70,.012,'bandpass');
        }else{
          pitched(o,'triangle',79,65,.64,.38,0,.12);pitched(o,'sine',188,120,.44,.24,.08,.08);
          hiss(o,1400,275,.43,.36,.03,'bandpass');
        }
        break;
      }
      case 'roshan-breath':{
        const o=cue('ambience',20,.44);
        pitched(o,'triangle',63,45,.80,.27,0,.13);
        hiss(o,635,230,.78,.40,.075,'bandpass');break;
      }
      case 'roshan-foot':{
        const o=cue('movement',24,.49);
        pitched(o,'sine',88,32,.24,.67);
        hiss(o,1800,210,.18,.58);hiss(o,2900,870,.14,.26,.065,'bandpass');break;
      }
      case 'boss-roar':case 'boss-windup':case 'boss-impact':{
        const o=cue('objective',45,.77);
        if(e.attack==='pulse')pitched(o,'triangle',190,690,.66,.28,0,.18);
        else if(e.type==='boss-windup'&&e.attack==='slam'){
          pitched(o,'sawtooth',49,76,.85,.27,0,.19);pitched(o,'triangle',73,106,.68,.26,.22,.11);
          hiss(o,1100,280,.60,.52,.16);
        }else if(e.type==='boss-windup'&&e.attack==='sweep'){
          pitched(o,'sawtooth',81,47,.53,.33,0,.051);hiss(o,1680,380,.39,.61,.045);
        }else{ pitched(o,'sawtooth',e.type==='boss-impact'?92:58,34,.61,.30,0,.035);hiss(o,890,200,.55,.59); }
        break;
      }
      case 'burst':{
        const o=cue('utility',45,.86);
        if((e.utility??e.item)==='smoke')hiss(o,4300,600,.90,.51);
        else{pitched(o,'sine',(e.utility??e.item)==='orb'?96:590,44,.3,.69);hiss(o,5800,315,.33,.98);}
        break;
      }
      case 'tool':{
        const o=cue('movement',28,.50);
        if(e.role==='medic'){hiss(o,5900,1800,.47,.36);pitched(o,'sine',430,640,.36,.14);}
        else if(e.role==='quartermaster'){pitched(o,'triangle',163,64,.12,.24);hiss(o,4400,890,.085,.68,.1);}
        else if(e.role==='warden'){for(const gap of [0,.12])pitched(o,'square',820,530,.043,.13,gap);}
        else if(e.role==='trickster'){hiss(o,2200,900,.12,.40);pitched(o,'triangle',270,485,.12,.18,.07);}
        else{pitched(o,'sine',520,940,.16,.22);hiss(o,4000,900,.05,.31);}
        break;
      }
      case 'arrival':{
        const o=cue('objective',soundWords.arrival[2],.62);
        pitched(o,'sine',147,196,1.5,.12,0,.035);
        pitched(o,'triangle',294,392,.18,.31);
        pitched(o,'triangle',392,494,.18,.31,.5);
        pitched(o,'triangle',494,659,.50,.36,1);
        break;
      }
      case 'gate_flare':case 'travel_arrived':{
        const priming=e.type==='gate_flare',o=cue('objective',priming?27:25,.56);
        pitched(o,'sine',priming?131:523,priming?523:131,.55,.29,0,.04);
        hiss(o,priming?750:4100,priming?3900:700,.49,.43,.06,'bandpass');break;
      }
      case 'watcher_claimed':case 'watcher_dark':case 'watcher_signal':{
        const radio=e.type==='watcher_signal',bright=e.type!=='watcher_dark';
        const o=radio?place('voice',null,1,.40):cue('objective',22,.43);
        pitched(o,'triangle',bright?440:770,bright?660:380,.10,.22);
        pitched(o,'sine',bright?770:440,bright?990:330,.14,.20,.14);
        if(radio)pitched(o,'triangle',960,780,.08,.18,.31);break;
      }
      case 'rune_taken':{
        const o=cue('objective',16,.39),notes=runeNotes[e.effect]??runeNotes.water;
        for(const [from,to,time,start] of notes)pitched(o,'sine',from,to,time,.22,start,.013);
        break;
      }
      case 'lotus_gathered':case 'lotus_used':{
        const o=cue('movement',12,.39);hiss(o,2800,820,.22,.37,0,'bandpass');
        pitched(o,'sine',340,680,.26,.16,.03,.02);break;
      }
      case 'horn_windup':case 'horn_used':{
        const complete=e.type==='horn_used',o=complete?place('objective',null,1,.78):cue('objective',42,.58);
        pitched(o,'sawtooth',complete?110:65,complete?110:105,complete?.74:.95,.20,0,.18);
        pitched(o,'triangle',complete?165:81,complete?220:150,.8,.26,.18,.2);break;
      }
      case 'aegis_claimed':case 'aegis_spent':case 'aegis_revived':{
        const claimed=e.type==='aegis_claimed',reform=e.type==='aegis_spent';
        const o=claimed?place('objective',null,1,.54):cue('objective',36,.6);
        pitched(o,'sine',reform?880:330,reform?220:660,.57,.24,0,.04);
        pitched(o,'triangle',reform?660:493,reform?165:987,.61,.19,.16,.05);break;
      }
      case 'chime':case 'ping':case 'watcher-signal':case 'signal':case 'field-claim':
        pitched(cue('voice',28,.44),'sine',680,910,.12,.21);break;
      case 'hitmarker':case 'hit':
        if(actor===me?.id)pitched(place('weapon',null,1,.42),'triangle',530,187,.055,.24);
        break;
    }
    return acceptedCaption;
  }
  function update(p,ratio,time,active=true,structures=[],field=[],players=[],observer,matchId,ownerId,participantGeneration=null) {
    const eyeChanged=listeningEye?.eyeId!==observer || listeningEye?.matchId!==matchId || listeningEye?.ownerId!==ownerId;
    const cameraChanged=!!p.overhead!==!!listener.overhead;
    const rewind=lastListenTime!=null&&time<lastListenTime;
    const generation=active&&observer&&matchId&&ownerId&&Number.isSafeInteger(participantGeneration)?participantGeneration:null;
    if(eyeChanged||rewind||cameraChanged)stopSpatial();
    else if(impactGeneration!==null&&generation!==impactGeneration)stopSpatial(true);
    // A slow frame can coincide with a new private cast. Its receipt has no
    // bearing to reconstruct. Keep the age check and reset on an actual cut.
    const cut=eyeChanged||rewind||generation!==impactGeneration;
    if(cut){
      cryAfter=promotionAfter=time;
      cries.reset();
    }
    if(cut||(lastListenTime!=null&&time-lastListenTime>.48)){
      impactAfter=time;
      stride.reset();towerId=-1;towerAfter=-Infinity;
    }
    impactGeneration=generation;
    // The overhead camera faces north. Keep the ear at the player's head
    // so panning, zooming and mouse aim cannot extend the hearing radius.
    listenerYaw=p.overhead?0:p.yaw;
    listener=p;lastListenTime=time;currentStructures=structures;currentField=field;
    // Use one identity per continuous listening interval. Returning to the
    // same operator after watching someone else starts a fresh interval.
    if(eyeChanged||cameraChanged){
      listeningEye=observer?{eyeId:observer,matchId,ownerId,...(p.overhead?{overhead:true}:{})}:null;
      localCaptionTimes.clear();
      onListeningEye?.(listeningEye);
    }
    if(active&&ctx?.state==='running'&&!opts.muted){
      if(!dressingAudio&&players.some(v=>v.dressingActive||v.toolChannel?.kind==='medic'))dressingAudio=createDressingAudio(ctx,buses.equipment,location);
      dressingAudio?.sync(players,observer,time,opts.mono);
    }else dressingAudio?.clear();
    // Both the horizontal approach and the height of the river bank shape the water bed.
    const walker=generation!==null&&observer===ownerId?players.find(row=>row.id===observer):null;
    promotionSound(walker,time);
    const ford=stride.advance(walker,time);
    if(ford){
      if(ford.type!=='wade')caption(ford,null);
      const out=participantCue('movement',listener,1,ford.type==='wade'?(walker.crouched?.16:.28):.48);
      playWaterContact(ford,out,pitched,hiss);
    }
    const nearWater=active&&ratio<20&&!dryBasin(p);
    riverMix=nearWater?(1-ratio/20)*Math.max(0,Math.min(1,(WATER_HEIGHT+3.2-heightAt(p.x,p.z))/3.2)):0;
    if(!active||time<lastCampCheck){lastCampCheck=-1;lastCampCall=-20;}
    if(active&&time>=60&&time-lastCampCheck>=.22){
      const prior=lastCampCheck;lastCampCheck=time;
      if(prior>=0&&time-prior<.8&&time-lastCampCall>4){
        let closest=null,range=18;
        for(const animal of field){
          if(animal.kind!=='neutral'||animal.state!=='idle'||!(animal.hp>0))continue;
          const d=Math.hypot(animal.x-p.x,animal.z-p.z);
          if(d<range){range=d;closest=animal;}
        }
        if(closest){
          // One source per nearby pack, with a steady pitch/timing identity for both factions.
          const offset={small:.65,medium:2.42,hard:4.18,ancient:6.2}[closest.type]??0;
          if(Math.floor((prior+offset)/8)<Math.floor((time+offset)/8)){
            lastCampCall=time;
            event({type:'camp-idle',tier:closest.type,x:closest.x,y:closest.y+.65,z:closest.z},null);
          }
        }
      }
    }
    if(!ctx)return;
    const t=ctx.currentTime;
    // A half-second audio ramp needs a control point only a few times per second.
    if(t-lastAmbience<.12)return;
    lastAmbience=t;
    ambient.gain.setTargetAtTime(active?.057:0,t,.5);
    windFilter.frequency.setTargetAtTime(470+Math.sin(time*.13)*125,t,.4);
    const ripple=Math.sin(time*1.37)+.52*Math.sin(time*2.81);
    waterFilter.frequency.setTargetAtTime(1540+240*ripple,t,.30);
    water.gain.setTargetAtTime(riverMix*(.054+.006*ripple),t,.32);
  }
  function clockWarning(stage){
    const notes=stage.start===1920?[283,378]:stage.start===2280?[422,422,529]:[612,765,918,918];
    const out=place('objective',null,1,.83);
    for(let i=0;i<notes.length;i++)pitched(out,'triangle',notes[i],notes[i]*.96,.16,.46,i*.18);
    announce(stage.voice);
  }
  function fuse(fast=false,id='socket0'){
    const dire=id==='socket1';
    const from=dire?(fast?830:680):(fast?1120:910),to=dire?(fast?715:590):(fast?1000:810);
    pitched(place('objective',null,1,.62),'sine',from,to,.095,.24);
  }
  function loadRadio(){
    // Decode only the selected pack, once. A switch releases the old buffer.
    if(!radioBank){
      const bank={language:opts.radioLanguage};
      bank.ready=fetch(speechPacks[bank.language].url).then(response=>{
        if(!response.ok)throw Error('Radio bank unavailable');
        return response.arrayBuffer();
      }).then(bytes=>ctx.decodeAudioData(bytes)).catch(()=>{
        if(radioBank===bank)radioBank=null;
        return null;
      });
      radioBank=bank;
    }
    return radioBank.ready;
  }
  function stopRadio(){
    radioSequence++;radioPriority=0;radioKey=null;
    if(radioSource){radioSource.stop();radioSource=null;}
  }
  async function announce(key,siteLine,showSubtitle=true){
    const cue=speechPacks[opts.radioLanguage].cues[key];
    if(!cue)return false;
    const operator=/^[01]-/.test(key);
    // Objective speech takes the radio from operator chatter. The fuse outranks routine reports.
    const priority=siteLine?4:operator?1:(key===aegisLine?.key||/Charge |Ancient |inner tower|Final minute|Tormentor chasm priming/.test(key))?3:2;
    if(radioPriority && (key===radioKey || priority<radioPriority ||
        ((operator||key===chasmLine?.key)&&priority===radioPriority)))return false;
    if(!siteLine&&showSubtitle&&opts.captions!==false&&(operator||opts.subtitleLanguage==='es')){
      const subtitle=speechPacks[opts.subtitleLanguage].cues[key];
      window.dispatchEvent(new CustomEvent('siege:caption',{detail:{text:subtitle.line,category:'voice',direction:'radio',
        radio:true,priority,duration:Math.max(1600,Math.max(cue.duration,subtitle.duration)*1000+280),intensity:1}}));
    }
    if(!opts.voice||opts.muted||!ctx||ctx.state!=='running')return false;
    // A site alert takes the channel immediately. If it cut off the chasm name,
    // the still-live preview can play it again after the site queue drains.
    if(siteLine && chasmLine && radioKey===chasmLine.key && radioSource &&
        ctx.currentTime<chasmLine.identifiesAt && siteReceipt('chasm.voice',chasmLine.token)){
      siteReceipt('chasm.voice','',true);
      chasmLine.retryAt=0;
    }
    if(aegisLine && radioKey===aegisLine.key && radioSource && siteReceipt('aegis.voice',aegisLine.token)){
      siteReceipt('aegis.voice','',true);
    }
    stopRadio();
    const sequence=radioSequence,started=performance.now();radioKey=key;radioPriority=priority;
    const buffer=await loadRadio();
    if(sequence!==radioSequence)return false;
    if(!buffer||ctx.state!=='running'||(!siteLine&&performance.now()-started>1800)){
      radioPriority=0;radioKey=null;return false;
    }
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;gain.gain.value=.82;source.connect(gain);gain.connect(buses.voice);
    radioSource=source;
    source.onended=()=>{
      source.disconnect();gain.disconnect();
      if(source===radioSource){
        radioSource=null;radioPriority=0;radioKey=null;
        if(siteLine===activeSiteLine){activeSiteLine=null;playSiteLine();}
      }
    };
    source.start(0,cue.start,cue.duration);
    if(siteLine){siteReceipt(siteLine.slot+'.voice',siteLine.token,true);siteLines.shift();}
    if(chasmLine?.key===key){
      chasmLine.identifiesAt=ctx.currentTime+(cue.identifiesAt??cue.duration);
      siteReceipt('chasm.voice',chasmLine.token,true);
    }
    if(aegisLine?.key===key)siteReceipt('aegis.voice',aegisLine.token,true);
    return true;
  }
  function stopStructureSignal(){
    structureOutput?.disconnect();
    structureOutput=null;
  }
  function baselineStructureEvents(state,seatId){
    if(structureReceipts.baseline(state,seatId)){
      stopStructureSignal();
      siteSignalUntil=0;
      if(radioKey && /inner tower left|Ancient exposed/.test(radioKey))stopRadio();
    }
  }
  function structureLosses(events,state,seatId){
    const reports=structureReceipts.batch(events,state,seatId,opts.subtitleLanguage);
    if(!reports.length)return;
    const chosen=reports.reduce((a,b)=>b.priority>a.priority?b:a);
    if(opts.captions!==false){
      const labels=reports.map(report=>report.home?
        speechPacks[opts.subtitleLanguage].cues[report.home].line:report.text);
      const text=[...new Set(labels)].join(' / ');
      window.dispatchEvent(new CustomEvent('siege:caption',{detail:{text,category:'objective',direction:'',
        radio:true,priority:chosen.home?3:2,duration:chosen.home?2500:1900,intensity:1}}));
    }
    if(state.phase==='ended'||activeSiteLine||siteLines.length||performance.now()<siteSignalUntil||radioPriority>=4)return;
    if(chosen.home){
      stopStructureSignal();
      const signal=structureOutput=place('objective',null,1,.72);
      pitched(signal,'triangle',610,470,.16,.42);
      pitched(signal,'triangle',445,325,.27,.45,.19);
      siteSignalUntil=performance.now()+460;
      announce(chosen.home,undefined,false);
    }else if(radioPriority<3 && opts.volume>0){
      stopStructureSignal();
      structureOutput=place('objective',null,1,.72);
      if(structureOutput)playStructureConsequence(chosen.kind,{out:structureOutput,pitched,hiss,
        reduced:!!opts.reducedMotion||!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches});
    }
  }
  return {unlock,set,finishSound,ownerCombat,clockWarning,shot,event,update,fuse,liveFuses,syncChasm,syncAegis,syncRifleReload,syncWeaponHandling,clearSiteMix,stopSpatial,announce,baselineStructureEvents,structureLosses,towerFall,riverBell,dispose(){stopStructureSignal();stopSpatial();clearSiteMix();stopRadio();if(ctx)ctx.close().catch(()=>{});}};
}
