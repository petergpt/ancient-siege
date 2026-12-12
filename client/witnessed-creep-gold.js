// Picture only. The caller supplies an accepted personal amount and owns the
// retained origin, display lease, depth/held checks, cancellation and cleanup.
import * as T from 'three';

const metal = {
  shadow: new T.Color('#9b4a0e'), rim: new T.Color('#efaa32'),
  face: new T.Color('#ffcf52'), ridge: new T.Color('#fff4ae'),
  reverse: new T.Color('#cf7e19'), stamp: new T.Color('#af630e')
};
const flights = [
  [-1, .62, -.06, -2.1], [-.65, .96, .03, 1.7], [-.24, 1.18, -.04, -1.6],
  [.18, 1.10, .07, 2.3], [.63, .83, -.04, -1.8], [1, .54, .04, 2.0]
];

function mintedDisc() {
  const xyz=[], rgb=[], segments=18;
  function tri(a,b,c,shade) {
    xyz.push(...a,...b,...c);
    for(let i=0;i<3;i++)rgb.push(shade.r,shade.g,shade.b);
  }
  const positive=[[1,-.12],[1,.12],[.91,.23],[.78,.23],[.72,.15]];
  const ring=(radius,angle,z)=>[radius*Math.cos(angle),radius*Math.sin(angle),z];
  for(let i=0;i<segments;i++) {
    const a=2*Math.PI*i/segments, b=2*Math.PI*(i+1)/segments;
    for(let j=0;j<positive.length-1;j++) {
      const [r,z]=positive[j],[s,h]=positive[j+1];
      const p=ring(r,a,z),q=ring(r,b,z),v=ring(s,a,h),w=ring(s,b,h);
      const shade=j===0?(i%3?metal.shadow:metal.rim):j===1?(i<9?metal.ridge:metal.rim):j===2?metal.face:metal.shadow;
      tri(p,q,v,shade);tri(q,w,v,shade);
    }
    tri([0,0,.15],ring(.72,a,.15),ring(.72,b,.15),metal.face);
    tri([0,0,-.12],ring(1,b,-.12),ring(1,a,-.12),metal.reverse);
  }
  // A struck diamond catches light on two upper facets. The reverse has its
  // own die so a rotating coin keeps its punched center when it turns over.
  for(const side of [1,-1]) {
    const z=side>0?.162:-.131;
    const rim=[[0,.54,z],[.38,.03,z],[0,-.50,z],[-.38,-.03,z]];
    const center=[-.065,.10,z+side*.05];
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      tri(center,rim[side===1?j:i],rim[side===1?i:j],i===0||i===3?metal.ridge:metal.stamp);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geometry.computeBoundingSphere();
  return geometry;
}

function discMaterial(){
  return new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,depthTest:true,depthWrite:false,transparent:true});
}
function amountMaterial(map){
  return new T.SpriteMaterial({map,depthTest:true,depthWrite:false,transparent:true,toneMapped:false});
}

// Compile the two ordinary draw profiles without allocating a payout, painting
// digits, uploading a texture or submitting an object to the player's view.
export function goldProgramMeshes(rgbGeometry){
  const map=new T.Texture();map.colorSpace=T.SRGBColorSpace;
  return [new T.InstancedMesh(rgbGeometry,discMaterial(),0),new T.Sprite(amountMaterial(map))];
}

let common=null;
function resources() {
  if(!common)common={users:0,coin:mintedDisc(),
    metal:discMaterial(),
    labels:new Map()};
  return common;
}
function amountPlate(shared, delta) {
  const text='+'+String(delta);
  let label=shared.labels.get(text);
  if(label){label.users++;return label;}
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  const font='800 76px system-ui, sans-serif';
  ctx.font=font;
  const metrics=ctx.measureText(text),pad=8;
  canvas.width=Math.ceil(metrics.width)+2*pad;
  canvas.height=Math.ceil(metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent)+2*pad;
  ctx.font=font;ctx.textBaseline='alphabetic';ctx.lineJoin='round';
  const y=pad+metrics.actualBoundingBoxAscent;
  ctx.strokeStyle='#382004';ctx.lineWidth=9;ctx.strokeText(text,pad,y);
  ctx.fillStyle='#fff5bf';ctx.fillText(text,pad,y);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  const material=amountMaterial(texture);
  label={material,texture,aspect:canvas.width/canvas.height,users:1};
  shared.labels.set(text,label);return label;
}

