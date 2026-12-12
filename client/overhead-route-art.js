import * as T from 'three';
import {heightAt} from '../game/map.js';

// One dynamic mesh for the route, player heading and destination. Ground marks
// never write depth or participate in the cursor's opaque depth sample.
export function createRouteArt(scene){
  const geometry=new T.BufferGeometry();
  const positions=new T.BufferAttribute(new Float32Array(3*6*180),3).setUsage(T.DynamicDrawUsage);
  const colors=new T.BufferAttribute(new Float32Array(3*6*180),3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position',positions);geometry.setAttribute('color',colors);
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,
    opacity:.94,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Move order';mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=3;
  scene.add(mesh);
  const mint=new T.Color('#85ffd1'),pearl=new T.Color('#fffcda'),shadow=new T.Color('#163b3f');
  let count=0;
  function vertex(x,z,c){
    positions.setXYZ(count,x,heightAt(x,z)+.075,z);
    colors.setXYZ(count++,c.r,c.g,c.b);
  }
  function quad(x,z,dx,dz,w,h,c){
    const u=dx*h,v=dz*h,s=-dz*w,t=dx*w;
    vertex(x-u-s,z-v-t,c);vertex(x-u+s,z-v+t,c);vertex(x+u-s,z+v-t,c);
    vertex(x+u-s,z+v-t,c);vertex(x-u+s,z-v+t,c);vertex(x+u+s,z+v+t,c);
  }
  function ring(p,r,w,c){
    for(let i=0;i<32;i++){
      const a=(i+.5)*Math.PI/16;
      const x=Math.cos(a),z=Math.sin(a);
      quad(p.x+x*r,p.z+z*r,-z,x,w,(r+w)*.101,c);
    }
  }
  function update(owner,route,elapsed,reduced){
    mesh.visible=!!owner;
    if(!owner)return;
    count=0;
    const dx=Math.sin(owner.yaw),dz=-Math.cos(owner.yaw);
    const x=owner.x+dx*.78,z=owner.z+dz*.78;
    vertex(x+dx*.2,z+dz*.2,pearl);
    vertex(x-dx*.15-dz*.18,z-dz*.15+dx*.18,mint);
    vertex(x-dx*.15+dz*.18,z-dz*.15-dx*.18,mint);
    if(route?.length){
      const goal=route.at(-1),r=.43+(reduced?0:.05*Math.sin(elapsed*6));
      ring(goal,r,.079,shadow);ring(goal,r,.046,mint);ring(goal,.13,.043,pearl);
      let p=owner,offset=1.28;
      for(const next of route){
        const d=Math.hypot(next.x-p.x,next.z-p.z);
        if(!d)continue;
        const ux=(next.x-p.x)/d,uz=(next.z-p.z)/d;
        for(;offset<d&&count<positions.count-6;offset+=.88){
          const x=p.x+offset*ux,z=p.z+offset*uz;
          if(Math.hypot(x-goal.x,z-goal.z)>.75)quad(x,z,ux,uz,.05,.125,mint);
        }
        offset-=d;p=next;
      }
    }
    geometry.setDrawRange(0,count);
    positions.needsUpdate=colors.needsUpdate=true;
  }
  return {update,dispose(){scene.remove(mesh);geometry.dispose();material.dispose();}};
}
