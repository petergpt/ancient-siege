import {heroCrest,heroGreaves,dressHero} from './hero-mantles.js';
import {articulateLeg} from './operator-travel.js';
import {sculptFieldLivery} from './field-livery.js';
import {sewFieldStance,sewFieldTrouser} from './field-stance.js';
import {quartermasterModel,quartermasterArms} from './quartermaster-rig.js';
import {aegisReward,hornReward,socketCradle} from './field-relics.js';
import {sculptCampDressing} from './camp-dressing-art.js';
import {sculptArmorPickup,sculptHealthPack} from './loadout-pickups.js';
import {mountHeroCrest} from './hero-crest.js';
import {mountAmmoCarrier} from './ammo-pickup-art.js';
import {siegeBody} from './siege-art.js';
import {fieldFinish,lowFieldFinish,fieldWeave,sewnSleeve,gripGlove} from './equipment-surfaces.js';
import {fieldRoleKit} from './role-field-kit.js';
import {fieldUniform} from './operator-uniforms.js';
import {weaponFinish,utilityTrim,chamfer,receiverInlays} from './arsenal-art.js';
import {makeServiceRifle,distantServiceRifle} from './service-rifle.js';
import {sculptKnife,sculptSidearm} from './weapon-action-art.js';
import {makeKnifeHands,interactionGlove,interactionSleeve} from './blade-gloves.js';
import {sculptServicePistol,sculptServicePistolHand} from './service-pistol-art.js';
import {waveBody} from './wave-art.js';
import {scoutKit,scoutLeg,scoutRifleArms,alignScoutGrip} from './scout-kit.js';
import {buildTormentor} from './tormentor-art.js';
import {makeRoshan} from './roshan-art.js';
import {makeMediumInhabitant} from './medium-inhabitant.js';
import {sculptNeutral,sculptHollowProwler,hollowPelt,makeMarshFrog} from './neutral-art.js';
import {CHIME} from '../game/chime.js';
// Original, metre-scale actor and equipment meshes. Each rigid part is baked to one draw.
import * as T from 'three';

const primitives = new Map();
const meshes = new Map();
function surfaceGrain() {
  const size=128,data=new Uint8Array(size*size*4);
  let seed=40219;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const fiber=Math.sin(y*Math.PI/2)*4+Math.sin(x*Math.PI/4)*2;
    const value=Math.round(232+11*(seed/4294967296)+fiber);
    data.set([value,value,value,255],(y*size+x)*4);
  }
  const map=new T.DataTexture(data,size,size);map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;return map;
}
const grainMap=surfaceGrain();
const solid = new T.MeshLambertMaterial({map:grainMap,vertexColors:true,emissive:'#151a1d',emissiveIntensity:.72,flatShading:true});
const bossHide=new T.MeshLambertMaterial({map:grainMap,vertexColors:true,emissive:'#433d36',emissiveIntensity:.52,flatShading:true});
const metal = new T.MeshStandardMaterial({ map:grainMap, vertexColors: true, roughness: .42, metalness: .48, flatShading: true });
const unlit = new T.MeshBasicMaterial({ vertexColors: true });
const lightMetal=new T.MeshLambertMaterial({vertexColors:true,flatShading:true});
let smallRenderer=false;
export function setModelRenderProfile(software){
  smallRenderer=software;
  solid.map=software?null:grainMap;solid.needsUpdate=true;
  bossHide.map=solid.map;bossHide.needsUpdate=true;
}

