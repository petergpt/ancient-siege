// Remote presentation only. Standing Medics brace high inside the standing head
// volume. The rear knee reaches the floor only in the real crouched stance.
import * as T from 'three';
import {medicLegParts} from './models.js';

const up=new T.Vector3(0,1,0),direction=new T.Vector3(),hip=new T.Vector3(),knee=new T.Vector3(),ankle=new T.Vector3();
const pivotY=.91;
function join(mesh,a,b){
  direction.subVectors(b,a);
  const length=direction.length();
  mesh.position.copy(a);
  mesh.scale.y=length;
  mesh.quaternion.setFromUnitVectors(up,direction.multiplyScalar(1/length));
}
function createStance(actor,team){
  const rig=new T.Group();
  rig.name='Medic treatment stance';
  const legs=[-1,1].map(side=>{
    const leg=medicLegParts(team,side);
    rig.add(leg.thigh,leg.shin,leg.knee,leg.boot);
    return leg;
  });
  const stance={rig,legs,amount:0};
  actor.add(rig);
  actor.userData.treatmentStance=stance;
  return stance;
}

export function poseMedicStance(actor,tool,team,active,crouched,speed,phase,dt){
  let stance=actor.userData.treatmentStance;
  if(!active&&!stance?.amount)return;
  if(!stance)stance=createStance(actor,team);
  const amount=T.MathUtils.damp(stance.amount,active?1:0,24,dt);
  stance.amount=amount<.004?0:amount;
  const weight=stance.amount,body=actor.children[0],scaleY=actor.scale.y;
  stance.rig.visible=weight>0;
  for(const leg of actor.userData.legs)leg.visible=!stance.rig.visible;
  // Rotate around the hips, not the actor's boots; the upright and crouched
  // head centers remain inside the corresponding authority sphere.
  const lean=weight*(crouched?-.115:-.14);
  const hipOffsetY=weight*(crouched?-.181:-.072);
  const hipOffsetZ=weight*(crouched?.045:.025);
  body.rotation.x=lean;
  body.position.set(0,hipOffsetY+pivotY*(1-Math.cos(lean)),hipOffsetZ-pivotY*Math.sin(lean));
  tool.position.set(.09,1.24,-.24).applyQuaternion(body.quaternion).add(body.position);
  tool.rotation.x=lean;
  if(!weight)return;
  const motion=Math.min(1,speed/2.2);
  for(const {side,thigh,shin,knee:pad,boot} of stance.legs){
    const front=side<0,step=motion*Math.sin(phase+(front?0:Math.PI));
    hip.set(side*(.105+.018*weight),pivotY+hipOffsetY,hipOffsetZ);
    // Targets are world metres from the actor floor. Compensate the renderer's
    // pre-existing crouch scale so the pad meets the surface and boots stay planted.
    const kneeY=crouched?(front?.424:.076):(front?.49:.436);
    const kneeZ=crouched?(front?-.308:-.03):(front?-.226:-.034);
    const ankleY=crouched?(front?.092:.126):(front?.092:.143);
    const ankleZ=crouched?(front?-.236:.301):(front?-.135:.232);
    knee.set(side*(.122+.025*weight),T.MathUtils.lerp(.50,(kneeY+.033*Math.max(0,step))/scaleY,weight),
      T.MathUtils.lerp(-.018,kneeZ+step*.052,weight));
    ankle.set(side*(.125+.026*weight),T.MathUtils.lerp(.092,(ankleY+.065*Math.max(0,step))/scaleY,weight),
      weight*(ankleZ+step*.085));
    join(thigh,hip,knee);join(shin,knee,ankle);
    pad.position.copy(knee);pad.scale.y=1/scaleY;
    boot.position.copy(ankle);boot.scale.y=1/scaleY;
    boot.rotation.x=front?0:weight*(crouched?-.35:-.24);
  }
}
