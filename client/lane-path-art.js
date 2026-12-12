import * as T from 'three';
import {heightAt,WATER_HEIGHT} from '../game/map.js';
import {dryBasin} from './river-audio.js';

// Measure back from the last planned corner. As the player advances, each
// mark stays on the same patch of road. There is no animation clock or pulse.
export function visitLaneMarks(owner,route,reduced,visit){
  if(!route?.length)return;
  const spacing=reduced?3.7:2.25,near=1.85,far=10;
  let length=0,from=owner;
  for(const to of route){
    length+=Math.hypot(to.x-from.x,to.z-from.z);
    from=to;
  }
  if(!Number.isFinite(length))return;
  let at=length-.5-Math.floor((length-.5-near)/spacing)*spacing;
  from=owner;
  let passed=0;
  for(const to of route){
    const dx=to.x-from.x,dz=to.z-from.z,d=Math.hypot(dx,dz);
    if(!d)continue;
    for(;at<passed+d&&at<far;at+=spacing){
      const u=dx/d,v=dz/d;
      const opacity=Math.min(1,(at-near)/1.8,(far-at)/2.4);
      if(opacity>.03)visit(from.x+u*(at-passed),from.z+v*(at-passed),u,v,opacity);
    }
    if(at>=far)break;
    passed+=d;from=to;
  }
}

export function createLanePathArt(scene){
  // At most four chevrons. Each has two flat wings and a thin dark keyline
  // so its direction stays legible on pale stone, grass and the river bed.
  const geometry=new T.BufferGeometry(),capacity=4*24;
  const positions=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  const colors=new T.BufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position',positions);geometry.setAttribute('color',colors);
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,
    depthTest:true,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  material.forceSinglePass=true;
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Lane path';mesh.visible=false;mesh.frustumCulled=false;
  // Ordinary opaque scenery writes depth first. Draw before translucent veils.
  mesh.renderOrder=-2;scene.add(mesh);
  const line=new T.Color('#392910'),gold=new T.Color('#ffbf47'),tip=new T.Color('#fff1af');
  const point={x:0,z:0};
  let count=0;
  function vertex(x,z,c,opacity){
    point.x=x;point.z=z;
    const ground=heightAt(x,z);
    const y=ground<WATER_HEIGHT&&!dryBasin(point)?WATER_HEIGHT:ground;
    positions.setXYZ(count,x,y+.064,z);
    colors.setXYZW(count++,c.r,c.g,c.b,opacity);
  }
  function mark(x,z,u,v,alpha){
    for(const border of [true,false]){
      const width=border ? .255 : .218,nose=border ? .216 : .171,back=border ? -.074 : -.022;
      const a=border?line:tip,b=border?line:gold,opacity=alpha*(border ? .63 : .92);
      for(const side of [-1,1]){
        const tx=x-side*v*width-u*.26,tz=z+side*u*width-v*.26;
        vertex(x+u*nose,z+v*nose,a,opacity);
        vertex(tx+u*nose,tz+v*nose,b,opacity);
        vertex(tx+u*back,tz+v*back,b,opacity);
        vertex(tx+u*back,tz+v*back,b,opacity);
        vertex(x+u*back,z+v*back,a,opacity);
        vertex(x+u*nose,z+v*nose,a,opacity);
      }
    }
  }
  function update(pose,reduced){
    count=0;
    if(pose?.tooltips)visitLaneMarks(pose,pose.laneRoute,reduced,mark);
    mesh.visible=count>0;
    if(!count)return;
    geometry.setDrawRange(0,count);
    positions.needsUpdate=colors.needsUpdate=true;
  }
  return {update,dispose(){scene.remove(mesh);geometry.dispose();material.dispose();}};
}
