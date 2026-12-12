import * as T from 'three';
import {sightClear} from '../game/combat.js';

// Both polygons share an edge. The dark rim and mint face are opaque scene
// geometry, so foliage, smoke and solid depth can cover every part of the mark.
const outer=[[-.50,0],[0,.335],[.50,0],[.50,.34],[0,.675],[-.50,.34]];
const inner=[[-.42,.137],[0,.419],[.42,.137],[.42,.307],[0,.589],[-.42,.307]];
const outline=points=>points.map(([x,y])=>new T.Vector2(x,y));
const faceShape=new T.Shape(outline(inner));
const rimShape=new T.Shape(outline(outer));
rimShape.holes.push(new T.Path(outline(inner).reverse()));
const faceGeometry=new T.ShapeGeometry(faceShape),rimGeometry=new T.ShapeGeometry(rimShape);
const faceMaterial=new T.MeshBasicMaterial({color:'#b9f1d6',fog:false,toneMapped:false});
const rimMaterial=new T.MeshBasicMaterial({color:'#17292b',fog:false,toneMapped:false});

export function teamMarker(){
  const group=new T.Group(),face=new T.Mesh(faceGeometry,faceMaterial),rim=new T.Mesh(rimGeometry,rimMaterial);
  group.name='Ally chevron';face.name='Chevron face';rim.name='Chevron rim';
  group.add(face,rim);group.matrixAutoUpdate=false;
  return group;
}

const anchor=new T.Vector3(),cameraSpace=new T.Vector3(),body=new T.Vector3(),up=new T.Vector3(),size=new T.Vector3();
const worldMatrix=new T.Matrix4(),inverseParent=new T.Matrix4();

export function updateTeamMarker(mark,target,viewer,state,camera,cssHeight,rasterHeight){
  mark.visible=false;
  if(target.id===viewer.id||target.team!==viewer.team||target.hp<=0||viewer.hp<=0)return;
  const actor=mark.parent;
  anchor.copy(actor.position);anchor.y+=1.86*actor.scale.y;
  cameraSpace.copy(anchor).applyMatrix4(camera.matrixWorldInverse);
  const depth=-cameraSpace.z,projection=camera.projectionMatrix.elements;
  if(depth<=camera.near||Math.abs(cameraSpace.x*projection[0])>depth*1.10||Math.abs(cameraSpace.y*projection[5])>depth*1.10)return;
  // Allies are replicated even behind a wall. Test their body, since a ray
  // to the label itself can clear a parapet that hides the entire operator.
  body.copy(actor.position);body.y+=target.crouched?1.05:1.35;
  if(!sightClear(state,camera.position,body)){
    body.y=actor.position.y+1.64*actor.scale.y;
    if(!sightClear(state,camera.position,body))return;
  }
  const metresPerPixel=2*depth/(projection[5]*cssHeight);
  const cssPerRaster=cssHeight/rasterHeight;
  const minimum=Math.max(14,10*cssPerRaster);
  const width=T.MathUtils.clamp(.16/metresPerPixel,minimum,Math.max(20,minimum));
  const margin=Math.max(2,2*cssPerRaster);
  const gap=T.MathUtils.clamp(.065/metresPerPixel,margin,Math.max(6,margin));
  up.setFromMatrixColumn(camera.matrixWorld,1);
  anchor.addScaledVector(up,gap*metresPerPixel);
  worldMatrix.compose(anchor,camera.quaternion,size.setScalar(width*metresPerPixel));
  // Cancel the parent's crouch compression and yaw. The nearest edge stays
  // above the helmet through a scope zoom, viewport change or distant LOD.
  actor.updateWorldMatrix(true,false);
  mark.matrix.multiplyMatrices(inverseParent.copy(actor.matrixWorld).invert(),worldMatrix);
  mark.matrixWorldNeedsUpdate=true;mark.visible=true;
}
