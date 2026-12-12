import * as T from 'three';
import {stanceShoulder,stanceElbow} from './field-stance.js';
import {sculptScoutCarry} from './scout-carry-gloves.js';

// The Scout's glass, field collar and sling are baked into the existing torso draw.
export function scoutKit(s, team, detailed, fieldMask=false) {
  const dire = team === 1;
  const shell = dire ? '#7e5141' : '#5e716a';
  const mantle = dire ? '#b39066' : '#4b8077';
  const fold = dire ? '#8a6851' : '#335f59';
  const binding = dire ? '#bd9463' : '#95aaa0';
  const glass = dire ? '#e0b474' : '#9fcec1';
  const dark = '#273436';

  // A sloping collar broadens at the clavicles. Its two open ends leave the
  // chest rig and pack insignia visible from either side of the soldier.
  const hem = [
    [-.112,1.535,-.081], [-.195,1.419,-.128], [-.079,1.326,-.178],
    [.102,1.524,-.085], [.201,1.415,-.125], [.103,1.380,-.161],
    [-.111,1.544,.075], [-.215,1.432,.082], [-.151,1.368,.205],
    [.108,1.540,.064], [.224,1.428,.091], [.148,1.389,.190],
  ];
  const panel = (c,a,b,d) => s.clothFace(c,hem[a],hem[b],hem[d]);
  panel(mantle,0,1,2); panel(fold,0,2,3);
  panel(mantle,3,2,5); panel(fold,3,5,4);
  panel(fold,0,6,7); panel(mantle,0,7,1);
  panel(fold,3,9,10); panel(mantle,3,10,4);
  panel(mantle,6,7,8); panel(fold,6,8,9);
  panel(mantle,9,8,11); panel(fold,9,11,10);

  if (dire) {
    // Wrapped canvas lobes follow the helmet shell. The seam stays visible
    // as a broad band at lane distance, even against the pale river bank.
    s.wedge('#79584a',0,1.724,.006,.31,.135,.313,-.09,.16,.036,8);
    s.wedge('#ac845d',0,1.697,-.001,.307,.058,.32,.072,-.13,-.08,8);
    // A wrapped, low brow and asymmetric scarf knot.
    s.cyl(shell,0,1.680,0,.302,.054,.303,.045,0,.065,8);
    s.clothFace(binding,[.104,1.669,.085],[.151,1.623,.065],[.123,1.559,.125]);
    s.clothFace(mantle,[.104,1.669,.085],[.123,1.559,.125],[.097,1.607,.143]);
  } else {
    // A flared sallet rim and two steel brow guards.
    s.wedge('#73857b',0,1.736,0,.272,.108,.288,-.09,.17,0,8);
    s.wedge(shell,0,1.695,-.009,.333,.078,.329,.055,Math.PI/8,0,8);
    if(!fieldMask)for (const side of [-1,1]) {
      s.box(binding,side*.093,1.674,-.128,.088,.018,.024,0,side*.40,-side*.12);
    }
  }

  // Both Scouts carry a single projecting optic with a recessed glass disk.
  s.cyl(dark,.058,1.657,-.142,.097,.076,.097,Math.PI/2,0,0,8);
  if(!fieldMask){
    s.cyl(binding,.058,1.657,-.184,.088,.014,.088,Math.PI/2,0,0,8);
    s.cyl(glass,.058,1.657,-.194,.060,.008,.060,Math.PI/2,0,0,8);
  }
  // Quilted pack cover with a contrasting flap, visible from behind a wave.
  s.wedge(fold,0,1.33,.219,.306,.150,.140,-.10,Math.PI/8,0,8);
  s.box(binding,-.061,1.322,.282,.040,.061,.012,-.10);
  s.box(binding,.061,1.322,.282,.040,.061,.012,-.10);
  if (detailed) {
    if(!fieldMask)s.box('#d0d7c7',.043,1.671,-.199,.018,.007,.003,0,0,.55);
    s.rod(binding,hem[1],hem[2],.012,4);
    s.rod(binding,hem[8],hem[11],.012,4);
    s.rod(dark,[-.122,1.420,-.158],[.156,1.055,-.200],.037,5);
    s.box(binding,.015,1.233,-.182,.052,.031,.020,-.08,0,.62);
  }
}

