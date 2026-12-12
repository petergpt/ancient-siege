// Each hero keeps its original tailored leg surfaces and two draws. The
// skeleton bends at the actual knee pad, with a separate rigid boot.
import * as T from 'three';
import {stanceKnee} from './field-stance.js';

const {clamp,smoothstep}=T.MathUtils;
const down=new T.Vector3(0,-1,0),axis=new T.Vector3(),hip=new T.Vector3(),knee=new T.Vector3();
const bend=new T.Vector3(),ankle=new T.Vector3(),probe=new T.Vector3();

function segment(bone,a,b){
  axis.subVectors(b,a);
  const length=axis.length();
  bone.position.copy(a);
  bone.scale.y=length;
  bone.quaternion.setFromUnitVectors(down,axis.multiplyScalar(1/length));
}

export function articulateLeg(actor,role,side,part){
  const geometry=part.geometry,positions=geometry.attributes.position;
  if(!geometry.attributes.skinIndex){
    const ids=new Uint8Array(positions.count*4),weights=new Uint8Array(ids.length);
    for(let i=0;i<positions.count;i++){
      const y=positions.getY(i),j=i*4;
      const thigh=Math.round(255*smoothstep(y,-.465,-.35));
      const boot=Math.round(255*(1-smoothstep(y,-.747,-.671)));
      ids[j+1]=1;ids[j+2]=2;
      weights[j]=thigh;weights[j+1]=255-thigh-boot;weights[j+2]=boot;
    }
    geometry.setAttribute('skinIndex',new T.Uint8BufferAttribute(ids,4));
    geometry.setAttribute('skinWeight',new T.Uint8BufferAttribute(weights,4,true));
  }
  const leg=new T.SkinnedMesh(geometry,part.material);
  const bones=[new T.Bone(),new T.Bone(),new T.Bone()];
  const socket=stanceKnee(role,side,new T.Vector3());
  const heel=new T.Vector3(side*.022,-.803,side<0?-.008:.041);
  hip.set(0,0,0);
  segment(bones[0],hip,socket);segment(bones[1],socket,heel);
  bones[2].position.copy(heel);
  leg.add(...bones);leg.bind(new T.Skeleton(bones));
  leg.position.set(side*.105,.91,0);
  leg.boundingSphere=new T.Sphere(new T.Vector3(0,-.45,0),.85);
  leg.name=side<0?'Left articulated leg':'Right articulated leg';
  leg.userData.socket=socket;leg.userData.heel=heel;
  // The visible sole vertices, relative to the ankle pivot, are used
  // for exact contact after applying the grade and the swing rotation.
  const sole=leg.userData.sole=[];
  for(let i=0;i<positions.count;i++){
    if(positions.getY(i)>-.905)continue;
    probe.fromBufferAttribute(positions,i).sub(heel);
    if(!sole.some(p=>p.distanceToSquared(probe)<1e-9))sole.push(probe.clone());
  }
  actor.addEventListener('removed',()=>leg.skeleton.dispose());
  return leg;
}

function newFoot(){return {planted:false,point:new T.Vector3(),touch:false};}
function newGait(){
  return {phase:.25,weight:0,dirX:0,dirZ:0,speed:0,still:0,feet:[newFoot(),newFoot()]};
}

// Work in physical metres below the hip. Undo the actor's existing crouch
// scale here, so a crouch flexes the knees without flattening the boots.
function solveLeg(leg,foot,model,ground,cs,sn,stepX,stepZ,lift,pitch,stance,amount,dip,crouch,air){
  const {socket,heel,sole}=leg.userData,bones=leg.skeleton.bones;
  const side=Math.sign(leg.position.x),p=model.position;
  const x=leg.position.x+heel.x+stepX,z=heel.z+stepZ;
  const wx=p.x+cs*x+sn*z,wz=p.z-sn*x+cs*z;
  const point=foot.point;
  // Pin the contact point through a turn. A hard correction, a jump or
  // braking far outside the reach of this leg always releases the lock.
  const lock=stance&&amount>.93&&!air;
  foot.touch=lock&&!foot.planted;
  if(!lock||!foot.planted||(point.x-wx)**2+(point.z-wz)**2>.115**2){
    point.x=wx;point.z=wz;
  }
  foot.planted=lock;
  const dx=point.x-p.x,dz=point.z-p.z;
  ankle.set(cs*dx-sn*dz-leg.position.x,0,sn*dx+cs*dz);
  const floor=ground(point.x,point.z);
  const slope=air?0:(ground(point.x-.13*sn,point.z-.13*cs)-floor)/.13;
  const across=air?0:(ground(point.x+.084*cs,point.z-.084*sn)-floor)/.084;
  const boot=bones[2];
  const yaw=side*(.066*crouch+.045*amount);
  boot.rotation.set(pitch+clamp(Math.atan(slope),-.45,.45),yaw,clamp(Math.atan(across),-.42,.42));
  let support=-Infinity;
  for(const corner of sole){
    probe.copy(corner).applyQuaternion(boot.quaternion);
    const y=air?p.y:ground(point.x+cs*probe.x+sn*probe.z,point.z-sn*probe.x+cs*probe.z);
    support=Math.max(support,y-probe.y);
  }
  point.y=floor;
  leg.scale.y=1/model.scale.y;
  ankle.y=clamp(support-p.y,-.16,.35)+lift-leg.position.y*model.scale.y;
  boot.position.copy(ankle);
  hip.set(model.children[0].position.x,dip,0);
  // Forward pole vector projected onto the plane normal to hip-to-ankle.
  // This keeps the knee pointing over the toe in a sidestep or backpedal.
  axis.subVectors(ankle,hip);
  const span=axis.length();
  axis.multiplyScalar(1/span);
  bend.set(side*(.13+.28*crouch),0,-1);
  bend.addScaledVector(axis,-bend.dot(axis)).normalize();
  const flex=Math.sqrt(Math.max(.002,.421**2-span*span*.25));
  knee.copy(hip).addScaledVector(axis,span*.5).addScaledVector(bend,flex);
  // Restore the role's individually tailored idle stance as the stride ends.
  const effort=Math.max(amount,crouch,air?1:0,clamp(Math.abs(ankle.y-heel.y)*8,0,1));
  knee.lerp(socket,1-effort);
  segment(bones[0],hip,knee);segment(bones[1],knee,ankle);
}

