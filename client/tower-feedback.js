import {WEAPONS,aimedHitSurfaceVisible} from '../game/combat.js';
import {rayCover} from '../game/map.js';
import {smokeOccludes} from '../game/smoke.js';
import {spanishWeapons} from './sparse-wallet.js';
import {TOWER_WINDOW,towerFaceVisible} from '../game/tower-window.js';
import {FOUNTAIN_RUN} from '../game/fountain-run.js';
import {cryRules,cryTargets} from '../game/battle-cry.js';

const capital=word=>word[0].toUpperCase()+word.slice(1);
const nearby=(p,t)=>Math.hypot(p.x-t.x,p.z-t.z);
const recent=(now,time,seconds)=>Number.isFinite(time)&&time<=now&&now-time<=seconds;

const lanes=['top','mid','bottom'];
function clearedLanes(state,team){
  return lanes.filter(lane=>{
    const racks=state.structures.filter(b=>b.team===team&&b.lane===lane&&b.type==='barracks');
    return racks.length===2 && racks.every(b=>b.hp<=0);
  });
}

export function accessible(state,tower){
  if(tower.tier===1)return true;
  if(tower.tier===4)return clearedLanes(state,tower.team).length>0;
  return state.structures.some(b=>b.team===tower.team&&b.lane===tower.lane&&b.type==='tower'&&b.tier===tower.tier-1&&b.hp<=0);
}

// Resolve the tower the displayed sight can actually hit.
export function centerTowerHit(state,eye,direction){
  const hit=rayCover(eye,direction,TOWER_WINDOW.noticeRange+5,state.structures);
  const tower=hit?.buildingId && state.structures.find(b=>b.id===hit.buildingId&&b.type==='tower'&&b.hp>0);
  if(!tower)return;
  const contact={x:eye.x+direction.x*hit.distance,y:eye.y+direction.y*hit.distance,z:eye.z+direction.z*hit.distance};
  if(smokeOccludes(state,eye,contact))return;
  const viewer={x:eye.x,y:eye.y-1.62,z:eye.z,yaw:Math.atan2(direction.x,-direction.z),pitch:Math.asin(Math.max(-1,Math.min(1,direction.y)))};
  const owner=state.players.find(p=>p.id===state.observerId);
  if(!owner)return;
  // Friendly escorts retain their own contact label. The firearm passes through them.
  for(const group of [state.players,state.creeps,state.field]){
    for(const body of group||[]){
      if(body.team===owner.team || !(body.hp>0) || body.active===false || !Number.isFinite(body.x))continue;
      if(!['player','decoy','creep','neutral','boss'].includes(body.kind))continue;
      if(aimedHitSurfaceVisible(state,viewer,body))return;
    }
  }
  return tower;
}

// A change to the currently displayed tower can invalidate its instruction
// between ordinary HUD updates. Other towers and chip damage can use that clock.
export function displayedTowerChanged(id,previous,state){
  if(!id || !previous || previous.structures===state.structures)return false;
  const before=previous.structures.find(b=>b.id===id),after=state.structures.find(b=>b.id===id);
  if(!before || !after)return before!==after;
  return before.shieldOpen!==after.shieldOpen || before.graceUntil!==after.graceUntil || before.lastEscort!==after.lastEscort ||
    (before.hp>0)!==(after.hp>0) ||
    (before.targetId===previous.observerId)!==(after.targetId===state.observerId);
}

// A fire instruction also needs the current submitted eye. A recent tower
// receipt still describes the tower while the player aims at its defender.
export function presentTowerFireAim(action,state,centerTowerId){
  if(action?.dataset.state!=='fire')return;
  const visible=Boolean(state && centerTowerId(state)===action.dataset.tower);
  if(action.hidden===visible)action.hidden=!visible;
}

