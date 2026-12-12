import {smokeOccludes} from '../game/smoke.js';
import {eyeHeight,sightClear,WEAPONS} from '../game/combat.js';
import {heightAt} from '../game/map.js';
import {FOUNTAIN_RUN} from '../game/fountain-run.js';
import {isLaneAmmoId,isSalvageId,pickupAvailable} from '../game/lane-ammo.js';
import {CREEP_RULES} from '../game/siege.js';
import {isGroundedLoadout,loadoutSightClear} from './loadout-sight.js';
import {addOverheadSites} from './overhead-sites.js';

const bodyAgeLimit=500; // Same cutoff as the participant connection and allied bodies.
const finitePoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);

export function personalOverheadFrame(owner,eye,age){
  return age>=0&&age<=150&&Math.hypot(eye.x-owner.x,eye.z-owner.z)<=1.5&&
    Math.abs(eye.y-owner.y-eyeHeight(owner))<=.65;
}

function withinPrediction(owner,eye){
  // owner-walk integrates at most 250 ms, including fountain speed and
  // an acknowledged jump (peak lift < .85 m). Compare height above the
  // ground on each end of a ramp. Allow the same stance ease as before.
  if(Math.hypot(eye.x-owner.x,eye.z-owner.z)>FOUNTAIN_RUN.speed*.25+.02)return false;
  const jump=owner.grounded===false&&Number.isFinite(owner.vy)?.85:0;
  const receivedLift=owner.y-heightAt(owner.x,owner.z);
  return Math.abs(eye.y-heightAt(eye.x,eye.z)-receivedLift-eyeHeight(owner))<=.65+jump;
}
const bodyFields=['id','kind','type','team','x','y','z','yaw','role','weapon','slot','crouched','scoped','hp','state'];
function selectBody(row){
  const body=select(row,bodyFields);
  if(row.kind==='creep'&&row.type==='siege'&&row.bellEngine)body.bellEngine=true;
  if(row.kind==='creep'&&row.type==='melee'){
    if(row.vanguard)body.vanguard=true;
    if(row.amplified)body.amplified=true;
  }
  if((row.kind==='creep'||row.kind==='neutral')&&Number.isFinite(row.maxHp)&&row.maxHp>0)body.maxHp=row.maxHp;
  return body;
}
const structureFields=['id','kind','type','team','tier','lane','barracks','x','y','z','yaw','radius','hp','maxHp'];
function select(row,keys){
  const out={};
  for(const key of keys)if(row[key]!==undefined)out[key]=row[key];
  return out;
}
function insideEye(eye,p,tanV,aspect){
  const dx=p.x-eye.x,dy=p.y-eye.y,dz=p.z-eye.z;
  const sy=Math.sin(eye.yaw),cy=Math.cos(eye.yaw),sp=Math.sin(eye.pitch),cp=Math.cos(eye.pitch);
  const forward=dx*sy-dz*cy,depth=forward*cp+dy*sp;
  return depth>.05 && Math.abs(dx*cy+dz*sy)<depth*tanV*aspect &&
    Math.abs(dy*cp-forward*sp)<depth*tanV;
}
function sampleHeight(row,kind,time){
  if(!finitePoint(row)||typeof row.id!=='string'||row.kind!==kind||row.active===false||
     row.state==='dead'||row.state==='dormant'||row.state==='waiting')return null;
  if(kind==='pickup'){
    if(row.taken||row.hp===0||row.charge===0||!['ammo','aegis','reform','horn','armor','medpack','dressing','crest'].includes(row.type)||!pickupAvailable(row,time))return null;
    if(row.type==='crest')return .91;
    if(row.type==='aegis'||row.type==='reform')return .98;
    if(row.type==='horn')return .55;
    return ['ammo','armor','dressing'].includes(row.type)?.16:.25;
  }
  if(!(row.hp>0))return null;
  if(kind==='player')return row.crouched?.87:1.15;
  if(kind==='creep'&&['melee','ranged','siege'].includes(row.type))return .8;
  if(kind==='neutral')return .55;
  if(kind==='boss')return 1.35;
  return null;
}