export function createWitnessedCreepGold({delta,reducedMotion=false}={}) {
  if(!Number.isSafeInteger(delta)||delta<=0)return null;
  const shared=resources(),plate=amountPlate(shared,delta);shared.users++;
  const group=new T.Group(),fan=new T.Group(),number=new T.Sprite(plate.material);
  group.name='Witnessed creep gold';
  const count=reducedMotion?1:flights.length;
  const coins=new T.InstancedMesh(shared.coin,shared.metal,count);
  coins.name='Minted gold';coins.frustumCulled=false;
  coins.instanceMatrix.setUsage(T.DynamicDrawUsage);
  number.name='Personal +'+delta;number.center.set(0,.5);
  fan.add(coins,number);group.add(fan);group.visible=false;
  const coin=new T.Object3D(),origin=new T.Vector3(),scale=new T.Vector3(),relative=new T.Vector3(),cameraQ=new T.Quaternion(),parentQ=new T.Quaternion();
  const vertical=new T.Vector3(),inverseCamera=new T.Quaternion();
  let released=false;
  function pose(elapsedSeconds, durationSeconds, camera) {
    if(released)return;
    group.visible=!!camera && elapsedSeconds>=0 && elapsedSeconds<durationSeconds && durationSeconds>0;
    if(!group.visible)return;
    group.getWorldPosition(origin);group.getWorldQuaternion(parentQ);group.getWorldScale(scale);
    fan.quaternion.copy(parentQ).invert().multiply(camera.getWorldQuaternion(cameraQ));
    fan.scale.set(1/Math.max(.01,Math.abs(scale.x)),1/Math.max(.01,Math.abs(scale.y)),1/Math.max(.01,Math.abs(scale.z)));
    // The discs face the submitted camera, but launch vertically above the
    // retained body in world space even when that camera looks down at it.
    vertical.set(0,1,0).applyQuaternion(inverseCamera.copy(cameraQ).invert());
    const t=Math.min(1,elapsedSeconds/durationSeconds);
    const depth=-relative.copy(origin).applyMatrix4(camera.matrixWorldInverse).z;
    const metersPerPixel=2*Math.max(.1,depth)*Math.tan(T.MathUtils.degToRad(camera.fov||75)/2)/Math.max(240,globalThis.innerHeight||720);
    const radius=T.MathUtils.clamp(9.4*metersPerPixel,.085,.34);
    const spread=T.MathUtils.clamp(35*metersPerPixel,.34,.72);
    // Lift briskly, hang briefly near the crest, then drop slightly while
    // the steady signed plate is still available to read.
    const launch=Math.min(1,t/.52);
    const rise=launch*(2-launch);
    const descent=Math.max(0,(t-.58)/.42);
    // A still coin viewed from above rests near the ordinary fan's crest,
    // clear of the pointer over the fallen body. The amount keeps its place.
    const stillHeight=camera.name==='Local overhead camera'?1.95:1.02;
    for(let i=0;i<count;i++){
      const [side,height,offset,spin]=flights[i];
      const altitude=reducedMotion?stillHeight:.77+height*(.26+1.10*rise-.30*descent*descent)+(i%2)*.09;
      coin.position.copy(vertical).multiplyScalar(altitude);
      if(!reducedMotion){
        coin.position.x+=spread*side*(.82+.32*rise);
        coin.position.z+=offset;
      }
      coin.rotation.set(reducedMotion?-.12:.16*Math.sin(spin*t),
        reducedMotion?-.24:(i%2?-.22:.28)+.88*Math.sin(spin*t*Math.PI),
        reducedMotion?.10:side*.28+.20*rise);
      const r=radius*(reducedMotion?1.2:.94+.04*(i%3));coin.scale.setScalar(r);
      coin.updateMatrix();coins.setMatrixAt(i,coin.matrix);
    }
    coins.instanceMatrix.needsUpdate=true;
    // Start the plus at the right edge of the fan. The player can keep the
    // crosshair on the falling body while the amount reads outwards.
    const height=T.MathUtils.clamp(28*metersPerPixel,.22,1.04);
    number.scale.set(height*plate.aspect,height,1);
    number.position.copy(vertical).multiplyScalar(reducedMotion?1.02:1.00);
    number.position.x+=reducedMotion?1.55*radius:spread*.98+radius;
    number.position.z+=.015;
  }
  function dispose(){
    if(released)return;
    released=true;group.visible=false;group.removeFromParent();coins.dispose();
    if(--plate.users===0){plate.texture.dispose();plate.material.dispose();shared.labels.delete('+'+String(delta));}
    if(--shared.users===0){shared.coin.dispose();shared.metal.dispose();common=null;}
  }
  return {group,coins,pose,dispose};
}
