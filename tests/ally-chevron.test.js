import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {teamMarker,updateTeamMarker} from '../client/ally-chevron.js';
import {sightClear} from '../game/combat.js';

const viewer={id:'p0',team:0,hp:100};
const state={structures:[],effects:[],time:120};

function shot({range=18,crouched=false,fov=74,height=720,raster=height,subject={},eye,feet,effects=[],aimHeight=1.86}={}){
  // The open sightline is above this map. The separate lip test uses surveyed ground.
  const camera=new T.PerspectiveCamera(fov,16/9,.055,490);
  const actor=new T.Group(),mark=teamMarker();
  camera.position.set(...(eye??[0,1001.62,0]));
  actor.position.set(...(feet??[0,1000,-range]));
  actor.rotation.y=2.2;actor.scale.y=crouched?.73:1;actor.add(mark);
  camera.lookAt(actor.position.clone().add(new T.Vector3(0,aimHeight*actor.scale.y,0)));
  camera.updateMatrixWorld();
  updateTeamMarker(mark,{id:'p1',team:0,hp:100,crouched,...subject},viewer,{...state,effects},camera,height,raster);
  actor.updateMatrixWorld(true);
  const project=p=>{const v=p.project(camera);return [(1+v.x)*height*camera.aspect/2,(1-v.y)*height/2];};
  const vertices=[];
  for(const mesh of mark.children){
    const coordinates=mesh.geometry.attributes.position;
    for(let i=0;i<coordinates.count;i++){
      vertices.push(project(new T.Vector3().fromBufferAttribute(coordinates,i).applyMatrix4(mesh.matrixWorld)));
    }
  }
  const xs=vertices.map(p=>p[0]),ys=vertices.map(p=>p[1]);
  const [headX,headY]=project(actor.position.clone().add(new T.Vector3(0,1.86*actor.scale.y,0)));
  return {mark,width:Math.max(...xs)-Math.min(...xs),thickness:Math.max(...ys)-Math.min(...ys),
    gap:headY-Math.max(...ys),headX,left:Math.min(...xs),right:Math.max(...xs)};
}

test('both stance scales preserve the chevron above the helmet across distance, aspect scaling and aim zoom',()=>{
  for(const crouched of [false,true])for(const fov of [27,55,74,105])for(const range of [1,18,34.68,35.48,75,145]){
    const r=shot({crouched,fov,range});
    assert(r.mark.visible);
    assert(r.width>=14-1e-5&&r.width<=20+1e-5);
    assert(Math.abs(r.thickness/r.width-.675)<1e-5);
    assert(r.gap>=2-1e-5&&r.gap<=6+1e-5);
    assert(Math.abs((r.left+r.right)/2-r.headX)<1e-5);
  }
});

test('the adaptive low-resolution drawing buffer retains ten pixels across the outline',()=>{
  for(const raster of [240,300,450,900,1800]){
    const r=shot({range:70,height:900,raster});
    assert(r.mark.visible);
    assert(r.width>=14-1e-5&&r.width*raster/900>=10-1e-5);
    assert(r.gap*raster/900>=2-1e-5);
  }
});

test('a legal crouched operator whose marker could peek over the chasm lip remains unmarked',()=>{
  const eye=[-45.5965823,4.7043373,-14.7203109],feet=[-38.7613296,.08433735,-27.50816924];
  const point=h=>({x:feet[0],y:feet[1]+h,z:feet[2]});
  const start={x:eye[0],y:eye[1],z:eye[2]};
  assert(sightClear(state,start,point(1.46)));
  assert(!sightClear(state,start,point(1.64*.73)));
  assert(!shot({crouched:true,eye,feet}).mark.visible);
});

test('only living allied bodies in clear sight get a mark, including during smoke growth and expiry',()=>{
  for(const subject of [{id:viewer.id},{team:1},{hp:0}])assert(!shot({subject}).mark.visible);
  assert(!shot({range:1,fov:27,aimHeight:.8}).mark.visible);
  const smoke={kind:'smoke',x:0,y:1001.45,z:-8,starts:119,ends:131,burst:true,radius:2};
  assert(!shot({effects:[smoke]}).mark.visible);
  assert(shot({effects:[{...smoke,burst:false}]}).mark.visible);
  assert(shot({effects:[{...smoke,ends:120}]}).mark.visible);
});

test('the shared mint face and dark rim use scene depth and retain contrast in fog',()=>{
  const a=teamMarker(),b=teamMarker();
  for(let i=0;i<2;i++){
    const mesh=a.children[i];
    assert.equal(mesh.material,b.children[i].material);assert.equal(mesh.geometry,b.children[i].geometry);
    assert(mesh.material.depthTest&&mesh.material.depthWrite&&!mesh.material.transparent&&!mesh.material.fog);
  }
  const luminance=({r,g,b})=>.2126*r+.7152*g+.0722*b;
  assert((luminance(a.children[0].material.color)+.05)/(luminance(a.children[1].material.color)+.05)>10);
});