export function poseOperatorTravel(actor,row,dx,dz,dt,ground,reduced){
  const model=actor.mesh,legs=model.userData.legs,body=model.children[0];
  const treating=model.userData.treatmentStance?.amount>0;
  const travel=Math.hypot(dx,dz),air=!(row.grounded??(Math.abs(model.position.y-ground(row.x,row.z))<=.06));
  if(!treating){body.rotation.set(0,0,0);body.position.set(0,0,0);}
  if(travel>.65||dt>.125||dt<0||air||reduced){
    actor.travel=null;
    const feet=actor.restFeet??=[newFoot(),newFoot()];
    const angle=model.rotation.y;
    for(let i=0;i<2;i++){
      const tuck=air&&!reduced;
      solveLeg(legs[i],feet[i],model,ground,Math.cos(angle),Math.sin(angle),
        0,tuck?(i?.14:-.12):0,tuck?(i?.19:.067):0,tuck?(i?-.34:-.1):0,
        false,0,0,row.crouched?1:0,air);
    }
    return;
  }
  const gait=actor.travel??=newGait();
  const cs=Math.cos(model.rotation.y),sn=Math.sin(model.rotation.y);
  const moving=travel>.0001,crouch=row.crouched?1:0;
  gait.still=moving?0:gait.still+dt;
  if(moving){
    const sign=dx*gait.dirX+dz*gait.dirZ<0?-1:1;
    gait.dirX=sign*dx/travel;gait.dirZ=sign*dz/travel;
    gait.sign=sign;
    const reported=Math.hypot(row.vx??0,row.vz??0);
    const speed=clamp(reported>.1?reported:travel/Math.max(.008,dt),.5,5.5);
    gait.speed+=(speed-gait.speed)*(gait.speed===0?1:1-Math.exp(-dt*14));
    const forward=Math.abs(gait.dirX*sn+gait.dirZ*cs);
    // Two steps per cycle. The running stance is shorter than walking and
    // includes an airborne interval on each side of the cycle.
    const run=smoothstep(gait.speed,1.8,4.8);
    gait.cycle=(1.31+1.10*run-.25*crouch)*(.78+.22*forward);
    gait.stance=.56-.235*run;
    gait.phase=(gait.phase+1+sign*travel/gait.cycle)%1;
  }
  const active=moving||gait.still<.06&&gait.speed>0;
  gait.weight+=(Number(active)-gait.weight)*(1-Math.exp(-(active?28:17)*dt));
  if(gait.weight<.004){gait.weight=0;gait.speed=0;}
  const x=gait.dirX*cs-gait.dirZ*sn,z=gait.dirX*sn+gait.dirZ*cs;
  const across=Math.abs(x),cycle=gait.cycle??1.31,stance=gait.stance??.56;
  const run=smoothstep(gait.speed,1.8,4.8),timing=2*Math.PI*(gait.phase-.5*stance);
  const turn=Math.sin(timing)*gait.weight,load=Math.cos(timing)*gait.weight;
  const dip=(-.017-(.016+.019*run)*Math.cos(2*timing))*gait.weight;
  // The hips sink over the supporting foot. Pivot the forward lean about
  // the belt so a running torso never drifts away from the leg sockets.
  if(!treating){
    const leanTo=z*(gait.sign??1)*run*.088*gait.weight;
    const lean=gait.lean=gait.weight?T.MathUtils.damp(gait.lean??0,leanTo,19,dt):0;
    body.rotation.set(lean,-turn*.102,load*.027);
    body.position.set(.006*load,dip+.91*(1-Math.cos(lean)),-.91*Math.sin(lean));
  }
  for(let i=0;i<2;i++){
    const side=i?1:-1,phase=(gait.phase+i*.5)%1;
    const swing=Math.max(0,(phase-stance)/(1-stance)),arch=Math.sin(Math.PI*swing);
    // Match the velocity of the planted foot on takeoff and landing.
    const sweep=phase<stance?stance*.5-phase:stance*.5-phase+swing*swing*(3-2*swing);
    const shift=cycle*sweep*gait.weight;
    const lift=arch*arch*(.085+.125*run)*gait.weight;
    const pitch=Math.sin(2*Math.PI*swing)*.30*z*gait.weight;
    solveLeg(legs[i],gait.feet[i],model,ground,cs,sn,
      x*shift+side*.086*across*gait.weight,z*shift+side*(.135*across*gait.weight+.078*crouch),
      lift,pitch,phase<stance,gait.weight,dip,crouch,air);
  }
}
