// Both hands remain attached to their original viewmodel roots. The finger
// sections follow a closed grasp on one hand and a relaxed spread on the other.
import {Color, Euler, Group, Quaternion, Vector3} from 'three';

const palettes=[
  {canvas:'#295667',fold:'#192a38',hem:'#59c5bf', leather:'#626260',palm:'#22242b',welt:'#dfb97c', pad:'#293f47'},
  {canvas:'#833f37',fold:'#382833',hem:'#f0804b', leather:'#745e50',palm:'#271f27',welt:'#e3af6d', pad:'#44343b'}
];
const colors=new Map();
function pigment(name){
  if(!colors.has(name))colors.set(name,new Color(name));
  return colors.get(name);
}

// The first two axes are the broad face of the component and its edge.
function sweep(s,rows,guide,sides,power=.87){
  const at=rows.map(r=>new Vector3(...r.slice(0,3))),offset=s.vertices.length/11;
  let v=0;
  for(let j=0;j<rows.length;j++){
    if(j)v+=at[j].distanceTo(at[j-1]);
    const dir=at[Math.min(rows.length-1,j+1)].clone().sub(at[Math.max(j-1,0)]).normalize();
    const face=new Vector3(...guide);
    face.addScaledVector(dir,-face.dot(dir));
    if(face.lengthSq()<.012)face.set(1,0,0).addScaledVector(dir,-dir.x);
    face.normalize();
    const edge=dir.clone().cross(face).normalize(),[,,,width,height,ink]=rows[j];
    const tint=pigment(ink);
    for(let i=0;i<=sides;i++){
      const theta=i*2*Math.PI/sides,c=Math.cos(theta),d=Math.sin(theta);
      const x=Math.sign(c)*Math.pow(Math.abs(c),power)*width,y=Math.sign(d)*Math.pow(Math.abs(d),power)*height;
      const p=at[j].clone().addScaledVector(face,x).addScaledVector(edge,y);
      const n=face.clone().multiplyScalar(c/width).addScaledVector(edge,d/height).normalize();
      s.vertices.push(p.x,p.y,p.z,n.x,n.y,n.z,tint.r,tint.g,tint.b,i/sides*1.85,v*11);
      if(j&&i){const hi=offset+j*(sides+1)+i,lo=hi-sides-1;s.indices.push(lo-1,lo,hi,lo-1,hi,hi-1);}
    }
  }
  // A closed cap is essential when the hand rolls away from the camera.
  for(const j of [0,rows.length-1]){
    const center=s.vertices.length/11,ink=pigment(rows[j][5]);
    const normal=at[j].clone().sub(at[j===0?1:j-1]).normalize();
    const a=offset+j*(sides+1);
    s.vertices.push(...at[j].toArray(),...normal.toArray(),ink.r,ink.g,ink.b,.5,.5);
    for(let k=0;k<sides;k++)s.indices.push(center,a+k+(j?0:1),a+k+(j?1:0));
  }
}

function jacket(s,p,root,wrist,side){
  const a=new Vector3(...root),b=new Vector3(...wrist),rows=[];
  for(const [t,rx,ry,c,turn] of [
    [0,.071,.069,p.canvas,.002],[.19,.069,.064,p.canvas,.002],[.29,.070,.065,p.hem,-.002],
    [.35,.063,.059,p.fold,-.004],[.43,.066,.060,p.canvas,.004],[.49,.058,.054,p.fold,.004],
    [.59,.063,.058,p.canvas,.003],[.71,.051,.048,p.canvas,-.002],[.735,.052,.047,p.fold,-.002],
    [.759,.052,.047,p.pad,-.001],[.774,.052,.047,p.welt,-.001],[.81,.048,.045,p.pad,0],[.862,.046,.042,p.pad,0],
    [.878,.044,.040,p.hem,0],[.91,.039,.036,p.palm,0],[.962,.034,.032,p.palm,0],[1.027,.032,.027,p.leather,0]]){
    const q=a.clone().lerp(b,t);q.x+=side*turn;
    rows.push([...q.toArray(),rx,ry,c]);
  }
  sweep(s,rows,[1,0,0],14);
}