function sightChecks(state,owner,eye,opaqueAt,groundArtSight){
  const receivedEye={x:owner.x,y:owner.y+eyeHeight(owner),z:owner.z,yaw:owner.yaw,pitch:owner.pitch};
  const moved=eye.x!==receivedEye.x||eye.y!==receivedEye.y||eye.z!==receivedEye.z;
  const tanV=Math.tan(eye.fov*Math.PI/360);
  const inView=point=>typeof opaqueAt==='function'&&insideEye(receivedEye,point,tanV,eye.aspect)&&insideEye(eye,point,tanV,eye.aspect);
  const clear=point=>sightClear(state,eye,point)&&(!moved||sightClear(state,receivedEye,point));
  const artClear=point=>!groundArtSight||groundArtSight(eye,point)===true&&(!moved||groundArtSight(receivedEye,point)===true);
  const groundClear=point=>clear(point)&&artClear(point);
  const witnessed=(point,id)=>inView(point)&&clear(point)&&opaqueAt(eye,point,id)===false&&artClear(point);
  // Ground bodies have already passed both world rays. Only the additional
  // personal checks remain before we can show a windup or witness a defeat.
  const personalAfterGround=(point,id)=>inView(point)&&opaqueAt(eye,point,id)===false;
  return {groundClear,witnessed,personalAfterGround};
}

// Rival players, combat tells and retained defeat effects require current personal sight.
export function overheadOwnerSight(state,owner,eye,opaqueAt,groundArtSight){
  return sightChecks(state,owner,eye,opaqueAt,groundArtSight).witnessed;
}

// An anonymous flight point can be visible from the side like a wave body.
// This only authorizes the point itself. Combat poses still require a witness.
export function overheadGroundSight(state,owner,eye,groundArtSight){
  if(typeof groundArtSight!=='function')return ()=>false;
  return sightChecks(state,owner,eye,null,groundArtSight).groundClear;
}

// The display interpolator copies metadata from the newer row. Check the
// older receiver row too, so a respawn or handoff cannot donate its position.
function interpolateBody(row,prior,shown){
  if(shown===row||!finitePoint(prior)||!finitePoint(shown))return null;
  for(const sample of [prior,shown]){
    if(sample.kind!==row.kind||sample.type!==row.type||sample.team!==row.team||!(sample.hp>0)||
      (row.kind==='player'&&(!Number.isSafeInteger(row.deaths)||sample.deaths!==row.deaths)))return null;
  }
  const dx=prior.x-row.x,dy=prior.y-row.y,dz=prior.z-row.z;
  const length=dx*dx+dy*dy+dz*dz;
  if(length===0||length>4)return null;
  const sx=shown.x-row.x,sy=shown.y-row.y,sz=shown.z-row.z;
  const t=(sx*dx+sy*dy+sz*dz)/length;
  if(t<0||t>1||Math.abs(sx-t*dx)+Math.abs(sy-t*dy)+Math.abs(sz-t*dz)>1e-5)return null;
  return shown;
}

