// Archive geometry is captured from the verified rules. This also supplies an
// accurate coaching view when the original presentation package is unavailable.
const colors=['#93d5ad','#eb967f'];
const siteKindsEs={pit:'Fosa',chasm:'Sima',gate:'Portal'};
export function overhead(canvas,geometry,language='en',focusId=null){
  const size=640,base=document.createElement('canvas');base.width=base.height=size;
  const ctx=base.getContext('2d'),at=n=>size*(.5+n/(2*geometry.limit))*.94+size*.03;
  ctx.fillStyle='#18251f';ctx.fillRect(0,0,size,size);
  const cell=geometry.limit*2/geometry.size;
  for(let z=0;z<geometry.size;z++)for(let x=0;x<geometry.size;x++){
    const i=z*(geometry.size+1)+x,g=geometry.heights[i]*2.4;
    ctx.fillStyle=geometry.river[i]?'#486a70':'rgb('+[Math.round(38+g),Math.round(52+g),Math.round(39+g)]+')';
    ctx.fillRect(at(x*cell-geometry.limit),at(z*cell-geometry.limit),size*.94/geometry.size+1,size*.94/geometry.size+1);
  }
  for(const o of geometry.obstacles){
    ctx.fillStyle=o.type==='tree'?'#17221a':'#5e6157';ctx.beginPath();ctx.arc(at(o.x),at(o.z),Math.min(5,Math.max(.8,o.r||1)),0,Math.PI*2);ctx.fill();
  }
  for(const road of geometry.roads){
    ctx.beginPath();for(const [i,p] of road.points.entries())ctx[i?'lineTo':'moveTo'](at(p[0]),at(p[1]));
    ctx.strokeStyle=road.kind==='lane'?'#b6ac8999':'#a9aa8052';ctx.lineWidth=road.kind==='lane'?5:2;ctx.stroke();
  }
  ctx.font='bold 11px system-ui';ctx.textAlign='center';
  for(const site of geometry.sites){ctx.fillStyle='#d3c4a3';ctx.fillText(((language==='es' && siteKindsEs[site.kind]) || site.kind).toUpperCase(),at(site.x),at(site.z));}
  canvas.width=canvas.height=size;
  return state=>{
    const c=canvas.getContext('2d');c.drawImage(base,0,0);
    for(const o of state.structures)if(o.hp>0){c.fillStyle=colors[o.team];c.fillRect(at(o.x)-3,at(o.z)-3,6,6);}
    for(const o of state.creeps)if(o.hp>0){
      c.fillStyle=colors[o.team];c.beginPath();c.arc(at(o.x),at(o.z),o.vanguard?4:2,0,Math.PI*2);c.fill();
      if(o.vanguard){c.strokeStyle='#ffda79';c.lineWidth=1.5;c.stroke();}
    }
    for(const o of state.field)if(o.kind==='boss'&&o.hp>0){c.fillStyle='#e5bb6e';c.beginPath();c.arc(at(o.x),at(o.z),5,0,Math.PI*2);c.fill();}
    for(const p of state.players)if(p.hp>0){
      c.save();c.translate(at(p.x),at(p.z));c.rotate(p.yaw);c.fillStyle=colors[p.team];
      c.beginPath();c.moveTo(0,-8);c.lineTo(5,5);c.lineTo(0,3);c.lineTo(-5,5);c.closePath();c.strokeStyle='#0b1111';c.lineWidth=2;c.stroke();c.fill();c.restore();
    }
    for(const socket of state.sockets)if(Number.isFinite(socket.fuseEnd)){
      c.strokeStyle='#ffdf74';c.lineWidth=3;c.beginPath();c.arc(at(socket.x),at(socket.z),9,0,Math.PI*2);c.stroke();
    }
    const focus=state.players.find(p=>p.id===focusId&&p.hp>0)
    if(focus){
      c.save();c.translate(at(focus.x),at(focus.z))
      c.beginPath();c.arc(0,0,14,0,Math.PI*2)
      c.strokeStyle='#101713';c.lineWidth=6;c.stroke()
      c.strokeStyle='#ffde88';c.lineWidth=3;c.stroke()
      c.font='bold 16px system-ui';c.textAlign='center';c.fillStyle='#ffedae'
      const label=language==='es'?'TÚ':'YOU',y=at(focus.z)<40?35:-22
      c.strokeStyle='#101713';c.lineWidth=5;c.strokeText(label,0,y);c.fillText(label,0,y);c.restore()
    }
  };
}