function finger(s,path,guide,r,p){
  const rows=path.map((v,i)=>[...v,r*[.72,1,.88,.88,.68,.14][i],r*[.65,.85,.81,.79,.63,.14][i],i===0?p.palm:i===2?p.pad:i>=4?p.palm:p.leather]);
  sweep(s,rows,guide,9);
}

export function bladeGlove(s,team,side){
  const p=palettes[team===1?1:0],open=side<0;
  const wrist=open?[-.255,-.104,-.089]:[.043,-.083,.045];
  if(open)jacket(s,p,[-.352,-.28,.19],wrist,side);
  const [x,y,z]=wrist;
  if(open){
    const rows=[
      [0,-.019,.039,.024,.021,p.palm],[0,-.010,.026,.035,.025,p.leather],
      [-.004,0,.006,.04,.023,p.leather],[-.006,.010,-.019,.044,.020,p.leather],
      [-.003,.011,-.037,.038,.016,p.palm],[-.001,.012,-.046,.019,.009,p.palm]
    ];
    sweep(s,rows.map(([a,b,c,...v])=>[x+a,y+b,z+c,...v]),[1,0,0],14);
    for(let i=0;i<4;i++){
      const off=(i-1.5)*.02,len=[.058,.082,.091,.079][i];
      const path=[[off,.009,-.026],[off,.018,-.040],[off*1.16,.019+i*.002,-.040-len*.32],
        [off*1.25,.012-i*.0015,-.040-len*.69],[off*1.28,-.009-i*.003,-.040-len*.86],
        [off*1.26,-.021-i*.003,-.040-len*.9]];
      finger(s,path.map(([a,b,c])=>[x+a,y+b,z+c]),[1,0,0],.0092,p);
    }
    // A raised, articulated pad follows the knuckle arch. The double row
    // along the thumb changes from canvas facing to worn leather.
    sweep(s,[[x-.004,y+.016,z+.013,.022,.004,p.pad],
      [x-.005,y+.022,z+.008,.035,.006,p.pad],
      [x-.006,y+.029,z-.014,.037,.006,p.pad],
      [x-.005,y+.028,z-.025,.033,.003,p.welt]],[1,0,0],12,.68);
    for(let i=0;i<4;i++){
      const dx=(i-1.5)*.018;
      sweep(s,[[x+dx,y+.026,z-.012,.005,.002,p.fold],
        [x+dx,y+.032,z-.022,.0075,.006,p.leather],
        [x+dx,y+.03,z-.031,.007,.005,p.leather],
        [x+dx,y+.023,z-.039,.005,.004,p.pad]],[1,0,0],8,.72);
    }
    finger(s,[[.022,-.005,.012],[.034,.007,0],[.048,.008,-.015],[.057,.006,-.030],[.060,-.001,-.044],[.058,-.004,-.047]].map(([a,b,c])=>[x+a,y+b,z+c]),[0,1,0],.012,p);
  }else{
    const rows=[
      [.061,-.110,.086,.002,.002,p.palm],[.060,-.105,.081,.015,.017,p.palm],
      [.058,-.099,.074,.023,.025,p.palm],[.052,-.091,.063,.032,.030,p.leather],
      [.048,-.078,.041,.036,.028,p.leather],[.044,-.064,.013,.037,.025,p.leather],[.041,-.054,-.010,.032,.022,p.palm],
      [.035,-.051,-.019,.021,.014,p.palm],[.030,-.048,-.023,.004,.004,p.palm]
    ];
    sweep(s,rows,[0,1,0],14);
    for(let i=0;i<4;i++){
      // Stack the fingers perpendicular to the tilted tang. Distal pads
      // curl back underneath the scales while the knuckles remain visible.
      const t=.76-.139*i, cx=.021-.005*t, cy=-.116+.086*t, cz=.095-.154*t;
      const path=[[.031,-.006],[.028,.013],[.013,.021],[-.008,.020],[-.017,.005],[-.013,-.008]];
      finger(s,path.map(([u,v])=>[cx+u,cy+.874*v,cz+.486*v]),[0,-.49,.87],.0132-.00065*i,p);
    }
    finger(s,[[.061,-.073,.048],[.061,-.052,.026],[.051,-.038,.008],[.037,-.028,-.007],[.017,-.029,-.020],[.004,-.036,-.024]],[0,0,1],.014,p);
  }
  // A narrow leather saddle follows the metacarpals; three separated ridges
  // let the joint axes read in shade without turning them into square blocks.
  for(let k=0;k<3;k++){
    const u=(k-1)*.016;
    const rows=open?[[x+u*.65,y+.015,z+.017],[x+u,y+.022,z-.001],[x+u*1.08,y+.027,z-.021],[x+u,y+.025,z-.031]]:
      [[.061,-.094,.066+u],[.068,-.080,.047+u],[.067,-.068,.026+u],[.061,-.062,.018+u]];
    sweep(s,rows.map((pt,i)=>[...pt,i===1||i===2?.0055:.002,.0023,i===1?p.welt:p.pad]),[1,0,0],6);
  }
}