// ownView comes from the live, focused match/seat/life/transport gate.
// All-around bodies require static art sight. Personal information also
// requires opaqueAt to clear the near actors and held geometry in first person.
export function overheadFieldState(state,ownerId,{eye,now,receivedAt,ownView,opaqueAt,groundArtSight,
    inOverheadFrame,friendlyPoses,friendlyPrevious,witnessedBodies,cryBodies}={}){
  const owner=state?.players?.find(p=>p.id===ownerId);
  const age=now-receivedAt,grounded=typeof groundArtSight==='function';
  if(ownView!==true || !state || typeof ownerId!=='string' || state.observerId!==ownerId || state.phase!=='live'||state.paused||state.result||
     !state.matchId||!Number.isFinite(state.time)||!Number.isFinite(now)||!Number.isFinite(receivedAt)||
     age<0||age>=bodyAgeLimit||owner?.kind!=='player'||!(owner.hp>0)||owner.connected===false||
     !finitePoint(owner)||!Number.isFinite(owner.yaw)||!Number.isFinite(owner.pitch)||owner.flashUntil>state.time||
     !finitePoint(eye)||!Number.isFinite(eye.yaw)||!Number.isFinite(eye.pitch)||
     !(eye.fov>0&&eye.fov<150&&eye.aspect>0&&Number.isFinite(eye.aspect))||
     !Array.isArray(state.effects)||!Array.isArray(state.structures))return null;

  const personal=personalOverheadFrame(owner,eye,age);
  if(!personal&&(!grounded||!withinPrediction(owner,eye)))return null;
  const result={matchId:state.matchId,tick:state.tick,time:state.time,phase:state.phase,
    factions:state.factions,observerId:ownerId,players:[owner],creeps:[],field:[],events:[],effects:[],
    structures:state.structures.map(s=>select(s,structureFields)),sockets:[],marks:[],waveFronts:[]};
  const displayTime=state.time+age/1000;
  const {groundClear,witnessed,personalAfterGround}=sightChecks(state,owner,eye,opaqueAt,groundArtSight);
  const receivedEye={x:owner.x,y:owner.y+eyeHeight(owner),z:owner.z};
  const eyeMoved=eye.x!==receivedEye.x||eye.y!==receivedEye.y||eye.z!==receivedEye.z;
  const samePov=frame=>frame?.matchId===state.matchId&&frame.observerId===ownerId&&frame.phase==='live';
  const priorOwner=friendlyPrevious?.players?.find(p=>p.id===ownerId);
  const interpolate=friendlyPoses!==state&&samePov(friendlyPoses)&&samePov(friendlyPrevious)&&
    friendlyPoses.tick===state.tick&&friendlyPrevious.tick<state.tick&&priorOwner?.hp>0&&
    priorOwner.team===owner.team&&priorOwner.deaths===owner.deaths;
  const previousEye=interpolate&&finitePoint(priorOwner)&&priorOwner.connected!==false&&
    !(priorOwner.flashUntil>friendlyPrevious.time)&&!friendlyPrevious.paused&&!friendlyPrevious.result&&
    state.time>=friendlyPrevious.time&&displayTime-friendlyPrevious.time<bodyAgeLimit/1000&&
    Array.isArray(friendlyPrevious.effects)&&Array.isArray(friendlyPrevious.structures)&&
    {x:priorOwner.x,y:priorOwner.y+eyeHeight(priorOwner),z:priorOwner.z};
  function clearPreviousCreep(previous,height){
    if(!previousEye||sampleHeight(previous,'creep',displayTime)===null)return false;
    const p={x:previous.x,y:previous.y+height,z:previous.z};
    if(!groundClear(p)||!sightClear(friendlyPrevious,previousEye,p))return false;
    return (previousEye.x===receivedEye.x&&previousEye.y===receivedEye.y&&previousEye.z===receivedEye.z)||
      groundArtSight(previousEye,p)===true;
  }
  function add(rows,kind,list,key){
    const prior=interpolate&&key?new Map(friendlyPrevious[key]?.map(p=>[p.id,p])):null;
    const shown=interpolate&&key?new Map(friendlyPoses[key]?.map(p=>[p.id,p])):null;
    for(const row of rows??[]){
      if(row.id===ownerId)continue;
      const height=sampleHeight(row,kind,displayTime);
      if(height===null)continue;
      const point={x:row.x,y:row.y+height,z:row.z};
      // The cursor turns an invisible first-person camera. Its cone, nearby
      // units and held geometry must not blink nearby ground objects in and
      // out. Require clear physical sight from BOTH eyes on this same row.
      const friendly=grounded&&(kind==='player'||kind==='creep')&&
        (owner.team===0||owner.team===1)&&row.team===owner.team;
      const groundBody=friendly||grounded&&['creep','neutral','pickup'].includes(kind);
      const previous=groundBody&&prior?.get(row.id);
      let tween=previous?interpolateBody(row,previous,shown.get(row.id)):null;
      const tweenPoint=tween&&{x:tween.x,y:tween.y+height,z:tween.z};
      const onScreen=!groundBody||!inOverheadFrame||inOverheadFrame(point,row);
      if(!onScreen&&!(tween&&inOverheadFrame(tweenPoint,row)))continue;
      if(groundBody ? !groundClear(point) : !personal||!witnessed(point,row.id))continue;
      if(!groundBody && isGroundedLoadout(row) && (!loadoutSightClear(state,eye,point,row) ||
         (eyeMoved && !loadoutSightClear(state,receivedEye,point,row))))continue;
      // A newly emerging opponent must never donate a hidden prior position.
      // Any uncertainty snaps to the clear current row. Removal is immediate.
      if(tween&&(!groundClear(tweenPoint)||!friendly&&!clearPreviousCreep(previous,height)))tween=null;
      if(!onScreen&&!tween)continue;
      const body=kind==='pickup'?select(row,['id','kind','type','team','x','y','z']):selectBody(row);
      if(tween){body.x=tween.x;body.y=tween.y;body.z=tween.z;}
      if(kind==='pickup' && row.charge===1 &&
         ((row.type==='ammo' && isLaneAmmoId(row.id)) ||
          (['armor','medpack'].includes(row.type) && isSalvageId(row.id))))body.charge=1;
      // Animate only the remaining part of this visible caster's delivered
      // draw. Its target and the bolt's destination are never pose inputs.
      const windup=kind==='creep'&&row.type==='ranged'&&Number.isFinite(row.windupEnd)&&
        row.windupEnd<=state.time+CREEP_RULES.ranged.windup&&row.windupEnd>displayTime;
      // A visible silhouette alone cannot authorize a windup, attack pose,
      // close footfall or later witnessed defeat. Keep proof off the wire.
      const needWitness=body.scoped||body.state||windup||witnessedBodies&&(kind==='creep'||kind==='neutral')||
        cryBodies&&kind==='creep'&&!friendly;
      const tellVisible=!groundBody||personal&&needWitness&&personalAfterGround(point,row.id)&&
        (!tween||personalAfterGround(tweenPoint,row.id));
      if(!tellVisible){delete body.scoped;delete body.state;}
      else witnessedBodies?.add(body);
      if(windup&&tellVisible)body.windupEnd=row.windupEnd;
      // A missing ward only means a block if this very body is still
      // eligible. Allies added later from the map never carry this proof.
      if(personal&&(friendly||tellVisible)&&(kind==='player'||kind==='creep')){
        cryBodies?.add(body);
        for(const key of ['rushUntil','guardUntil'])if(Number.isFinite(row[key])&&row[key]>displayTime)body[key]=row[key];
      }
      list.push(body);
    }
  }
  add(state.players,'player',result.players,'players');
  add(state.creeps,'creep',result.creeps,'creeps');
  for(const kind of ['neutral','boss','pickup'])add(state.field,kind,result.field);
  if(grounded)addOverheadSites(result,state,groundClear,inOverheadFrame,displayTime);
  // A device can be broken before its effect lands. Keep the same ground
  // eye and freshness checks as a rival. A four-metre chime needs both posts
  // in sight before drawing its entire wire from above.
  for(const e of state.effects){
    if(grounded&&e.kind==='drop'&&finitePoint(e)&&typeof e.id==='string'&&Number.isFinite(e.ends)&&e.ends>displayTime&&
       e.active!==false&&!e.taken&&e.hp!==0&&typeof e.weapon==='string'&&Object.hasOwn(WEAPONS,e.weapon)){
      const point={x:e.x,y:e.y+.1,z:e.z};
      if((!inOverheadFrame||inOverheadFrame(point,e))&&groundClear(point))
        result.effects.push(select(e,['id','kind','team','x','y','z','weapon']));
      continue;
    }
    if(!personal||typeof opaqueAt!=='function')continue;
    if(!['eye','chime','satchel','echo','beacon'].includes(e.kind)||!finitePoint(e)||typeof e.id!=='string'||
      !(e.hp>0&&e.ends>displayTime))continue;
    const point={x:e.x,y:e.y+(e.kind==='beacon'?.75:.18),z:e.z};
    // An allied beacon begins inside a friendly wave member. Give it the
    // wave's two clear ground rays. Rival beacons still need the full witness.
    const friendly=e.kind==='beacon'&&typeof groundArtSight==='function'&&e.team===owner.team;
    if((inOverheadFrame&&!inOverheadFrame(point,e))||!(friendly?groundClear(point):witnessed(point,e.id)))continue;
    if(e.kind==='chime'&&![{x:e.ax,y:e.y+.48,z:e.az},{x:e.bx,y:e.y+.48,z:e.bz}]
      .every(post=>finitePoint(post)&&witnessed(post,e.id)))continue;
    result.effects.push(select(e,e.kind==='beacon'?['id','kind','team','x','y','z','starts','ends']:
      ['id','kind','team','x','y','z','yaw','elevated']));
  }
  return result;
}