const handWeave=fieldWeave.clone();handWeave.flatShading=false;
const TAU = Math.PI * 2;
function base(kind,n=8) {
  const k=kind+n;
  if (!primitives.has(k)) {
    let g;
    if (kind==='box') g=new T.BoxGeometry();
    if (kind==='ball') g=new T.IcosahedronGeometry(.5,0);
    if (kind==='round') g=new T.IcosahedronGeometry(.5,1);
    if (kind==='cyl') g=new T.CylinderGeometry(.5,.5,1,n);
    if (kind==='cone') g=new T.ConeGeometry(.5,1,n);
    if (kind==='wedge') g=new T.CylinderGeometry(.34,.5,1,n);
    if (kind==='ring') g=new T.TorusGeometry(.46,.04,5,n);
    primitives.set(k,g);
  }
  return primitives.get(k);
}
class Sculpt {
  constructor() { this.vertices=[]; this.indices=[]; }
  part(k,c,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0,n=8) {
    const g=base(k,n), m=new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)),new T.Vector3(sx,sy,sz));
    const normalMatrix=new T.Matrix3().getNormalMatrix(m),color=new T.Color(c);
    const point=new T.Vector3(),normal=new T.Vector3(),offset=this.vertices.length/11;
    for(let i=0;i<g.attributes.position.count;i++){
      point.fromBufferAttribute(g.attributes.position,i).applyMatrix4(m);
      normal.fromBufferAttribute(g.attributes.normal,i).applyMatrix3(normalMatrix).normalize();
      const nx=Math.abs(normal.x),ny=Math.abs(normal.y),nz=Math.abs(normal.z);
      const u=nx>ny&&nx>nz?point.z:point.x,v=ny>nx&&ny>nz?point.z:point.y;
      this.vertices.push(point.x,point.y,point.z,normal.x,normal.y,normal.z,color.r,color.g,color.b,u*4.2,v*4.2);
    }
    // The source primitive owns winding and hard seams; preserve its exact triangle order.
    const index=g.index,indices=index?.count??g.attributes.position.count;
    for(let i=0;i<indices;i++)this.indices.push(offset+(index?index.getX(i):i));
    return this;
  }
  box(...a){return this.part('box',...a)}
  ball(...a){return this.part('ball',...a)}
  round(...a){return this.part('round',...a)}
  cyl(...a){return this.part('cyl',...a)}
  wedge(...a){return this.part('wedge',...a)}
  cone(...a){return this.part('cone',...a)}
  ring(...a){return this.part('ring',...a)}
  rod(c,a,b,diam,n=8) {
    const v=new T.Vector3(...a), end=new T.Vector3(...b), d=end.clone().sub(v);
    const e=new T.Euler().setFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.clone().normalize()));
    v.lerp(end,.5);
    return this.cyl(c,v.x,v.y,v.z,diam,d.length(),diam,e.x,e.y,e.z,n);
  }
  clothFace(tint,a,b,c,planar=false,interior=null) {
    const points=[a,b,c].map(p=>new T.Vector3(...p));
    const normal=T.Triangle.getNormal(...points,new T.Vector3()),color=new T.Color(tint);
    const sides=interior?[normal.dot(points[0].clone().sub(new T.Vector3(...interior)))>=0?1:-1]:[1,-1];
    for(const side of sides){
      const start=this.vertices.length/11;
      for(const i of side===1?[0,1,2]:[0,2,1]){
        const {x,y,z}=points[i];
        const top=planar&&Math.abs(normal.y)>Math.max(Math.abs(normal.x),Math.abs(normal.z));
        const u=planar?(top||Math.abs(normal.z)>Math.abs(normal.x)?x:z):x+z;
        this.vertices.push(x,y,z,side*normal.x,side*normal.y,side*normal.z,color.r,color.g,color.b,u*4.2,(top?z:y)*4.2);
      }
      this.indices.push(start,start+1,start+2);
    }
  }
  geometry(){
    const g=new T.BufferGeometry(),data=new T.InterleavedBuffer(new Float32Array(this.vertices),11);
    g.setAttribute('position',new T.InterleavedBufferAttribute(data,3,0));
    g.setAttribute('normal',new T.InterleavedBufferAttribute(data,3,3));
    g.setAttribute('color',new T.InterleavedBufferAttribute(data,3,6));
    g.setAttribute('uv',new T.InterleavedBufferAttribute(data,2,9));
    g.setIndex(this.indices);g.computeBoundingSphere();
    if(this.restingArms)g.userData.restingArms=this.restingArms;
    if(this.wardenYoke)g.userData.wardenYoke=this.wardenYoke;
    return g;
  }
}
function part(id,build,mat=solid){
  if (!meshes.has(id)) { const s=new Sculpt(); build(s); meshes.set(id,s.geometry()); }
  return new T.Mesh(meshes.get(id),smallRenderer&&mat===metal?lightMetal:smallRenderer&&mat===fieldFinish?lowFieldFinish:mat);
}
const dark='#1b2426', steel='#465052', alloy='#84908c', rubber='#171e20', gold='#ccb276';
function palette(t) {
  return t===1 ? {armor:'#624439',cloth:'#935944',trim:'#eaa15d',skin:'#aa765b',plate:'#3b3438',stone:'#494051',block:'#634a56',rock:'#302e3d',glow:'#ff683f',crystal:'#cb482d'} :
    {armor:'#415750',cloth:'#5b7165',trim:'#99d9b3',skin:'#b48063',plate:'#293936',stone:'#aaa68d',block:'#d3c5a2',rock:'#697771',glow:'#98ffe4',crystal:'#38ae98'};
}
function weaponType(id) {
  const s=String(id??'rifle').toLowerCase();
  if (/heavy/.test(s)) return 'heavy';
  if (/pistol|sidearm/.test(s)) return 'pistol';
  if (/mark|snip/.test(s)) return 'marksman';
  if (/scatter|shotgun/.test(s)) return 'scatter';
  if (/compact|smg/.test(s)) return 'smg';
  if (/support|lmg/.test(s)) return 'support';
  if (/carbine/.test(s)) return 'carbine';
  return 'rifle';
}
export function weapon(id,team=0,animated=false,firstPerson=false,reduced=false,ownerPistol=false){
  if(id==='knife'){
    const mesh=part('bound-knife-'+team,s=>sculptKnife(s,team),fieldFinish);mesh.name='Field knife';mesh.userData.tip=-.322;return mesh;
  }
  const kind=weaponType(id),p=palette(team), short=kind==='pistol'||kind==='heavy';
  if(kind==='rifle')return makeServiceRifle(team,animated,reduced||smallRenderer,firstPerson);
  const group=new T.Group();
  let tip;
  if(short) tip=kind==='heavy'?-.215:-.176;
  else tip=({marksman:-.89,carbine:-.60,support:-.77,smg:-.43,scatter:-.71,rifle:-.71})[kind];
  function magazine(s){
    if(short){
      s.box(steel,0,-.097,.019,.040,.055,.045,.15);
      s.box(rubber,0,-.125,.025,.056,.016,.060,.15);
    }else{
      const width=kind==='support'?.137:.059;
      s.box(dark,0,-.124,-.161,width,.171,.085,-.16);
      for(let i=0;i<4;i++)s.box(steel,0,-.095-i*.028,-.165-i*.001,width+.004,.006,.086,-.16);
      s.box(rubber,0,-.207,-.172,width+.01,.018,.093,-.16);
    }
  }
  if(firstPerson&&short){
    const field=kind==='pistol'&&ownerPistol,low=reduced||smallRenderer;
    const key=kind+team+(field?'-field-'+Number(low):'');
    const sculpt=(s,upper)=>field?sculptServicePistol(s,team,upper,low):sculptSidearm(s,kind,team,upper);
    const frame=part('held-sidearm-frame-'+key,s=>sculpt(s,false),fieldFinish);
    const slide=part('held-sidearm-slide-'+key,s=>sculpt(s,true),fieldFinish);
    const mag=part('moving-magazine-'+kind,magazine,fieldFinish);
    group.add(frame,slide,mag);group.userData={tip,slide,magazine:mag};return group;
  }
  group.add(part('gun'+kind+team+(animated?'-moving':''),s=>{
    if(short){
      s.box(dark,0,0,-.07,.045,.045,-tip*1.22);
      s.box(steel,0,.028,tip*.44,.049,.05,-tip*1.03);
      s.box(alloy,-.025,.028,-.059,.002,.023,.038);
      s.cyl(rubber,0,.034,tip,.03,.035,.03,Math.PI/2);
      s.box(dark,0,-.061,.014,.052,.122,.055,.15);
      if(!animated)magazine(s);
      for(let i=0;i<6;i++) s.box(dark,0,.043,.018-i*.007,.051,.020,.003,.14);
      s.rod(steel,[0,-.010,-.084],[0,-.049,-.061],.009);
      s.rod(steel,[0,-.049,-.061],[0,-.05,0],.009);
    } else {
      const c=team===1?'#997657':'#819088', l=kind==='smg'?.19:.245;
      // Upper and lower receiver, beveled cheeks, ejection port and charging handle.
      chamfer(s,'#485556',0,.023,-.208,.042,.076,.079,.010);
      s.box(c,0,-.018,-.073,.077,.059,.244);
      chamfer(s,'#313d40',0,.064,-.217,.040,.059,.020,.006);
      s.box(dark,.040,.027,-.086,.004,.030,.100);
      s.box(alloy,.044,.018,-.045,.006,.010,.078);
      s.box(alloy,-.050,.041,-.003,.038,.014,.023);
      s.box(rubber,0,-.10,.004,.065,.12,.065,.36);
      s.box(dark,0,-.161,.029,.068,.015,.067,.36);
      s.box(steel,0,-.064,-.079,.014,.012,.112);
      s.box(steel,0,-.046,-.13,.014,.045,.014);
      s.box(gold,0,-.048,-.040,.012,.030,.010,.36);
      if(!animated)magazine(s);
      // Skeleton stock and textured butt pad.
      s.rod(steel,[0,.027,.046],[0,.006,.221],.044);
      s.box(c,0,-.004,.168,.069,.074,.160,.04);
      s.rod(c,[0,-.086,.222],[0,-.018,.069],.030);
      // The shoulder pad and cheek support are contoured in weaponFinish.
      // Ported handguard and raised picatinny ribs catch side lighting.
      s.cyl(c,0,.020,-.18-l/2,.089,l,.089,Math.PI/2,0,0,8);
      for(let i=0;i<6;i++) {
        const z=-.205-i*(l/7);
        s.box(dark,0,.019,z,.087,.025,.012);
        s.box(steel,0,.065,z,.048,.013,.015);
      }
      s.rod(dark,[0,.025,-.179-l],[0,.025,tip+.025],kind==='scatter'?.050:.029,12);
      s.cyl(steel,0,.025,tip+.024,.048,.052,.048,Math.PI/2,0,0,10);
      s.cyl(rubber,0,.025,tip-.002,.029,.003,.029,Math.PI/2);
      // Distinctive irons, scope housing, red dot and markings for the eight chassis.
      if(kind==='marksman'){
        s.box(dark,0,.087,-.065,.040,.064,.096);
        s.cyl(steel,0,.132,-.074,.080,.216,.080,Math.PI/2);
        s.cyl(dark,0,.132,-.189,.104,.076,.104,Math.PI/2);
        s.cyl('#3f8987',0,.132,.036,.067,.004,.067,Math.PI/2);
      } else {
        s.box(dark,0,.088,.005,.058,.035,.021);
        s.ring(dark,0,.109,.012,.056,.043,.073,0,0,0,12);
        s.box(alloy,-.026,.093,.003,.008,.022,.026);
        s.box(alloy,.026,.093,.003,.008,.022,.026);
        s.box(alloy,0,.086,-.172-l,.018,.070,.016);
        s.box(p.trim,0,.119,-.172-l,.010,.009,.012);
      }
      s.box(alloy,-.038,.044,-.081,.002,.005,.177);
      s.box(dark,-.040,.019,-.111,.004,.012,.116);
      s.box(steel,-.046,.019,-.068,.015,.012,.025);
      s.box(p.trim,.039,-.018,-.023,.002,.009,.043);
      s.box(p.trim,-.039,-.018,-.023,.002,.009,.043);
      for(const side of [-1,1])for(const z of [-.05,-.152]) s.cyl(alloy,side*.040,-.005,z,.009,.004,.009,0,0,Math.PI/2);
    }
    weaponFinish(s,kind,team);
  },fieldFinish));
  if(animated){const mag=part('moving-magazine-'+kind+(kind==='rifle'?team:''),magazine,fieldFinish);group.add(mag);group.userData.magazine=mag;}
  group.userData.tip=tip;
  return group;
}
export function hands(id,team,ownerPistol=false,reduced=false) {
  if(ownerPistol&&id==='pistol'){
    const group=new T.Group(),low=reduced||smallRenderer;
    for(const side of [-1,1]){
      const glove=part('service-pistol-glove-'+team+side+Number(low),s=>sculptServicePistolHand(s,team,side,low),fieldWeave);
      group.add(glove);if(side<0)group.userData.supportHand=glove;
    }
    return group;
  }
  if(id==='knife')return makeKnifeHands(team,part,handWeave);
  const kind=weaponType(id),p=palette(team),pistol=['pistol','heavy'].includes(kind);
  const group=new T.Group(),reach=pistol?-.03:-.30;
  for(const [side,from,to] of [[1,[.20,-.29,.32],[.033,-.094,.045]],[-1,[-.21,-.29,.18],[-.045,-.055,reach]]]){
    const hand=part('hands'+team+pistol+side,s=>{
      sewnSleeve(s,team,side,from,to);
      gripGlove(s,p,team,side,to);
    },fieldWeave);group.add(hand);if(side<0)group.userData.supportHand=hand;
  }return group;
}
export function distantGun(id,team=0){
  if(id==='knife'){
    const mesh=part('field-knife-'+team,s=>sculptKnife(s,team,true),fieldFinish);mesh.name='Distant field knife';mesh.userData.tip=-.322;return mesh;
  }
  const type=weaponType(id),short=type==='pistol'||type==='heavy';
  if(type==='rifle')return distantServiceRifle(team,smallRenderer);
  const reach=short?.19:({smg:.43,carbine:.60,support:.77,marksman:.89,scatter:.71,rifle:.71})[type]??.6;
  const mesh=part('field-gun-'+type,s=>{
    s.box(steel,0,.032,-reach*.32,short?.058:.072,short?.074:.095,reach*.89);
    s.box(dark,0,.025,-reach*.80,.042,.045,reach*.39);
    s.box(rubber,0,-.052,0,.055,.127,.075,-.14);
    if(!short)s.box(dark,0,-.098,-.13,.051,.175,.068,-.18);
    if(type==='marksman')s.box(dark,0,.115,-.18,.055,.058,.16);
  });mesh.userData.tip=-reach;return mesh;
}
// Exposed jacket canvas and carrier webbing use the field kit's weathered
// finishes. Plates, trousers, weapons and the first-person sleeves keep their dyes.
function operatorPalette(team) {
  const uniform=palette(team);
  uniform.cloth=team===1?'#b98a69':'#8ba89b';
  uniform.armor=team===1?'#745444':'#4e6962';
  return uniform;
}

