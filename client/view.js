import {createEscortRing,escortFront} from './escort-ring.js';
import {createRenderScale,renderRatio} from './render-scale.js';
import {VANGUARD} from '../game/vanguard.js';
import {updateEchoIndicator} from './echo-indicator.js';
import {createEchoTrail} from './echo-trail.js';
import {createCryArt} from './cry-art.js';
import {createHeroBadges} from './hero-badges.js';
import {medicalTarget} from './support-feedback.js';
import {poseHeroMantle} from './hero-mantles.js';
import {createHeroStage} from './hero-stage.js';
import {createTowerFalls} from './tower-fall.js';
import {createRiverBell} from './river-bell-view.js';
import {holdAncientFallCamera} from './ancient-fracture.js';
import {createOverheadView,overheadOwner} from './overhead-view.js';
import {createRouteArt} from './overhead-route-art.js';
import {createLanePathArt} from './lane-path-art.js';
import {createLessonMarkers} from './lesson-marker.js';
import {addOverheadAllies,overheadFieldState,overheadGroundSight,overheadOwnerSight,personalOverheadFrame} from './overhead-visibility.js';
import {createOverheadVeil} from './overhead-veil.js';
import {createOverheadExchange} from './overhead-exchange.js';
import {createOperatorDefeats} from './operator-defeat-view.js';
import {poseWitnessedOperatorFall} from './operator-defeat-pose.js';
import {casterDrawRange,createCasterCaption} from './caster-caption.js';
import {isSocketInteraction} from './cue-captions.js';
import {createVictimView} from './victim-view.js';
import {createServiceHands,poseServiceHands,poseServiceReload} from './service-hands.js';
import {wantsFireFeedback} from './fire-trigger.js';
import {createAllyOverlap} from './ally-overlap.js';
import {createCreepDefeatView} from './creep-defeat-view.js';
import {poseWardenYoke} from './warden-yoke.js';
import {poseWardenKnees} from './warden-stance.js';
import {poseOperatorTravel} from './operator-travel.js';
import {createRiverFootfalls} from './river-footfalls.js';
import {poseQuartermasterStride,writeHeroContacts} from './quartermaster-rig.js';
import {poseScoutCrown} from './scout-crown.js';
import {towerFaceVisible} from '../game/tower-window.js';
import {rallyRules} from '../game/hero-talents.js';
import {centerTowerHit} from './tower-feedback.js';
import {writeSiegePose} from './siege-art.js';
import {poseWavePool,writeWavePose,createWaveShadows,writeWaveShadow} from './wave-art.js';
import {contactAction,contactMotion,contactRig,isContactAction,poseContact} from './interaction-rig.js';
import {teamMarker,updateTeamMarker} from './ally-chevron.js';
import {sampleMuzzle,clearTracerOrigin} from './muzzle-pose.js';
import {fitKnifeToGrip} from './blade-gloves.js';
import {knifeEquipped,knifeMotion,poseWorldKnife,poseHeldKnife,poseHeldSights,weaponImpulse} from './weapon-action-art.js';
import {servicePistolTravel} from './service-pistol-art.js';
import {impactGeometries,spawnCoverDebris} from './impact-debris.js';
import {guardDrawPasses,createDrawRetry} from './draw-recovery.js';
import {poseRoshan} from './roshan-motion.js';
import {poseMediumInhabitant} from './medium-inhabitant.js';
import {poseMarshFrog,frogReaction,writeFrogContact} from './marsh-frog.js';
import {poseMedicStance} from './medic-stance.js';
import {primingChasm} from './chasm-warning.js';
import * as T from 'three';
import { fieldVisible,makeSiteSignal,fieldSignal,warmFieldSignals } from './field-view.js';
import { createWorld,createWorldAsync } from './world.js';
import {preparationTasks,prepareSurfaces} from './prepare-graphics.js';
import { heightAt, rayCover, riverDistance, laneAt, LANES, SOCKETS, FOUNTAINS, MAP_REVISION, BUILDINGS } from '../game/map.js';
import { operator,illusion,distantOperator,distantGun,weapon,weaponPlate,setModelRenderProfile,hands,creep,distantCreep,roleProp,fieldModel,deviceModel,augment,bellStandard,firstPersonDevice,socketHousing,operatorWorkingTorso,poseOperatorGrip } from './models.js';
import { createAudio } from './audio.js';
import {campCaseZone} from './camp-ammo-handoff.js';
import { WEAPONS, ROLE_TOOLS, eyeHeight, sightClear } from '../game/combat.js';
import {SMOKE_DIRECTIONS} from '../game/smoke.js';
import {createVeilCloud,poseVeilCloud,createVeilWisps,veilCoreMaterial} from './veil-smoke-art.js';