// Coordinates below are in the held model, before camera bob or presentation offset.
const shoulder=new Vector3(.215,-.025,.36);
const palmRest=new Vector3(.043,-.083,.045);
// Carry the knife out in front of the ribs. The elbow keeps a bend at
// full reach and can draw back without the wrist disappearing below the belt.
const readyWrist=new Vector3(.016,.045,-.053);
const upArm=.294, forearm=.278;
const pole=new Vector3(.55,-.75,1).normalize(), sleeveAxis=new Vector3(0,0,-1);
const reach=new Vector3(), bend=new Vector3(), elbow=new Vector3(), foreDirection=new Vector3();
const foreRest=new Vector3(), handEuler=new Euler(), handTurn=new Quaternion();
// The guard sleeve pivots around its proximal seam as the palm clears the
// striking arm. This anchor is the fitted rest position in held-model space.
const guardRoot=new Vector3(-.352,-.28,.19), rotatedRoot=new Vector3();
const guardAnchor=guardRoot.clone().applyEuler(new Euler(.045,-.11,.075)).add(new Vector3(-.022,-.008,.006));

function locateElbow(wrist){
  reach.subVectors(wrist,shoulder);
  // Running and reaching can coincide. Decelerate through the final few
  // centimetres before extension so the elbow never snaps or opens a seam.
  const requested=reach.length(),edge=upArm+forearm-.039;
  const distance=requested<=edge?requested:edge+.038*Math.tanh((requested-edge)/.038);
  reach.divideScalar(requested);
  if(distance<requested)wrist.copy(shoulder).addScaledVector(reach,distance);
  bend.copy(pole).addScaledVector(reach,-pole.dot(reach)).normalize();
  const along=(upArm*upArm-forearm*forearm+distance*distance)/(2*distance);
  elbow.copy(shoulder).addScaledVector(reach,along)
    .addScaledVector(bend,Math.sqrt(Math.max(0,upArm*upArm-along*along)));
  foreDirection.subVectors(wrist,elbow).normalize();
}
locateElbow(readyWrist);
foreRest.copy(foreDirection);