function outfittedQuartermaster(e,detail,studio=false) {
  const gun=detail?weapon(e.weapon,e.team):distantGun(e.weapon,e.team);
  const group=quartermasterModel(e.team,detail,smallRenderer,gun);
  poseOperatorGrip(group,e.team,gun,e.weapon,false,e.role);
  return dressHero(group,e.team,e.role,part,studio);
}
const maskedRoles=new Set(['scout','warden','medic','trickster']);
export function distantOperator(e){
  if(e.role==='quartermaster')return outfittedQuartermaster(e,false);
  const p=operatorPalette(e.team),g=new T.Group(),role=String(e.role??'');
  const fieldMask=maskedRoles.has(role);
  g.add(part('field-body-'+e.team+role,s=>{
    s.wedge(p.cloth,0,1.21,0,.54,.51,.34,0,Math.PI/4,0,6);
    s.box(p.armor,0,1.21,-.064,.40,.35,.24);
    s.ball(p.cloth,0,1.57,0,.27,.28,.27);
    if(!fieldMask){
      s.ball(p.plate,0,1.71,0,.31,.23,.32);
      s.box(p.trim,0,1.627,-.129,.217,.036,.026);
    }
    if(role==='warden')s.box(p.armor,0,1.218,.134,.175,.296,.086);
    else if(role!=='medic')s.box(p.armor,0,1.28,.17,.31,role==='scout'?.24:.37,.16);
    const armStart=s.indices.length;
    for(const side of [-1,1]){
      s.rod(p.cloth,[side*.224,1.40,0],[side*.255,1.13,-.03],.157,5);
      s.rod(p.armor,[side*.255,1.13,-.03],[side<0?-.024:.137,1.25,side<0?-.42:-.21],.13,5);
    }
    s.restingArms=[armStart,s.indices.length];
    if(!fieldMask)s.box(p.trim,.225,1.37,-.063,.10,.065,.045);
    if(role==='scout')scoutKit(s,e.team,false,true);
    else fieldUniform(s,e.team,role,false);
    fieldRoleKit(s,e.team,role,false);
    sewFieldStance(s,role);
    heroCrest(s,e.team,role);
  }));
  const legs=[];
  for(const side of [-1,1]){
    const leg=articulateLeg(g,role,side,part('field-leg-'+e.team+role+side,s=>{
      scoutLeg(s,e.team,side,false);heroGreaves(s,e.team,role,side);sewFieldTrouser(s,role,side);
    }));g.add(leg);legs.push(leg);
  }
  const gun=distantGun(e.weapon,e.team);gun.position.set(.12,1.28,-.22);g.add(gun);g.userData={gun,legs,gripPose:role==='scout'};
  if(g.userData.gripPose&&e.weapon==='rifle')poseOperatorGrip(g,e.team,gun,e.weapon,false,role);
  return dressHero(g,e.team,role,part);
}
export function operator(e,{studio=false}={}){
  if(e.role==='quartermaster')return outfittedQuartermaster(e,true,studio);
  const p=operatorPalette(e.team),g=new T.Group(),role=String(e.role??'').toLowerCase();
  const fieldMask=!studio&&maskedRoles.has(role);
  g.add(part('body'+e.team+role+(studio?'-studio':''),s=>{
    s.round(p.cloth,0,1.20,0,.58,.62,.31);
    s.box(p.armor,0,1.21,-.035,.42,.39,.28);
    s.box(p.plate,0,1.28,-.165,.30,.20,.033);
    s.rod(p.plate,[-.18,1.43,-.10],[-.18,1.14,-.17],.058);
    for(let i=-1;i<=1;i++) s.box(p.cloth,i*.12,1.13,-.185,.095,.14,.062,-.08);
    s.box(rubber,0,.97,0,.40,.08,.25);
    s.round(p.skin,0,1.61,-.018,.251,.29,.25);
    s.round(p.plate,0,1.70,0,.30,.22,.30);
    s.wedge(p.armor,0,1.72,0,.31,.095,.32);
    s.box(dark,0,1.625,-.119,.245,.073,.062);
    s.box(p.trim,0,1.638,-.151,.196,.025,.008);
    s.round(p.cloth,0,1.55,-.045,.25,.125,.226);
    if(role==='warden')s.box(p.armor,0,1.218,.134,.175,.296,.086);
    else if(role!=='medic')s.box(p.armor,0,1.23,.19,.33,.38,.16);
    const armStart=s.indices.length;
    for(const [x,a,b] of [[-.23,[-.27,1.15,-.09],[-.025,1.23,-.41]],[.23,[.28,1.13,.008],[.14,1.25,-.20]]]){
      s.round(p.armor,x,1.40,0,.19,.20,.20);
      s.rod(p.cloth,[x,1.38,0],a,.154);
      s.rod(p.cloth,a,b,.119);
      s.round(rubber,...b,.13,.12,.13);
    }
    if(role==='medic'){s.box('#f0d8b9',-.25,1.38,-.085,.082,.028,.029);s.box('#f0d8b9',-.25,1.38,-.085,.024,.079,.03);}
    s.restingArms=[armStart,s.indices.length];
    // Breathing mask, headset, helmet strap, optics, radio and webbing.
    // Closed field masks replace the buried respirator, goggles and aerial.
    // The studio baker adds its own fittings to the original torso.
    if(!fieldMask)s.round(p.plate,0,1.551,-.145,.148,.117,.093);
    for(const side of [-1,1]){
      if(!fieldMask){
        s.cyl(steel,side*.079,1.541,-.141,.073,.030,.073,0,0,Math.PI/2,12);
        s.cyl(dark,side*.096,1.541,-.141,.055,.004,.055,0,0,Math.PI/2,12);
        s.round(dark,side*.061,1.634,-.126,.120,.066,.069);
        s.round('#739c94',side*.061,1.635,-.149,.102,.044,.033);
      }
      s.round(p.plate,side*.135,1.632,.019,.046,.105,.084);
      s.box(steel,side*.135,1.704,.006,.020,.019,.120,.06);
      s.rod('#696953',[side*.138,1.688,.039],[side*.110,1.546,-.048],.017,5);
      s.rod(p.armor,[side*.180,1.480,.017],[side*.133,1.30,-.135],.060,7);
      s.box(dark,side*.128,1.32,-.151,.075,.049,.025);
      s.box('#989789',side*.128,1.32,-.167,.060,.031,.009);
    }
    s.box(p.plate,-.142,1.385,-.142,.084,.122,.043);
    if(!fieldMask)s.rod(rubber,[-.157,1.42,-.13],[-.174,1.558,-.127],.009,6);
    for(let i=0;i<4;i++)s.box('#708078',-.14,1.36+i*.012,-.167,.048,.003,.004);
    for(let i=0;i<3;i++){
      const x=(i-1)*.12;
      s.box(p.plate,x,1.168,-.217,.100,.047,.020,.04);
      s.box('#9a9980',x,1.161,-.228,.015,.013,.006);
    }
    s.box(p.trim,.073,1.363,-.156,.057,.023,.006);
    s.box(p.trim,.047,1.347,-.158,.022,.010,.006);
    s.box(dark,.153,.954,-.13,.074,.066,.044);
    s.round(p.cloth,0,1.46,.005,.265,.13,.231);
    if(!fieldMask)s.box(p.trim,.245,1.38,-.07,.08,.059,.08);
    if(role==='scout')scoutKit(s,e.team,true,fieldMask);
    else fieldUniform(s,e.team,role,true);
    fieldRoleKit(s,e.team,role,true);
    if(role!=='scout'&&e.team===1){
      s.wedge(p.cloth,0,1.705,.006,.314,.081,.321,0,Math.PI/4,0,8);
      s.box(p.trim,-.091,1.704,-.126,.061,.018,.021,0,-.41);
      s.box(p.cloth,.125,1.54,.084,.065,.17,.042,-.16);
    }else if(role!=='scout'){
      s.box(p.plate,0,1.734,-.113,.131,.082,.051,-.12);
      s.box(p.trim,0,1.74,-.141,.043,.009,.011);
    }
    sewFieldStance(s,role);
    heroCrest(s,e.team,role,studio);
  }));
  const legs=[];
  for(const side of [-1,1]){
    const leg=articulateLeg(g,role,side,part('leg'+e.team+role+side,s=>{
      scoutLeg(s,e.team,side,true);heroGreaves(s,e.team,role,side);sewFieldTrouser(s,role,side);
    }));
    g.add(leg);legs.push(leg);
  }
  const gun=weapon(e.weapon,e.team);gun.position.set(.12,1.28,-.22);g.add(gun);g.userData.gun=gun;g.userData.legs=legs;
  g.userData.gripPose=true;
  if(g.userData.gripPose&&e.weapon==='rifle')poseOperatorGrip(g,e.team,gun,e.weapon,false,role);
  return dressHero(g,e.team,role,part,studio);
}
const illusionMaterial=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.56,depthWrite:false});
export function illusion(skin){
  const group=new T.Group(),body='#8e8cc5',edge='#d7cffa',trim=skin===1?'#ffc69a':'#a5ead6';
  group.name='Illusion runner';
  group.add(part('illusion-torso-'+skin,s=>{
    s.round(body,0,1.17,-.02,.49,.61,.32,-.12);
    s.wedge(edge,0,1.38,-.048,.48,.20,.28,-.12,Math.PI/4);
    s.wedge(body,0,1.02,.032,.36,.26,.29,-.12,Math.PI/4);
    s.round(body,0,1.57,-.076,.25,.28,.245);
    s.round(edge,0,1.68,-.068,.31,.22,.29);
    s.box(trim,0,1.60,-.202,.208,.033,.012);
    s.box(trim,0,1.32,-.195,.124,.031,.009);
    sculptFieldLivery(s,skin);
  },illusionMaterial));
  const legs=[],arms=[];
  for(const side of [-1,1]){
    const leg=part('illusion-leg',s=>{
      s.rod(body,[0,0,0],[0,-.35,-.05],.17,6);
      s.rod(edge,[0,-.35,-.05],[0,-.75,.11],.123,6);
      s.wedge(body,0,-.77,.062,.16,.12,.24);
    },illusionMaterial);
    leg.position.set(side*.105,.85,.012);legs.push(leg);group.add(leg);
    const arm=part('illusion-arm',s=>{
      s.rod(edge,[0,0,0],[0,-.25,.089],.13,6);
      s.rod(body,[0,-.25,.089],[0,-.31,-.133],.106,6);
      s.round(edge,0,-.31,-.145,.105,.10,.12);
    },illusionMaterial);
    arm.position.set(side*.228,1.39,-.034);arms.push(arm);group.add(arm);
  }
  group.userData={legs,arms};return group;
}
export function creep(e) {
  const group=new T.Group();
  group.add(e.type==='siege'?siegeBody(part,e,false):waveBody(part,e,false));
  return group;
}
// Each sector has six consecutive vertices, so every charge level uses one draw.
const chargeRingGeometry=new T.BufferGeometry(),chargeRingMaterial=new T.MeshBasicMaterial({color:'#ffe3ae',side:T.DoubleSide,toneMapped:false});
const sectors=16,sectorVertices=[];
for(let i=0;i<sectors;i++){
  const left=Math.PI*.5-TAU*i/sectors,right=Math.PI*.5-TAU*(i+.80)/sectors;
  for(const [theta,radius] of [[left,1.33],[left,1.53],[right,1.53],[left,1.33],[right,1.53],[right,1.33]]){
    sectorVertices.push(Math.cos(theta)*radius,Math.sin(theta)*radius,0);
  }
}
chargeRingGeometry.setAttribute('position',new T.Float32BufferAttribute(sectorVertices,3));
function makeChargeRing(){
  const ring=new T.Mesh(chargeRingGeometry,chargeRingMaterial);
  ring.name="Tormentor shell charge";ring.userData.sectors=0;ring.visible=false;
  ring.onBeforeRender=()=>chargeRingGeometry.setDrawRange(0,6*ring.userData.sectors);
  return ring;
}
export function boss(e) {
  const g=new T.Group();
  if(e.type==='tormentor')return buildTormentor(g,part,solid,unlit,makeChargeRing);
  return makeRoshan(part,bossHide,unlit);
}
const supplySculpts = new Map([['armor',sculptArmorPickup],['medpack',sculptHealthPack],['dressing',sculptCampDressing]]);
export function fieldModel(e) {
  if(e.kind==='boss')return boss(e);
  if(e.kind==='decoy')return illusion(e.team);
  const type=e.type??e.kind;
  const g=new T.Group();
  if(e.kind==='neutral'){
    if(type==='small')makeMarshFrog(g,part);
    else if(type==='medium' && e.id?.startsWith('site-camp-medium-3-top-')){
      const variant=Number(e.id.split('-').at(-1))%2===1?1:0;
      makeMediumInhabitant(g,part,variant,smallRenderer?undefined:hollowPelt());
    }else if(type==='medium' && e.id?.startsWith('site-camp-medium-2-bottom-')){
      g.add(part('hollow-prowler',sculptHollowProwler,hollowPelt()));
    }else g.add(part('neutral-v2-'+type,s=>sculptNeutral(s,type)));
    return g;
  }
  if(e.kind==='site'){
    g.add(part('signal'+type,s=>{
      if(type.toLowerCase().includes('lotus')) for(let i=0;i<6;i++){const a=i*TAU/6;s.ball('#f4a6af',Math.cos(a)*.17,.51,Math.sin(a)*.17,.25,.18,.28);}
      else s.ball('#c1ecb2',0,1.1,0,.34,.64,.34);
    },unlit));return g;
  }
  if(e.kind==='pickup'){
    if(type==='crest'){mountHeroCrest(g,part,unlit);return g;}
    const sculpt=supplySculpts.get(type);
    if(sculpt){
      const mesh=part('loadout-'+type,sculpt);
      mesh.name=type;
      g.add(mesh);
      return g;
    }
  }
  if(e.kind==='pickup'&&type==='ammo'){
    mountAmmoCarrier(g,part,e.charge);return g;
  }
  g.add(part('field'+type,s=>{
    if(type==='aegis'||type==='reform'){
      aegisReward(s);
    } else if(type==='horn'){
      hornReward(s);
    } else {
      s.box('#62775b',0,.18,0,.48,.35,.34);
      s.box('#b8ad78',0,.19,0,.051,.36,.36);
    }
  },metal));return g;
}
export function deviceModel(e){
  if(e.kind==='drop')return weapon(e.weapon?.id??e.weapon??e.item?.id,e.team);
  const g=new T.Group();
  if(e.kind==='beacon'){
    const side=e.team===1?1:0,ink=side?'#ff826d':'#69ecc5',cloth=side?'#9e3729':'#137969';
    g.add(part('rally-standard-'+side,s=>{
      s.wedge('#202e40',0,.135,0,.68,.27,.68);
      s.cyl('#ddb673',0,.235,0,.52,.055,.52);
      s.wedge('#19253a',0,.53,0,.23,.60,.23);
      for(let i=0;i<4;i++){
        const a=i*TAU/4,x=Math.cos(a),z=Math.sin(a);
        s.rod('#d8a454',[.14*x,.27,.14*z],[.30*x,.96,.30*z],.054);
        s.clothFace(cloth,[.04*x,.90,.04*z],[.28*x,.90,.28*z],[.18*x,.39,.18*z]);
        s.cone('#e7b15a',.30*x,.985,.30*z,.09,.19,.09,0,a,0,4);
      }
    },metal));
    g.add(part('rally-gem-'+side,s=>{
      s.cone('#ffe499',0,1.315,0,.47,.37,.47,0,0,0,5);
      s.cone('#ffab40',0,1.01,0,.47,.24,.47,Math.PI,0,0,5);
      for(const y of [.38,.75])s.cyl(ink,0,y,0,.25,.07,.25);
    },unlit));
    const crown=part('rally-crown-'+side,s=>s.ring(ink,0,0,0,.75,.75,.75,Math.PI/2,0,0,24),unlit);
    const ring=part('rally-clock-'+side,s=>s.ring(ink,0,0,0,1,1,.4,Math.PI/2,0,0,32),unlit);
    g.add(crown,ring);g.userData.rally={crown,ring};return g;
  }
  if(e.kind==='eye'&&e.elevated){
    // A bright iris and gold vanes make the raised, still destructible
    // sensor recognizable against either bank. Keep it inside the hit hull.
    g.add(part('raised-observer-iris',s=>{
      s.round('#143b40',0,.21,0,.26,.27,.26);
      s.ring('#ffcc65',0,.21,0,.35,.35,.35,0,0,0,16);
      s.ring('#ffcc65',0,.21,0,.35,.35,.35,Math.PI/2,0,0,16);
      s.round('#75ffeb',0,.326,0,.16,.09,.16);
      for(const side of [-1,1]){
        s.round('#80ffed',0,.21,side*.106,.174,.155,.08);
        s.ball('#184658',0,.21,side*.147,.07,.10,.025);
        s.rod('#ebc477',[side*.06,.045,0],[side*.154,.17,0],.027,6);
        s.rod('#75e0d5',[side*.154,.19,0],[side*.085,.32,0],.019,6);
      }
    },unlit));
  }
  if(e.kind==='chime')g.rotation.y=-(e.yaw??0);
  if(['smoke','flare','orb'].includes(e.kind)){
    const kind=e.kind;
    g.name='Thrown '+kind;
    g.add(part('grenade-casing-'+kind+(e.team===1?'T':'CT'),s=>{
      utilityTrim(s,kind,e.team);
      if(kind==='smoke'){
        s.cyl('#5c736a',0,0,0,.163,.237,.163,0,0,0,12);
        for(const y of [-.091,.069])s.cyl('#b9c1a1',0,y,0,.169,.021,.169,0,0,0,12);
        s.cyl(dark,0,.134,0,.104,.041,.104);
        s.rod(steel,[.031,.142,0],[.086,.03,0],.021,5);
      }else if(kind==='flare'){
        s.cyl('#c29557',0,0,0,.083,.28,.083,0,0,0,8);
        s.cyl('#e8c68c',0,.093,0,.123,.082,.123);
        for(let i=0;i<3;i++){const a=i*Math.PI*2/3;
          s.wedge('#794929',.064*Math.sin(a),-.09,.064*Math.cos(a),.033,.092,.093,0,a);}
      }else{
        s.round('#554464',0,0,0,.223,.223,.223);
        s.ring('#c6b0db',0,0,0,.232,.232,.232,Math.PI/2);
        s.ring('#8b7599',0,0,0,.215,.215,.215,0,Math.PI/4);
        for(const side of [-1,1])s.wedge('#8f7da2',side*.088,.01,0,.084,.116,.103);
      }
    },metal));
    const lamp=part('grenade-signal-'+kind,s=>{
      if(kind==='flare')s.cone('#fff0a0',0,.18,0,.118,.20,.118);
      else if(kind==='orb'){
        for(let i=0;i<4;i++){const a=i*Math.PI/2;s.ball('#e9a5f9',.106*Math.sin(a),0,.106*Math.cos(a),.052,.053,.052);}
      }else s.ball('#a3d9b4',0,.151,0,.045,.025,.045);
    },unlit);
    g.add(lamp);g.userData.fuseLamp=lamp;return g;
  }
  g.add(part('utility'+e.kind,s=>{
    if(e.kind==='chime'){
      const shaft=2*CHIME.shaftRadius,lamp=2*CHIME.lampRadius;
      for(const x of [-CHIME.halfLength,CHIME.halfLength]){
        s.cyl(steel,x,CHIME.shaftHeight/2,0,shaft,CHIME.shaftHeight,shaft);
        s.ball('#e7a85b',x,CHIME.lampY,0,lamp,lamp,lamp);
      }
      s.rod('#8d8d72',[-CHIME.halfLength,CHIME.wireY,0],[CHIME.halfLength,CHIME.wireY,0],CHIME.wireDiameter);
    }else if(e.kind==='satchel'){
      s.wedge('#71816e',0,.141,0,.430,.260,.292,.03,.19,0,8);
      for(const x of [-.105,.105]){
        s.box('#444e49',x,.144,0,.037,.266,.274);
        s.box('#baaa85',x,.146,-.143,.048,.042,.014);
      }
      s.rod('#48564c',[-.075,.278,0],[-.045,.316,0],.020,6);
      s.rod('#48564c',[-.045,.316,0],[.058,.316,0],.020,6);
      s.rod('#48564c',[.058,.316,0],[.082,.278,0],.020,6);
    }else{
      s.wedge(dark,0,.077,0,.23,.15,.23);
      if(e.kind==='eye'){
        s.cyl('#687c71',0,.137,0,.093,.051,.093,0,0,0,8);
        for(const side of [-1,1])s.rod('#66786c',[side*.032,.07,0],[side*.123,.011,.055],.022,5);
      }else if(e.kind==='echo'){
        for(const side of [-1,1])s.wedge('#92769b',side*.076,.139,0,.057,.126,.050,.10,0,side*.13,5);
      }
      s.ball(e.kind==='eye'?'#65f4dd':'#ffd577',0,.17,0,.11,.10,.11);
    }
  },metal));return g;
}
// The miniature suspended bell echoes the river arch. Its two silk tails
// keep the owning side legible from above as the carriage changes heading.
export function bellStandard(team){
  return part('river-standard-'+team,s=>{
    const silk=team?'#de5b3b':'#18ba9a',edge='#ffd77d',dark='#54371a';
    const z=.51;
    for(const sign of [-1,1]){
      const x=sign*.39;
      s.rod(dark,[x,.86,z],[x,2.26,z],.055,6);
      s.rod(edge,[x,2.26,z],[0,2.51,z],.054,6);
      s.ball(edge,x,2.26,z,.09,.09,.09);
      const top=[x,2.18,z],tip=[x*1.65,1.65,z+.62],fold=[x*1.52,2.13,z+.18];
      s.clothFace(silk,top,tip,fold);
      s.clothFace(edge,fold,tip,[x*1.65,2.11,z+.20]);
    }
    s.rod(edge,[0,2.49,z],[0,2.29,z],.05,6);
    s.wedge('#d99332',0,2.15,z,.37,.36,.37,0,0,0,10);
    s.cyl(silk,0,2.08,z,.37,.07,.37,0,0,0,10);
    s.wedge(edge,0,1.99,z,.53,.095,.53,0,0,0,10);
    s.ball(edge,0,1.91,z,.11,.13,.11);
  },unlit)
}
export function augment(e) {
  const g=new T.Group();
  g.add(part('horn-banner'+e.team,s=>{
    s.rod('#725e41',[0,.8,.15],[0,2.08,.15],.036,6);
    // The pale upper binding follows the fold; the field keeps its faction weave.
    const tint=e.team?'#bd6632':'#328d78',binding=palette(e.team).trim;
    const top=[0,2.04,.15],seam=[0,1.89,.15],bottom=[0,1.62,.15];
    const foldTop=[.44,2.01,.23],foldSeam=[.44,1.86,.23],foldBottom=[.44,1.59,.23];
    const flyTop=[.36,1.96,.72],notch=[.39,1.76,.52],flyBottom=[.36,1.50,.72];
    s.clothFace(binding,top,seam,foldTop);
    s.clothFace(binding,seam,foldSeam,foldTop);
    s.clothFace(tint,seam,bottom,foldSeam);
    s.clothFace(tint,bottom,foldBottom,foldSeam);
    s.clothFace(binding,foldTop,foldSeam,flyTop);
    s.clothFace(tint,foldSeam,notch,flyTop);
    s.clothFace(tint,foldSeam,foldBottom,notch);
    s.clothFace(tint,foldBottom,flyBottom,notch);
  },unlit));return g;
}
export function socketHousing(){return part('socket-cradle',socketCradle,metal);}
export function firstPersonDevice(team){
  return part('interface'+team,s=>{
    s.box(dark,0,0,0,.185,.053,.222);
    s.box('#536461',0,.029,0,.174,.02,.21);
    s.box('#193c35',0,.044,-.024,.136,.013,.119);
    for(let j=0;j<4;j++)s.box(palette(team).trim,-.012*j,.052,-.077+j*.030,.103-.023*j,.006,.009);
    for(let j=0;j<3;j++)s.box(rubber,-.047+j*.047,.044,.082,.035,.013,.024);
    s.cyl('#97a6a0',.068,.07,-.089,.012,.087,.012);
  },metal);
}