function pickTower(state,me,inCamera,centerTowerId){
  let selected,score=Infinity,centerId;
  for(const tower of state.structures){
    if(tower.type!=='tower')continue;
    const distance=nearby(me,tower);
    if(distance>TOWER_WINDOW.noticeRange)continue;
    const allied=tower.team===me.team;
    const destroyed=tower.hp<=0 && state.events.some(e=>e.type==='structure_destroyed'&&e.entity===tower.id&&recent(state.time,e.t,2));
    if(tower.hp<=0 && !destroyed)continue;
    const shot=state.events.findLast(e=>e.actor===me.id && e.target===tower.id && recent(state.time,e.t,1.3) && (e.type==='hit'||e.type==='shield_hit'));
    const orb=tower.orbHit;
    const hit=orb && recent(state.time,orb.t,1.3) && (!shot||orb.t>=shot.t) && inCamera?.(state,tower)?orb:shot;
    const closed=state.events.some(e=>e.type==='shield'&&e.entity===tower.id&&!e.open&&recent(state.time,e.t,2));
    if(allied && !tower.shieldOpen && !destroyed && !closed)continue;
    const targeted=!allied && tower.hp>0 && tower.targetId===me.id && me.connected!==false &&
      (!state.observerId || state.observerId===me.id);
    const facing=((tower.x-me.x)*Math.sin(me.yaw)-(tower.z-me.z)*Math.cos(me.yaw))/Math.max(distance,.1);
    if(!targeted && !hit && facing<.36)continue;
    const clear=tower.hp>0&&towerFaceVisible(state,me,tower);
    if(!clear && !hit && !destroyed)continue;
    const cameraVisible=targeted && clear ? inCamera?.(state,tower) : undefined;
    const threat=Boolean(cameraVisible);
    if(!threat && !hit){
      if(facing<.36)continue;
      if(!allied && !tower.shieldOpen && !destroyed && !accessible(state,tower))continue;
    }
    const rank=distance*(2-facing)-(hit?40:0);
    if(selected && centerId===undefined && !threat && !selected.threat)
      centerId=centerTowerId?.(state)??null;
    const priority=threat?2:Number(clear && tower.id===centerId);
    const previous=selected?.threat?2:Number(selected?.clear && selected.tower.id===centerId);
    if(!selected || priority>previous || (priority===previous && rank<score)){
      score=rank;selected={tower,distance,allied,hit,closed,destroyed,clear,threat,cameraVisible};
    }
  }
  return selected;
}

const laneNames={top:'Superior',mid:'Central',bottom:'Inferior'};
const spanishWaveNames={melee:'Cuerpo a cuerpo',ranged:'A distancia',siege:'Asedio'};

function towerTitle(tower,es){
  if(tower.tier===4){
    const number=/-inner-(\d+)$/.exec(tower.id);
    return (es?'Torre interior':'Inner tower')+(number?' '+(Number(number[1])+1):'');
  }
  return (es?laneNames[tower.lane]:capital(tower.lane))+' T'+tower.tier;
}

// The impact and the wave can legitimately refer to different buildings.
export function blockedImpactLabel(building,teams,language='en'){
  const es=language==='es';
  if(building.type!=='tower')return es?'Escudo':'Shielded';
  const name=towerTitle(building,es);
  return [teams?.[building.team],name,es?'Bloqueado':'Blocked'].filter(Boolean).join(' · ');
}

function towerAttack(state,me,grace,es,key){
  const instruction=(action,verb='regroup',available=false)=>({action,verb,available});
  const bind=(action,text)=>{const label=key?.(action);return label?label+' · '+text:text;};
  const firearm=slot=>WEAPONS[me[slot]?.id]?.slot===slot ? me[slot] : null;
  const current=me.slot==='primary'||me.slot==='sidearm' ? firearm(me.slot) : null;
  if(me.fieldChannel?.action==='recall' && me.fieldChannel.end>state.time)
    return {...instruction(es?'Regresando a la fuente · No te muevas':'Returning to fountain · Stand still'),deferToResupply:true};
  if(me.toolChannel?.kind==='medic')
    return instruction(es?'Termina la cura':'Finish dressing');
  if(current && me.reloadUntil>state.time)
    return {...instruction(es?'Recargando':'Reloading · Keep the escort covered'),duplicatesReloadClock:true};
  if(current?.mag>0){
    if(me.drawUntil>state.time)return instruction(es?'Preparando el arma':'Ready the weapon, then fire');
    const fire=grace ? (es?'Dispara antes del cierre':'Fire before the shield returns') :
      (es?'Dispara a la torre · Protege la escolta':'Fire on the tower · Protect the escort');
    return instruction(bind('fire',fire),'fire',true);
  }
  const alternatives=['primary','sidearm'].filter(slot=>slot!==me.slot && firearm(slot));
  const loaded=alternatives.find(slot=>me[slot].mag>0);
  if(!loaded && current?.reserve>0){
    if(me.drawUntil>state.time)return instruction(es?'Recarga automática al sacar el arma':'Auto-reload after draw');
    return instruction(bind('reload',es?'Recarga el arma':'Reload your weapon'));
  }
  const slot=loaded || alternatives.find(slot=>me[slot].reserve>0);
  if(slot){
    const gun=me[slot],name=es?spanishWeapons[gun.id]:WEAPONS[gun.id].name;
    const action=bind(slot,(es?'Saca ':'Draw ')+name+(!loaded?(es?' para recargar':' to reload'):''));
    return {...instruction(action),drawSlot:slot};
  }
  const reason=me.slot==='knife' ? (es?'El cuchillo no daña torres':'Knife cannot damage towers') : (es?'Sin munición':'Out of ammo');
  return {...instruction(reason+' · '+bind('map',es?'Busca munición':'Find ammo')),deferToResupply:true};
}

