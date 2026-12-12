import {Color,Float32BufferAttribute,Matrix4} from 'three';
import {applyMarshPigment,writeMarshSkinUv} from './marsh-markings.js';

// A bullfrog's jaws are wider than its shoulders. The lip, gular sac and
// folded hind limbs have separate deformation regions on a single skin.
const skin='#607e62',ridge='#c3b874',sac='#c39858';
const clamp=(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n));
const flank=['#627d53','#719063'];
const dorsalDark=new Color('#53755b'),dorsalLight=new Color('#95a876');
const templeDark=new Color('#394b3f'),templeBronze=new Color('#897a50');
const foldPigment=new Color('#ccbf80'),dorsalInk=new Color();
function paintBack(s,first,face){
  for(let j=first;j<s.vertices.length;j+=11){
    const x=Math.abs(s.vertices[j]),z=s.vertices[j+2],nx=Math.abs(s.vertices[j+3]),ny=s.vertices[j+4];
    if(ny<-.3)continue;
    // Bullfrogs carry pale folds behind the eyes. Paint them across the
    // existing shoulder/back faces so the marking follows each animal's pose.
    const fleck=.38+.23*Math.sin(x*17+z*2.5)+.23*Math.sin(z*8+x*3-.7)+.13*Math.cos(x*26-z*12);
    const foldX=.345-.22*Math.max(z,0)+.024*Math.sin(7*z);
    const fold=clamp(1-Math.abs(x-foldX)/.12)*clamp((ny+.10)/.88);
    dorsalInk.copy(dorsalDark).lerp(dorsalLight,clamp(fleck+.12*ny-.08*nx));
    dorsalInk.lerp(foldPigment,fold*.82);
    if(face){
      // Pigment passes from the nostril to the eye and bends into the cheek.
      // Its boundary is on the actual skin, visible from above as well as ahead.
      const stripeCenter=.15+.28*clamp((z+.7)/.38);
      const band=clamp(1-Math.abs(x-stripeCenter)/.10)*clamp((-z-.07)/.15);
      dorsalInk.lerp(templeDark,.84*band);
      const brow=clamp(1-Math.abs(x-stripeCenter+.09)/.055);
      dorsalInk.lerp(templeBronze,.42*brow);
    }
    s.vertices[j+6]=dorsalInk.r;s.vertices[j+7]=dorsalInk.g;s.vertices[j+8]=dorsalInk.b;
  }
}
function shell(s,rings,colors,face=false) {
  const n=12;
  const ring=r=>Array.from({length:n},(_,i)=>{
    const t=i*Math.PI*2/n;return [r[1]*Math.sin(t),r[2]+r[3]*Math.cos(t),r[0]];
  });
  const slices=rings.map(ring);
  for(let j=1;j<slices.length;j++)for(let k=0;k<n;k++){
    const a=slices[j-1],b=slices[j],next=(k+1)%n,inside=[0,(rings[j][2]+rings[j-1][2])/2,(rings[j][0]+rings[j-1][0])/2];
    const band=k>3&&k<8?colors[1]:colors[0];
    const color=Array.isArray(band)?band[(k+j*3)%band.length]:band;
    const first=s.vertices.length;
    s.clothFace(color,a[k],b[k],a[next],true,inside);
    s.clothFace(color,a[next],b[k],b[next],true,inside);
    if(band===flank)paintBack(s,first,face);
  }
  for(const j of [0,rings.length-1])for(let k=0;k<n;k++)
    s.clothFace(colors[1],slices[j][k],slices[j][(k+1)%n],[0,rings[j][2],rings[j][0]],true,[0,rings[j][2],0]);
}
function toeFan(s,side,cx,cz,rear) {
  const toes=rear?[[.79,.31],[.73,.14],[.64,.02]]:[[.68,-.40],[.61,-.52],[.49,-.60]];
  const root=[cx*side,.065,cz],ends=toes.map(([x,z])=>[x*side,.03,z]);
  for(let i=0;i<ends.length;i++){
    const t=ends[i],mid=[(root[0]+t[0])/2,.051,(root[2]+t[2])/2];
    s.rod('#8e9c64',root,t,.044,6);s.ball('#b3ad75',t[0],.030,t[2],.071,.046,.078);
    if(i){const last=ends[i-1],web=[(last[0]+t[0]+2*root[0])/4,.043,(last[2]+t[2]+2*root[2])/4];s.clothFace('#72895a',root,web,mid);s.clothFace('#72895a',root,[(last[0]+root[0])/2,.051,(last[2]+root[2])/2],web);}
  }
}
function sculpt(s){
  const ranges=[];
  const mark=(name,side,draw)=>{
    const first=s.vertices.length;draw();
    writeMarshSkinUv(s.vertices,first,['body','crown','fore','hind'].includes(name));
    ranges.push({name,side,start:first/11,end:s.vertices.length/11});
  };
  mark('body',0,()=>{
    shell(s,[[-.36,.30,.41,.20],[-.18,.50,.43,.265],[.08,.53,.48,.292],[.32,.46,.48,.254],[.55,.31,.40,.191],[.66,.11,.34,.083]],[flank,'#aa9f72']);
    for(const side of [-1,1]){
      for(const [z,w,y] of [[-.04,.355,.687],[.15,.32,.706],[.34,.26,.685],[.49,.20,.596]])
        s.round(ridge,side*w,y,z,.066,.056,.22,-.16,side*.16);
      for(const [x,y,z] of [[.095,.754,.12],[.18,.715,.28],[.23,.67,.43],[.33,.69,-.07],[.36,.65,.20]])
        s.ball('#a1a26b',side*x,y,z,.102,.055,.125);
    }
  });
  for(const side of [-1,1]){
    mark('hind',side,()=>{
      s.round('#809364',side*.443,.364,.335,.447,.455,.60,-.34,side*.17);
      s.round('#4c6751',side*.534,.191,.375,.274,.215,.448,.34,side*.30);
      s.rod('#a29c6b',[side*.53,.246,.51],[side*.635,.094,.268],.130);
      s.round('#909869',side*.628,.077,.248,.19,.104,.203);
      toeFan(s,side,.625,.245,true);
      s.rod('#bfae73',[side*.50,.535,.255],[side*.60,.410,.446],.035,6);
    });
    mark('fore',side,()=>{
      s.round('#85956a',side*.41,.38,-.113,.243,.307,.28,-.28,0,side*.40);
      s.rod(skin,[side*.426,.388,-.118],[side*.559,.203,-.19],.158);
      s.rod('#889268',[side*.559,.202,-.19],[side*.555,.084,-.368],.110);
      s.round('#889768',side*.555,.074,-.365,.174,.091,.16);
      toeFan(s,side,.55,-.357,false);
    });
  }
  mark('pouch',0,()=>{
    shell(s,[[-.56,.205,.269,.070],[-.46,.321,.258,.110],[-.32,.345,.258,.132],[-.17,.237,.297,.090]],[[sac,'#c4a76c','#a88d57'],'#b29257']);
    for(const side of [-1,1])s.rod('#8c774c',[side*.24,.232,-.51],[side*.282,.199,-.33],.026,6);
  });
  // Paired vocal sacs unfold from behind the jaw hinge. Their lateral
  // expansion reads above ground clutter from a standing player's eyes.
  for(const side of [-1,1])mark('cheek',side,()=>{
    s.round('#cbb274',side*.405,.419,-.305,.173,.225,.288,-.25,side*.13);
    s.round('#8d8d57',side*.413,.464,-.237,.135,.103,.182,-.15);
    s.rod('#b8ae77',[side*.465,.435,-.378],[side*.448,.429,-.221],.023,6);
  });
  mark('jaw',0,()=>{
    shell(s,[[-.71,.126,.356,.026],[-.646,.314,.349,.047],[-.52,.497,.352,.072],[-.31,.528,.379,.074],[-.12,.38,.394,.082]],['#cdbb86','#afa178']);
    s.round('#623f38',0,.411,-.48,.855,.059,.448);
    s.round('#a66d5c',0,.432,-.525,.456,.028,.233);
  });
  mark('crown',0,()=>{
    shell(s,[[-.707,.16,.415,.031],[-.639,.351,.464,.079],[-.495,.516,.507,.120],[-.303,.548,.553,.180],[-.105,.445,.552,.144],[-.025,.310,.505,.086]],[flank,'#455c47'],true);
  });
  mark('head',0,()=>{
    for(const side of [-1,1]){
      s.round('#344e3b',side*.346,.655,-.350,.332,.307,.300,-.06);
      s.round('#b5ae6c',side*.355,.705,-.445,.238,.174,.180);
      s.round('#d9bb70',side*.354,.703,-.501,.177,.122,.107);
      s.round('#252c25',side*.354,.707,-.549,.136,.039,.028,0,0,side*.07);
      s.ball('#ece1b1',side*.326,.731,-.550,.041,.037,.024);
      // One rounded supraorbital fold follows the raised eye into a flat
      // tympanum behind the jaw; its rim stays attached during the spit.
      s.round('#798558',side*.333,.749,-.344,.195,.115,.335,-.23,side*.29,side*.08);
      s.rod('#9e9f68',[side*.276,.779,-.438],[side*.361,.791,-.316],.043,6);
      s.rod('#61734f',[side*.361,.791,-.316],[side*.448,.653,-.193],.073,6);
      s.round('#38483b',side*.486,.548,-.191,.051,.193,.186,-.10,0,-side*.21);
      s.round('#a28a57',side*.506,.553,-.191,.036,.143,.137,-.10,0,-side*.21);
      s.round('#293e35',side*.157,.493,-.652,.065,.035,.056);
      s.rod('#263e32',[side*.155,.391,-.697],[side*.340,.397,-.640],.035,6);
      s.rod('#2d4134',[side*.340,.397,-.640],[side*.497,.421,-.495],.038,6);
      s.rod('#887d53',[side*.472,.549,-.487],[side*.475,.576,-.358],.034,6);
    }
  });
  // The broad upper skull and shoulders fill the small neutral's standing
  // profile. Lift the brow progressively above the jaw, keeping the webs planted.
  const v=s.vertices;
  for(let i=0;i<v.length;i+=11){
    const aboveJaw=v[i+1]-.42;
    if(aboveJaw<=0)continue;
    v[i+1]+=.765*aboveJaw*aboveJaw;
    const nx=v[i+3],ny=v[i+4]/(1+1.53*aboveJaw),nz=v[i+5];
    const length=Math.hypot(nx,ny,nz);
    if(length){v[i+3]=nx/length;v[i+4]=ny/length;v[i+5]=nz/length;}
  }
  return ranges;
}
const poseNames=['breath','load','release','leftStride','rightStride','flinch','side'];
function makePoses(geo,ranges){
  const p=geo.getAttribute('position'),attributes=poseNames.map(()=>new Float32Array(p.count*3));
  for(const {name,side,start,end} of ranges)for(let i=start;i<end;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),head=name==='head'||name==='crown',jaw=name==='jaw',pouch=name==='pouch',
      cheek=name==='cheek',leg=name==='fore'||name==='hind',spring=clamp((y-.06)/.60),reach=clamp((-.11-z)/.60);
    const set=(pose,dx,dy,dz)=>{
      const r=Math.hypot(x+dx,z+dz),k=r>.889?.889/r:1;
      attributes[pose].set([(x+dx)*k-x,clamp(y+dy,.002,.939)-y,(z+dz)*k-z],i*3);
    };
    set(0,pouch?x*.07:0,pouch?-.014:head?.010:leg?0:.012*spring,0);
    // A fixed web and compressed haunch transfer weight into the ground while
    // the exposed ochre sac broadens below the upper lip.
    set(1,pouch?.58*x:head?.026*x:0,
      pouch?-.068:head?.10*reach-.028:jaw?-.054*reach:leg?-.106*spring:-.089*spring,
      pouch?-.052:head||jaw?.050:.046*spring);
    if(cheek)set(1,side*.211+.75*(x-side*.405),.083+.33*(y-.42),-.055+.25*(z+.30));
    set(2,pouch?-.13*x:0,head?.105*reach:jaw?-.140*reach:pouch?-.019:.026*spring,head||jaw?-.085*reach:-.045*spring);
    if(leg){const ankle=clamp((.45-y)/.37),phase=name==='fore'?side:-side;
      for(const [pose,lead] of [[3,1],[4,-1]])set(pose,0,phase===lead?.065*ankle:0,-.076*ankle*phase*lead);
    }
    set(5,0,-.087*spring,.086*spring);
    set(6,.092*spring,0,0);
  }
  geo.morphTargetsRelative=true;
  geo.morphAttributes.position=attributes.map((array,i)=>{const a=new Float32BufferAttribute(array,3);a.name=poseNames[i];return a;});
  geo.computeBoundingSphere();
}
export function makeMarshFrog(group,part){
  let ranges;
  const skin=part('marsh-frog-temple',s=>{ranges=sculpt(s);});
  if(ranges){makePoses(skin.geometry,ranges);skin.updateMorphTargets();}
  applyMarshPigment(skin);
  skin.name='Marsh frog';group.add(skin);
  group.userData.frog=skin;
}
export function poseMarshFrog(e,a,observer,time,dx,dz,clear){
  const m=a.mesh,f=m.userData.frog.morphTargetInfluences;
  const continuous=a.frogObserver===observer && time>=a.frogAt && time-a.frogAt<=.26;
  a.frogWitness=Boolean(continuous&&clear&&a.frogClear&&a.frogSince<time);
  if(!continuous||!clear||!a.frogClear){a.frogRelease=-Infinity;a.frogHit=-Infinity;a.frogSide=0;a.frogSince=time;}
  a.frogAt=time;a.frogObserver=observer;a.frogClear=clear;
  const move=Math.hypot(dx,dz);
  a.frogTravel=(a.frogTravel??0)+Math.min(.14,move);
  const stride=Math.sin(a.frogTravel*12);
  const winding=clear&&e.windup==='spit'&&Number.isFinite(e.windupEnd)&&e.windupEnd>time&&e.windupEnd-time<=.626;
  const load=winding?clamp(1-(e.windupEnd-time)/.625):0;
  const release=clamp((time-a.frogRelease)/.28),hit=clamp((time-a.frogHit)/.22);
  // The braced haunch and paired sacs start responding on the received
  // preparation, then hold pressure until the authorized release.
  f[1]=winding?1-(1-load)*(1-load)*(1-load):0;
  f[2]=(1-release)*(1-release);
  f[0]=(1-f[1])*(1-f[2])*(.5+.5*Math.sin(time*2.2+a.phase));
  if(move>.00015)a.frogLastStep=time;
  const walking=clear&&e.state!=='idle'?clamp(1-(time-(a.frogLastStep??-Infinity))/.11):0;
  f[3]=walking*Math.max(0,stride);f[4]=walking*Math.max(0,-stride);
  f[5]=(1-hit)*(1-hit);f[6]=f[5]*(a.frogSide??0);
}
const contacts=[[0,0,1.18,1.08],[-.55,-.38,.26,.25],[.55,-.38,.26,.25],[-.60,.28,.33,.29],[.60,.28,.33,.29]];
export function writeFrogContact(pool,a,e,groundHeight){
  const yaw=a.mesh.rotation.y;
  if(a.shadowX!==e.x||a.shadowZ!==e.z||a.shadowYaw!==yaw){
    a.contacts??=contacts.map(()=>new Matrix4());
    const c=Math.cos(yaw),s=Math.sin(yaw);
    contacts.forEach(([u,v,w,d],i)=>{
      const x=e.x+u*c+v*s,z=e.z-u*s+v*c;
      const sx=groundHeight(x+w*.5,z)-groundHeight(x-w*.5,z);
      const sz=groundHeight(x,z+d*.5)-groundHeight(x,z-d*.5);
      a.contacts[i].set(w,0,0,x,sx,1,sz,groundHeight(x,z)+.025,0,0,d,z,0,0,0,1);
    });
    a.shadowX=e.x;a.shadowZ=e.z;a.shadowYaw=yaw;
  }
  for(const m of a.contacts){if(pool.count===pool.instanceMatrix.count)break;pool.setMatrixAt(pool.count++,m);}
}
export function frogReaction(a,event,me,state,seat){
  if(!a?.mesh.userData.frog||!a.frogWitness||!a.frogClear||a.frogObserver!==me.id||
     event.t<a.frogSince||event.t>state.time||state.time-event.t>.22)return;
  if(event.type==='camp-bolt'){
    a.frogRelease=event.t;
    const weights=a.mesh.userData.frog.morphTargetInfluences;
    weights[0]=0;weights[1]=0;weights[2]=Math.max(0,1-(state.time-event.t)/.28)**2;
    return;
  }
  if(event.type!=='hit'||event.actor!==seat||me.id!==seat||!(event.amount>0))return;
  const dx=a.mesh.position.x-me.x,dz=a.mesh.position.z-me.z,yaw=a.mesh.rotation.y;
  a.frogHit=event.t;a.frogSide=clamp((dx*Math.cos(yaw)-dz*Math.sin(yaw))/Math.max(.001,Math.hypot(dx,dz)),-1,1);
}