export async function recordedWorld(canvas,geo){
  const T=await import('three'),renderer=new T.WebGLRenderer({canvas,antialias:false}),scene=new T.Scene();
  scene.background=new T.Color(0x9faea7);scene.fog=new T.Fog(0x9faea7,35,160);
  const camera=new T.PerspectiveCamera(78,1,.08,240),ground=new T.PlaneGeometry(geo.limit*2,geo.limit*2,geo.size,geo.size);
  ground.rotateX(-Math.PI/2);
  const pos=ground.attributes.position,cs=[];
  for(let i=0;i<pos.count;i++){
    pos.setY(i,geo.heights[i]);const c=new T.Color(geo.river[i]?0x476670:0x52624c);cs.push(c.r,c.g,c.b);
  }
  ground.setAttribute('color',new T.Float32BufferAttribute(cs,3));ground.computeVertexNormals();
  const materials=new Map();function mat(color){
    if(!materials.has(color))materials.set(color,new T.MeshLambertMaterial({color}));
    return materials.get(color);
  }
  const groundMat=new T.MeshLambertMaterial({vertexColors:true});scene.add(new T.Mesh(ground,groundMat));
  scene.add(new T.HemisphereLight(0xffefd4,0x545d51,1.8));
  const sun=new T.DirectionalLight(0xffeed2,1.5);sun.position.set(45,90,-25);scene.add(sun);
  const tree=new T.ConeGeometry(1,1,6),rock=new T.CylinderGeometry(.8,1,1,6),block=new T.BoxGeometry(1,1,1);
  const transform=new T.Object3D(),batches=new Map(),buildings=[];
  for(const o of geo.obstacles){
    const shape=o.type==='tree'?tree:o.halfX?block:rock,color=o.type==='tree'?0x384c3b:0x72786d;
    transform.position.set(o.x,o.y+o.h*.5,o.z);
    transform.scale.set(o.halfX?o.halfX*2:o.r,o.h,o.halfZ?o.halfZ*2:o.r);transform.updateMatrix();
    if(o.buildingId){
      const mesh=new T.Mesh(shape,mat(color));mesh.applyMatrix4(transform.matrix);scene.add(mesh);buildings.push([o.buildingId,mesh]);continue;
    }
    const key=shape.uuid+color;if(!batches.has(key))batches.set(key,{shape,color,matrices:[]});
    batches.get(key).matrices.push(transform.matrix.clone());
  }
  for(const b of batches.values()){
    const mesh=new T.InstancedMesh(b.shape,mat(b.color),b.matrices.length);b.matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));scene.add(mesh);
  }
  const actorGeo=new T.CapsuleGeometry(.29,.95,3,7),actors=new Map();
  return {render(s,id,p){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(w&&h&&(canvas.width!==w||canvas.height!==h)){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
    camera.position.set(p.x,p.y+(p.crouched?1.1:1.62),p.z);camera.rotation.set(p.pitch,-p.yaw,0,'YXZ');
    for(const [id,mesh] of buildings)mesh.visible=s.structures.find(o=>o.id===id)?.hp>0;
    for(const m of actors.values())m.visible=false;
    const ids=new Set();
    for(const a of [...s.players,...s.creeps,...s.field.filter(f=>f.kind==='boss')]){
      if(a.id===id||a.hp<=0)continue;
      ids.add(a.id);
      let m=actors.get(a.id);if(!m){m=new T.Mesh(actorGeo,mat(a.team===0?0x85c7a0:a.team===1?0xd38b7a:0xd7b369));actors.set(a.id,m);scene.add(m);}
      const scale=a.kind==='boss'?2.7:a.vanguard?1.15:a.kind==='creep'?.8:1;m.scale.setScalar(scale);m.position.set(a.x,a.y+.76*scale,a.z);m.visible=true;
    }
    for(const [key,m] of actors)if(!ids.has(key)){scene.remove(m);actors.delete(key);}
    renderer.render(scene,camera);
  },dispose(){for(const m of materials.values())m.dispose();groundMat.dispose();for(const g of [ground,actorGeo,tree,rock,block])g.dispose();renderer.dispose();}};
}
