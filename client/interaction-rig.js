import {wristSocket} from './blade-gloves.js';
import * as T from 'three';
import {WEAPONS} from '../game/combat.js';
import {contactProp,workingLimb,weapon,roleProp} from './models.js';
const wrist=new T.Vector3();
const up=new T.Vector3(0,1,0),delta=new T.Vector3(),elbow=new T.Vector3(),shoulder=new T.Vector3(),grip=new T.Vector3();
const contactActions=new Set(['plant','defuse','gate','aegis','reload']);
export const isContactAction=kind=>contactActions.has(kind);
export function contactAction(p,state){
  if(p.siegeChannel==='plant'||p.siegeChannel==='defuse')return p.siegeChannel;
  const channel=p.fieldChannel;
  if(channel?.action==='gate')return 'gate';
  if(channel?.action==='take'&&(state.field??[]).some(site=>site.id===channel.id&&site.type==='aegis'))return 'aegis';
  if(!channel&&!p.toolChannel&&p.reloadUntil>Math.max(0,state.time))return 'reload';
  return null;
}
export function contactMotion(p,state,kind,observedStart){
  if(kind==='reload')return Math.max(0,Math.min(1,1-(p.reloadUntil-state.time)/(WEAPONS[p.weapon]??WEAPONS.pistol).reload));
  const channel=kind==='plant'||kind==='defuse'?state.sockets.find(s=>s.channel?.playerId===p.id)?.channel:p.fieldChannel;
  const announced=!channel&&(kind==='plant'||kind==='defuse')?state.events?.findLast(e=>e.type===kind+'_start'&&e.player===p.id):null;
  const start=channel?.start??announced?.t??observedStart,end=channel?.end??start+(kind==='plant'?4:kind==='defuse'?5:kind==='gate'?3:.75);
  return Math.max(0,Math.min(1,(state.time-start)/Math.max(.01,end-start)));
}
export function contactRig(team,first,reloadGun=null,dressing=false,ownerPistol=false,low=false){
  const rig=new T.Group(),props=new Map(),limbs=[];
  rig.name=first?'First-person interaction hands':'Operator interaction hands';
  if(reloadGun){
    const gun=weapon(reloadGun,team,true,first,low,ownerPistol);props.set('reload',gun);rig.add(gun);
  }
  for(const kind of reloadGun||dressing?[]:['plant','aegis','gate']){
    const prop=contactProp(kind,team);prop.visible=false;rig.add(prop);props.set(kind,prop);
  }
  if(dressing){
    const wrap=roleProp('medic',team);wrap.name='Field dressing roll';rig.add(wrap);props.set('medic',wrap);
  }else if(!reloadGun)props.set('defuse',props.get('plant'));
  for(const side of [-1,1]){
    const upper=workingLimb(team,'upper'),lower=workingLimb(team,'lower'),hand=workingLimb(team,'glove');
    if(dressing){const wrap=workingLimb(team,'dressingWrap');wrap.name='Illuminated dressing glove';hand.add(wrap);}
    // Mirror the thumb around the hand's local centre.
    hand.scale.x=side;rig.add(upper,lower,hand);limbs.push({side,upper,lower,hand});
  }
  rig.userData={first,props,limbs,reloadGun};return rig;
}
function segment(mesh,a,b){
  delta.subVectors(b,a);const length=delta.length();
  mesh.position.copy(a);mesh.scale.y=length;mesh.quaternion.setFromUnitVectors(up,delta.multiplyScalar(1/Math.max(.001,length)));
}
function blend(progress,a,b){
  const t=Math.max(0,Math.min(1,(progress-a)/(b-a)));return t*t*(3-2*t);
}
export function poseContact(rig,kind,progress){
  const {props,limbs,first,reloadGun}=rig.userData;
  const prop=props.get(kind);
  for(const node of props.values())node.visible=node===prop;
  const reach=Math.sin(Math.PI*progress),lower=kind==='aegis'?.075*(1-progress):0;
  prop.position.set(0,-lower,-.022*reach);
  prop.rotation.x=kind==='defuse'?-.10:kind==='plant'?.07:0;
  prop.rotation.y=kind==='gate'?progress*.41:0;
  if(kind==='medic'){
    prop.rotation.set(.12+.09*Math.sin(progress*Math.PI*2),.11,.17*Math.cos(progress*Math.PI*2));
    prop.position.set(0,.025,-.08);
  }
  const sidearm=reloadGun==='pistol'||reloadGun==='heavy';
  let gripMagazine=0;
  if(kind==='reload'){
    const lift=Math.sin(Math.PI*progress);
    prop.position.set(0,.055,.095);
    prop.rotation.set(lift*.40,lift*.27,-lift*.34);
    const withdraw=blend(progress,.22,.49)*(1-blend(progress,.56,.77));
    const mag=prop.userData.magazine;mag.position.set(-.025*withdraw,-.215*withdraw,.038*withdraw);
    mag.rotation.z=.15*withdraw;mag.updateMatrix();
    gripMagazine=blend(progress,.055,.23)*(1-blend(progress,.79,.96));
  }
  prop.updateMatrix();
  for(const {side,upper,lower:forearm,hand} of limbs){
    const active=side===1,press=active&&(kind==='defuse'||kind==='plant');
    const taps=press?Math.max(0,Math.sin(progress*Math.PI*(kind==='defuse'?8:5))):0;
    if(kind==='reload'){
      if(active)grip.set(.026,-.084,.031);
      else{
        grip.set(-.032,sidearm?-.105:-.145,sidearm?.025:-.160).applyMatrix4(prop.userData.magazine.matrix);
        grip.lerp(delta.set(-.033,sidearm?-.060:-.018,sidearm?-.049:-.32),1-gripMagazine);
      }
    }else if(kind==='medic'){
      const sweep=Math.sin(progress*Math.PI*2+side*.32);
      grip.set(side*(.057+.006*sweep),.004+.01*Math.cos(progress*Math.PI*2),active?-.012:-.027);
    }else if(press)grip.set(kind==='defuse'?.026:.044,.071-.011*taps,.053);
    else grip.set(side*(kind==='aegis'?.067:.075),kind==='gate'?.038:.027,active?.033:.021);
    grip.applyMatrix4(prop.matrix);
    hand.rotation.set(.27-.18*taps+.051*reach,side*(.55-.12*reach),side*(.14+.10*reach));
    wrist.fromArray(wristSocket).applyQuaternion(hand.quaternion).add(grip);
    hand.position.copy(grip);
    // Both views use the same palm/device contacts; only the shoulder sockets differ.
    shoulder.set(side*(first?.20:.235)-(first?0:.055),first?-.17:.19,first?.33:.35);
    elbow.copy(shoulder).lerp(wrist,.53);
    elbow.x+=side*.087;elbow.y-=first?.040:.125;elbow.z+=.025;
    segment(upper,shoulder,elbow);segment(forearm,elbow,wrist);
  }
  rig.userData.action=kind;rig.userData.progress=progress;
}