// Sculpt the gaiter, flexed knee and rolled trouser cuff around the existing
// hip pivots. CT wears a plated greave; T wears wrapped canvas puttees.
export function scoutLeg(s, team, side, detailed) {
  const cloth = team===1 ? '#99765d' : '#698177';
  const shade = team===1 ? '#694f41' : '#485d56';
  const leather = team===1 ? '#604d43' : '#3c4946';
  const edge = team===1 ? '#b89c6c' : '#95a198';
  const rubber = '#283231';
  const kneeZ = side===-1 ? -.047 : -.007;
  const heelZ = side===-1 ? -.008 : .041;
  s.wedge(cloth,side*.005,-.185,-.003,.216,.438,.194,.07,0,side*.035,7);
  s.cyl(shade,side*.011,-.101,.012,.214,.039,.195,.06,0,side*.08,7);
  s.wedge(shade,side*.014,-.535,heelZ,.158,.287,.155,-.12,0,0,7);
  s.ball(leather,side*.014,-.398,kneeZ,.187,.175,.182);
  s.wedge(cloth,side*.013,-.358,kneeZ-.012,.195,.092,.161,.19,.12,0,7);
  s.wedge(leather,side*.016,-.690,heelZ,.174,.249,.157,-.06,.17,0,7);
  // These oriented octagonal soles follow the ground plane without squared toes.
  s.cyl(rubber,side*.022,-.865,heelZ-.038,.181,.081,.288,0,side*.065,0,8);
  s.wedge(leather,side*.021,-.802,heelZ-.047,.179,.11,.284,.15,side*.065,0,8);
  if (detailed) {
    s.box(shade,side*.081,-.174,.014,.077,.146,.136,.06,0,-side*.06);
    s.wedge(team===1?shade:'#6c7975',side*.014,-.418,kneeZ-.080,.132,.115,.064,.15,0,0,6);
    for(const y of [-.57,-.69]) {
      s.cyl(team===1?edge:rubber,side*.014,y,heelZ,.177,.032,.160,-.085,0,side*.05,7);
    }
    s.box(shade,side*.02,-.806,heelZ-.098,.106,.019,.057,.22,side*.065);
  }
}

// Beveled side profile of the service magazine, seated and withdrawn alike.
export function serviceMagazine(s, team) {
  const finish = team===1?'#755348':'#566962';
  const rim = team===1?'#bd9874':'#9caaa1';
  const profile = [
    [-.043,-.189],[-.043,-.132],[-.070,-.122],[-.137,-.117],
    [-.195,-.134],[-.213,-.153],[-.216,-.213],[-.193,-.218],[-.123,-.196],
  ];
  for(const side of [-1,1]){
    const center=[side*.031,-.139,-.165];
    for(let i=0;i<profile.length;i++){
      const [y,z]=profile[i],[ny,nz]=profile[(i+1)%profile.length];
      const a=[side*.031,y,z], b=[side*.031,ny,nz];
      s.clothFace(finish,center,a,b);
      if(side===-1){
        s.clothFace('#38403e',a,b,[.031,ny,nz]);
        s.clothFace('#38403e',a,[.031,ny,nz],[.031,y,z]);
      }
    }
    for(const z of [-.147,-.174]){
      s.rod('#323c39',[side*.032,-.08,z],[side*.032,-.143,z-.003],.009,5);
      s.rod('#323c39',[side*.032,-.143,z-.003],[side*.032,-.187,z-.018],.009,5);
    }
    s.box(rim,side*.032,-.163,-.159,.004,.008,.017,-.22);
  }
  s.box('#343d3b',0,-.208,-.18,.072,.022,.095,-.18);
  s.box('#272e2d',0,-.045,-.159,.052,.015,.062);
  s.cyl('#b79c69',0,-.039,-.159,.020,.049,.021,Math.PI/2,0,0,8);
}

const armSurfaces = new Map(),carrySurfaces=new Map();
let carryMaterial;
const up = new T.Vector3(0,1,0);
const shoulder = new T.Vector3(), elbow = new T.Vector3(), wrist = new T.Vector3();
const twoHandedFirearms = new Set(['smg','rifle','carbine','scatter','support','marksman']);
const direction = new T.Vector3();

