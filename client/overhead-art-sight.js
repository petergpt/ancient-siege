// Test the physical operator eye against authored scene geometry. Mesh bounds
// share a spatial grid. Individual instances retain their exact world bounds.
// Neither WebGL readback nor a renderer query may block game input.
import * as T from 'three';

const CELL=12,BOX_VALUES=6,MATRIX_VALUES=16;
const bin=(x,z)=>x*8192+z;
const cell=n=>Math.floor(n/CELL);
const finite=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);

export function createGroundArtSight(root,extra=[]){
  const groups=[],bins=new Map(),large=new Set(),triangles=new WeakMap();
  const matrix=new T.Matrix4(),world=new T.Matrix4(),localRay=new T.Ray(),worldRay=new T.Ray();
  const origin=new T.Vector3(),end=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),hit=new T.Vector3();
  const rays=new Map();
  let query=0,rayStamp=0;
  const bound=new T.Box3(),inverse=new T.Matrix4();
  let built=false,pending;
  function index(e){
    e.lastRay=0;
    const box=e.box,loX=cell(box.min.x),hiX=cell(box.max.x),loZ=cell(box.min.z),hiZ=cell(box.max.z);
    if((hiX-loX+1)*(hiZ-loZ+1)>128){large.add(e);e.cells.push(large);return;}
    for(let x=loX;x<=hiX;x++)for(let z=loZ;z<=hiZ;z++){
      const key=bin(x,z);
      if(!bins.has(key))bins.set(key,new Set());
      const bucket=bins.get(key);bucket.add(e);e.cells.push(bucket);
    }
  }
  // A single foliage batch can span the entire map. During preparation
  // split large batches by midpoint, then index each group's FULL bounds.
  // Each row lives in one group. Crossing a cell edge never clips a box.
  // The parts share the original rows. Only offsets and bounds are new.
  function prepareParts(entry){
    const {rows,stride}=entry,parts=new Map();
    for(let i=0;i<entry.end;i+=stride){
      bound.min.fromArray(rows,i);bound.max.fromArray(rows,i+3);
      const x=cell((bound.min.x+bound.max.x)*.5),z=cell((bound.min.z+bound.max.z)*.5);
      const key=bin(x,z);
      let part=parts.get(key);
      if(!part){
        part={g:entry.g,box:new T.Box3(),cells:[],rows,stride,offsets:[]};
        parts.set(key,part);
      }
      part.box.union(bound);part.offsets.push(i);
    }
    if(parts.size===1){index(entry);return entry;}
    let first=null;
    for(const part of parts.values()){
      part.next=first;first=part;
      index(part);
    }
    return first;
  }
  // Each row stores its exact world bounds and,
  // for solid geometry, its inverse transform. Float64 preserves the original
  // Box3 and Matrix4 precision without a separate object graph per plant.
  function collect(mesh,preparing=false){
    const g=mesh.geometry,material=mesh.material;
    if(!mesh.isMesh||!g?.attributes.position||material?.depthWrite===false)return null;
    const pos=g.attributes.position,corner=g.attributes.corner,extent=g.attributes.extent;
    const cards=!!(corner&&extent),stride=cards?BOX_VALUES:BOX_VALUES+MATRIX_VALUES;
    const count=cards?Math.ceil(pos.count/4):mesh.isInstancedMesh?mesh.count:1;
    const entry={g,box:new T.Box3(),cells:[],rows:new Float64Array(count*stride),stride,end:0};
    function record(){
      entry.box.union(bound);
      bound.min.toArray(entry.rows,entry.end);
      bound.max.toArray(entry.rows,entry.end+3);
      if(!cards)inverse.copy(world).invert().toArray(entry.rows,entry.end+BOX_VALUES);
      entry.end+=stride;
    }
    if(cards){
      // The complete turning card envelope conservatively includes every opaque texel.
      for(let i=0;i<pos.count;i+=4){
        const radius=Math.abs(corner.getX(i)*extent.getX(i));
        const low=corner.getY(i)*extent.getY(i),high=corner.getY(i+3)*extent.getY(i+3);
        if(radius===0)continue;
        a.fromBufferAttribute(pos,i);
        bound.min.set(a.x-radius,a.y+low,a.z-radius);bound.max.set(a.x+radius,a.y+high,a.z+radius);
        bound.applyMatrix4(mesh.matrixWorld);record();
      }
    }else{
      if(!g.boundingBox)g.computeBoundingBox();
      if(g.boundingBox.isEmpty())return null;
      for(let i=0;i<count;i++){
        if(mesh.isInstancedMesh){mesh.getMatrixAt(i,matrix);world.multiplyMatrices(mesh.matrixWorld,matrix);}
        else world.copy(mesh.matrixWorld);
        if(world.determinant()===0)continue;
        bound.copy(g.boundingBox).applyMatrix4(world);record();
      }
    }
    if(!entry.end)return null;
    if(preparing&&entry.end>=64*stride)return prepareParts(entry);
    index(entry);return entry;
  }
  function* rebuild(){
    // Keep both active and inactive LOD sources, including original Low meshes
    // packed into a changing camera-specific index buffer for normal drawing.
    root.updateWorldMatrix(true,true);
    const all=new Set(extra);
    root.traverse(o=>{if(o.isMesh&&!o.userData.overheadPacked)all.add(o);});
    let batch=0;
    for(const mesh of all){
      if(!mesh.material||mesh.material.depthWrite===false)continue;
      // A packed structure can disappear without its geometry changing.
      // Its life comes from public HP. Camera culling must never open sight.
      const structure=mesh.userData.overheadStructure,alive=structure?.alive;
      const entry=alive===false?null:collect(mesh,true);
      if(mesh.isInstancedMesh||mesh.userData.overheadAlternate||structure){
        groups.push({mesh,entry,version:mesh.instanceMatrix?.version,geometry:mesh.geometry,structure,alive});
      }
      if(++batch%12===0)yield;
    }
    built=true;
  }
  function advance(){
    pending??=rebuild();
    if(pending.next().done)pending=null;
  }
  // Build the same complete eye index in small slices during shader linking.
  // An early draw can finish the remainder before testing a single ray.
  async function prepare(tasks){
    while(!built){advance();await tasks.checkpoint();}
  }
  function sync(){
    while(!built)advance();
    for(const row of groups){
      const mesh=row.mesh,version=mesh.instanceMatrix?.version;
      const alive=row.structure?.alive;
      if(version===row.version&&mesh.geometry===row.geometry&&alive===row.alive)continue;
      rays.clear();
      // Remove every old part before publishing the replacement. Changing
      // meshes use the original single envelope on rebuild, so LOD swaps
      // and structure changes never allocate new partitions in play.
      for(let part=row.entry;part;part=part.next)
        for(let i=0;i<part.cells.length;i++)part.cells[i].delete(part);
      row.entry=alive===false?null:collect(mesh);
      row.version=version;row.geometry=mesh.geometry;row.alive=alive;
    }
  }
  // Packed static meshes can span an entire district. Bin their triangle
  // references once in geometry-local space instead of scanning the whole batch.
  function triangleGrid(g,n){
    if(triangles.has(g))return triangles.get(g);
    const grid=new Map(),box=g.boundingBox,idx=g.index?.array,pos=g.attributes.position;
    // Terrain rows are long, narrow strips. Use both dimensions so the
    // common case visits a few local faces, even on a very elongated row.
    const dx=box.max.x-box.min.x,dz=box.max.z-box.min.z;
    const side=Math.max(Math.sqrt(dx*dz),Math.max(dx,dz)/12,.01)/Math.sqrt(n/48);
    const at=v=>Math.floor(v/side);
    for(let i=0;i<n;i+=3){
      a.fromBufferAttribute(pos,idx?idx[i]:i);b.fromBufferAttribute(pos,idx?idx[i+1]:i+1);c.fromBufferAttribute(pos,idx?idx[i+2]:i+2);
      const x0=at(Math.min(a.x,b.x,c.x)),x1=at(Math.max(a.x,b.x,c.x));
      const z0=at(Math.min(a.z,b.z,c.z)),z1=at(Math.max(a.z,b.z,c.z));
      for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
        const key=bin(x,z);
        let group=grid.get(key);
        if(!group){group={faces:[],box:new T.Box3()};grid.set(key,group);}
        group.box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
        group.faces.push(i);
      }
    }
    const data={grid,at,visit:new Uint32Array(Math.ceil(n/3))};triangles.set(g,data);return data;
  }
  function blocks(e){
    // An entry can occupy many cells. A stamp avoids rebuilding a visited
    // set for each ray and needs no allocation as the part count grows.
    if(e.lastRay===rayStamp)return false;
    e.lastRay=rayStamp;
    if(!e.box.intersectsBox(segmentBox)||!worldRay.intersectsBox(e.box))return false;
    const {min,max}=segmentBox,{rows,stride}=e;
    const count=e.offsets?.length??e.end/stride;
    for(let j=0;j<count;j++){
      const i=e.offsets?e.offsets[j]:j*stride;
      if(rows[i]>max.x||rows[i+1]>max.y||rows[i+2]>max.z||
         rows[i+3]<min.x||rows[i+4]<min.y||rows[i+5]<min.z)continue;
      bound.min.fromArray(rows,i);bound.max.fromArray(rows,i+3);
      if(!worldRay.intersectsBox(bound))continue;
      if(stride===BOX_VALUES||solidBlocks(e.g,inverse.fromArray(rows,i+BOX_VALUES)))return true;
    }
    return false;
  }
  function solidBlocks(g,inverse){
    origin.copy(worldRay.origin).applyMatrix4(inverse);end.copy(point).applyMatrix4(inverse);
    localRay.origin.copy(origin);localRay.direction.subVectors(end,origin);
    const limit=localRay.direction.lengthSq();if(!limit)return true;
    localRay.direction.normalize();
    const pos=g.attributes.position,idx=g.index?.array,n=idx?.length??pos.count;
    function triangleBlocks(i){
      a.fromBufferAttribute(pos,idx?idx[i]:i);b.fromBufferAttribute(pos,idx?idx[i+1]:i+1);c.fromBufferAttribute(pos,idx?idx[i+2]:i+2);
      return localRay.intersectTriangle(a,b,c,false,hit)&&origin.distanceToSquared(hit)<=limit;
    }
    if(n<768){
      for(let i=0;i<n;i+=3)if(triangleBlocks(i))return true;
      return false;
    }
    const {grid,at,visit}=triangleGrid(g,n),box=g.boundingBox,stamp=++query;
    const x0=at(Math.max(box.min.x,Math.min(origin.x,end.x))),x1=at(Math.min(box.max.x,Math.max(origin.x,end.x)));
    const z0=at(Math.max(box.min.z,Math.min(origin.z,end.z))),z1=at(Math.min(box.max.z,Math.max(origin.z,end.z)));
    const loY=Math.min(origin.y,end.y),hiY=Math.max(origin.y,end.y);
    for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
      const group=grid.get(bin(x,z));if(!group)continue;
      // Bounds enclose complete triangles. A face crossing a bin edge is
      // never clipped, and final tests still use the exact segment.
      if(group.box.max.y<loY||group.box.min.y>hiY||!localRay.intersectsBox(group.box))continue;
      for(const i of group.faces){
        if(visit[i/3]===stamp)continue;visit[i/3]=stamp;
        if(triangleBlocks(i))return true;
      }
    }
    return false;
  }
  const point=new T.Vector3(),segmentBox=new T.Box3();
  function allows(eye,target){
    if(!finite(eye)||!finite(target)||!root)return false;
    if(!built)sync();
    // Several draws use exactly the same received ground eye and endpoint.
    // Reuse only the static mesh intersection, never actor or smoke visibility.
    // No rounding at cover edges. Any index change invalidates both outcomes.
    const key=eye.x+','+eye.y+','+eye.z+','+target.x+','+target.y+','+target.z;
    const prior=rays.get(key);
    if(prior!==undefined)return prior;
    const clear=trace(eye,target);
    if(rays.size>=256)rays.clear();
    rays.set(key,clear);
    return clear;
  }
  function trace(eye,target){
    point.copy(target);worldRay.origin.copy(eye);worldRay.direction.subVectors(point,worldRay.origin);
    if(!worldRay.direction.lengthSq())return false;
    segmentBox.setFromPoints([worldRay.origin,point]);worldRay.direction.normalize();rayStamp++;
    for(const e of large)if(blocks(e))return false;
    for(let x=cell(segmentBox.min.x);x<=cell(segmentBox.max.x);x++)
      for(let z=cell(segmentBox.min.z);z<=cell(segmentBox.max.z);z++)
        for(const e of bins.get(bin(x,z))??[])if(blocks(e))return false;
    return true;
  }
  allows.sync=sync;
  allows.prepare=prepare;
  return allows;
}