function sleeve(s,p,isUpper){
  const length=isUpper?upArm:forearm;
  // An overlapping elbow gusset, a broad outer forearm, and a tapered cuff.
  // Each section is rigid between joints, retaining its original weave scale.
  const rings=isUpper?[
    [-.03,.070,.067,p.canvas],[.34,.068,.063,p.canvas],[.67,.063,.059,p.canvas],
    [.76,.059,.052,p.fold],[.81,.061,.055,p.canvas],[.95,.056,.050,p.canvas],[1.09,.048,.045,p.fold]
  ]:[
    [-.13,.046,.045,p.fold],[-.04,.054,.049,p.canvas],[.10,.058,.055,p.canvas],
    [.27,.055,.052,p.canvas],[.39,.052,.050,p.fold],[.42,.054,.050,p.canvas],
    [.49,.053,.049,p.canvas],[.525,.050,.044,p.fold],[.579,.051,.046,p.canvas],
    [.66,.049,.045,p.canvas],[.73,.045,.042,p.fold],[.745,.046,.042,p.hem],
    [.769,.047,.042,p.pad],[.824,.046,.041,p.pad],[.842,.046,.041,p.welt],
    [.862,.046,.042,p.pad],[.89,.042,.039,p.pad],[.914,.039,.036,p.palm],
    [.96,.034,.032,p.palm],[1.015,.033,.029,p.leather]
  ];
  sweep(s,rings.map(([t,w,h,ink])=>[0,0,-length*t,w,h,ink]),[1,0,0],12);
}

export function makeKnifeHands(team,part,material){
  const rig=new Group(),grip=new Group(),p=palettes[team===1?1:0];
  rig.name='Knife hands';grip.name='Knife wrist';
  const off=part('knife-offhand-'+team,s=>bladeGlove(s,team,-1),material);
  const hand=part('knife-grasp-'+team,s=>bladeGlove(s,team,1),material);
  const upper=part('knife-upper-'+team,s=>sleeve(s,p,true),material);
  const fore=part('knife-sleeve-'+team,s=>sleeve(s,p,false),material);
  off.name='Guard glove';hand.name='Knife glove';upper.name='Knife upper sleeve';fore.name='Knife forearm';
  hand.position.copy(palmRest).negate();
  grip.add(hand);rig.add(off,upper,fore,grip);
  grip.userData.upper=upper;grip.userData.fore=fore;grip.userData.guard=off;
  rig.userData.grip=grip;
  poseKnifeArm(grip,0,0,0,0);
  return rig;
}

export function fitKnifeToGrip(weapon,grip){
  weapon.position.copy(palmRest).negate();
  grip.add(weapon);
}

export function poseKnifeArm(grip,pull,sweep,recoil,draw,recover=0,phase=0,gait=0){
  // The wrists trail the same measured step in opposition. The elbow is
  // solved again after this displacement, so both sleeve lengths stay fixed.
  const sway=Math.sin(phase)*gait,lift=Math.sin(phase*2-.5)*gait;
  const {upper,fore,guard}=grip.userData;
  grip.position.set(
    readyWrist.x+.007*sway+.020*pull-.108*sweep+.022*recoil+.021*draw+.016*recover,
    readyWrist.y+.005*lift+.009*pull+.024*sweep-.012*recoil-.037*draw-.033*recover,
    readyWrist.z+.018*sway+.016*pull-.071*sweep+.016*recoil+.038*draw+.026*recover
  );
  locateElbow(grip.position);
  upper.position.copy(shoulder);
  upper.quaternion.setFromUnitVectors(sleeveAxis,bend.subVectors(elbow,shoulder).normalize());
  fore.position.copy(elbow);
  fore.quaternion.setFromUnitVectors(sleeveAxis,foreDirection);
  // Rotate the whole grip with the forearm first. Only a small articulation
  // remains at the wrist; the fitted fingers, tang and blade move together.
  // Cant the steel above the thumb in guard. After the cut, the elbow
  // folds and the wrist turns back under the outbound track.
  handEuler.set(-.32+.06*pull-.14*sweep+.52*draw-.14*recover,
    -.24-.08*pull+.33*sweep-.10*draw-.13*recover,.08+.11*pull-.34*sweep+.12*recoil+.08*draw+.24*recover);
  grip.quaternion.setFromUnitVectors(foreRest,foreDirection).multiply(handTurn.setFromEuler(handEuler));
  guard.rotation.set(.25+.12*pull-.16*sweep+.06*draw+.11*recover,
    -.27+.13*sweep-.08*recover, .315+.12*sweep-.07*recover+.04*sway);
  guard.position.copy(guardAnchor).sub(rotatedRoot.copy(guardRoot).applyQuaternion(guard.quaternion));
  guard.position.x-=.031+.009*sway;guard.position.y-=.021-.008*lift;
  guard.position.z-=.058+.019*sway;
}