const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const radians=T.MathUtils.degToRad;
const factionSkin=(state,team)=>({CT:0,T:1})[state.factions?.[team]]??team;
const smooth=(a,b,dt,rate)=>a+(b-a)*(1-Math.exp(-dt*rate));
const degRotation=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
const glows={shot:'#ffcf78',shield:'#84edcc',hit:'#eab09d',dust:'#c3b096'};
// These cues are globally announced and use no live positional source.
const deathBroadcasts=new Set(['horn','wave','horn_used','planted','defused','detonation','result','aegis_claimed','structure_destroyed','boss-awake','boss-defeated']);
const cues={horn:'Siege begins','boss-awake':'Pit active','boss-defeated':'Boss down',horn_used:'Horn of Battle',aegis_spent:'Aegis reforming'};
const flashGem=new T.OctahedronGeometry(1,0);
const prism=new T.IcosahedronGeometry(1,0),sphere=new T.IcosahedronGeometry(1,1);
const beamGeometry=new T.CylinderGeometry(1,1,1,5);
const fieldRingGeometry=new T.RingGeometry(.945,1,48);
const vUp=new T.Vector3(0,1,0), vDiff=new T.Vector3(),vA=new T.Vector3(),vB=new T.Vector3(),target=new T.Vector3();
const matCache=new Map();
function luminous(color){if(!matCache.has(color))matCache.set(color,new T.MeshBasicMaterial({color,toneMapped:false}));return matCache.get(color);}
function muzzleShape(){
  const g=new T.Group();g.name='Muzzle flash';
  for(const [z,r,l,c] of [[-.033,.038,.11,'#fff7c6'],[-.106,.027,.18,'#ffbd54']]){
    const m=new T.Mesh(flashGem,luminous(c));m.position.z=z;m.scale.set(r,r,l);g.add(m);
  }return g;
}
const badgeGeometry=new T.PlaneGeometry(1,1),bossLabels=new Map();
function bossMeter(type){
  const holder=new T.Group();
  const back=new T.Mesh(badgeGeometry,luminous('#222b29'));back.scale.set(1.8,.078,1);holder.add(back);
  const fill=new T.Mesh(badgeGeometry,luminous(type==='roshan'?'#ebb08a':'#baa7ed'));
  fill.position.z=.004;fill.scale.y=.045;holder.add(fill);
  if(!bossLabels.has(type)){
    const c=document.createElement('canvas');c.width=384;c.height=64;
    const ctx=c.getContext('2d');ctx.font='bold 42px sans-serif';ctx.textAlign='center';
    ctx.strokeStyle='#202522';ctx.lineWidth=5;ctx.strokeText(type.toUpperCase(),192,45);ctx.fillStyle='#fff4de';ctx.fillText(type.toUpperCase(),192,45);
    const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;
    bossLabels.set(type,new T.MeshBasicMaterial({map:t,transparent:true,depthWrite:false}));
  }
  const text=new T.Mesh(badgeGeometry,bossLabels.get(type));text.scale.set(1.7,.28,1);text.position.y=.17;
  holder.add(text);holder.userData.fill=fill;holder.position.y=type==='roshan'?4.49:3.89;return holder;
}
const sigilRing=new T.TorusGeometry(.91,.034,6,32);
function socketSignal(skin){
  const group=new T.Group(),device=firstPersonDevice(skin);
  device.scale.setScalar(2.8);device.position.y=.22;
  const ring=new T.Mesh(sigilRing,luminous('#e6bc67'));ring.rotation.x=Math.PI/2;ring.position.y=.16;
  group.add(socketHousing(),device,ring);group.userData={device,ring};return group;
}
function stateWorld(e){
  return e && Number.isFinite(e.x) && Number.isFinite(e.z) && e.hp!==0 && e.active!==false &&
    (e.kind!=='boss'||Number.isFinite(e.hp)||(e.type==='tormentor'&&e.shellVisible===true)) &&
    e.state!=='dead' && e.state!=='dormant' && e.state!=='waiting';
}
function makeRenderer(canvas){
  const options={canvas,antialias:false,alpha:false,powerPreference:'high-performance'};
  let renderer;
  try{renderer=new T.WebGLRenderer(options);}
  catch(error){
    if(!canvas.getContext('webgl2'))throw Error('Enable hardware acceleration in your browser settings and restart the browser, or try another device with WebGL 2 support.',{cause:error});
    throw error;
  }
  renderer.debug.onShaderError=(context,program,vertex,fragment)=>{
    const detail=[context.getProgramInfoLog(program),context.getShaderInfoLog(vertex),context.getShaderInfoLog(fragment)].filter(Boolean).join(' ').slice(0,480);
    throw Error('WebGL shader compilation failed'+(detail?' · '+detail:''));
  };
  renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
  renderer.autoClear=false;renderer.info.autoReset=false;
  const gl=renderer.getContext(), extension=gl.getExtension('WEBGL_debug_renderer_info');
  const gpu=extension?gl.getParameter(extension.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
  const software=/swiftshader|llvmpipe|lavapipe|software rasterizer/i.test(gpu);
  setModelRenderProfile(software);
  return {renderer,gl,gpu,software};
}
export async function createViewAsync(canvas,audio=createAudio(),{returning=false,illustratedLobby=false,starterView,progress}={}){
  const graphics=makeRenderer(canvas),scene=new T.Scene();
  try{
    const world=await createWorldAsync(scene,{software:graphics.software,progress});
    return createView(canvas,audio,{graphics,scene,world,returning,illustratedLobby,starterView,progress});
  }catch(error){graphics.renderer.dispose();throw error;}
}
export function createView(canvas,audio=createAudio(),prepared=null){
  const {renderer,gl,gpu,software}=prepared?.graphics??makeRenderer(canvas);
  guardDrawPasses(renderer);
  const reduceWaveMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  let casterViewTime=Infinity, localVeilDepth=0;
  const localVeilFog=new T.FogExp2(0x92958e,.34);
  const dayVeilFog=new T.Color(0x92958e),nightVeilFog=new T.Color(0x5b6975);
  let meleeDraw=0,meleeEpoch=null,lastMeleeDrawAt=-Infinity;
  const victim=createVictimView(canvas);
  const casterCaption=createCasterCaption();
  const scene=prepared?.scene??new T.Scene(),world=prepared?.world??createWorld(scene,{software});
  const lanePath=createLanePathArt(scene);
  const lessonMarkers=createLessonMarkers();
  const echoTrail=createEchoTrail(scene);
  const escortRing=createEscortRing(scene);
  const allyOverlap=createAllyOverlap(scene);
  const towerFalls=createTowerFalls(scene,audio.towerFall);
  const riverBell=createRiverBell(scene,audio.riverBell);
  const defeats=createCreepDefeatView(renderer,scene);
  const rivals=createOperatorDefeats(renderer,scene,defeats.clearSight,poseWitnessedOperatorFall);
  function resetWitnesses(){rivals.reset();defeats.reset();}
  const camera=new T.PerspectiveCamera(72,1,.055,490);
  const overhead=createOverheadView(renderer);
  const routeArt=createRouteArt(scene);
  const overheadVeil=createOverheadVeil(scene,veilCoreMaterial);
  const exchange=createOverheadExchange(scene);
  const overheadBounds=new T.Sphere(new T.Vector3(),2.2);
  function inOverheadFrame(point){
    overheadBounds.center.set(point.x,point.y,point.z);
    return frustum.intersectsSphere(overheadBounds);
  }
  let overheadActive=false,guardWitness=null;
  // Proof belongs to this frame's projected object, never just an actor ID.
  const witnessedBodies=new WeakSet();
  const cryBodies=new WeakSet();
  const footRing=new T.Mesh(new T.RingGeometry(.48,.54,32),new T.MeshBasicMaterial({
    color:'#b9f1d6',depthWrite:false,toneMapped:false,side:T.DoubleSide}));
  footRing.name='Controlled operator';footRing.renderOrder=1;footRing.rotation.x=-Math.PI/2;footRing.visible=false;scene.add(footRing);
  const heldScene=new T.Scene(),heldCamera=new T.PerspectiveCamera(57,1,.025,8);
  const cryArt=createCryArt(scene,heldScene);
  const heldSky=new T.HemisphereLight('#e0eaf3','#76664e',2.35);heldScene.add(heldSky);
  const key=new T.DirectionalLight('#fff0ce',2.8);key.position.set(-2,4,1);heldScene.add(key);
  const rim=new T.DirectionalLight('#b5dcdf',1.5);rim.position.set(2,1,-3);heldScene.add(rim);
  const held=new T.Group();held.name='First-person equipment';heldScene.add(held);
  const serviceRigs=new Map();
  let worldSun,worldSky,serviceLit=false,sunExposure=1,shadeGoal=1,nextShade=0;
  scene.traverse(node=>{
    if(node.isDirectionalLight&&!worldSun)worldSun=node;
    if(node.isHemisphereLight&&!worldSky)worldSky=node;
  });
  const sunDirection=new T.Vector3();
  function serviceRig(team,low){
    const cacheKey=team+':'+low;
    if(!serviceRigs.has(cacheKey)){
      const gun=weapon('rifle',team,true,true,low);
      gun.add(weaponPlate('rifle',team));
      serviceRigs.set(cacheKey,createServiceHands(team,low,gun));
    }
    return serviceRigs.get(cacheKey);
  }
  function heldLighting(service,dt,structures){
    if(service&&worldSun&&worldSky){
      sunDirection.copy(worldSun.position).normalize();
      if(elapsed>=nextShade){
        nextShade=elapsed+.12;
        shadeGoal=rayCover(camera.position,sunDirection,24,structures) ? .42 : 1;
      }
      sunExposure=serviceLit?smooth(sunExposure,shadeGoal,dt,9):shadeGoal;
      inverseFacing.copy(camera.quaternion).invert();
      key.position.copy(sunDirection).applyQuaternion(inverseFacing);
      key.color.copy(worldSun.color);key.intensity=worldSun.intensity*sunExposure;
      heldSky.position.copy(vUp).applyQuaternion(inverseFacing);
      heldSky.color.copy(worldSky.color);heldSky.groundColor.copy(worldSky.groundColor);
      heldSky.intensity=worldSky.intensity*1.10;
      rim.intensity=.32*worldSky.intensity;serviceLit=true;
    }else if(serviceLit){
      heldSky.color.set('#e0eaf3');heldSky.groundColor.set('#76664e');heldSky.intensity=2.35;heldSky.position.copy(vUp);
      key.color.set('#fff0ce');key.position.set(-2,4,1);key.intensity=2.8;rim.intensity=1.5;
      serviceLit=false;nextShade=0;
    }
  }
  const actors=new Map(), signals=new Map(),activeFX=[];
  const lanePools=new Map(), frustum=new T.Frustum(), cameraTransform=new T.Matrix4(), bounds=new T.Sphere(new T.Vector3(),2.2);
  const heroContacts=[];
  const badges=createHeroBadges();scene.add(badges.mesh);
  const footfalls=createRiverFootfalls();scene.add(footfalls.mesh);
  const waveShadows=createWaveShadows(176);scene.add(waveShadows);
  function lanePool(team,type,distant,banner=false,vanguard=false){
    const key=team+type+Number(distant)+Number(banner)+(vanguard?'V':'');
    if(lanePools.has(key))return lanePools.get(key);
    const e={team,type,vanguard},base=banner&&type==='siege'?bellStandard(team):banner?augment(e).children[0]:distant?distantCreep(e):creep(e).children[0];
    const pool=new T.InstancedMesh(base.geometry,base.material,144);
    if(base.geometry.hasAttribute('waveBone'))poseWavePool(pool);
    pool.instanceMatrix.setUsage(T.DynamicDrawUsage);pool.count=0;
    pool.frustumCulled=false;scene.add(pool);lanePools.set(key,pool);return pool;
  }
  const vec=new T.Vector3(),pos=new T.Vector3(),inverseFacing=new T.Quaternion();
  let width=0,height=0,quality='competitive',elapsed=0,lastId=-1,lastTick=-1,lastFire=-3,weaponId='',device=false,heldGun,heldTip,flash;
  let kick=0,slide=0,swayX=0,swayY=0,lastYaw=0,lastPitch=0,nearWall=0,nextRay=0,nextTrigger=0,lastSerial=0,stepPhase=0,stepWeight=0,eye=1.62,inMatch=false;
  let equippedFirearm=null,fireReadyAt=0,heldActionStart=0,prevReload=false,visibleTime=0,hasteLower=0,aimRaise=0,emptyCant=0;
  let heldPistolTier=null,presentedPistolSlide=null;
  let heldPerspective=null;
  const predictions=[],locks=new Map();
  // Menu models use the same artwork and lighting as the match.
  const showcase=new T.Group();scene.add(showcase);
  const lobbyBuildings=BUILDINGS.map(b=>({...b,hp:1,shieldOpen:false}));
  let lastPreviewTeam, lastPreviewFov, lastPreviewRole, lastPreviewWeapon;
  let stillPortrait=false;
  const registered=MAP_REVISION.startsWith('dota-7.42');
  const vantage=registered?laneAt(LANES.mid,30,3):{x:-54.6,z:52};
  const look=registered?SOCKETS[0]:{x:-76.1,z:77.2};
  const distance=Math.hypot(look.x-vantage.x,look.z-vantage.z),fx=(look.x-vantage.x)/distance,fz=(look.z-vantage.z)/distance;
  function formation(distance,right){const x=vantage.x+fx*distance-fz*right,z=vantage.z+fz*distance+fx*right;return new T.Vector3(x,heightAt(x,z),z);}
  const lookHeight=registered?heightAt(look.x,look.z)+3.3:4.8;
  const portraitLight=new T.PointLight('#fff2d4',11,4,.9);
  let lead;
  function buildPortrait(){
    if(lead)return;
    lead=operator({team:0,role:'scout',weapon:'rifle'});
    lead.position.copy(formation(2.38,.78));lead.rotation.y=-.61;showcase.add(lead);
    portraitLight.position.copy(formation(.48,.6));portraitLight.position.y+=1.65;showcase.add(portraitLight);
    const wing=operator({team:0,role:'warden',weapon:'carbine'});
    wing.position.copy(formation(7.8,.80));wing.rotation.y=1.14;showcase.add(wing);
  }
  let paint={drawCalls:0,triangles:0,pass:null,sequence:0},lastLobbyFrame=-Infinity,frames=[],lastStamp=null,firstLobby=null,firstMatch=null;
  let firstMatchWork=null;
  const profile=new URLSearchParams(location.search).has('profile');
  let preparing=null,warmup=null,contextLost=false,contextGeneration=0,destroyed=false;
  const lostRetryReason='WebGL context is still lost. Keep this tab open and retry after graphics return.';
  const drawRetry=createDrawRetry(
    ()=>destroyed?'Graphics renderer disposed':contextLost||gl.isContextLost()?lostRetryReason:null,
    ()=>renderer.resetState(),ready
  );
  const passGroups=new Map(),gpuMilliseconds=[];
  let timer=profile?gl.getExtension('EXT_disjoint_timer_query_webgl2'):null;
  let pendingQuery=null;
  if(profile)scene.traverse(o=>{
    if(!o.isMesh)return;
    const group=o.name?o.name.split('/').slice(0,2).join('/'):o.geometry.type;
    const original=o.onAfterRender;
    o.onAfterRender=function(...args){
      const geo=args[3],entries=geo.index?.count??geo.attributes.position.count;
      const drawn=Math.min(entries-geo.drawRange.start,geo.drawRange.count);
      passGroups.set(group,(passGroups.get(group)??0)+drawn/3*(o.isInstancedMesh?o.count:1));
      original.apply(this,args);
    };
  });
  function measureGPU(){
    if(!timer)return false;
    if(pendingQuery){
      if(!gl.getQueryParameter(pendingQuery,gl.QUERY_RESULT_AVAILABLE))return false;
      if(!gl.getParameter(timer.GPU_DISJOINT_EXT))gpuMilliseconds.push(gl.getQueryParameter(pendingQuery,gl.QUERY_RESULT)/1e6);
      if(gpuMilliseconds.length>256)gpuMilliseconds.shift();
      gl.deleteQuery(pendingQuery);pendingQuery=null;
    }
    pendingQuery=gl.createQuery();gl.beginQuery(timer.TIME_ELAPSED_EXT,pendingQuery);return true;
  }
  function signal(state,message){canvas.dispatchEvent(new CustomEvent('siege:renderer-state',{detail:{state,message}}));}
  function resources(roots){
    const arrays=new Set(),textures=new Set();let bytes=0;
    function record(attribute){if(attribute?.array && !arrays.has(attribute.array)){arrays.add(attribute.array);bytes+=attribute.array.byteLength;}}
    for(const root of roots)root.traverse(o=>{
      if(!o.geometry)return;
      for(const a of Object.values(o.geometry.attributes))record(a);
      record(o.geometry.index);record(o.instanceMatrix);record(o.instanceColor);
      for(const mat of (Array.isArray(o.material)?o.material:[o.material])){
        if(mat?.map&&!textures.has(mat.map)){const t=mat.map;textures.add(t);bytes+=(t.image?.width||0)*(t.image?.height||0)*4*(t.generateMipmaps?4/3:1);}
      }
    });return Math.ceil(bytes);
  }
  // Keep one owner of each smoke program across camera changes. Live clouds
  // still retire every hidden sample and keep their own uniforms and poses.
  let veilPrograms;
  function prepareVeils(){
    if(veilPrograms)return veilPrograms;
    const group=new T.Group(),cloud=createVeilCloud(software),wisps=createVeilWisps(1);
    wisps.mesh.geometry.instanceCount=0;
    group.add(cloud,wisps.mesh,new T.Mesh(wisps.mesh.geometry,veilCoreMaterial(0)));
    group.userData.release=()=>{cloud.userData.disposeCloud();wisps.dispose();};
    return veilPrograms=group;
  }
  async function prewarm(){
    if(contextLost||destroyed)throw Error('Graphics context unavailable');
    const begin=performance.now(),epoch=contextGeneration;
    const tasks=preparationTasks(()=>{if(contextLost||destroyed||epoch!==contextGeneration||gl.isContextLost())throw Error('Graphics preparation interrupted');},prepared?.progress);
    await towerFalls.prepare(tasks);
    // Build every mandatory silhouette and first-person chassis while players are in the lobby.
    const stage=new T.Scene(),equipment=new T.Group();
    const engagement={equipment,world:[],held:[],allies:[],allyMaterial:allyOverlap.warmMaterial},bodies=[];
    for(const team of [0,1]){
      for(const role of Object.keys(ROLE_TOOLS)){
        const e={role,team,weapon:'rifle'},near=operator(e),far=distantOperator(e);
        stage.add(near,far);
        if(role==='medic')stage.add(contactRig(team,false,null,true));
        equipment.add(role==='medic'?contactRig(team,true,null,true):roleProp(role,team));
        bodies.push(near.children[0],far.children[0]);
        engagement.allies.push(near);
        for(const active of [operator(e),distantOperator(e)]){
          operatorWorkingTorso(active.children[0],true);stage.add(active);bodies.push(active.children[0]);
        }
        if(role==='scout'){
          for(const make of [operator,distantOperator]){
            const crouched=make({...e,weapon:'pistol'});poseScoutCrown(crouched.children[0],true);stage.add(crouched);
          }
        }
        await tasks.checkpoint();
      }
      for(const id of Object.keys(WEAPONS)){
        const worldGun=weapon(id,team),farGun=distantGun(id);
        engagement.allies.push(worldGun);
        stage.add(farGun);
        equipment.add(worldGun,weapon(id,team,true),weaponPlate(id,team),hands(id,team));
        if(id==='pistol')for(const low of software?[true]:[true,false]){
          equipment.add(weapon(id,team,false,true,low,true),hands(id,team,true,low));
        }
        if(team===0&&id==='rifle')engagement.world.push(worldGun,farGun);
        if(id==='rifle'){
          for(const low of software?[true]:[true,false]){
            const liveRig=serviceRig(team,low);
            if(team===0)engagement.held.push(liveRig);
            // Share geometry and skeleton resources without parenting the
            // actual first-person hand or gun into the asynchronous lobby pass.
            liveRig.traverse(node=>{
              if(!node.isMesh)return;
              const probe=node.isSkinnedMesh?new T.SkinnedMesh(node.geometry,node.material):new T.Mesh(node.geometry,node.material);
              if(node.isSkinnedMesh)probe.bind(node.skeleton,node.bindMatrix);
              equipment.add(probe);
            });
          }
        }
        await tasks.checkpoint();
      }
      for(const type of ['melee','ranged','siege']){
        stage.add(creep({kind:'creep',type,team}),distantCreep({type,team}));
        lanePool(team,type,true);lanePool(team,type,false);await tasks.checkpoint();
      }
      // Prepare the two crowned variants during the idle lobby pass so the
      // first minute horn doesn't have to sculpt them on a live frame.
      lanePool(team,'melee',false,false,true);lanePool(team,'melee',true,false,true);
      await tasks.checkpoint();
      lanePool(team,'melee',false,true);lanePool(team,'siege',false,true);
      equipment.add(firstPersonDevice(team),contactRig(team,true));
      stage.add(socketSignal(team),augment({team}),illusion(team));
    }
    for(const type of ['roshan','tormentor']){stage.add(fieldModel({kind:'boss',type}),bossMeter(type));await tasks.checkpoint();}
    for(const type of ['small','medium','hard','ancient']){stage.add(fieldModel({kind:'neutral',type}));await tasks.checkpoint();}
    stage.add(fieldModel({kind:'neutral',type:'medium',id:'site-camp-medium-3-top-0'}));await tasks.checkpoint();
    stage.add(fieldModel({kind:'neutral',type:'medium',id:'site-camp-medium-2-bottom-preview'}));await tasks.checkpoint();
    for(const type of ['aegis','horn','ammo','reform','crest'])stage.add(fieldModel({kind:'pickup',type}));
    for(const kind of ['eye','chime','satchel','echo','beacon','smoke','flare','orb'])stage.add(deviceModel({kind}));
    const clippedCloud=createVeilCloud(software);
    poseVeilCloud(clippedCloud,{radius:4,burst:true,limits:Array(SMOKE_DIRECTIONS.length/3).fill(180)},0,software);
    const muzzle=muzzleShape();engagement.held.push(muzzle);
    stage.add(prepareVeils(),clippedCloud,teamMarker(),warmFieldSignals());
    equipment.add(muzzle);
    for(const geo of [beamGeometry,prism,fieldRingGeometry,...impactGeometries])transientPool(geo);
    let sync;
    try{
      await tasks.checkpoint(true);
      overhead.prepare();
      rivals.prepare(camera,bodies);
      const surfaces=await prepareSurfaces(renderer,scene,heldScene,stage,portraitLight,tasks,engagement,world.groundArtSight);
      // The completed scene includes pooled meshes assembled during prewarm.
      // Prime its portrait-light variants before the final GPU fence.
      if(firstLobby!==null && !inMatch && !contextGeneration)render(null,null,null,1/60,true);
      const processing=tasks.metrics();
      sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();
      while(sync && !contextLost && !destroyed && epoch===contextGeneration){
        const result=gl.clientWaitSync(sync,0,0);
        if(result===gl.WAIT_FAILED)throw Error('Unable to verify GPU preparation');
        if(result!==gl.TIMEOUT_EXPIRED)break;
        await new Promise(done=>setTimeout(done,20));
      }
      if(contextLost||destroyed||epoch!==contextGeneration||gl.isContextLost())throw Error('Graphics preparation interrupted');
      warmup={compileMs:Math.round(performance.now()-begin),programs:renderer.info.programs?.length,...processing,...surfaces,
        geometries:renderer.info.memory.geometries,geometryAndTextureBytes:resources([stage,equipment,scene,heldScene])};
      signal('ready','Battlefield graphics ready');return warmup;
    }finally{stage.remove(veilPrograms);stage.traverse(o=>o.userData.disposeCloud?.());if(sync&&!contextLost&&epoch===contextGeneration)gl.deleteSync(sync);}
  }
  let restoredWait=null,releaseRestored;
  function markLost(){
    if(contextLost||destroyed)return;
    lastPreviewRole=undefined;
    victim.clear();resetWitnesses();heldPerspective=null;contextLost=true;pendingQuery=null;contextGeneration++;preparing=null;warmup=null;
    drawRetry.interrupt(lostRetryReason);
    restoredWait=new Promise(resolve=>{releaseRestored=resolve;});
    signal('lost','Graphics context lost');
  }
  function ready(){
    if(destroyed)return Promise.reject(Error('Graphics renderer disposed'));
    if(gl.isContextLost())markLost();
    if(contextLost)return restoredWait.then(ready);
    if(!preparing){
      const epoch=contextGeneration;
      preparing=prewarm().catch(error=>{
        if(!destroyed&&(contextLost||gl.isContextLost()||epoch!==contextGeneration))return ready();
        if(epoch===contextGeneration)preparing=null;
        throw error;
      });
    }
    return preparing;
  }
  function prepareInBackground(){
    if(destroyed||contextLost)return;
    const epoch=contextGeneration;
    ready().catch(e=>{if(!destroyed&&!contextLost&&epoch===contextGeneration)signal('failed',e.message);});
  }
  function lost(event){event.preventDefault();markLost();}
  function restored(){
    contextLost=false;timer=profile?gl.getExtension('EXT_disjoint_timer_query_webgl2'):null;
    releaseRestored?.();releaseRestored=null;restoredWait=null;
    signal('restoring','Restoring battlefield graphics');prepareInBackground();
  }
  canvas.addEventListener('webglcontextlost',lost);
  canvas.addEventListener('webglcontextrestored',restored);
  function timings(){
    const sorted=frames.slice().sort((a,b)=>a-b);
    const sortedGPU=gpuMilliseconds.slice().sort((a,b)=>a-b);
    const pick=q=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*q))]??null;
    return {frames:sorted.length,p50Ms:pick(.5),p95Ms:pick(.95),p99Ms:pick(.99),gpu,
      framebuffer:[canvas.width,canvas.height],viewport:[width,height],quality,software,scaleStep:scale.step,
      warmup,construction:world.construction,contextGeneration,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,
      ...paint,gpuSamples:sortedGPU.length,gpuP50Ms:sortedGPU[Math.floor(sortedGPU.length*.5)]??null,
      gpuP95Ms:sortedGPU[Math.floor(sortedGPU.length*.95)]??null,
      largestWorldBatches:[...passGroups].sort((a,b)=>b[1]-a[1]).slice(0,12),
      firstLobbyMs:firstLobby,firstMatchMs:firstMatch,firstMatchWork,returning:!!prepared?.returning,mode:inMatch?'match':'lobby',userAgent:navigator.userAgent};
  }
  if(profile)window.siegeProfile={read:timings,reset(){frames=[];lastStamp=null;gpuMilliseconds.length=0;}};
  const scale=createRenderScale();
  let rasterWidth=software?600:Infinity,pressure=0,fastFrames=0,lastMatchStamp=0;
  function scaleSoftware(now){
    if(!software||!inMatch){lastMatchStamp=now;return;}
    const frame=now-lastMatchStamp;lastMatchStamp=now;
    if(frame>90){pressure++;fastFrames=0;}
    else if(frame<34){fastFrames++;pressure=Math.max(0,pressure-1);}
    if(pressure>=3 && rasterWidth>384){rasterWidth=Math.max(384,rasterWidth-96);pressure=0;resize();}
    else if(fastFrames>180 && rasterWidth<720){rasterWidth=Math.min(720,rasterWidth+64);fastFrames=0;resize();}
  }
  // The fixed game canvas changes on viewport or layout resize. Reading
  // clientWidth after each HUD mutation forces style/layout into frame work.
  // Use delivered resize notifications, retaining polling for older hosts.
  let sizeDirty=false;
  const sizeObserver=typeof ResizeObserver==='function'?new ResizeObserver(([entry])=>{
    if(Math.round(entry.contentRect.width)!==width||Math.round(entry.contentRect.height)!==height)sizeDirty=true;
  }):null;
  sizeObserver?.observe(canvas);
  const resized=()=>sizeDirty||(!sizeObserver&&(width!==canvas.clientWidth||height!==canvas.clientHeight));
  function resize(){
    sizeDirty=false;victim.clear();
    // The window resize listener can clear the drawing buffer before the
    // render loop observes a size change. Invalidate the retained pose here.
    lastPreviewRole=undefined;
    width=Math.max(1,canvas.clientWidth||innerWidth||1);height=Math.max(1,canvas.clientHeight||innerHeight||1);
    // A software portrait is rendered once per selection. Bound both its area
    // and longest edge. The match keeps its original adaptive resolution.
    const dpr=globalThis.devicePixelRatio||1;
    const maxRatio=stillPortrait?Math.min(1,1920/Math.max(width,height),Math.sqrt(1440000/(width*height))):
      software?Math.min(1,(quality==='low'?Math.min(rasterWidth,480):rasterWidth)/Math.max(width,height)):
      renderRatio(width,height,dpr,quality,scale.step);
    renderer.setPixelRatio(Math.min(dpr,maxRatio));
    renderer.setSize(width,height,false);camera.aspect=heldCamera.aspect=width/Math.max(1,height);
    camera.updateProjectionMatrix();heldCamera.updateProjectionMatrix();
  }
  resize();
  const transientPools=new Map();
  function transientPool(geo){
    if(!transientPools.has(geo)){
      const pool=new T.InstancedMesh(geo,luminous('#ffffff'),256);
      pool.count=0;pool.frustumCulled=false;
      pool.instanceMatrix.setUsage(T.DynamicDrawUsage);
      pool.setColorAt(0,new T.Color(1,1,1));pool.instanceColor.setUsage(T.DynamicDrawUsage);
      transientPools.set(geo,pool);scene.add(pool);
    }return transientPools.get(geo);
  }
  function spawnFx(mesh,life,step){if(overheadActive)return;activeFX.push({mesh,life,t:0,step});}
  function trace(a,b,r=.018,color=glows.shot,life=.071){
    vDiff.subVectors(b,a);const length=vDiff.length();if(!length)return;
    const mesh=new T.Mesh(beamGeometry,luminous(color));mesh.position.copy(a).lerp(b,.5);
    mesh.scale.set(r,length,r);mesh.quaternion.setFromUnitVectors(vUp,vDiff.normalize());
    spawnFx(mesh,life,(m,t)=>{m.scale.x=m.scale.z=r*(1-t);});
  }
  function sparks(at,color,count=5){
    for(let i=0;i<count;i++){
      const m=new T.Mesh(prism,luminous(color)),r=.02+(i%3)*.013;
      const vx=Math.sin(i*5.75)*1.3,vy=.4+Math.sin(1+i*.61),vz=Math.cos(i*2.9);
      m.position.copy(at);m.scale.setScalar(r);
      spawnFx(m,.19+i*.023,(mesh,t,dt)=>{mesh.position.x+=vx*dt;mesh.position.z+=vz*dt;mesh.position.y+=(vy-2*t)*dt;mesh.scale.setScalar(r*(1-t));});
    }
  }
  function burstRing(x,z,color,r=4){
    const mesh=new T.Mesh(fieldRingGeometry,luminous(color));
    mesh.rotation.x=-Math.PI/2;mesh.position.set(x,heightAt(x,z)+.055,z);
    spawnFx(mesh,.45,(m,t)=>{m.scale.setScalar(Math.max(.01,t*r));});
  }
  function animateFX(dt){
    for(const pool of transientPools.values())pool.count=0;
    for(let i=activeFX.length-1;i>=0;i--){
      const fx=activeFX[i];
      if(fx.t>=fx.life){activeFX.splice(i,1);continue;}
      // A newly accepted effect starts in this frame. The elapsed interval
      // belongs to the preceding frame and can exceed a tracer's full life.
      fx.step(fx.mesh,fx.t/fx.life,dt);fx.t+=dt;
      const pool=transientPool(fx.mesh.geometry);
      if(pool.count>=pool.instanceMatrix.count)continue;
      fx.mesh.updateMatrix();pool.setMatrixAt(pool.count,fx.mesh.matrix);
      pool.setColorAt(pool.count++,fx.mesh.material.color);
    }
    for(const pool of transientPools.values())if(pool.count){pool.instanceMatrix.needsUpdate=true;pool.instanceColor.needsUpdate=true;}
  }
  function changeGun(id,team,channel,pistolTier=null){
    const service=id==='rifle'&&(!channel||channel==='reload'),low=software||quality==='low';
    heldPistolTier=pistolTier;presentedPistolSlide=null;
    if(service && weaponId===id+'-'+team && heldGun===serviceRig(team,low) && heldGun.parent===held){
      device=channel;aimRaise=0;emptyCant=0;return;
    }
    held.clear();device=channel;let gripPivot=null;
    if(service){
      heldGun=serviceRig(team,low);
    }else if(channel==='medic'){
      heldGun=contactRig(team,true,null,true);poseContact(heldGun,'medic',0);
    }else if(isContactAction(channel)){
      heldGun=contactRig(team,true,channel==='reload'?id:null,false,!!pistolTier,low);
      if(channel==='reload')heldGun.userData.props.get(channel).add(weaponPlate(id,team));
    }else if(!channel&&id==='knife'){
      heldGun=weapon(id,team);const arms=hands(id,team);
      gripPivot=arms.userData.grip;fitKnifeToGrip(heldGun,gripPivot);
      held.add(arms);
    }else{
      heldGun=channel==='interface'?firstPersonDevice(team):channel?roleProp(channel,team):weapon(id,team,false,true,low,!!pistolTier);
      if(!channel&&id!=='knife')heldGun.add(weaponPlate(id,team));
      held.add(hands(channel?'pistol':id,team,!!pistolTier,low));
    }
    if(!gripPivot)held.add(heldGun);heldTip=heldGun.userData.tip??-.15;
    flash=muzzleShape();flash.position.set(0,.025,heldTip);flash.visible=false;held.add(flash);
    weaponId=id+'-'+team;slide=1;aimRaise=0;emptyCant=0;
  }
  function fire(id,local=true,receiptAge=null){
    kick=Math.min(1.8,kick+weaponImpulse(id));lastFire=elapsed;
    // Predictions and unreconciled receipts already share this presentation.
    // A matched receipt never invokes fire a second time.
    if(id==='pistol'&&presentedPistolSlide&&(receiptAge===null||receiptAge>=0)){
      const shotAge=receiptAge===null?0:receiptAge+presentedPistolSlide.userData.receiveLag;
      if(shotAge<.10){
        presentedPistolSlide.userData.cycleAt=lastFire-shotAge;
        presentedPistolSlide.position.z=servicePistolTravel(shotAge);
      }
    }
    if(local)audio.shot(id,null);
  }
  function actor(e,state,lowDetail,observer,takeBoltLaunch){
    let model;
    if(e.kind==='bolt'){
      model=new T.Mesh(prism,luminous(e.team===1?'#ff9464':'#a7f3c9'));
      const sound=e.launchCue??(!e.id.startsWith('visible-bolt-')&&Number.isFinite(e.toX)?
        (e.id.includes('tower')?'tower_shot':'creep_shot'):null);
      // Full replay flights have a recorded origin and endpoint. Live
      // participant handles need their own still-fresh, scoped launch.
      if(sound&&(!e.launchCue||!takeBoltLaunch||takeBoltLaunch(e,performance.now())))
        audio.event({...e,type:sound},observer);
    }else if(e.kind==='site')model=makeSiteSignal();
    else if(e.kind==='decoy')model=illusion(factionSkin(state,e.team));
    else if(e.kind==='player')model=(lowDetail?distantOperator:operator)({...e,team:factionSkin(state,e.team)});
    else if(e.kind==='creep')model=new T.Object3D();
    else if(e.kind==='smoke')model=e.burst?createVeilCloud(software):deviceModel({...e,team:factionSkin(state,e.team)});
    else if(e.kind==='beacon')model=deviceModel(e);
    else if(['flare','orb','eye','chime','satchel','echo','drop','projectile','grenade'].includes(e.kind))model=deviceModel({...e,team:factionSkin(state,e.team)});
    else model=fieldModel(e);
    const data={mesh:model,lowDetail,cloud:e.kind==='smoke'&&!!e.burst,lastX:e.x,lastZ:e.z,lastTime:0,phase:Math.random()*6,team:e.team,skin:factionSkin(state,e.team),role:e.role,weapon:e.weapon};
    if(e.kind==='boss'){data.meter=bossMeter(e.type);model.add(data.meter);}
    if(e.kind==='player'){
      if(model.userData.legs&&Number.isFinite(e.yaw))model.rotation.y=-e.yaw;
      data.tool=e.role==='medic'?contactRig(data.skin,false,null,true):roleProp(e.role,data.skin);data.tool.position.set(.09,1.24,-.24);data.tool.visible=false;model.add(data.tool);
      data.flash=muzzleShape();data.flash.visible=false;model.add(data.flash);
      data.marker=teamMarker();model.add(data.marker);}
    if(e.kind!=='creep')scene.add(model);actors.set(e.id,data);return data;
  }
  function casterWindupSound(e,me,state,pose,now){
    if(e.type!=='ranged'||e.team===me.team||state.phase!=='live'||!(e.windupEnd>state.time)||
       (pose.lanePhases&&!pose.lanePhases.active(e.id,e.windupEnd,now))||
       Math.hypot(camera.position.x-e.x,camera.position.z-e.z)>=casterDrawRange(e))return;
    if(e.counterDraw===true && (pose.seatId!==me.id || state.observerId!==me.id ||
       !Number.isFinite(pose.casterReceivedAt) || !(me.hp>0) || me.flashUntil>state.time || state.paused))return;
    const mouth={x:e.x,y:(e.y??heightAt(e.x,e.z))+1,z:e.z};
    if(!sightClear(state,camera.position,mouth))return;
    const play=()=>audio.event({type:e.counterDraw===true?'counterfire_windup':'ranged_windup',...mouth,team:e.team},me);
    if(pose.casterReceivedAt===undefined)play(); // Standalone replay uses its own playback clock.
    else casterCaption.hear(e,state,play);
    return true;
  }
  function visibleMeleeRelease(a,e,state){
    const fired=e.lastFired,age=casterViewTime-fired;
    // A first sighting is a baseline. Reacquiring the same timestamp after a
    // missed draw, covered strike or changed POV cannot restart the motion.
    const continuous=meleeEpoch!=null&&a.meleeEpoch===meleeEpoch&&a.meleeDraw===meleeDraw-1&&
      state.time>=a.meleeTime&&state.time-a.meleeTime<=.1;
    if(!continuous||!Number.isFinite(fired)||fired>state.time||age<0||age>=.39)a.visibleStrike=null;
    else if(fired!==a.drawnRelease&&fired>a.meleeTime)a.visibleStrike=fired;
    if(a.visibleStrike!=null&&!sightClear(state,camera.position,bounds.center))a.visibleStrike=null;
    a.meleeDraw=meleeDraw;a.meleeEpoch=meleeEpoch;a.meleeTime=state.time;
    return a.visibleStrike!=null&&a.visibleStrike===fired;
  }
  function animateActor(e,a,me,state,dt,pose,now){
    const reducedMotion=pose.reducedMotion;
    const time=state.time;
    const m=a.mesh,base=e.y??heightAt(e.x,e.z),dx=e.x-a.lastX,dz=e.z-a.lastZ;
    const dist=Math.hypot(camera.position.x-e.x,camera.position.z-e.z);
    const speed=clamp((Math.abs(dx)+Math.abs(dz))/Math.max(dt,.006),0,6);
    const walking=speed>.018;
    a.phase+=dt*(walking?Math.max(3,speed*2.4):1.5);
    m.position.set(e.x,base,e.z);m.visible=true;
    if(e.kind==='neutral')badges.add(m,e,me,dist,overheadActive,state);
    const journey=e.type==='roshan'&&(e.state==='travel'||e.state==='return');
    const yaw=Number.isFinite(e.yaw)&&!journey?-e.yaw:walking?Math.atan2(-dx,-dz):m.rotation.y;
    m.rotation.y=degRotation(m.rotation.y,yaw,Math.min(1,dt*22));
    if(e.kind==='beacon'){
      const duration=e.ends-e.starts;
      const remaining=clamp((e.ends-time)/(duration>0?duration:rallyRules.hold),0,1);
      const {crown,ring}=m.userData.rally;
      crown.position.y=.32+remaining*.86;
      ring.position.y=.17;
      ring.scale.setScalar(.82+remaining*1.9);
    }else if(e.kind==='echo'){
      updateEchoIndicator(m,e,state,me,pose,now,overheadActive?overhead.camera:camera,height,
        reducedMotion||reduceWaveMotion?.matches,point=>{
          if(!defeats.clearSight(state,pose.creepDefeatScope,camera,point.x,point.y,point.z,e.id,held,heldCamera))return false;
          world.groundArtSight?.sync();
          return world.groundArtSight?.(camera.position,point)===true;
        });
    }else if(e.kind==='decoy'){
      m.position.y+=Math.abs(Math.sin(a.phase))*.034;
      for(let i=0;i<2;i++){
        const stride=Math.sin(a.phase+i*Math.PI);
        m.userData.legs[i].rotation.x=stride*.54;
        m.userData.arms[i].rotation.x=-stride*.63;
      }
    }else if(e.kind==='player'){
      m.scale.y=e.crouched?.73:1;
      poseHeroMantle(m,time,speed,reducedMotion||reduceWaveMotion?.matches);
      a.marker.visible=false;
      if(!badges.add(m,e,me,dist,overheadActive,state)&&!overheadActive&&dist>68&&!(me.flashUntil>time))
        updateTeamMarker(a.marker,e,me,state,camera,height,canvas.height);
      if(a.weapon!==e.weapon && m.userData.gun){
        m.remove(m.userData.gun);const gun=a.lowDetail?distantGun(e.weapon,a.skin):weapon(e.weapon,a.skin);gun.position.set(.12,1.28,-.22);m.add(gun);m.userData.gun=gun;a.weapon=e.weapon;
      }
      if(m.userData.stride){
        poseQuartermasterStride(m,dx,dz,dt,heightAt,e.grounded,Math.hypot(e.vx??0,e.vz??0),reducedMotion||reduceWaveMotion?.matches);
      }
      if(!m.userData.stride&&e.grounded!==false&&dist<32&&waveShadows.count<waveShadows.instanceMatrix.count-12&&
          Math.abs(base-heightAt(e.x,e.z))<.09)writeWaveShadow(waveShadows,e,heightAt);
      if(m.userData.legs)poseOperatorTravel(a,e,dx,dz,dt,heightAt,reducedMotion||reduceWaveMotion?.matches);
      if(dist<16){
        bounds.center.set(e.x,base+(e.crouched?.87:1.15),e.z);
        if(frustum.intersectsSphere(bounds)){
          footfalls.offer(a,e,dist);
          if(e.grounded!==false && me.hp>0 && me.id===state.observerId && state.phase==='live' &&
              !(me.flashUntil>time) && sightClear(state,camera.position,bounds.center))heroContacts.push(m);
        }
      }
      if(e.role==='warden')poseWardenKnees(a,e.crouched===true && e.grounded===true &&
        !walking && e.vx===0 && e.vz===0,elapsed,reducedMotion||reduceWaveMotion?.matches);
      if(m.userData.gun){const gun=m.userData.gun;
        const roleActive=e.role==='medic'?!!(e.dressingActive||e.toolChannel?.kind==='medic'):(e.toolUsedAt??(e.toolReadyAt-(ROLE_TOOLS[e.role]?.cooldown??999)))>time-.62;
        const action=contactAction(e,state);
        const contactKey=action==='reload'?'reload-'+e.weapon:action;
        const dressing=roleActive&&e.role==='medic';
        const working=!!action||dressing;
        if(working!==a.working){operatorWorkingTorso(m.children[0],working);a.working=working;}
        if(e.role==='medic'){
          poseMedicStance(m,a.tool,a.skin,dressing,!!e.crouched,Math.hypot(e.vx??0,e.vz??0),a.phase,dt);
          if(dressing)poseContact(a.tool,'medic',time/.46);
        }
        if(contactKey!==a.contactAction){
          a.contactAction=contactKey;a.contactStart=time;
          const gunForPose=action==='reload'?(WEAPONS[e.weapon]?.id??'pistol'):null;
          if(action&&(!a.contact||a.contact.userData.reloadGun!==gunForPose)){
            if(a.contact)m.remove(a.contact);
            a.contact=contactRig(a.skin,false,gunForPose);a.contact.position.set(.055,1.21,-.35);m.add(a.contact);
          }
          if(a.contact)a.contact.visible=!!action;
        }
        if(action)poseContact(a.contact,action,contactMotion(e,state,action,a.contactStart));
        gun.visible=!action && !roleActive && !e.siegeChannel && !e.fieldChannel;if(a.tool)a.tool.visible=roleActive&&!action;
        gun.rotation.x=e.reloadUntil>Math.max(0,time)?-.76:clamp(e.pitch??0,-.5,.5);
        const knife=knifeEquipped(e);
        if(knife)poseWorldKnife(gun,knifeMotion(e,state,me.id));
        else if(e.scoped&&WEAPONS[e.weapon]&&e.weapon!=='marksman'&&gun.visible){gun.position.set(.074,1.365,-.248);gun.rotation.z=-.045;}
        else{gun.position.set(.12,1.28,-.22);gun.rotation.z=0;}
        if(m.userData.gripPose||knife){
          const tool=roleActive&&!working?a.tool:null;
          if(tool){
            const fraction=clamp((time-(e.toolUsedAt??(e.toolReadyAt-(ROLE_TOOLS[e.role]?.cooldown??0))))/.62,0,1);
            tool.rotation.x=-.24*Math.sin(fraction*Math.PI);
          }
          poseOperatorGrip(m,a.skin,gun.visible?gun:tool,tool?'tool':e.weapon,working,e.role);
        }else if(m.userData.rifleArms?.visible)poseOperatorGrip(m,a.skin,null,e.weapon,working,e.role);
        if(e.role==='scout'||e.role==='quartermaster')poseScoutCrown(m.children[0],!!e.crouched);
        if(e.role==='warden')poseWardenYoke(m.children[0],!!e.crouched);
        if(a.flash){a.flash.visible=!knife&&Number.isFinite(e.lastFired) && time-e.lastFired<.075;
          if(a.flash.visible){a.flash.position.set(0,.025,gun.userData.tip).applyQuaternion(gun.quaternion).add(gun.position);a.flash.quaternion.copy(gun.quaternion);}
        }
      }
    }else if(e.kind==='creep'){
      const witnessed=!overheadActive||witnessedBodies.has(e);
      const winding=e.type==='ranged' && Number.isFinite(e.windupEnd) && e.windupEnd>time &&
        (!pose.lanePhases || pose.lanePhases.active(e.id,e.windupEnd,now));
      if(!overheadActive&&winding&&a.lastWindup!==e.windupEnd&&casterWindupSound(e,me,state,pose,now))a.lastWindup=e.windupEnd;
      if(witnessed && walking && dist<14 && elapsed>a.lastTime && (a.phase/3|0)!==a.lastStep){
        a.lastStep=a.phase/3|0;a.lastTime=elapsed+.7;
        audio.event({type:'wave-step',team:e.team,x:e.x,y:base,z:e.z},me);
      }
      bounds.center.set(m.position.x,m.position.y+.75,m.position.z);
      if(frustum.intersectsSphere(bounds)){
        m.scale.setScalar(e.vanguard?VANGUARD.scale:1);
        badges.add(m,e,me,dist,overheadActive,state);
        const detailDistance=software?15:quality==='low'?24:38;
        const pool=lanePool(e.team,e.type,dist>detailDistance,false,e.vanguard);
        if(e.type==='siege')writeSiegePose(pool,pool.count,a,e,dx,dz,time,reducedMotion);
        else{
          const visiblePreparation=winding && e.windupEnd>casterViewTime && sightClear(state,camera.position,bounds.center);
          // A turn into an ongoing exchange cannot replay a previous swing.
          // Only a new release on consecutive witnessed draws may move the arm.
          const source=overheadActive&&witnessed&&e.type==='melee'?
            pose.overheadState.creeps.find(row=>row.id===e.id):e;
          const visibleStrike=witnessed&&e.type==='melee'&&visibleMeleeRelease(a,source,state);
          const moving=overheadActive&&visibleStrike?{...e,lastFired:source.lastFired}:e;
          writeWavePose(pool,pool.count,a,moving,dx,dz,time,m.rotation.y,heightAt,visiblePreparation,visibleStrike);
          if(witnessed)footfalls.offer(a,e,dist);
        }
        m.updateMatrix();pool.setMatrixAt(pool.count,m.matrix);
        if(witnessed){
          const reaction=defeats.offer(e,pool,pool.count);
          if(overheadActive&&reaction)exchange.contact(e,reaction);
        }
        pool.count++;
        if(dist<32)writeWaveShadow(waveShadows,e,heightAt);
        if(e.bellEngine&&e.type==='siege'){
          const bells=lanePool(e.team,'siege',false,true);
          bells.setMatrixAt(bells.count++,m.matrix);
        }
        if(e.amplified){const banners=lanePool(e.team,'melee',false,true);banners.setMatrixAt(banners.count++,m.matrix);}
      }
    }else if(e.kind==='boss'){
      if(a.meter){
        const b=a.meter;b.visible=Number.isFinite(e.hp)&&Number.isFinite(e.maxHp)&&dist<33;
        if(b.visible){
          b.quaternion.copy(camera.quaternion).premultiply(inverseFacing.copy(m.quaternion).invert());
          const bar=b.userData.fill,w=1.76*clamp(e.hp/e.maxHp,0,1);bar.scale.x=w;bar.position.x=(w-1.76)*.5;
        }
      }
      if(e.type==='tormentor'){
        m.rotation.y=elapsed*.31;m.position.y+=Math.sin(elapsed*2)*.10;
        m.userData.base.rotation.y=-m.rotation.y;m.userData.base.position.y=-Math.sin(elapsed*2)*.10;
        const {orbit,heart,charge}=m.userData;
        const winding=e.windup==='pulse'||(Number.isFinite(state.tormentorPulseUntil)&&state.tormentorPulseUntil>time);
        // Only accumulate HP changes the current point of view actually saw.
        if(a.observer!==me.id||time<(a.seenAt??time)||time-(a.seenAt??time)>.65||
           (a.wasWinding&&!winding)||!Number.isFinite(e.hp)||e.state==='idle')a.shellDamage=0;
        else if(Number.isFinite(a.visibleHp))a.shellDamage=(a.shellDamage??0)+Math.max(0,a.visibleHp-e.hp);
        a.visibleHp=e.hp;a.observer=me.id;a.wasWinding=winding;a.seenAt=time;
        const sectors=winding?16:Number.isFinite(e.maxHp)?Math.min(16,Math.ceil(16*(a.shellDamage??0)/(e.maxHp*.14))):0;
        charge.userData.sectors=sectors;
        charge.visible=sectors>0;
        // The radial dial stays legible from each authorized chasm firing station.
        charge.quaternion.copy(camera.quaternion).premultiply(inverseFacing.copy(m.quaternion).invert());
        orbit.rotation.y=-elapsed*.79;orbit.rotation.z=Math.sin(elapsed*.86)*.17;
        heart.rotation.y=elapsed*1.22;
        const pulse=winding?1.19+.13*Math.sin(elapsed*14):1+.045*Math.sin(elapsed*3.6);
        heart.scale.setScalar(pulse);orbit.scale.setScalar(winding?1.08:1);
      }
      else poseRoshan(e,a,elapsed,time,dt,Math.hypot(dx,dz),type=>{
        if(dist<24)audio.event({type,x:e.x,y:base+(type==='roshan-breath'?2.8:.12),z:e.z},me);
      });
    }else if(e.kind==='neutral' && (m.userData.frog||m.userData.mediumInhabitant)){
      // A nearby field row alone is insufficient for an action pose.
      bounds.center.set(e.x,base+.55,e.z);
      const clear=(!overheadActive||witnessedBodies.has(e)) && state.phase==='live' && me.id===state.observerId && me.hp>0 && !(me.flashUntil>time) && dist<32 &&
        frustum.intersectsSphere(bounds) && sightClear(state,camera.position,bounds.center);
      if(m.userData.frog){
        poseMarshFrog(e,a,me.id,time,dx,dz,clear);
        if(clear)writeFrogContact(waveShadows,a,e,heightAt);
      }else{
        poseMediumInhabitant(a,e,me.id,time,dx,dz,clear,reducedMotion || reduceWaveMotion?.matches);
      }
    }else if(e.kind==='site'){fieldSignal(e,time,m);
    }else if(e.kind==='pickup'){
      m.userData.setAmmoCharge?.(e.charge);
      if(m.userData.crest){
        const {medallion,seal}=m.userData.crest;
        const still=reducedMotion||reduceWaveMotion?.matches;
        const locked=e.team!==-1&&e.team!==me.team;
        m.rotation.y=0;
        medallion.quaternion.copy((overheadActive?overhead.camera:camera).quaternion);
        medallion.position.y=.91+(still?0:.085*Math.sin(elapsed*2.8+a.phase));
        medallion.scale.setScalar(locked?.74:1);
        seal.visible=!locked;
        seal.rotation.y=still?0:elapsed*.8;
      }else if(!['medpack','armor','dressing'].includes(e.type)){
        m.rotation.y=elapsed*.87;m.position.y+=Math.sin(elapsed*2.6+a.phase)*.055;
      }
    }else if(m.userData.fuseLamp){
      const progress=clamp((time-e.starts)/Math.max(.01,e.burstAt-e.starts),0,1);
      if(!e.resting){m.rotation.x=progress*4.8;m.rotation.z=progress*2.3;}
      const beat=.5+.5*Math.cos(TAU*(2*progress+3*progress*progress));
      m.userData.fuseLamp.scale.setScalar(.68+beat*(e.kind==='flare'?1.06:.65));
    }else if(e.kind==='smoke'){
      const phase=Math.floor(Math.max(0,time)/300),transition=clamp(Math.max(0,time)%300/10,0,1);
      const dark=phase===0?0:phase%2?transition:1-transition;
      const depth=poseVeilCloud(m,e,elapsed,software,dark,reducedMotion||reduceWaveMotion?.matches,camera.position);
      if(depth>localVeilDepth){
        localVeilDepth=depth;
        localVeilFog.color.copy(dayVeilFog).lerp(nightVeilFog,dark);
      }
    }else if(e.kind==='bolt'){
      if(Number.isFinite(e.toX)){
        // Authorized delayed observers and archived full-state poses retain the full flight.
        const t=clamp((time-e.start)/(e.ends-e.start),0,1);
        vA.set(e.x,base,e.z);vB.set(e.toX,e.toY,e.toZ);m.position.lerpVectors(vA,vB,t);
        m.quaternion.setFromUnitVectors(vUp,vB.sub(vA).normalize());m.scale.set(.064,.46,.064);
      }else{
        vA.set(dx,base-(a.lastY??base),dz);
        if(vA.lengthSq()>.000001)(a.boltDirection??=new T.Vector3()).copy(vA).normalize();
        if(a.boltDirection){m.quaternion.setFromUnitVectors(vUp,a.boltDirection);m.scale.set(.064,.46,.064);}
        else m.scale.setScalar(.12);
        a.lastY=base;
      }
      if(!overheadActive){
        // Limit the apparent size of a bolt passing the eye. The full streak
        // spans about 14% of the view height at center. Keep its proportions,
        // reported center and heading, including the first unoriented spark.
        const depth=Math.max(camera.near,-vA.copy(m.position).applyMatrix4(camera.matrixWorldInverse).z);
        m.scale.multiplyScalar(Math.min(1,.30*depth/camera.projectionMatrix.elements[5]));
      }
    }else if(e.kind==='drop'){m.position.y+=.12;m.rotation.z=1.45;}
    a.lastX=e.x;a.lastZ=e.z;
  }
  function updateActors(state,me,dt,pose,now,patient,escort){
    const {takeBoltLaunch}=pose;
    const active=new Set(),drawCamera=overheadActive?overhead.camera:camera;drawCamera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(cameraTransform.multiplyMatrices(drawCamera.projectionMatrix,drawCamera.matrixWorldInverse));
    badges.begin(drawCamera,height,canvas.height,patient,escort);
    waveShadows.count=0;heroContacts.length=0;
    for(const pool of lanePools.values())pool.count=0;
    const lists=[state.players,state.creeps,state.field,state.effects];
    for(const list of lists)for(const e of list??[]){
      if((!overheadActive&&e.id===me.id)||!stateWorld(e))continue;
      if(!fieldVisible(e,state.time))continue;
      const distance=Math.hypot(camera.position.x-e.x,camera.position.z-e.z);
      if(distance>145)continue;
      active.add(e.id);let a=actors.get(e.id);
      const angularDistance=distance*Math.tan(radians(camera.fov*.5));
      const threshold=(software?13:quality==='low'?25:40)*(a?.lowDetail ? .85 : 1.1);
      const lowDetail=e.kind==='player' && angularDistance>threshold;
      if(a && (a.lowDetail!==lowDetail||a.role!==e.role||e.kind==='smoke'&&a.cloud!==!!e.burst)){
        const prior=a;scene.remove(prior.mesh);prior.mesh.userData.disposeCloud?.();a=actor(e,state,lowDetail,me,takeBoltLaunch);
        a.mesh.rotation.copy(prior.mesh.rotation);a.phase=prior.phase;a.lastX=prior.lastX;a.lastZ=prior.lastZ;
      }
      animateActor(e,a??actor(e,state,lowDetail,me,takeBoltLaunch),me,state,dt,pose,now);
    }
    for(const [id,a] of actors)if(!active.has(id)){scene.remove(a.mesh);a.mesh.userData.disposeCloud?.();actors.delete(id);}
    for(const m of heroContacts)writeHeroContacts(waveShadows,m,heightAt,point=>sightClear(state,camera.position,point));
    badges.finish();
    footfalls.finish();
    if(waveShadows.count)waveShadows.instanceMatrix.needsUpdate=true;
    for(const pool of lanePools.values())if(pool.count){
      pool.instanceMatrix.needsUpdate=true;
      for(const name of ['waveFeet','waveArm']){
        const attribute=pool.geometry.getAttribute(name);
        if(attribute)attribute.needsUpdate=true;
      }
    }
    for(const socket of state.sockets){
      if(socket.ancientPhase){
        const prior=signals.get(socket.id);if(prior)prior.visible=false;
        continue;
      }
      let g=signals.get(socket.id);
      if(!g){g=socketSignal(factionSkin(state,1-socket.team));signals.set(socket.id,g);scene.add(g);}
      const armed=Number.isFinite(socket.fuseEnd);
      g.visible=(socket.exposed||armed) && Math.hypot(camera.position.x-socket.x,camera.position.z-socket.z)<90;
      g.position.set(socket.x,socket.y??heightAt(socket.x,socket.z),socket.z);
      g.userData.device.visible=armed;
      const ring=g.userData.ring;ring.material=luminous(armed?'#ff9f63':socket.shieldOpen?'#dcce7d':'#7b9290');
      ring.scale.setScalar(armed?1+Math.sin(elapsed*8)*.075:1);
    }
    const activeLocks=new Set();
    for(const tower of state.structures){
      if(!tower.targetId||tower.hp<=0)continue;
      const tgt=tower.targetId===me.id?me:actors.get(tower.targetId)?.mesh.position;
      if(!tgt||!Number.isFinite(tgt.x))continue;
      let beam=locks.get(tower.id);
      if(!beam){
        beam=new T.Mesh(beamGeometry,luminous(tower.team?'#dfa17f':'#89c7bc'));locks.set(tower.id,beam);scene.add(beam);
      }
      vA.set(tower.x,tower.y+4,tower.z);vB.set(tgt.x,tgt.y+.84,tgt.z);
      vDiff.subVectors(vB,vA);beam.position.copy(vA).lerp(vB,.5);beam.scale.set(.011,vDiff.length(),.011);
      beam.quaternion.setFromUnitVectors(vUp,vDiff.normalize());activeLocks.add(tower.id);
    }
    for(const [id,beam] of locks)if(!activeLocks.has(id)){scene.remove(beam);locks.delete(id);}
  }
  function processEvents(state,me,seatId,broadcastOnly=false,personalShotsAfter=-Infinity,socketSoundsAfter=Infinity) {
    if(lastTick>state.tick){lastId=-1;audio.clearSiteMix();lastSerial=0;}
    lastTick=state.tick;
    const lookup=id=>state.players.find(p=>p.id===id)??state.structures.find(s=>s.id===id)??state.sockets.find(s=>s.id===id);
    let losses;
    for(const e of state.events??[]){
      if(e.id<=lastId)continue;lastId=e.id;
      if(broadcastOnly&&!deathBroadcasts.has(e.type))continue;
      if(isSocketInteraction(e.type) && !(e.tick>socketSoundsAfter))continue;
      if(e.t<state.time-.48 && !(e.type==='aegis_claimed'&&e.actor===state.aegisBearerId))continue;
      if(e.type==='camp-bolt'||e.type==='hit'){
        frogReaction(actors.get(e.type==='camp-bolt'?e.entity:e.target),e,me,state,seatId);
      }
      if(e.type==='shot'&&e.weapon!=='knife'){
        let predicted;
        if(e.actor===me.id){
          if(e.tick<=personalShotsAfter)continue;
          // Predicted local feedback is replaced by the authoritative tracer and impact.
          const idx=predictions.findIndex(q=>q.id===e.weapon && q.actor===me.id &&
            q.match===state.matchId && q.life===me.deaths && e.tick>q.tick &&
            (q.seq!==undefined ? (state.ack??me.ack??-1)>=q.seq : elapsed-q.at<.75));
          if(idx>=0)[predicted]=predictions.splice(idx,1);
          else{
            fire(e.weapon,true,state.time-e.t);
            nextTrigger=Math.max(nextTrigger,elapsed+60/WEAPONS[e.weapon].rpm-Math.max(0,state.time-e.t));
            // A short input can be accepted between visual prediction frames.
            // Present its flash at the pose the confirmed tracer samples below.
            if(held.visible&&!device&&me.weapon===e.weapon){
              flash.visible=true;flash.rotation.z=lastFire*5;
            }
          }
        }else audio.event(e,me,lookup);
        if([e.x,e.y,e.z,e.toX,e.toY,e.toZ].every(Number.isFinite)){
          vA.set(e.x,e.y,e.z);vB.set(e.toX,e.toY,e.toZ);
          if(e.actor===me.id){
            const muzzle=predicted?predicted.muzzle:
              held.visible&&!device&&me.weapon===e.weapon?sampleMuzzle(flash,heldCamera,camera,state.structures,vec):null;
            if(muzzle)clearTracerOrigin(muzzle,vB,e,state.structures,vA);
          }
          trace(vA,vB,.012);
          if(e.actor!==me.id)sparks(vA,'#ffcc72',2);
        }
      }else{
        // Boss/structure narration during the hold uses only the public result.
        if(!broadcastOnly||!(e.type==='boss-awake'||e.type==='boss-defeated'||e.type==='structure_destroyed'))audio.event(e,me,lookup,state.matchId,seatId);
        if(e.type==='structure_destroyed')(losses??=[]).push(e);
        else if(cues[e.type]&&!(e.type==='boss-awake'&&e.boss==='tormentor'))audio.announce(cues[e.type]);
        if(e.type==='tool'){
          const operator=lookup(e.actor);
          if(operator?.team===me.team)audio.announce(factionSkin(state,operator.team)+'-'+operator.role);
        }
        if(e.type==='impact'&&Number.isFinite(e.y)&&!spawnCoverDebris(e,lookup(e.actor),spawnFx,luminous)){
          sparks(vA.set(e.x,e.y,e.z),e.material==='flesh'?glows.hit:e.material==='shield'?glows.shield:glows.dust,4);
        }
        if(e.type==='burst'&&Number.isFinite(e.x))burstRing(e.x,e.z,'#d6c394',3.5);
        if(e.type==='signature'&&e.target===seatId&&e.life===me.deaths&&e.radius&&e.amount>0)
          burstRing(e.x,e.z,e.role==='quartermaster'?'#f8ce80':'#73ebbe',e.radius);
        if(e.type==='boss-windup'&&actors.has(e.entity)&&
          (e.attack!=='pulse'||state.field.some(f=>f.id===e.entity&&f.windup==='pulse')||state.tormentorPulseUntil>state.time)){
          const reach=e.attack==='pulse'?10:e.attack==='sweep'?3.2:6;
          burstRing(e.x,e.z,e.attack==='slam'?'#f4a754':'#e7c398',reach);
        }
        if(e.type==='camp-bolt'||e.type==='tower_shot'||(e.type==='creep_attack'&&e.kind!=='melee')){
          if(Number.isFinite(e.x)&&Number.isFinite(e.toX)){
            vA.set(e.x,e.y??heightAt(e.x,e.z)+1.2,e.z);vB.set(e.toX,e.toY??heightAt(e.toX,e.toZ)+1,e.toZ);
            trace(vA,vB,.035,e.team===1?'#fca565':'#a5e4c7',.14);
          }
        }
      }
    }
    // An acknowledged tap with no matching shot was refused. It cannot
    // consume a subsequent real shot from the same weapon.
    for(let i=predictions.length-1;i>=0;i--){
      const q=predictions[i];
      if(q.actor!==me.id||q.match!==state.matchId||q.life!==me.deaths||
         (q.seq!==undefined&&(state.ack??me.ack??-1)>=q.seq))predictions.splice(i,1);
    }
    audio.liveFuses(state.phase==='ended'?[]:state.sockets,state.time,state.matchId,seatId);
    if(losses)audio.structureLosses(losses,state,seatId);
    audio.syncChasm(primingChasm(state),state.matchId,seatId);
    audio.syncAegis(state.phase==='live'?state.aegisBearerId:null);
  }
  function heldView(state,me,pose,dt,cut,now) {
    const knife=knifeEquipped(me),w=WEAPONS[me.weapon]??WEAPONS.pistol,id=knife?'knife':w.id;
    const socket=state.sockets.some(s=>s.channel?.playerId===me.id);
    const deploying=me.role==='medic'?!!(me.dressingActive||me.toolChannel?.kind==='medic'):(me.toolUsedAt??(me.toolReadyAt-(ROLE_TOOLS[me.role]?.cooldown??999)))>state.time-.62;
    const contact=contactAction(me,state);
    const channel=contact||(socket||me.siegeChannel||me.fieldChannel?'interface':deploying?me.role:false);
    const skin=factionSkin(state,me.team);
    const service=id==='rifle'&&(!channel||channel==='reload');
    const selfPistol=id==='pistol'&&me.slot==='sidearm'&&me.id===pose.seatId&&!pose.followCamera&&(!channel||channel==='reload');
    const pistolTier=selfPistol?(software||quality==='low'?'low':'detail'):null;
    const weaponChanged=weaponId!==id+'-'+skin;
    if(weaponChanged||device!==channel||pistolTier!==heldPistolTier||service&&heldGun?.userData.low!==(software||quality==='low')){
      heldActionStart=state.time;changeGun(id,skin,channel,pistolTier);
    }
    const cameraPose=pose.followCamera??pose;
    const yaw=cameraPose.yaw??0,pitch=cameraPose.pitch??0;
    const fov=clamp(Number(pose.fov)||78,55,105)*(me.scoped&&w.id==='marksman'?.42:1);
    const clock=state.time, alive=me.hp>0, isReloading=me.reloadUntil>Math.max(0,clock);
    if(cut){
      // A previous person's shot, footsteps and posture do not animate this eye.
      predictions.length=0;lastFire=elapsed-5;kick=0;nextTrigger=elapsed;
      lastYaw=yaw;lastPitch=pitch;swayX=0;swayY=0;stepPhase=0;stepWeight=0;
      eye=me.crouched?1.06:1.62;
      camera.fov=fov;camera.updateProjectionMatrix();
      slide=me.drawUntil>clock?1:0;aimRaise=0;emptyCant=0;prevReload=isReloading;heldActionStart=clock;
      nextRay=elapsed;nextShade=elapsed;
    }
    if(service)poseServiceHands(heldGun,contact==='reload'?contactMotion(me,state,contact,heldActionStart):0);
    else if(contact)poseContact(heldGun,contact,contactMotion(me,state,contact,heldActionStart));
    else if(channel==='medic')poseContact(heldGun,'medic',state.time/.46);
    const gun=me[me.slot];
    presentedPistolSlide=null;
    if(selfPistol&&!channel){
      const surface=heldGun.userData.slide,scope=pose.creepDefeatScope;
      const fresh=scope?.ownerId===me.id&&scope.povId===me.id&&state.observerId===me.id&&
        now>=scope.receivedAt&&now-scope.receivedAt<500;
      const epoch=fresh&&!pose.counter&&!pose.reducedMotion&&!reduceWaveMotion?.matches&&
        alive&&gun?.id===id&&gun.mag>0&&clock>=(me.drawUntil??0)?scope.epoch:null;
      if(epoch!=null&&surface.userData.cycleEpoch===epoch&&!cut){
        presentedPistolSlide=surface;
        surface.userData.receiveLag=(now-scope.receivedAt)/1000;
      }
      else surface.userData.cycleAt=-Infinity;
      surface.userData.cycleEpoch=epoch;
    }
    while(predictions.length && predictions[0].seq===undefined && elapsed-predictions[0].at>.75)predictions.shift();
    let prediction;
    const edge=pose.fireEdge;
    const trigger=wantsFireFeedback(id,pose.fire,edge) && elapsed>=nextTrigger;
    const confirmed=trigger && state.events?.some(e=>e.id>lastId && e.type==='shot' &&
      e.actor===me.id && e.weapon===id && e.t>=clock-.48);
    if(!knife && trigger && !confirmed && !channel && !isReloading && alive &&
       clock>=0 && state.phase==='live' && !state.paused && (gun?.mag??1)>0 && (me.drawUntil??-100)<=clock){
      fire(id);prediction={id,at:elapsed,muzzle:null,actor:me.id,match:state.matchId,life:me.deaths,
        tick:edge?.tick??state.tick,seq:edge?.seq};predictions.push(prediction);
      nextTrigger=elapsed+60/w.rpm;
    }
    if(!pose.fire)nextTrigger=Math.max(nextTrigger,elapsed);
    slide=smooth(slide,0,dt,13);kick=smooth(kick,0,dt,14);
    const shake=pose.reducedMotion?0:Number(pose.shake??1), bob=pose.reducedMotion?0:Number(pose.bob??1);
    swayX=smooth(swayX,clamp(Math.atan2(Math.sin(yaw-lastYaw),Math.cos(yaw-lastYaw)),-.10,.10),dt,13);
    swayY=smooth(swayY,clamp(pitch-lastPitch,-.10,.10),dt,13);lastYaw=yaw;lastPitch=pitch;
    const ownerGait=me.id===pose.seatId && state.phase==='live' ? pose.gaitSpeed : undefined;
    const speed=ownerGait??Math.hypot(me.vx??0,me.vz??0);stepPhase+=dt*Math.min(12,speed*2.25);
    // Keep the sight line steady. The weapon bob setting controls the held
    // model, with a short ease out when a collision or jump stops the gait.
    stepWeight=smooth(stepWeight,Math.min(1,speed/3),dt,24);
    const shift=stepWeight,walkBob=Math.sin(stepPhase)*.009*shift*bob;
    eye=smooth(eye,me.crouched?1.06:1.62,dt,22);
    camera.position.set(cameraPose.x,cameraPose.y+eye,cameraPose.z);
    camera.rotation.set(pitch+kick*.007*shake,-yaw,0,'YXZ');
    if(Math.abs(camera.fov-fov)>.1){camera.fov=smooth(camera.fov,fov,dt,22);camera.updateProjectionMatrix();}
    if(elapsed>=nextRay){
      nextRay=elapsed+.12;camera.getWorldDirection(vec);
      nearWall=rayCover(camera.position,vec,.92,state.structures)?.distance<.92?1:0;
    }
    heldLighting(service||selfPistol,dt,state.structures);
    if(prevReload&&!isReloading&&!weaponChanged)slide=.30;
    prevReload=isReloading;
    held.visible=alive && !(me.scoped&&w.id==='marksman');
    const offset=typeof pose.viewmodelOffset==='number'?pose.viewmodelOffset*.001:0;
    const sprinting=me.fountainRun?.until>clock&&speed>6;
    const hasted=(sprinting||me.hasteUntil>Math.max(0,clock))&&!pose.fire?1:0;
    hasteLower=cut?hasted:smooth(hasteLower,hasted,dt,18);
    held.position.set(.158+offset-swayX*.37+walkBob,(channel&&!service ? .024 : 0)-.176+swayY*.24+Math.abs(walkBob)-slide*.095-hasteLower*.107,
      -.43+kick*.060+nearWall*.052);
    held.rotation.set(.014+kick*.091-nearWall*.62-slide*.32-hasteLower*.52,.12+swayX*.9,-.032+walkBob*1.4);
    if(contact&&contact!=='reload'){
      held.position.set(.050+offset-swayX*.18,-.139,-.545);
      held.rotation.set(.42,0,-.02);
    }else if(contact==='reload'){
      if(w.id==='rifle'){
        poseServiceReload(held,heldGun.userData.progress);
      }else{
        held.position.set(.143+offset,-.153,-.52);
        held.rotation.set(.095,.10,-.03);
      }
    }
    const knownEmpty=!knife&&gun?.id===id&&gun.mag===0;
    const heldWeapon=contact==='reload'?heldGun.userData.props.get(contact):!channel?heldGun:null;
    if(heldWeapon?.userData.slide){
      const travel=presentedPistolSlide?servicePistolTravel(elapsed-presentedPistolSlide.userData.cycleAt):0;
      heldWeapon.userData.slide.position.z=knownEmpty?.041:travel;
    }
    if(knife&&!channel)poseHeldKnife(held,heldGun.parent,knifeMotion(me,state,pose.seatId??me.id),pose.reducedMotion||reduceWaveMotion?.matches,(me.drawUntil??0)-clock,stepPhase,shift*bob);
    else if(!channel){
      const onSights=me.scoped===true&&!!WEAPONS[me.weapon]&&id!=='marksman'&&!knife&&alive&&!isReloading&&clock>=(me.drawUntil??-100);
      aimRaise=cut?Number(onSights):smooth(aimRaise,onSights?1:0,dt,20);
      const cant=knownEmpty&&!onSights?1:0;
      emptyCant=cut?cant:smooth(emptyCant,cant,dt,15);
      held.rotation.z-=emptyCant*.19;held.position.y+=emptyCant*.011;
      if(aimRaise>0)poseHeldSights(held,id,aimRaise,kick,nearWall);
    }
    flash.visible=!knife&&!channel&&elapsed-lastFire<.063;flash.rotation.z=lastFire*5;
    if(prediction&&held.visible)prediction.muzzle=sampleMuzzle(flash,heldCamera,camera,state.structures,new T.Vector3());
    const ear={x:pose.x,y:pose.y+eye,z:pose.z,yaw:pose.yaw??0,overhead:overheadActive};
    // The received ear admits the sound. Orient it to the picture of that same ally.
    if(!cut && pose.followCamera && pose.seatId!==me.id && state.observerId===me.id)
      ear.displayed={x:camera.position.x,y:camera.position.y,z:camera.position.z,yaw};
    return ear;
  }
  const TAU=Math.PI*2;
  let draftStage;
  function lobbyReady(){
    if(firstLobby!==null)return;
    firstLobby=performance.now();setTimeout(prepareInBackground,0);
  }
  function prepareSpawn(preview){
    // Only the public fountain and intact terrain are known before allocation.
    const home=FOUNTAINS[preview.team];
    camera.position.set(home.x,heightAt(home.x,home.z)+1.62,home.z);
    camera.rotation.set(0,preview.team?2.35:-.785,0,'YXZ');
    camera.fov=preview.fov;
    camera.updateProjectionMatrix();
    if(lastPreviewTeam!==preview.team)world.update(0,camera,lobbyBuildings,[],preview.team);
  }
  function illustratedDraft(preview){
    // The opaque form is already on screen. The battlefield still prepares
    // in the background, but a covered portrait needs no model or GL work.
    if(resized())resize();
    // Fill the visible instance buffers before their regular prewarm upload.
    if(firstLobby===null)prepareSpawn(preview);
    if(lastPreviewTeam!==preview.team||lastPreviewRole!==undefined||paint.pass!=='lobby'){
      document.documentElement.dataset.starterWorld=preview.team?'dire':'radiant';
      lastPreviewTeam=preview.team;lastPreviewFov=preview.fov;lastPreviewRole=undefined;
      paint={drawCalls:0,triangles:0,pass:'lobby',sequence:paint.sequence+1};
    }
    equippedFirearm=null;fireReadyAt=Infinity;lobbyReady();
    return 'lobby';
  }
  function render(state,playerId,pose,dt=.016,finishPreparation=false){
    guardWitness=null;
    if(!state?.lesson||pose?.deathView)lessonMarkers.hide();
    echoTrail.hide();
    if(contextLost||destroyed||contextGeneration>0&&!warmup){overhead.reset();victim.clear();return;}
    if(pose?.deathView){
      cryArt.clear();
      towerFalls.clear();riverBell.clear();overhead.reset();exchange.clear();
      // Keep the last legal compositor layer in place. No world/held/actor
      // update, fresh visibility query, framebuffer clear or player prediction.
      rivals.reset();
      const pass=victim.present(state,pose.deathView,performance.now());
      const owner=state?.players?.find(member=>member.id===pose.deathView.ownerId);
      if(owner&&state.matchId===pose.deathView.matchId&&owner.hp<=0){
        // Mute the prior positional loops. Continue public site clocks/announcements
        // and consume event IDs so an ally's old shot cannot replay on handoff.
        audio.update({x:camera.position.x,y:camera.position.y,z:camera.position.z,yaw:camera.rotation.y},Infinity,state.time,false,[],[],[],owner.id,state.matchId,owner.id);
        processEvents(state,owner,owner.id,true);
      }
      equippedFirearm=null;fireReadyAt=Infinity;
      paint={drawCalls:0,triangles:0,pass,sequence:paint.sequence+1};
      return pass;
    }
    victim.beginNormal();
    dt=Math.min(.12,Math.max(.001,dt));elapsed+=dt;
    const now=performance.now();
    // Static return screens keep one world frame. A plain draft can use the live portrait.
    const preview=!state && prepared?.starterView?.();
    if(!preview && !state && !inMatch && prepared?.illustratedLobby && firstLobby!==null && !finishPreparation &&
       lastPreviewTeam===preview?.team && lastPreviewFov===preview?.fov &&
       !resized())return;
    if(!finishPreparation && !state && !inMatch && now-lastLobbyFrame<(software?160:40))return;
    if(!state)lastLobbyFrame=now;
    const draft=preview && document.getElementById('starter-shop');
    const coveredDraft=draft && !draft.hidden && (draft.dataset.draftStep==='side' ||
      (draft.dataset.draftStep==='hero' && draft.hasAttribute('data-rampart')));
    if(coveredDraft && !inMatch)return illustratedDraft(preview);
    const still=software && Boolean(preview) && !coveredDraft;
    const role=preview && (document.documentElement.dataset.deploymentRole||'scout');
    const weapon=preview && (document.querySelector('[data-starter-weapon]:checked')?.value||'rifle');
    if(!finishPreparation && !inMatch && still && stillPortrait && !resized() &&
       preview.team===lastPreviewTeam && role===lastPreviewRole && weapon===lastPreviewWeapon)return;
    // Suppress idle animation while mandatory surfaces upload.
    if(!finishPreparation && !state && !inMatch && preparing && !warmup && firstLobby!==null &&
       !still && !resized())return;
    if(profile){
      if(lastStamp!==null){frames.push(now-lastStamp);if(frames.length>1800)frames.shift();}
      lastStamp=now;
    }
    if(still!==stillPortrait||resized()||pose?.graphics&&quality!==pose.graphics){
      scale.reset();
      stillPortrait=still;
      quality=pose?.graphics??quality;world.setQuality?.(quality);resize();
    }else if(!software && scale.sample(now,!!pose?.measureFrames&&inMatch)){
      world.setQuality?.(scale.step>=3?'low':quality);
      const next=renderRatio(width,height,globalThis.devicePixelRatio,quality,scale.step);
      if(Math.abs(next-renderer.getPixelRatio())>.001)resize();
    }
    if(world.fountainWaterTime){
      world.fountainWaterTime.value=(pose?.reducedMotion || reduceWaveMotion?.matches)?0:Math.max(0,state?.time??0);
    }
    const me=state?.players?.find(p=>p.id===playerId);
    // The result has no actionable overhead picture. A living owner who saw the
    // last attack from above can see the public core fall from that same eye.
    const fallingFromAbove=overheadActive&&holdAncientFallCamera(state,me,pose,heldPerspective?.match);
    const selected=fallingFromAbove||overheadOwner(state,me,pose);
    if(selected!==overheadActive){
      resetWitnesses();overhead.reset();exchange.clear();activeFX.length=0;
      for(const pool of transientPools.values())pool.count=0;
      for(const signal of signals.values())signal.visible=false;
      // Remove geometry, poses and aim landmarks from the previous perspective.
      for(const a of actors.values()){scene.remove(a.mesh);a.mesh.userData.disposeCloud?.();}
      actors.clear();overheadActive=selected;
    }
    // Both cameras share only the public structural phase. The overhead actor
    // and socket projections retain their ordinary visibility restrictions.
    world.updateAncients(state?.sockets,now,Boolean(pose?.reducedMotion||reduceWaveMotion?.matches));
    let drawnState=state,overheadControl=false,insideVeil=false,groundMarks=null,echoSight=null;
    overheadVeil.clear();
    footRing.visible=false;routeArt.update(null);lanePath.update(null);escortRing.show(null);
    scaleSoftware(now);
    if(me && pose && Number.isFinite(pose.x)){
      const seat=pose.seatId??me.id;
      const sameSession=heldPerspective?.match===state.matchId && heldPerspective?.epoch===pose.connectionEpoch;
      const sameEye=sameSession && heldPerspective?.seat===seat && heldPerspective?.actor===me.id &&
        heldPerspective?.team===me.team && heldPerspective?.life===me.deaths && state.tick>=lastTick;
      const cut=!sameEye && (inMatch || seat!==me.id);
      // A newly disclosed old shot must not appear to come from the new weapon.
      // A shot received for this update still runs through the normal event path.
      const personalShotsAfter=cut ? (sameSession && lastTick<=state.tick ? lastTick : state.tick) : -Infinity;
      if(!sameEye){
        // A retained interaction was heard at its original ear. Moving a new ear
        // beside the socket must not replay the onset or recalculate its bearing.
        const sameSeat=heldPerspective?.match===state.matchId && heldPerspective?.seat===seat;
        const socketSoundsAfter=sameSeat?Math.max(heldPerspective.socketSoundsAfter,lastTick,state.tick):state.tick;
        heldPerspective={match:state.matchId,epoch:pose.connectionEpoch,seat,actor:me.id,team:me.team,life:me.deaths,socketSoundsAfter};
      }
      if(!inMatch){predictions.length=0;hasteLower=0;lastId=-1;lastTick=-1;weaponId='';lastFire=elapsed-5;inMatch=true;nextTrigger=elapsed;lastYaw=pose.yaw;lastPitch=pose.pitch;}
      showcase.visible=false;const listener=heldView(state,me,pose,dt,cut,now);
      camera.updateMatrixWorld();
      if(overheadActive){
        const source=pose.overheadState;
        const ownerScope=pose.overheadOwnView===true && source?.observerId===me.id &&
          source.matchId===state.matchId && source.players?.some(p=>p.id===me.id&&p.deaths===me.deaths&&p.team===me.team);
        const eye={...camera.position,yaw:-camera.rotation.y,pitch:camera.rotation.x,fov:camera.fov,aspect:camera.aspect};
        const opaqueAt=(_eye,point,id)=>!defeats.clearSight(source,{ownerId:me.id},camera,point.x,point.y,point.z,id,held,heldCamera);
        const groundArtSight=world.groundArtSight;
        if(ownerScope){
          world.setStructureLife?.(source.structures);
          groundArtSight?.sync();
        }
        const self={...me,x:pose.x,y:pose.y,z:pose.z,yaw:pose.yaw,pitch:pose.pitch};
        if(!fallingFromAbove)overhead.follow(overhead.camera,self,camera.aspect,pose.overheadLook,
          pose.overheadZoom??1,dt,cut||pose.reducedMotion||reduceWaveMotion?.matches);
        frustum.setFromProjectionMatrix(cameraTransform.multiplyMatrices(overhead.camera.projectionMatrix,overhead.camera.matrixWorldInverse));
        const field=ownerScope&&groundArtSight&&overheadFieldState(source,me.id,{eye,now,receivedAt:pose.overheadReceivedAt,
          ownView:true,opaqueAt,groundArtSight,inOverheadFrame,friendlyPoses:state,friendlyPrevious:pose.overheadPrevious,witnessedBodies,cryBodies});
        // Allied positions already shared on the map have an additional
        // overhead-only presentation even if their ground ray is blocked.
        // Keep map-only allies out of the cover marks. The copy below
        // receives those extra creep rows, leaving the sight-tested list intact.
        groundMarks=field;
        drawnState=field?{...field,creeps:field.creeps.slice(),players:[self,...field.players.slice(1)]}:
          {matchId:state.matchId,tick:state.tick,time:state.time,phase:state.phase,observerId:me.id,factions:state.factions,
            players:[self],creeps:[],field:[],effects:[],events:[],sockets:[],structures:state.structures.map(s=>({id:s.id,hp:s.hp,maxHp:s.maxHp}))};
        if(!fallingFromAbove)addOverheadAllies(drawnState,source,state,pose.overheadPrevious,now,pose.overheadReceivedAt,inOverheadFrame);
        // Bodies can bridge a normal gap between receipts. Never extend the
        // range of frames accepted for cursor input, tells or finish effects.
        overheadControl=Boolean(field)&&personalOverheadFrame(field.players[0],eye,now-pose.overheadReceivedAt);
        footRing.position.set(self.x,heightAt(self.x,self.z)+.06,self.z);footRing.visible=true;
        if(!fallingFromAbove)routeArt.update(self,pose.overheadRoute,elapsed,pose.reducedMotion||reduceWaveMotion?.matches);
        const ownerSight=overheadControl&&overheadOwnerSight(source,field.players[0],eye,opaqueAt,groundArtSight);
        const cycle=Math.max(0,source?.time??0)/300,phase=Math.floor(cycle),ramp=Math.min(1,(cycle-phase)*30);
        insideVeil=overheadVeil.update(source,field?.players?.[0],eye,ownerSight,elapsed,
          phase===0?0:phase%2?ramp:1-ramp,pose.reducedMotion||reduceWaveMotion?.matches);
        const groundSight=field&&!insideVeil&&overheadGroundSight(source,field.players[0],eye,groundArtSight);
        const flightSight=groundSight&&(p=>inOverheadFrame(p)&&groundSight(p));
        exchange.begin(source,field?.players?.[0],pose.creepDefeatScope?.epoch??pose.connectionEpoch,
          now,pose.overheadReceivedAt,flightSight,overhead.camera,pose.reducedMotion||reduceWaveMotion?.matches);
        defeats.start(source,overheadControl?pose.creepDefeatScope:null,overhead.camera,now,null,null,pose.reducedMotion,ownerSight,insideVeil);
        // The overhead camera has no held pass. Its opponent still needs the
        // standing owner's unobstructed ground-eye view, including equipment.
        const groundHeld=held.visible;
        const rivalSight=ownerSight&&!insideVeil?(point,id)=>{
          const before=held.visible;held.visible=groundHeld;
          try{return ownerSight(point,id);}
          finally{held.visible=before;}
        }:null;
        echoSight=rivalSight;
        rivals.start(source,rivalSight&&!pose.counter?pose.creepDefeatScope:null,
          overhead.camera,null,null,actors,pose.reducedMotion,now,rivalSight);
        held.visible=false;
      }else{
        world.setStructureLife?.(state.structures);
        defeats.start(state,pose.creepDefeatScope,camera,now,held,heldCamera,pose.reducedMotion);
        rivals.start(state,pose.counter?null:pose.creepDefeatScope,camera,held,heldCamera,actors,pose.reducedMotion,now);
      }
      // Actor animations may emit a local sound on this very frame.
      audio.update(listener,Math.abs(riverDistance(pose.x,pose.z)),state.time,true,state.structures,state.field,state.players,me.id,state.matchId,pose.seatId??me.id,pose.impactGeneration);
      towerFalls.update(state,me,seat===me.id?pose.impactGeneration:null,now,pose.reducedMotion||reduceWaveMotion?.matches);
      riverBell.update(state,me,seat===me.id?pose.impactGeneration:null,now,pose.casterReceivedAt,
        overheadActive?overhead.camera:camera,pose.reducedMotion||reduceWaveMotion?.matches);
      casterCaption.begin(state,pose.casterReceivedAt,sameEye,pose.captions);
      // The owner scope already clears on camera, life, focus and menu changes.
      // Only an unexpired received preparation may add the fold on this draw.
      const scope=pose.creepDefeatScope;
      const ageMs=now-scope?.receivedAt;
      casterViewTime=scope?.ownerId===me.id && scope.povId===me.id && me.id===state.observerId &&
        me.hp>0 && state.phase==='live' && !state.paused && !pose.counter &&
        !(me.flashUntil>state.time) && !pose.reducedMotion && !reduceWaveMotion?.matches &&
        ageMs>=0 && ageMs<500 ? state.time+ageMs/1000 : Infinity;
      meleeEpoch=sameEye&&Number.isFinite(casterViewTime)&&ageMs<=100?scope.epoch:null;
      meleeDraw+=now-lastMeleeDrawAt<=100?1:2;lastMeleeDrawAt=now;
      if(overheadActive){
        // Windup and launch are acoustic owner receipts. They keep their
        // original ear/clock even when the elevated world omits the source.
        for(const e of state.creeps)casterWindupSound(e,me,state,pose,now);
        for(const e of state.effects)if(e.kind==='bolt'&&e.launchCue&&pose.takeBoltLaunch?.(e,now))
          audio.event({...e,type:e.launchCue},me);
      }
      localVeilDepth=0;
      footfalls.begin(state,me,camera.position,pose.reducedMotion||reduceWaveMotion?.matches||
        (overheadActive&&!overheadControl)||pose.seatId!==me.id);
      let syncedCrySight=false;
      // Use the same current witness as the cry effects. Map-only allies
      // can still have a normal crest but never get the treatment mark.
      const witnessed=e=>{
        if(insideVeil||localVeilDepth||!actors.has(e.id))return false;
        if(overheadActive)return cryBodies.has(e);
        const point={x:e.x,y:e.y+(e.kind==='player'?(e.crouched?.87:1.15):.8),z:e.z};
        if(!defeats.clearSight(state,scope??{ownerId:me.id},camera,point.x,point.y,point.z,e.id,held,heldCamera))return false;
        if(!syncedCrySight){world.groundArtSight?.sync();syncedCrySight=true;}
        return world.groundArtSight?.(camera.position,point)===true;
      };
      const patientId=medicalTarget(state,me,scope,now);
      const patient=patientId&&(!overheadActive||overheadControl)&&drawnState.players.find(p=>p.id===patientId&&p.team===me.team&&p.hp>0);
      const tower=pose.escortTarget&&!localVeilDepth&&(!overheadActive||pose.overheadOwnView)
        ?escortFront(state,me,pose.escortTarget):null;
      const escort=tower?.lastEscort&&(!overheadActive||overheadControl)&&
        drawnState.creeps.find(c=>c.id===tower.lastEscort&&c.team===me.team&&c.hp>0);
      updateActors(drawnState,me,dt,pose,now,patient&&witnessed(patient)?patient.id:null,
        escort&&witnessed(escort)?escort.id:null);
      // The early Guard prompt describes the beam in this exact picture.
      // The minimap alone never authorizes it. Do this after the actor pass
      // so the frustum belongs to the submitted camera.
      if(tower?.targetId&&me.cryCount>0&&me.cryReadyAt<=state.time&&
         scope?.ownerId===me.id&&scope.povId===me.id&&ageMs>=0&&ageMs<500&&
         (!overheadActive||overheadControl)){
        const unit=drawnState.creeps.find(c=>c.id===tower.targetId&&c.team===me.team&&c.hp>0);
        if(unit&&frustum.containsPoint(vA.set(unit.x,unit.y+.8,unit.z))&&
           frustum.containsPoint(vA.set(tower.x,tower.y+2.25,tower.z))&&
           (overheadActive?!towerEdge(tower):towerInCamera(state,tower))&&witnessed(unit))
          guardWitness=tower.id+'/'+unit.id;
      }
      if(me.role==='trickster'&&!pose.recordedPlayback){
        const clear=overheadActive?echoSight:(point,id)=>{
          if(!defeats.clearSight(state,scope,camera,point.x,point.y,point.z,id,held,heldCamera))return false;
          world.groundArtSight?.sync();
          return world.groundArtSight?.(camera.position,point)===true;
        };
        echoTrail.draw({state,me,pose,scope:clear&&!pose.counter?scope:null,now,players:drawnState.players,clear,
          seen:p=>witnessed(p)&&(!overheadActive||frustum.containsPoint(vA.set(p.x,p.y+1,p.z))),
          camera:overheadActive?overhead.camera:camera,height,show:pose.tooltips&&!pose.focusedHud});
      }
      cryArt.draw({state:drawnState,owner:me,scope,now,overhead:overheadActive,projection:overheadControl,
        still:pose.reducedMotion||reduceWaveMotion?.matches,camera:overheadActive?overhead.camera:camera,
        heldCamera,actors,events:state.events,replay:pose.recordedPlayback===true,
        seen:witnessed});
      if(overheadActive)exchange.finish();
      if(tower&&towerInCamera(state,tower))escortRing.show(tower,overheadActive?overhead.camera:camera,state.time);
      if(!overheadActive&&pose.laneRoute&&!localVeilDepth)
        lanePath.update(pose,pose.reducedMotion||reduceWaveMotion?.matches);
      if(state.lesson){
        const goal=lessonMarkers.update(state,me,pose,overheadActive?overhead.camera:camera,vec,width,height,overheadActive);
        if(goal&&!overheadActive&&!localVeilDepth)
          lanePath.update({x:pose.x,z:pose.z,tooltips:true,laneRoute:[goal]},pose.reducedMotion||reduceWaveMotion?.matches);
      }
      processEvents(state,me,seat,false,personalShotsAfter,heldPerspective.socketSoundsAfter);
      // The armory is translucent. Keep the live battlefield behind it, including
      // the camera selected by the player before opening the shop.
      world.update(state.time,overheadActive?overhead.camera:camera,drawnState.structures,drawnState.sockets,me?.team,
        Boolean(pose.reducedMotion || reduceWaveMotion?.matches));
    }else{
      towerFalls.clear();riverBell.clear();heldPerspective=null;
      cryArt.clear();
      if(inMatch){resetWitnesses();badges.mesh.count=0;footfalls.mesh.count=0;waveShadows.count=0;audio.clearSiteMix();activeFX.length=0;for(const g of signals.values())scene.remove(g);signals.clear();for(const pool of lanePools.values())pool.count=0;for(const a of actors.values()){scene.remove(a.mesh);a.mesh.userData.disposeCloud?.();}actors.clear();for(const b of locks.values())scene.remove(b);locks.clear();inMatch=false;}
      held.visible=false;
      if(coveredDraft){
        audio.update({x:0,y:0,z:0,yaw:0},30,0,false);
        return illustratedDraft(preview);
      }
      const arc=Math.sin(elapsed*.042);
      if(!prepared?.illustratedLobby){
        buildPortrait();showcase.visible=true;
        lead.rotation.y=-.69+arc*.07;
        lead.userData.gun.rotation.x=.075+Math.sin(elapsed*1.36)*.017;
      }
      if(preview){
        prepareSpawn(preview);
      }else{
        camera.position.set(vantage.x+arc*.15,heightAt(vantage.x,vantage.z)+1.38+arc*.03,vantage.z+Math.cos(elapsed*.047)*.075);
        target.set(look.x,lookHeight,look.z+arc*.33);camera.lookAt(target);
        camera.fov=49;camera.updateProjectionMatrix();world.update(125+elapsed*.15,camera,lobbyBuildings);
      }
      audio.update({x:0,y:0,z:0,yaw:0},30,0,false);
    }
    animateFX(dt);renderer.info.reset();passGroups.clear();
    const measuring=measureGPU(),submit=firstMatch===null&&inMatch?performance.now():0;
    try{
      if(preview && !state){
        draftStage??=createHeroStage();
        draftStage.draw(renderer,preview.team,role,weapon,width,height,now,still||preview.reduced||reduceWaveMotion?.matches);
        lastPreviewRole=role;lastPreviewWeapon=weapon;
      }else if(overheadActive){
        rivals.beforeWorld(actors);
        world.frameCanopy(overhead.camera,pose,canvas.width,canvas.height);
        try{
          overhead.draw(scene,pose.overheadState,me,overheadControl,pose.overheadReceivedAt,cam=>{
            defeats.worldDrawn(cam);rivals.worldDrawn(cam);
          },insideVeil,fallingFromAbove?null:pose,groundMarks);
        }finally{world.frameCanopy(null,null);}
        rivals.finish(overhead.camera,false,performance.now());
        defeats.finish(overhead.camera,false,performance.now());
      }else{
        rivals.beforeWorld(actors);
        renderer.clear();
        const outdoor=scene.fog;
        if(inMatch&&localVeilDepth>0){
          localVeilFog.density=outdoor.density+localVeilDepth*.39;
          scene.fog=localVeilFog;
        }
        try{allyOverlap.render(renderer,camera,me,state,actors);}
        finally{scene.fog=outdoor;}
        defeats.worldDrawn(camera);rivals.worldDrawn(camera);
        if(held.visible){renderer.clearDepth();renderer.render(heldScene,heldCamera);}
        defeats.finish(heldCamera,held.visible,performance.now());rivals.finish(heldCamera,held.visible,performance.now());
      }
    }finally{if(measuring)gl.endQuery(timer.TIME_ELAPSED_EXT);}
    fireReadyAt=performance.now()+Math.max(0,nextTrigger-elapsed)*1000;
    equippedFirearm=inMatch && me.hp>0 && !device && !knifeEquipped(me)?me.weapon:null;
    paint={drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,pass:inMatch?'match':'lobby',sequence:paint.sequence+1};
    if(prepared?.starterView && (preview || lastPreviewTeam!==undefined)){
      lastPreviewTeam=preview?.team;lastPreviewFov=preview?.fov;
      if(preview)document.documentElement.dataset.starterWorld=preview.team?'dire':'radiant';
      else if(document.documentElement.hasAttribute('data-starter-world'))delete document.documentElement.dataset.starterWorld;
    }
    if(inMatch&&firstMatch===null){
      firstMatch=performance.now();
      firstMatchWork={setupMs:submit-now,submitMs:firstMatch-submit,drawCalls:paint.drawCalls,triangles:paint.triangles,prewarmed:!!warmup};
    }
    if(!inMatch)lobbyReady();
    victim.submitted(state,me,pose?.victimFrameScope,performance.now(),width,height);
    visibleTime+=dt;return paint.pass;
  }
  function dispose(){
    echoTrail.dispose();
    exchange.dispose();
    riverBell.dispose();
    veilPrograms?.userData.release();
    sizeObserver?.disconnect();draftStage?.dispose();
    cryArt.dispose();
    overheadVeil.dispose();routeArt.dispose();lanePath.dispose();escortRing.dispose();overhead.dispose();footRing.geometry.dispose();footRing.material.dispose();
    towerFalls.dispose();victim.dispose();rivals.dispose();allyOverlap.dispose();defeats.dispose();drawRetry.interrupt('Graphics renderer disposed');
    destroyed=true;releaseRestored?.();releaseRestored=null;canvas.removeEventListener('webglcontextlost',lost);canvas.removeEventListener('webglcontextrestored',restored);
    for(const pool of lanePools.values()){
      scene.remove(pool);pool.dispose();
      if(pool.geometry.hasAttribute('waveArm')){pool.geometry.dispose();pool.material.dispose();}
    }
    badges.dispose();
    footfalls.dispose();
    scene.remove(waveShadows);waveShadows.dispose();waveShadows.geometry.dispose();waveShadows.material.dispose();
    for(const pool of transientPools.values()){scene.remove(pool);pool.dispose();}
    showcase.traverse(node=>node.skeleton?.dispose());
    for(const rig of serviceRigs.values())rig.traverse(node=>node.skeleton?.dispose());
    world.dispose?.();audio.dispose();
    for(const a of actors.values()){scene.remove(a.mesh);a.mesh.userData.disposeCloud?.();}
    renderer.dispose();
  }
  // Embedded WebViews can postpone their first animation callback indefinitely
  // while attached to an inactive pane. Submit the actual lobby immediately.
  if(!prepared?.returning)render(null,null,null,1/60);
  // The live camera accounts for scope, field of view and predicted movement.
  function supplyInCamera(state,point){
    if(!inMatch)return false;
    vec.set(point.x,point.y,point.z).project(camera);
    return Math.abs(vec.x)<=1&&Math.abs(vec.y)<=1&&Math.abs(vec.z)<=1&&sightClear(state,camera.position,point);
  }
  function campCaseView(state,point){
    if(!inMatch||!sightClear(state,camera.position,point))return 'blocked';
    vec.set(point.x,point.y,point.z).project(camera);
    return campCaseZone(vec,camera.aspect,point.y<camera.position.y);
  }
  // Screen direction only. The tower is already public and selected by
  // the local readout. This projection never supplies a pick or a sight test.
  function towerEdge(tower){
    if(!inMatch||!overheadActive||!tower)return null;
    const point=vec.set(tower.x,tower.y+2.25,tower.z).project(overhead.camera);
    if(Math.abs(point.z)>1||Math.abs(point.x)<=.96&&Math.abs(point.y)<=.91)return null;
    const index=Math.round(Math.atan2(point.x,point.y)*4/Math.PI);
    return ['↑','↗','→','↘','↓','↙','←','↖'][(index+8)%8];
  }
  function towerInCamera(state,tower){
    if(!inMatch)return false;
    vec.set(tower.x,tower.y+2.25,tower.z).project(camera);
    if(Math.abs(vec.x)>1 || Math.abs(vec.y)>1 || Math.abs(vec.z)>1)return false;
    const eye=camera.position;
    return towerFaceVisible(state,{x:eye.x,y:eye.y-1.62,z:eye.z},tower);
  }
  function centerTowerId(state){
    if(!inMatch)return;
    const tower=centerTowerHit(state,camera.position,camera.getWorldDirection(vec));
    if(tower && towerInCamera(state,tower))return tower.id;
  }
  function laneContactPose(me){
    // laneContact accepts feet coordinates and reconstructs the collision eye.
    return {x:camera.position.x,y:camera.position.y-eyeHeight(me),z:camera.position.z,
      yaw:-camera.rotation.y,pitch:camera.rotation.x};
  }
  function readCasterCaption(state,visual,me,now){
    return casterCaption.sample(state,visual,me,camera.position,overheadActive?0:-camera.rotation.y,now);
  }
  function shotProjection(aimPitchRad){
    return {drawnWeapon:equippedFirearm,verticalFovDeg:camera.fov,heightCssPx:height,
      aimPitchRad,cameraPitchRad:camera.rotation.x};
  }
  // Pan and zoom shift the owner away from screen centre. Project the
  // owner's ring and a unit vector, never a rival or a combat pick.
  function overheadHurtAnchor(bearing){
    if(!inMatch||!overheadActive||!footRing.visible)return;
    const {x,y,z}=footRing.position;
    const lens=overhead.camera;
    vec.set(x,y+.9,z).project(lens);
    const u=vec.x,v=vec.y;
    if(Math.abs(u)>1||Math.abs(v)>1||Math.abs(vec.z)>1)return;
    vec.set(x+Math.sin(bearing),y+.9,z-Math.cos(bearing)).project(lens);
    return {left:(1+u)*50,top:(1-v)*50,angle:Math.atan2((vec.x-u)*lens.aspect,vec.y-v)};
  }
  return {render,ready,echoTurns:echoTrail.count,echoPreview:echoTrail.previewing,guardWitness:()=>guardWitness,escortTarget:escortRing.target,overheadAim:overhead.aim,overheadGround:overhead.ground,shotProjection,laneContactPose,readCasterCaption,clearCasterCaption:casterCaption.reset,captureDeathView:(id,scope)=>victim.capture(id,scope),clearDeathView:victim.clear,equippedFirearm:()=>equippedFirearm,fireReadyAt:()=>fireReadyAt,resetCreepDefeats:resetWitnesses,towerInCamera,towerEdge,centerTowerId,supplyInCamera,campCaseView,retryPresentation:drawRetry.attempt,resize,dispose,unlockAudio:audio.unlock,setAudio:audio.set,
    needsResize:resized,overheadHurtAnchor,
    stats:()=>({calls:paint.drawCalls,triangles:paint.triangles,pass:paint.pass,sequence:paint.sequence,elapsed:visibleTime,actors:actors.size})};
}
