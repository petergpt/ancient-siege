import * as T from 'three';
import {heightAt, riverDistance, WATER_HEIGHT} from '../game/map.js';

// A thin board tears into long fibres. Thick bark flakes and masonry chips break across the grain.
const materials={
  wood:{geometry:new T.ConeGeometry(1,1,4),colors:['#edc384','#ca8d4d','#ffe0a8'],count:7,
    width:.026,height:.19,depth:.018,life:.36,speed:1.7,lift:1.15},
  trunk:{geometry:new T.BoxGeometry(1,1,1),colors:['#915c3b','#674735','#be855e'],count:5,
    width:.061,height:.091,depth:.018,life:.28,speed:1.15,lift:.73},
  stone:{geometry:new T.DodecahedronGeometry(1),colors:['#c4cad0','#a0a9ad','#81888b'],count:5,
    width:.032,height:.038,depth:.028,life:.24,speed:1.38,lift:.84}
};
// The imprint and ejecta both start at the participant's confirmed terrain hit.
const imprint=new T.CircleGeometry(1,7);
const faceNormal=new T.Vector3(0,0,1);
const grit=materials.stone.geometry;
const bankSoil=['#62574a','#a69a78','#796c54'];
const shale=['#49474a','#958a82','#71696a'];
const silt=['#465e59','#71847a','#587369'];
export const impactGeometries=[...Object.values(materials).map(m=>m.geometry),imprint];

function groundStrike(event,spawn,materialFor){
  const {x,y,z}=event;
  const ground=heightAt(x,z),wet=ground<WATER_HEIGHT && Math.abs(riverDistance(x,z))<8;
  const tones=wet?silt:riverDistance(x,z)<0?shale:bankSoil;
  const normal=new T.Vector3(heightAt(x-.12,z)-heightAt(x+.12,z),.24,
    heightAt(x,z-.12)-heightAt(x,z+.12)).normalize();
  const mark=new T.Mesh(imprint,materialFor(tones[0]));
  mark.quaternion.setFromUnitVectors(faceNormal,normal);
  mark.position.set(x,ground,z).addScaledVector(normal,.025);
  spawn(mark,.46,(m,t)=>{
    const radius=.085*(1-t*t);
    m.scale.set(radius,radius*.68,1);
  });
  const seed=event.id??0;
  for(let i=0;i<4;i++){
    const angle=seed*1.61+i*2.4,radius=.35+.13*i;
    const chip=new T.Mesh(grit,materialFor(tones[1+i%2]));
    spawn(chip,wet?.27:.34,(m,progress)=>{
      const t=progress*.34;
      m.position.set(x+Math.cos(angle)*radius*t,
        Math.max(y,ground)+.02+t*(.86+i*.19)-3.4*t*t,z+Math.sin(angle)*radius*t);
      m.rotation.set(angle+t*3,angle,t*8);
      m.scale.setScalar((.02+.005*i)*(1-progress*progress));
    });
  }
}

export function spawnCoverDebris(event,source,spawn,materialFor){
  if(event.material==='ground'){
    groundStrike(event,spawn,materialFor);
    return true;
  }
  const material=materials[event.material];
  if(!material)return false;
  const dx=(source?.x??event.x)-event.x,dz=(source?.z??event.z)-event.z;
  const bearing=Math.atan2(dx,dz),seed=event.id??0;
  for(let i=0;i<material.count;i++){
    const phase=(i+.5)/material.count-.5;
    const jitter=Math.sin(i*5.63+seed*2.43);
    const angle=bearing+phase*2.6+jitter*.10;
    const speed=material.speed*(.72+.28*Math.cos(i*2.44+seed));
    const vx=speed*Math.sin(angle),vz=speed*Math.cos(angle);
    const vy=material.lift*(1.1+.55*Math.sin(i*3.36+seed));
    const size=.84+.26*Math.cos(i*1.55+seed),life=material.life*(1+.15*jitter);
    const mesh=new T.Mesh(material.geometry,materialFor(material.colors[i%material.colors.length]));
    mesh.position.set(event.x,event.y,event.z);
    spawn(mesh,life,(m,progress)=>{
      const t=progress*life+.014;
      m.position.set(event.x+vx*t,event.y+vy*t-3.4*t*t,event.z+vz*t);
      m.rotation.set(.45+jitter*.9+t*5,angle+t*2.9,phase*1.8+t*(i%2?4:-4));
      const scale=size*(1-progress*progress);
      m.scale.set(material.width*scale,material.height*scale,material.depth*scale);
    });
  }
  return true;
}
