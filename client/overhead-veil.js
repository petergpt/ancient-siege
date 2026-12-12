import * as T from 'three';
import {createVeilWisps} from './veil-smoke-art.js';
import {eyeHeight} from '../game/combat.js';
import {smokeGeometryData,smokeOccludes,smokeRayEntry} from '../game/smoke.js';

// A proximity packet may contain a cloud on the other side of a wall. Submit
// only the near surface witnessed by the two operator eyes. Each world ray
// still includes this cloud, the other clouds, cover, actors and held weapon.
export function createOverheadVeil(scene,materialFor){
  const meshes=new Map(),point=new T.Vector3(),sample=new T.Vector3(),centre=new T.Vector3(),local=new T.Vector3();
  const receivedEye=new T.Vector3(),seen=[],accepted=[];
  const direction=new T.Vector3(),fine=new Float32Array(5*5*3),distances=new Float64Array(5*5);
  function clear(){
    for(const mesh of meshes.values())mesh.visible=false;
  }
  function update(state,owner,eye,allows,seconds,night,reduced){
    clear();
    if(!allows||!owner||!state?.effects)return false;
    receivedEye.set(owner.x,owner.y+eyeHeight(owner),owner.z);
    const inside=smokeOccludes(state,eye,eye),receivedInside=smokeOccludes(state,receivedEye,receivedEye);
    if(inside||receivedInside)return inside&&receivedInside;
    for(const e of state.effects){
      if(e.kind!=='smoke'||e.burst!==true||!(e.radius>0&&e.radius<=4)||e.burstAt>state.time||!(e.ends>state.time)||
         ![e.x,e.y,e.z].every(Number.isFinite))continue;
      centre.set(e.x,e.y,e.z);
      const {positions,indices}=smokeGeometryData(e),count=positions.length/3;
      function visible(x,y,z){
        point.set(x,y,z).add(centre);
        sample.copy(eye).sub(point);
        const distance=sample.length();if(distance<.04)return false;
        // Stop just outside the physical surface. A farther face still has
        // the real cloud between this sample and the eye and cannot pass.
        sample.multiplyScalar(.015/distance).add(point);
        return allows(sample,e.id);
      }
      let any=false;
      for(let i=0;i<count;i++){
        const at=i*3;
        seen[i]=visible(positions[at],positions[at+1],positions[at+2]);
        if(seen[i])any=true;
      }
      accepted.length=0;
      for(let i=0;any&&i<indices.length;i+=3){
        const a=indices[i],b=indices[i+1],c=indices[i+2];
        if(!seen[a]||!seen[b]||!seen[c])continue;
        local.set(0,0,0);
        local.add(point.fromArray(positions,3*a)).add(point.fromArray(positions,3*b)).add(point.fromArray(positions,3*c));
        local.multiplyScalar(1/3);
        if(!e.limits)local.setLength(e.radius);
        if(!visible(local.x,local.y,local.z))continue;
        accepted.push(a,b,c);
      }
      let nearPatch=false;
      if(!accepted.length&&centre.distanceTo(eye)<e.radius+2&&Number.isFinite(eye.fov)){
        // Up close a single shell face can cross the whole viewport. Recover
        // only the small surface actually seen through the grounded field.
        const single={effects:[e],time:state.time};
        const sy=Math.sin(eye.yaw),cy=Math.cos(eye.yaw),sp=Math.sin(eye.pitch),cp=Math.cos(eye.pitch);
        const v=Math.tan(eye.fov*Math.PI/360),h=v*eye.aspect;
        function sampleRay(x,y){
          direction.set(sy*cp+x*cy*h-y*sy*sp*v,sp+y*cp*v,-cy*cp+x*sy*h+y*cy*sp*v).normalize();
          const d=smokeRayEntry(single,eye,direction,e.radius*2+2);
          if(!Number.isFinite(d)||d<.04)return 0;
          local.copy(direction).multiplyScalar(d).add(eye).sub(centre);
          return visible(local.x,local.y,local.z)?d:0;
        }
        for(let y=0;y<5;y++)for(let x=0;x<5;x++){
          const k=y*5+x;
          distances[k]=sampleRay((x-2)*.35,(y-2)*.35);
          if(distances[k])local.toArray(fine,k*3);
        }
        for(let y=0;y<4;y++)for(let x=0;x<4;x++){
          const k=y*5+x;
          for(const [a,b,c] of [[k,k+1,k+5],[k+1,k+6,k+5]]){
            if(!distances[a]||!distances[b]||!distances[c])continue;
            const u=((a%5+b%5+c%5)/3-2)*.35;
            const w=((Math.floor(a/5)+Math.floor(b/5)+Math.floor(c/5))/3-2)*.35;
            const d=sampleRay(u,w);
            if(d&&Math.abs(d-(distances[a]+distances[b]+distances[c])/3)<.22){
              accepted.push(count+a,count+b,count+c);nearPatch=true;
            }
          }
        }
      }
      if(!accepted.length)continue;
      let mesh=meshes.get(e.id);
      if(!mesh){
        const geometry=new T.BufferGeometry();
        geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(positions.length+fine.length),3).setUsage(T.DynamicDrawUsage));
        geometry.setIndex(new T.BufferAttribute(new Uint16Array(indices.length),1).setUsage(T.DynamicDrawUsage));
        mesh=new T.Mesh(geometry,materialFor(seconds,night,reduced));mesh.name='Witnessed Veil surface';
        mesh.frustumCulled=false;meshes.set(e.id,mesh);scene.add(mesh);
        mesh.userData.wisps=createVeilWisps(geometry.attributes.position.count);
        mesh.add(mesh.userData.wisps.mesh);
      }
      const g=mesh.geometry;
      g.attributes.position.array.set(positions);
      if(nearPatch)g.attributes.position.array.set(fine,positions.length);
      g.attributes.position.needsUpdate=true;
      g.index.array.set(accepted);g.index.needsUpdate=true;g.setDrawRange(0,accepted.length);
      mesh.userData.wisps.update(g.attributes.position.array,accepted,e.radius);
      mesh.position.copy(centre);mesh.material=materialFor(seconds,night,reduced);mesh.visible=true;
    }
    for(const [id,mesh] of meshes)if(!mesh.visible){
      mesh.removeFromParent();mesh.userData.wisps.dispose();mesh.geometry.dispose();meshes.delete(id);
    }
    return false;
  }
  function dispose(){
    for(const mesh of meshes.values()){mesh.removeFromParent();mesh.userData.wisps.dispose();mesh.geometry.dispose();}
    meshes.clear();
  }
  return {update,clear,dispose};
}