// The team already shares these positions on the minimap. Keep their bodies
// on the overhead field even when a ramp, wall or tree cuts the much lower
// first-person eye. The submitted scene's depth handles visual occlusion.
// This pass cannot add combat tells, rivals, pickups or remembered positions.
export function addOverheadAllies(drawn,source,shown,previous,now,receivedAt,inFrame){
  if(!source||source.matchId!==drawn.matchId||source.observerId!==drawn.observerId||
     !['assembly','live'].includes(source.phase)||source.result||!Number.isFinite(now)||
     !Number.isFinite(receivedAt)||now<receivedAt||now-receivedAt>=bodyAgeLimit||!Array.isArray(source.effects))return;
  const owner=source.players.find(p=>p.id===source.observerId);
  if(!finitePoint(owner)||owner.hp<=0||owner.connected===false||owner.flashUntil>source.time||
     ![0,1].includes(owner.team)||owner.deaths!==drawn.players[0].deaths)return;
  const eye={x:owner.x,y:owner.y+eyeHeight(owner),z:owner.z};
  const sameView=s=>s?.observerId===owner.id&&s.matchId===source.matchId&&s.phase===source.phase;
  const tween=sameView(shown)&&sameView(previous)&&shown.tick===source.tick&&previous.tick<source.tick&&
    previous.players.some(p=>p.id===owner.id&&p.team===owner.team&&p.deaths===owner.deaths&&p.hp>0);
  for(const [key,kind] of [['players','player'],['creeps','creep']]){
    const present=new Set(drawn[key].map(row=>row.id));
    for(const row of source[key]??[]){
      if(row.team!==owner.team||present.has(row.id))continue;
      const height=sampleHeight(row,kind,source.time);
      if(height===null)continue;
      const point={x:row.x,y:row.y+height,z:row.z};
      if(!inFrame(point)||smokeOccludes(source,eye,point))continue;
      const body=selectBody(row);
      delete body.state;delete body.scoped;
      if(tween){
        const pose=interpolateBody(row,previous[key]?.find(p=>p.id===row.id),shown[key]?.find(p=>p.id===row.id));
        if(pose&&!smokeOccludes(source,eye,{x:pose.x,y:pose.y+height,z:pose.z})){
          body.x=pose.x;body.y=pose.y;body.z=pose.z;
        }
      }
      drawn[key].push(body);
    }
  }
}