export function guardBinding(key,crouched,toggle){
  const direct=key?.('guard');
  if(direct)return direct;
  const cry=key?.('cry'),crouch=key?.('crouch');
  return cry&&(crouched?cry:crouch&&crouch+(toggle?' → ':' + ')+cry)||'';
}

export function towerReadout(state,me,inCamera,language='en',key,centerTowerId,guard){
  if(state.phase!=='live'||state.paused||state.range||state.lesson||state.result||me.hp<=0||me.connected===false||
    (state.observerId && state.observerId!==me.id)||me.flashUntil>state.time)return;
  const focus=pickTower(state,me,inCamera,centerTowerId);
  if(!focus)return;
  const {tower,distance,allied,hit,closed,destroyed,clear}=focus;
  const es=language==='es';
  const name=towerTitle(tower,es);
  const title=es ? name+(allied?' aliada':' rival') : (allied?'Our ':'Their ')+name;
  const hp=tower.hp+'/'+tower.maxHp+(es?' PV':' HP');
  const grace=tower.graceUntil>state.time;
  const orbHit=hit?.type==='tower_orb_impact';
  const last=!allied&&tower.shieldOpen&&!grace&&tower.lastEscort&&
    state.creeps?.find(c=>c.id===tower.lastEscort&&c.team===me.team&&c.hp>0);
  const blocked=!tower.shieldOpen&&(hit?.type==='shield_hit'||(orbHit&&hit.amount===0));
  const stateName=destroyed?'destroyed':blocked?'blocked':grace?'grace':tower.shieldOpen?'open':'sealed';
  let reason;
  if(destroyed)reason=es?'Torre destruida':'Tower down';
  else if(blocked)reason=orbHit?(es?'Orbe bloqueado':'Orb blocked'):(es?'Disparo bloqueado':'Shot blocked');
  else if(grace)reason=(es?'Sin escolta · Cierra en ':'Escort lost · closes in ')+Math.ceil(tower.graceUntil-state.time)+' s';
  else if(last)reason=last.guardUntil>state.time?(es?'Último escolta protegido':'Last escort shielded'):
    (es?'Último escolta':'One escort left');
  else if(tower.shieldOpen)reason=allied?(es?'Oleada enemiga abrió el escudo':'Enemy wave opened shield'):(es?'La oleada abrió el escudo':'Wave opened shield');
  else if(closed)reason=es?'Escudo restaurado':'Shield restored';
  else reason=es?'Escudo activo':'Shield up';
  const wave=tower.waveHit;
  const waveFresh=wave&&recent(state.time,wave.at,1.3);
  if(tower.shieldOpen||destroyed){
    // A piercing round can hit both bodies at the same simulation time.
    // Only a later shot from this operator supersedes their tower amount.
    const personal=(hit?.type==='hit'||orbHit) && hit.amount>0 &&
      !state.events.some(e=>e.type==='shot' && e.actor===me.id && e.t>hit.t && e.t<=state.time);
    if(personal && (!waveFresh || hit.t>=wave.at))
      reason+=(orbHit?(es?' · Tu orbe −':' · Your orb −'):(es?' · Tu disparo −':' · Your shot −'))+hit.amount;
    else if(waveFresh)reason+=' · '+(es&&spanishWaveNames[wave.kind]||capital(wave.kind))+' −'+wave.amount;
  }
  const shield=title+' · '+reason+' · '+hp;
  const base={tower:tower.id,shield,state:stateName,side:allied?'defend':'attack'};
  if(focus.threat)return {...base,action:es?'La torre te apunta · Sal de su alcance o cúbrete':'Tower targeting you · Leave range or take cover',verb:'cover',available:true};
  if(state.singleLane && tower.lane!=='mid' && tower.tier!==4)
    return {...base,action:es?'Flanco protegido · Avanza por el centro':'Guarded flank · Push Mid',verb:'regroup',available:false};
  if(destroyed)return {...base,action:allied?(es?'Retrocede al siguiente objetivo':'Fall back to the next objective'):(es?'Avanza con los supervivientes':'Advance with the survivors'),verb:'advance',available:true};
  if(allied){
    const attackingWave=state.creeps.some(c=>c.team!==me.team&&c.hp>0&&nearby(c,tower)<=TOWER_WINDOW.escort);
    const instruction=attackingWave?(es?'Despeja la oleada enemiga':'Clear the attacking wave'):(es?'Cubre la torre expuesta':'Cover the exposed tower');
    return {...base,action:tower.shieldOpen?instruction:(es?'Defiende este carril':'Hold this lane'),verb:tower.shieldOpen?'defend':'regroup',available:true};
  }
  // A neighbouring troop may be eligible while this exact one has already
  // answered another call. Recheck the cast rules on the fresh owner row.
  // Only the approach prompt describes a lock, so it needs the current
  // rendered beam endpoints as well as the player's sight.
  const targeted=clear&&tower.targetId&&guard?.witness===tower.id+'/'+tower.targetId&&
    state.creeps?.find(c=>c.id===tower.targetId&&c.team===me.team&&c.hp>0);
  const troop=targeted||last;
  if(guard?.bind&&troop&&!(troop.guardUntil>state.time)&&me.cryReadyAt<=state.time&&me.cryCount>0&&
      !me.toolChannel&&!me.fieldChannel&&!me.siegeChannel&&
      (!tower.shieldOpen||towerAttack(state,me,grace,es,key).available)&&
      cryTargets({...state,creeps:[troop]},me).length){
    const cue=troop===last?(es?'Protege al último escolta con Guardia':'Guard the last escort'):
      (es?'Guardia · La torre apunta a tu súbdito':'Guard now · Tower targeting your troop');
    return {...base,action:guard.bind+' · '+cue,verb:'guard',available:true};
  }
  if(!tower.shieldOpen){
    // A retained shield or hit can identify a tower outside the rendered view.
    // Its escort instruction needs the same camera proof regardless of target.
    let action;
    if(tower.tier===4){
      const cleared=clearedLanes(state,tower.team);
      if(!cleared.length)return {...base,action:es?'Destruye los dos cuarteles de un carril':'Destroy both barracks in one lane',verb:'advance',available:false};
      const names=cleared.map(lane=>es?laneNames[lane].toLowerCase():capital(lane)).join(es?' o ':' or ');
      action=es?'Acerca un súbdito del carril '+names+' a '+TOWER_WINDOW.escort+' m':'Escort a '+names+' troop within '+TOWER_WINDOW.escort+' m';
    }else{
      if(!accessible(state,tower))return {...base,action:es?'Destruye primero las estructuras anteriores':'Clear the preceding structures first',verb:'advance',available:false};
      action=es?'Acerca un súbdito del carril '+laneNames[tower.lane].toLowerCase()+' a '+TOWER_WINDOW.escort+' m de la torre':'Escort a '+capital(tower.lane)+' troop within '+TOWER_WINDOW.escort+' m of the tower';
    }
    if(inCamera && (!clear || !(focus.cameraVisible ?? inCamera(state,tower))))return {...base,available:false};
    return {...base,action,verb:'escort',available:false};
  }
  const attack=towerAttack(state,me,grace,es,key);
  if(!attack.available)return {...base,...attack};
  if(distance>TOWER_WINDOW.gunReach){
    const gap=distance-TOWER_WINDOW.gunReach;
    // Even an uninterrupted sprint cannot close this gap before the old
    // window ends. Another escort can still extend it.
    if(grace&&gap>(tower.graceUntil-state.time)*Math.max(FOUNTAIN_RUN.speed,cryRules.heroSpeed))
      return {...base,action:es?'Reúnete con la próxima oleada':'Regroup with the next wave',verb:'regroup',available:false};
    return {...base,action:es?'Acércate '+Math.ceil(gap)+' m para entrar en alcance':
      'Move '+Math.ceil(gap)+' m closer to get in range',verb:'approach',available:false};
  }
  if(!clear)return {...base,action:es?'Busca un tiro despejado':'Find a clear shot on the tower',verb:'approach',available:false};
  const dy=tower.y+2.25-(me.y+(me.crouched?1.06:1.62));
  const forward=(tower.x-me.x)*Math.sin(me.yaw)-(tower.z-me.z)*Math.cos(me.yaw);
  const pitch=me.pitch||0;
  const inView=inCamera ? inCamera(state,tower) :
    forward*Math.cos(pitch)+dy*Math.sin(pitch)>=.36*Math.hypot(distance,dy);
  if(!inView)return {...base,action:es?'Mira hacia la torre':'Face the tower',verb:'approach',available:false};
  return {...base,...attack};
}