// Interaction cuffs have a +Y longitudinal axis. The rig scales only this
// axis, retaining the cloth thickness through an elbow bend or a reach.
export function interactionSleeve(s,team,upper){
  const p=palettes[team];
  const rings=upper?[
    [-.08,.069,p.fold],[.16,.073,p.canvas],[.26,.068,p.canvas],[.28,.07,p.hem],
    [.31,.071,p.fold],[.47,.068,p.canvas],[.57,.066,p.canvas],[.65,.061,p.fold],
    [.72,.068,p.canvas],[.83,.063,p.canvas],[.94,.057,p.fold],[1.1,.049,p.fold]
  ]:[
    [-.14,.044,p.fold],[-.06,.052,p.canvas],[.02,.055,p.canvas],[.15,.057,p.canvas],
    [.21,.054,p.fold],[.25,.056,p.canvas],[.31,.052,p.canvas],[.41,.051,p.canvas],
    [.46,.049,p.fold],[.52,.05,p.canvas],[.63,.046,p.canvas],[.71,.043,p.canvas],
    [.727,.044,p.fold],[.75,.045,p.hem],[.778,.045,p.pad],[.80,.045,p.pad],
    [.819,.045,p.welt],[.84,.045,p.pad],[.889,.043,p.pad],[.92,.038,p.palm],
    [.99,.032,p.palm],[1.07,.028,p.leather]
  ];
  const a=s.vertices.length;
  sweep(s,rings.map(([t,r,ink])=>[0,t,0,r,r*.94,ink]),[1,0,0],16);
  // UV density is in metres, even though the section itself is parametric.
  for(let i=a;i<s.vertices.length;i+=11)s.vertices[i+10]*=.19;
}

export const wristSocket=[0,-.014,.078];
export function interactionGlove(s,team){
  const p=palettes[team];
  sweep(s,[
    [0,-.014,.095,.026,.023,p.palm],[0,-.014,.078,.032,.026,p.palm],
    [0,-.011,.061,.034,.026,p.leather],[0,-.005,.036,.042,.025,p.leather],
    [0,-.004,.013,.044,.022,p.leather],[0,-.006,-.005,.038,.019,p.palm],
    [0,-.006,-.011,.029,.011,p.palm]
  ],[1,0,0],14);
  sweep(s,[[0,.011,.067,.026,.003,p.pad],[0,.016,.057,.03,.005,p.pad],
    [0,.018,.029,.035,.006,p.pad],[0,.016,.016,.031,.002,p.welt]],[1,0,0],12,.63);
  for(let i=0;i<4;i++){
    const x=(i-1.5)*.0195,curl=[.051,.056,.052,.044][i];
    finger(s,[[x,.001,.014],[x,.002,.002],[x*1.04,-.002,-.014],
      [x*1.03,-.014,-curl*.64],[x*.98,-.032,-curl*.74],[x*.86,-.045,-curl*.62]],
      [1,0,0],.011-i*.00057,p);
    sweep(s,[[x,.018,.025,.005,.003,p.pad],[x,.019,.012,.008,.006,p.leather],
      [x,.015,.001,.008,.005,p.leather],[x,.009,-.007,.005,.002,p.palm]],[1,0,0],7);
  }
  finger(s,[[-.022,-.013,.058],[-.034,-.014,.049],[-.044,-.017,.037],
    [-.051,-.021,.018],[-.048,-.022,.005],[-.042,-.023,0]],[0,1,0],.014,p);
}