export function weaponPlate(id){
  // The rifle and sidearms carry integral markings on their moving parts.
  if(id==='knife')return new T.Group();
  const kind=weaponType(id);
  if(kind==='rifle'||kind==='heavy'||kind==='pistol')return new T.Group();
  const plate=part('held-receiver-'+kind,s=>receiverInlays(s,kind),fieldFinish);
  plate.name='Receiver inlay';return plate;
}
// Distant lane units keep their footprint, crest, shoulder height and weapon class.
export function distantCreep(e){
  return e.type==='siege'?siegeBody(part,e,true):waveBody(part,e,true);
}
export function roleProp(role,team) {
  const p=palette(team);
  return part('held-tool'+role+team,s=>{
    if(role==='scout'){
      s.wedge(p.armor,0,.004,-.028,.124,.042,.115);
      s.round(steel,0,.047,-.036,.095,.085,.086);
      s.cyl(dark,0,.048,-.083,.076,.035,.076,Math.PI/2,0,0,12);
      s.cyl('#75d9bb',0,.048,-.102,.055,.006,.055,Math.PI/2,0,0,12);
      for(const side of [-1,1])s.rod(p.plate,[0,0,0],[side*.071,-.035,-.025],.019);
    }else if(role==='warden'){
      for(const side of [-1,1]){
        s.cyl(p.plate,side*.034,.02,-.027,.039,.18,.039);
        s.cyl('#e4ae6a',side*.034,.10,-.027,.042,.027,.042);
        s.cone(steel,side*.034,-.095,-.027,.034,.061,.034,Math.PI);
      }
    }else if(role==='quartermaster'){
      s.round(p.cloth,0,.006,-.048,.205,.143,.210);
      for(const x of [-.060,.060])s.box(p.plate,x,.015,-.052,.025,.142,.197);
      s.box(p.trim,0,.041,-.144,.069,.033,.009);
      s.rod(p.armor,[-.051,.068,-.050],[.050,.068,-.050],.016);
    }else if(role==='medic'){
      s.cyl('#d7cdb6',0,.017,-.045,.107,.128,.107,0,0,Math.PI/2,12);
      s.cyl(p.armor,0,.017,-.045,.109,.034,.109,0,0,Math.PI/2,12);
      s.box('#c9ba94',.021,-.026,-.095,.085,.016,.090,-.39);
    }else{
      s.wedge(p.armor,0,.015,-.046,.143,.058,.142);
      s.cyl(dark,0,.043,-.046,.102,.010,.102);
      for(let j=0;j<4;j++)s.box(steel,-.031+j*.020,.050,-.046,.007,.004,.069);
      s.ball('#f7b85e',.049,.041,-.009,.014,.013,.017);
    }
  },metal);
}