function display(element,state,text,side,tower,quiet=false) {
  const hidden=!text || quiet;
  if(element.hidden!==hidden)element.hidden=hidden;
  if(!text){
    if(element.textContent)element.textContent='';
    delete element.dataset.state;delete element.dataset.side;delete element.dataset.tower;
    return;
  }
  if(element.dataset.state!==state)element.dataset.state=state;
  if(element.dataset.side!==side)element.dataset.side=side;
  if(element.dataset.tower!==tower)element.dataset.tower=tower;
  if(element.textContent!==text)element.textContent=text;
}

export function createTowerFeedback(){
  return {update(state,me,shield,action,inCamera,ownerReloadShown=false,language='en',key,resupplyShown=false,centerTowerId,ringId,towerEdge,guard){
    const row=towerReadout(state,me,inCamera,language,key,centerTowerId,guard);
    if(row?.verb==='escort' && row.tower===ringId){
      const tower=state.structures.find(b=>b.id===ringId)
      // Inner towers may require a specific cleared lane. Keep its name.
      if(tower.tier!==4)row.action=language==='es'
        ?'Guía un súbdito de '+laneNames[tower.lane]+' al círculo discontinuo ('+TOWER_WINDOW.escort+' m)'
        :'Lead a '+capital(tower.lane)+' troop inside the dashed ring ('+TOWER_WINDOW.escort+' m)'
    }
    if(row&&towerEdge){
      const tower=state.structures.find(b=>b.id===row.tower)
      const arrow=towerEdge(tower)
      if(arrow){
        const distance=Math.round(Math.hypot(tower.x-me.x,tower.z-me.z))
        row.shield=arrow+' '+distance+' m · '+row.shield
        if(row.side==='attack'&&tower.hp>0&&tower.shieldOpen&&
           (row.verb==='fire'||row.verb==='approach')&&tower.targetId!==me.id){
          row.action=(language==='es'?'Desplaza la vista ':'Pan toward tower ')+arrow
          row.verb='pan'
          row.available=false
        }
      }
    }
    if(shield.lang!==language)shield.lang=action.lang=language;
    display(shield,row?.state,row?.shield,row?.side,row?.tower);
    if(row && shield.style){
      const tower=state.structures.find(b=>b.id===row.tower)
      const value=Math.max(0,Math.min(100,100*tower.hp/tower.maxHp))+'%'
      if(shield.style.getPropertyValue('--remaining')!==value)shield.style.setProperty('--remaining',value)
    }
    const needsAim=row?.verb==='fire' &&
      (action.dataset.state!=='fire' || action.dataset.tower!==row.tower || action.hidden);
    const quiet=needsAim || ownerReloadShown && row?.duplicatesReloadClock || resupplyShown && row?.deferToResupply;
    display(action,row?.verb,row?.action,row?.side,row?.tower,quiet);
    if(!row)delete action.dataset.available;
    else if(action.dataset.available!==String(row.available))action.dataset.available=String(row.available);
    return row;
  }};
}