// Six rigidly weighted bones keep both hands on the moving rifle in one draw.
// Each sleeve is modeled along local +Y; its length comes from the two joints.
export function scoutRifleArms(team, palette, Sculpt, material) {
  if (!armSurfaces.has(team)) {
    const s = new Sculpt(), skin = [];
    function finishBone(bone) {
      while (skin.length / 4 < s.vertices.length / 11) skin.push(bone,0,0,0);
    }
    for (const side of [-1,1]) {
      const base = side===-1 ? 0 : 3;
      s.wedge(palette.cloth,0,.50,0,.152,1,.147,0,0,Math.PI,7);
      s.wedge(palette.armor,0,.17,.005,.175,.32,.168,0,0,0,7);
      finishBone(base);
      s.wedge(palette.cloth,0,.50,0,.119,1,.118,0,0,Math.PI,7);
      s.cyl(palette.armor,0,.77,0,.119,.25,.117,0,0,0,7);
      s.cyl(palette.trim,0,.78,0,.12,.041,.118,0,0,0,7);
      finishBone(base+1);
      s.ball('#353a36',0,0,.010,.103,.087,.114);
      s.box(palette.armor,side*.029,.023,.01,.036,.034,.079,.1,0,-side*.22);
      s.ball('#575e50',-side*.031,.02,-.016,.061,.046,.058);
      finishBone(base+2);
    }
    const geometry = s.geometry(), weights = new Float32Array(skin.length);
    for(let i=0;i<weights.length;i+=4) weights[i]=1;
    geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(skin,4));
    geometry.setAttribute('skinWeight',new T.BufferAttribute(weights,4));
    armSurfaces.set(team,geometry);
  }
  const rig = new T.SkinnedMesh(armSurfaces.get(team),material);
  rig.userData.carrySource={team,Sculpt,material,original:rig.geometry};
  const bones = Array.from({length:6},()=>new T.Bone());
  rig.add(...bones);
  rig.bind(new T.Skeleton(bones));
  rig.boundingSphere = new T.Sphere(new T.Vector3(0,1.22,-.20),.85);
  rig.name='Operator equipment grip';
  return rig;
}

function placeSegment(bone, start, end) {
  const length = direction.subVectors(end,start).length();
  bone.position.copy(start);
  bone.quaternion.setFromUnitVectors(up,direction.multiplyScalar(1/length));
  bone.scale.y=length;
}

function chooseScoutCarry(rig,gun,hold){
  const source=rig.userData.carrySource;
  if(!source)return;
  const {team,Sculpt,material,original}=source;
  if(hold!=='rifle'){rig.geometry=original;rig.material=material;return;}
  // The distant service model is a single mesh. The lower near tier retains
  // its group and uses the diffuse material chosen by the shipping renderer.
  const reduced=gun.isMesh===true || gun.children[0]?.material?.isMeshLambertMaterial===true;
  const key=team+'/'+reduced;
  if(!carrySurfaces.has(key)){
    const carry=new Sculpt(),weights=[],ids=[];
    sculptScoutCarry(carry,team,reduced,bone=>{
      while(ids.length/4<carry.vertices.length/11){ids.push(bone,0,0,0);weights.push(1,0,0,0);}
    });
    const g=carry.geometry();
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(ids,4));
    g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
    carrySurfaces.set(key,g);
  }
  if(!carryMaterial){
    carryMaterial=material.clone();carryMaterial.flatShading=false;carryMaterial.name='Scout / canvas and glove leather';
  }
  rig.geometry=carrySurfaces.get(key);rig.material=carryMaterial;
}

export function alignScoutGrip(rig, gun, hold='rifle', role='scout') {
  if(role==='scout')chooseScoutCarry(rig,gun,hold);
  gun.updateMatrix();
  const bones = rig.skeleton.bones;
  const fieldCarry = twoHandedFirearms.has(hold);
  for (const side of [-1,1]) {
    const base = side===-1 ? 0 : 3;
    shoulder.set(side*.221,1.395,.006);
    stanceShoulder(shoulder,role);
    const short=hold==='pistol'||hold==='heavy';
    if(hold==='knife'){
      if(side===1)wrist.set(.040,-.084,.041);
      else wrist.set(-.29,-.034,.12);
    }else if(hold==='tool'){
      const wide=role==='quartermaster';
      wrist.set(side*(wide?.072:.043),-.019,side===1?.016:-.052);
    }else if(side===1)wrist.set(.026,-.084,.031);
    else wrist.set(-.035,short?-.070:-.019,short?-.027:hold==='smg'?-.248:-.321);
    wrist.applyMatrix4(gun.matrix);
    elbow.copy(shoulder).lerp(wrist,.52);
    elbow.x+=side*(role==='warden'?.129:role==='trickster'?.082:.108);
    elbow.y-=side===-1?.100:.137;
    elbow.z+=.041;
    if(fieldCarry)stanceElbow(elbow,role,side);
    placeSegment(bones[base],shoulder,elbow);
    placeSegment(bones[base+1],elbow,wrist);
    bones[base+2].position.copy(wrist);
    bones[base+2].quaternion.copy(gun.quaternion);
  }
}
