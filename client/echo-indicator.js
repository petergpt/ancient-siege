import * as T from 'three';

// Cue's five-bar waveform. The tip points at the device. The mark means
// "friendly emitter here" and makes no claim about footsteps or listeners.
function waveform(){
  const positions=[],colors=[];
  function triangle(a,b,c,ink){
    positions.push(...a,...b,...c);
    const color=new T.Color(ink);
    for(let i=0;i<3;i++)colors.push(color.r,color.g,color.b);
  }
  function rect(left,right,base,top,z,ink){
    const a=[left,base,z],b=[right,base,z],c=[right,top,z],d=[left,top,z];
    triangle(a,b,c,ink);triangle(a,c,d,ink);
  }
  const dark='#211b32';
  triangle([-5,5,0],[0,0,0],[5,5,0],dark);
  rect(-12,12,5,23,0,dark);
  for(let i=-2;i<=2;i++){
    const h=7-2.5*Math.abs(i);
    rect(i*4-1.2,i*4+1.2,14-h,14+h,.01,i===0?'#ffdf86':'#e3c5ff');
  }
  return new T.BufferGeometry()
    .setAttribute('position',new T.Float32BufferAttribute(positions,3))
    .setAttribute('color',new T.Float32BufferAttribute(colors,3));
}

const geometry=waveform(),material=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const point=new T.Vector3(),up=new T.Vector3();

// Called only for a drawn Echo. The overhead pass already requires both
// clear eye rays and strips timing from its draw row. Read lifetime from
// that same snapshot, never from a cast, cooldown or retained event.
export function updateEchoIndicator(model,e,state,me,pose,now,camera,height,still,clear){
  let mark=model.userData.echoIndicator;
  if(mark)mark.visible=false;
  const scope=pose.creepDefeatScope,age=now-scope?.receivedAt;
  if(!pose.tooltips||pose.focusedHud||pose.counter||pose.recordedPlayback||
     !scope||scope.ownerId!==me.id||scope.povId!==me.id||pose.seatId!==me.id||
     state.observerId!==me.id||state.phase!=='live'||state.paused||state.result||
     !(me.hp>0)||me.flashUntil>state.time||!(age>=0&&age<500)||
     e.kind!=='echo'||e.team!==me.team||![0,1].includes(me.team))return;
  const source=pose.overhead?pose.overheadState:state;
  if(pose.overhead&&(!pose.overheadOwnView||source?.matchId!==state.matchId||
     source?.tick!==state.tick||source?.observerId!==me.id))return;
  const device=pose.overhead?source.effects.find(row=>row.id===e.id):e;
  const time=state.time+age/1000;
  if(device?.kind!=='echo'||device.team!==me.team||!(device.hp>0)||
     !(device.starts<=time&&time<device.ends))return;
  point.set(e.x,e.y+.18,e.z);
  if(!pose.overhead&&!clear(point))return;
  const depth=-point.applyMatrix4(camera.matrixWorldInverse).z;
  if(!(depth>camera.near&&height>0))return;
  if(!mark){
    mark=new T.Mesh(geometry,material);
    mark.name='Friendly Echo';mark.raycast=()=>{};
    model.add(mark);model.userData.echoIndicator=mark;
  }
  const pixel=2*depth/(camera.projectionMatrix.elements[5]*height);
  // A slight breathing motion signals presence, independent of step timing.
  mark.scale.setScalar(pixel*(still?1:1+.06*Math.sin((time-device.starts)*5)));
  mark.quaternion.copy(model.quaternion).invert().multiply(camera.quaternion);
  up.set(0,1,0).applyQuaternion(mark.quaternion);
  mark.position.set(0,.23,0).addScaledVector(up,5*pixel);
  mark.visible=true;
}
