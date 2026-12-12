import * as T from 'three';

// Each row of tiles shares a static index buffer. Select a continuous span
// from the first visible tile through the last. A gap can only add overdraw.
// Turning, panning and zooming change draw ranges without uploading terrain.
// The ground-eye sight index reads every triangle, including off-camera tiles.
export function groundBatch(terrain,tiles,columns){
  const matrix=new T.Matrix4(),previous=new T.Matrix4(),frustum=new T.Frustum(),rows=[];
  let positioned=false;
  for(let start=0;start<tiles.length;start+=columns){
    const cells=tiles.slice(start,start+columns),g=new T.BufferGeometry();
    for(const [key,a] of Object.entries(terrain.geometry.attributes))g.setAttribute(key,a);
    const index=new Uint32Array(cells.reduce((sum,t)=>sum+t.indices.length,0));
    g.boundingBox=new T.Box3();
    let offset=0;
    const spans=cells.map(({indices,box})=>{
      const begin=offset;
      index.set(indices,offset);offset+=indices.length;
      g.boundingBox.union(box);
      return {box,begin,end:offset};
    });
    g.setIndex(new T.BufferAttribute(index,1));
    g.boundingSphere=g.boundingBox.getBoundingSphere(new T.Sphere());
    const mesh=new T.Mesh(g,terrain.material);
    mesh.name='Ground tile';
    rows.push({mesh,spans});
  }
  function update(camera){
    camera.updateMatrixWorld();
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(positioned&&matrix.equals(previous))return false;
    previous.copy(matrix);positioned=true;
    frustum.setFromProjectionMatrix(matrix);
    for(const {mesh,spans} of rows){
      let first=Infinity,end=0;
      for(const cell of spans)if(frustum.intersectsBox(cell.box)){
        first=Math.min(first,cell.begin);end=cell.end;
      }
      mesh.visible=end>0;
      mesh.geometry.setDrawRange(mesh.visible?first:0,mesh.visible?end-first:0);
    }
    return true;
  }
  return {meshes:rows.map(r=>r.mesh),update,frustum};
}

// The static cells own the full transforms for ground-level visibility. The
// camera draws a compact copy containing the same geometry, paint and tint.
// Keep the original cell LOD and conservative per-instance sphere tests.
export function instanceBatch(sources){
  const {geometry,material,name}=sources[0];
  const count=sources.reduce((sum,source)=>sum+source.count,0);
  const mesh=new T.InstancedMesh(geometry,material,count),slots=new Int32Array(count);
  mesh.name=name;mesh.frustumCulled=false;mesh.userData.overheadPacked=true;
  mesh.setColorAt(0,new T.Color());
  const matrix=new T.Matrix4(),sphere=new T.Sphere();
  if(!geometry.boundingSphere)geometry.computeBoundingSphere();
  const bounds=new Float64Array(count*4);
  let base=0;
  const groups=sources.map(source=>{
    const start=base;
    // Before the first camera update, survey callers still get the entire
    // scene in its original pose. Never expose placeholder identity matrices.
    mesh.instanceMatrix.array.set(source.instanceMatrix.array.subarray(0,16*source.count),16*start);
    mesh.instanceColor.array.set(source.instanceColor.array.subarray(0,3*source.count),3*start);
    for(let i=0;i<source.count;i++){
      slots[base]=base;
      source.getMatrixAt(i,matrix);
      sphere.copy(geometry.boundingSphere).applyMatrix4(matrix);
      sphere.center.toArray(bounds,4*base);bounds[4*base+3]=sphere.radius+.001;
      base++;
    }
    return {source,start};
  });
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.instanceColor.setUsage(T.DynamicDrawUsage);
  function update(frustum){
    const planes=frustum.planes;
    let first=Infinity,last=-1,count=0;
    for(const {source,start} of groups){
      if(!source.visible||!frustum.intersectsSphere(source.boundingSphere))continue;
      outer:for(let i=0;i<source.count;i++){
        const id=start+i,k=id*4,x=bounds[k],y=bounds[k+1],z=bounds[k+2],r=bounds[k+3];
        for(let j=0;j<6;j++){
          const plane=planes[j],n=plane.normal;
          if(n.x*x+n.y*y+n.z*z+plane.constant < -r)continue outer;
        }
        if(slots[count]!==id){
          first=Math.min(first,count);last=count;
          slots[count]=id;
          mesh.instanceMatrix.copyAt(count,source.instanceMatrix,i);
          mesh.instanceColor.copyAt(count,source.instanceColor,i);
        }
        count++;
      }
    }
    mesh.count=count;mesh.visible=count>0;
    if(last<0)return;
    // Retain earlier ranges too. A second update can shorten the prefix
    // before Three has uploaded its previous changes.
    for(const a of [mesh.instanceMatrix,mesh.instanceColor]){
      a.addUpdateRange(first*a.itemSize,(last-first+1)*a.itemSize);a.needsUpdate=true;
    }
  }
  return {mesh,update};
}