// Each long segment is unit length along +Y, from joint to joint. The pose
// aligns and scales the segment while keeping the knee pad and boot on their joints.
export function medicLegParts(team,side){
  const p=palette(team),key='medic-treatment-'+team+'-'+side+'-';
  const thigh=part(key+'trousers',s=>{
    s.cyl(p.cloth,0,.5,0,.187,1,.18,0,0,0,8);
    s.box(p.armor,side*.077,.42,0,.064,.28,.13);
    s.box(rubber,0,.58,0,.184,.075,.16);
  });
  const shin=part(key+'gaiter',s=>{
    s.cyl(p.cloth,0,.5,0,.15,1,.137,0,0,0,8);
    s.box(p.armor,side*.018,.67,0,.148,.07,.133);
  });
  const knee=part(key+'knee',s=>{
    s.round(p.armor,0,0,0,.173,.154,.158);
    s.round(p.plate,0,-.008,-.045,.155,.122,.092);
  });
  const boot=part(key+'boot',s=>{
    s.box(rubber,0,-.016,-.032,.168,.145,.244);
    s.box(dark,0,-.077,-.039,.173,.025,.258);
    s.box(p.armor,0,.018,-.073,.135,.026,.13,-.12);
  });
  thigh.name='Medic thigh';shin.name='Medic shin';knee.name='Medic knee pad';boot.name='Medic boot';
  return {thigh,shin,knee,boot,side};
}
// The ordinary torso and its working-arm variant share the same vertex buffer.
// Only the six resting arm segments are removed when the hands carry a device.
const workingTorsos=new WeakMap();
export function operatorWorkingTorso(body,working){
  const rest=body.userData.restTorso??=body.geometry,span=rest.userData.restingArms;
  if(!working||!span){body.geometry=rest;return;}
  if(!workingTorsos.has(rest)){
    const geometry=new T.BufferGeometry(),source=rest.index.array;
    for(const [key,a] of Object.entries(rest.attributes))geometry.setAttribute(key,a);
    const visible=new source.constructor(source.length-(span[1]-span[0]));
    visible.set(source.subarray(0,span[0]));visible.set(source.subarray(span[1]),span[0]);
    geometry.setIndex(new T.BufferAttribute(visible,1));geometry.boundingSphere=rest.boundingSphere;
    workingTorsos.set(rest,geometry);
  }
  body.geometry=workingTorsos.get(rest);
}
export function poseOperatorGrip(model,team,item,hold,working,role){
  const active=!!item;
  let rig=model.userData.rifleArms;
  if(!rig){
    if(!active)return;
    rig=role==='quartermaster'?quartermasterArms(team,model.userData.carrierDetail,smallRenderer||!model.userData.carrierDetail):
      scoutRifleArms(team,palette(team),Sculpt,fieldWeave);
    model.add(rig);model.userData.rifleArms=rig;
    model.addEventListener('removed',()=>rig.skeleton.dispose());
  }
  operatorWorkingTorso(model.children[0],active||working);
  rig.visible=active;
  if(active&&(rig.userData.item!==item||rig.userData.pitch!==item.rotation.x||rig.userData.rise!==item.position.y||rig.userData.roll!==item.rotation.z||rig.userData.hold!==hold)){
    alignScoutGrip(rig,item,hold,role);
    rig.userData.item=item;
    rig.userData.pitch=item.rotation.x;rig.userData.rise=item.position.y;rig.userData.roll=item.rotation.z;
    rig.userData.hold=hold;
  }
}
export function workingLimb(team,segment){
  if(segment==='dressingWrap')return part('lit-dressing-wrap',s=>{
    s.box('#194647',0,.024,.038,.051,.006,.039,.12);
    s.box('#c3fff0',0,.028,.038,.009,.004,.028,.12);
    s.box('#c3fff0',0,.028,.038,.028,.004,.009,.12);
  },unlit);
  if(segment==='glove')return part('working-glove-'+team,s=>interactionGlove(s,team),handWeave);
  return part('working-sleeve-'+segment+team,s=>interactionSleeve(s,team,segment==='upper'),handWeave);
}
export function contactProp(kind,team){
  const c=palette(team);
  if(kind==='plant'||kind==='defuse')return firstPersonDevice(team);
  if(kind==='aegis')return part('aegis-retrieval-brace',s=>{
    // Two open jaws face the actual dropped reward until the authority grants it.
    s.box(c.plate,0,-.006,.044,.14,.025,.036);
    for(const side of [-1,1]){
      s.rod(steel,[side*.057,.004,.045],[side*.069,.022,-.045],.023,6);
      s.rod(alloy,[side*.069,.022,-.045],[side*.038,.033,-.069],.019,6);
      s.box(c.trim,side*.059,.021,.026,.018,.007,.027);
    }
  },metal);
  return part('gate-resonator-'+team,s=>{
    s.cyl(c.plate,0,.002,0,.154,.036,.154,0,0,0,8);
    s.ring('#9f8e6e',0,.025,0,.166,.166,.166,Math.PI/2,0,0,12);
    for(let i=0;i<3;i++){
      const a=i*TAU/3;
      s.rod(c.armor,[Math.cos(a)*.063,.021,Math.sin(a)*.063],[Math.cos(a)*.045,.095,Math.sin(a)*.045],.018,5);
    }
    s.ball('#80dbce',0,.046,0,.039,.071,.039);
  },metal);
}
