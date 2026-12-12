// Service-rifle hands are constructed in metres in the chassis's local frame.
// Each glove is one indexed surface batch. Two separately weighted sleeve bones
// keep the cloth shoulder-to-cuff continuous while the left wrist moves.
import * as T from 'three';

const TAU = 2 * Math.PI;
const up = new T.Vector3(0, 1, 0);
const skinLength = .44;
const joint = .21;
const geometryCache = new Map();
const materialCache = new Map();
const palettes = [
  {cloth:'#295667', high:'#59c5bf', fold:'#192a38', web:'#293f47', leather:'#626260', edge:'#dfb97c', rubber:'#22242b'},
  {cloth:'#833f37', high:'#f0804b', fold:'#382833', web:'#44343b', leather:'#745e50', edge:'#e3af6d', rubber:'#271f27'}
];

function smooth(a,b,x) {
  const t = T.MathUtils.clamp((x-a)/(b-a),0,1);
  return t*t*(3-2*t);
}

// Tiny tile in true tangent space. The diagonal twill and leather grain have
// different heights and roughness; the lower tier uses the sewn silhouette.
function gloveMaterial(cloth, reduced) {
  const key = cloth + ':' + reduced;
  if (materialCache.has(key)) return materialCache.get(key);
  let material;
  if (reduced) {
    material = new T.MeshLambertMaterial({vertexColors:true});
  } else {
    const n=64, normal=new Uint8Array(n*n*4), finish=new Uint8Array(n*n*4), dye=new Uint8Array(n*n*4);
    const relief=(x,y) => cloth ?
      .48*Math.cos(TAU*(x+2*y)/8) + .20*Math.cos(TAU*(x-y)/4) :
      .37*Math.sin(TAU*(x*7+y*3)/64+1.6*Math.sin(TAU*y/16)) + .18*Math.sin(TAU*(y*9-x*4)/64);
    for(let y=0;y<n;y++) for(let x=0;x<n;x++){
      const i=(y*n+x)*4, height=relief(x,y);
      const dx=relief(x+1,y)-relief(x-1,y), dy=relief(x,y+1)-relief(x,y-1);
      const normalizer=1/Math.hypot(dx*.38,dy*.38,1);
      normal.set([Math.round(127.5*(1-dx*.38*normalizer)),Math.round(127.5*(1-dy*.38*normalizer)),Math.round(127.5*(1+normalizer)),255],i);
      finish.set([255,Math.round((cloth?.88:.73)*255+height*(cloth?16:27)),255,255],i);
      const warp=(x%16===0||y%16===0)?-18:0;
      const value=Math.round(239+height*(cloth?18:13)+(cloth?warp:0));
      dye.set([value,value,value,255],i);
    }
    const tile=data=>{
      const texture=new T.DataTexture(data,n,n);
      texture.wrapS=texture.wrapT=T.RepeatWrapping; texture.generateMipmaps=true;
      texture.minFilter=T.LinearMipmapLinearFilter; texture.magFilter=T.LinearFilter; texture.needsUpdate=true;
      return texture;
    };
    const albedo=tile(dye);albedo.colorSpace=T.SRGBColorSpace;
    material=new T.MeshStandardMaterial({map:albedo,vertexColors:true,roughness:1,normalMap:tile(normal),roughnessMap:tile(finish)});
    material.normalScale.setScalar(cloth?.58:.72);
  }
  material.name = cloth?'Service jacket twill':'Service gloves, oiled leather';
  materialCache.set(key,material);
  return material;
}

// Sections run from wrist to digit tip, or shoulder to cuff. The guiding
// vector specifies the broad anatomical face. Smooth normals and slightly
// squared cross sections retain sidewall volume around each bent finger.
class Panels {
  constructor(reduced){
    this.reduced=reduced; this.positions=[]; this.uvs=[]; this.colors=[]; this.indices=[];
  }
  sweep(rows, face, tint, n, shape=1, pinch=null) {
    const start=this.positions.length/3, color=new T.Color(tint);
    let length=0;
    const path=rows.map(r=>new T.Vector3(...r.slice(0,3)));
    const guide=new T.Vector3(...face);
    for(let j=0;j<rows.length;j++){
      const node=rows[j], at=path[j];
      if(j)length+=at.distanceTo(path[j-1]);
      const tangent=path[Math.min(rows.length-1,j+1)].clone().sub(path[Math.max(0,j-1)]).normalize();
      const a=guide.clone().addScaledVector(tangent,-guide.dot(tangent));
      if(a.lengthSq()<.015)a.set(1,0,0).addScaledVector(tangent,-tangent.x);
      a.normalize();
      const b=tangent.clone().cross(a);
      color.set(node[6]??tint);
      for(let k=0;k<=n;k++){
        const theta=(k%n)*TAU/n, cs=Math.cos(theta),sn=Math.sin(theta);
        const form=pinch?pinch(j,theta):1;
        const point=at.clone().addScaledVector(a,Math.sign(cs)*Math.pow(Math.abs(cs),shape)*node[3]*form)
          .addScaledVector(b,Math.sign(sn)*Math.pow(Math.abs(sn),shape)*node[4]*form);
        this.positions.push(point.x,point.y,point.z);
        this.uvs.push(k/n*TAU*(node[3]+node[4])*.5*36, length*36);
        const v=node[5]??1;
        this.colors.push(color.r*v,color.g*v,color.b*v);
        if(j&&k) {
          const d=start+j*(n+1)+k,c=d-1,b0=d-(n+1),a0=b0-1;
          this.indices.push(a0,b0,d,a0,d,c);
        }
      }
    }
    for(const j of [0,rows.length-1]){
      const center=this.positions.length/3, node=rows[j], off=start+j*(n+1);
      color.set(node[6]??tint);this.positions.push(...path[j].toArray());this.uvs.push(.5,.5);
      this.colors.push(color.r,color.g,color.b);
      for(let k=0;k<n;k++){
        if(j===0)this.indices.push(center,off+k+1,off+k);
        else this.indices.push(center,off+k,off+k+1);
      }
    }
    // Weld the seam's two normal accumulators after each loft.
    (this.seams??=[]).push([start,n,rows.length]);
  }
  geometry(skinned=false){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uvs,2));
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3)); g.setIndex(this.indices); g.computeVertexNormals();
    const norm=g.attributes.normal,v=new T.Vector3(),w=new T.Vector3();
    for(const [start,n,rows] of this.seams)for(let j=0;j<rows;j++){
      const i=start+j*(n+1);v.fromBufferAttribute(norm,i).add(w.fromBufferAttribute(norm,i+n)).normalize();
      norm.setXYZ(i,v.x,v.y,v.z);norm.setXYZ(i+n,v.x,v.y,v.z);
    }
    if(skinned){
      const indices=[],weights=[];
      for(let i=1;i<this.positions.length;i+=3){
        const blend=smooth(joint-.035,joint+.035,this.positions[i]);indices.push(0,1,0,0);weights.push(1-blend,blend,0,0);
      }
      g.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4));
      g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
    }
    g.computeBoundingSphere();return g;
  }
}

function digit(mesh, path, width, face, p, detail){
  const radii=[.82,1,.93,.99,.84,.72,.13];
  const rows=path.map(([x,y,z],i)=>[x,y,z,width*radii[i],width*radii[i]*.91,i===3?.88:1,i>3?p.rubber:i===0?p.web:p.leather]);
  mesh.sweep(rows,face,p.leather,detail?8:5,.85);
  // Padded proximal phalanx lies along its own back, with a low leather welt.
  if(detail){
    const [a,b,c]=path, v=new T.Vector3(...b).sub(new T.Vector3(...a)).normalize();
    const dir=new T.Vector3(...face).addScaledVector(v,-v.dot(new T.Vector3(...face))).normalize();
    function pad(pt,r,lift){return [pt[0]+dir.x*lift,pt[1]+dir.y*lift,pt[2]+dir.z*lift,width*r,width*r*.54];}
    mesh.sweep([pad(a,.13,width*.62),pad(b,.74,width*.79),pad(c,.18,width*.60)],face,p.rubber,6,.80);
  }
}

function glove(side,p,low,onMag=false) {
  const g=new Panels(low), n=low?8:14, palm=side===1, face=palm?[0,1,0]:[0,0,1];
  if(palm){
    // Locations are relative to the grip; the thumb crosses the rear web.
    g.sweep([[.090,-.129,.114,.020,.020],[.073,-.117,.090,.031,.025],
      [.057,-.106,.060,.038,.024],[.052,-.096,.036,.043,.022],[.047,-.092,.010,.042,.018],
      [.043,-.087,-.004,.031,.012],[.043,-.087,-.009,.016,.005]],face,p.leather,n,.76);
    for(let i=0;i<4;i++){
      const yy=-.064-i*.021, z=.007+i*.008;
      if(i===0) digit(g,[[.054,yy,z],[.047,yy+.009,z-.019],[.037,yy+.011,z-.034],
        [.026,yy+.008,z-.048],[.016,yy+.004,z-.057],[.008,yy+.003,z-.055],[.005,yy+.003,z-.054]],.0105,[0,1,0],p,!low);
      else digit(g,[[.052,yy,z+.006],[.046,yy+.001,z-.012],[.036,yy,z-.026],
        [.019,yy,z-.034],[.002,yy-.002,z-.039],[-.012,yy+.001,z-.036],[-.017,yy+.004,z-.034]],.0107-i*.00052,[0,-1,0],p,!low);
    }
    digit(g,[[.055,-.078,.067],[.044,-.060,.056],[.027,-.050,.050],[.009,-.045,.047],
      [-.010,-.046,.039],[-.027,-.051,.025],[-.036,-.057,.019]],.015,[0,1,0],p,!low);
    g.sweep([[.076,-.119,.094,.017,.003],[.077,-.105,.079,.027,.006],
      [.073,-.093,.052,.031,.006],[.068,-.089,.031,.023,.004],[.062,-.087,.019,.014,.002]],face,p.web,n,.68);
  }else if(onMag){
    // At the magazine the back of the left hand faces outboard. Each knuckle
    // flexes from its own root, wrapping onto the front wall at a different height.
    g.sweep([[-.089,-.064,.062,.023,.020],[-.075,-.047,.036,.030,.024],
      [-.065,-.030,.016,.040,.024],[-.058,-.014,.014,.046,.023],[-.050,-.004,.026,.044,.018],
      [-.041,-.002,.036,.033,.010],[-.034,-.002,.041,.023,.004]],[0,1,0],p.leather,n,.78);
    for(let i=0;i<4;i++){
      const y=.026-i*.021, z=i*.002;
      digit(g,[[-.052,y-.008,.008-z],[-.051,y-.002,.024-z],[-.041,y+.001,.040-z],[-.025,y+.004,.049-z],
        [-.008,y+.005,.054-z],[.008,y+.004,.050-z],[.015,y+.003,.045-z]],.0107-i*.00052,[0,0,1],p,!low);
    }
    digit(g,[[-.064,-.026,.030],[-.058,-.009,.011],[-.051,.010,-.005],[-.046,.029,-.020],
      [-.033,.043,-.030],[-.017,.047,-.036],[-.009,.047,-.035]],.015,[-1,0,0],p,!low);
    g.sweep([[-.093,-.052,.046,.020,.004],[-.088,-.040,.029,.026,.005],
      [-.082,-.026,.013,.033,.006],[-.079,-.012,.014,.029,.005],[-.068,-.001,.023,.017,.002]],
      [0,1,0],p.web,n,.72);
  }else{
    // Coordinates relative to the fore-end. Fingers pass under the guard and
    // curl around its right flank; the thumb lies on the opposite flank.
    g.sweep([[-.086,-.065,.080,.023,.019],[-.073,-.053,.061,.030,.024],
      [-.057,-.046,.044,.039,.023],[-.041,-.041,.023,.045,.022],[-.022,-.040,.010,.046,.017],
      [-.003,-.040,.002,.038,.009],[.005,-.039,.000,.025,.003]],face,p.leather,n,.78);
    for(let i=0;i<4;i++){
      const z=-.032+i*.0215, h=i===3?-.010:i===2?-.004:0;
      digit(g,[[-.020,-.043,z],[.003,-.042,z-.003],[.023,-.035,z-.006],[.040,-.026+h*.4,z-.007],
        [.048,-.012+h,z-.005],[.046,.003+h,z-.003],[.044,.008+h,z-.003]],.0107-i*.00052,[0,-1,0],p,!low);
    }
    digit(g,[[-.067,-.036,.052],[-.060,-.018,.032],[-.056,.000,.013],[-.054,.018,-.008],
      [-.048,.028,-.032],[-.043,.035,-.049],[-.041,.036,-.055]],.015,[0,1,0],p,!low);
    g.sweep([[-.083,-.066,.064,.021,.003],[-.074,-.064,.048,.026,.005],
      [-.056,-.061,.027,.031,.005],[-.038,-.059,.013,.029,.004],[-.021,-.057,.003,.018,.002]],
      face,p.web,n,.72);
  }
  if(!palm){
    const thumb=onMag?[[-.067,-.014,.019],[-.057,.003,.003],[-.053,.020,-.013],[-.046,.031,-.023]]:
      [[-.067,-.016,.032],[-.065,.002,.013],[-.062,.017,-.008],[-.054,.029,-.032]];
    g.sweep(thumb.map((v,i)=>[...v,[.003,.008,.007,.002][i],[.002,.0035,.003,.001][i]]),
      [0,0,1],p.web,low?5:8,.76);
    const begin=onMag?[-.091,-.046,.038]:[-.079,-.063,.058];
    const end=onMag?[-.077,-.009,.017]:[-.038,-.060,.009];
    const width=onMag?[0,1,0]:[0,0,1];
    // Three channels on the reinforced dorsum and an edge welt on the exposed
    // thumb flank. Both grasp shapes share topology so the leather flexes in transit.
    for(let k=-1;k<=1;k++){
      const a=new T.Vector3(...begin).addScaledVector(new T.Vector3(...width),k*.012);
      const b=new T.Vector3(...end).addScaledVector(new T.Vector3(...width),k*.011);
      const rows=[0,.23,.76,1].map((t,i)=>{
        const v=a.clone().lerp(b,t);if(onMag)v.x-=.004;else v.y-=.005;
        return [...v.toArray(),[.001,.004,.0035,.001][i],[.0005,.0025,.002,.0005][i]];
      });
      g.sweep(rows,width,k===1?p.edge:p.rubber,low?4:6);
    }
    if(!low){
      const border=onMag?[[-.069,-.033,.056],[-.060,-.012,.040],[-.055,.005,.020],[-.054,.020,.002]]:
        [[-.078,-.044,.064],[-.072,-.031,.047],[-.061,-.020,.030],[-.055,-.009,.017]];
      g.sweep(border.map((v,i)=>[...v,i===3?.0008:.0017,.0014]),width,p.edge,5);
    }
  }
  return g.geometry();
}

function sleeve(p,low,side) {
  const m=new Panels(low),n=low?9:16,face=[1,0,0];
  const profile=[
    [0,.074],[.05,.076],[.09,.070],[.13,.064],[.151,.068],[.168,.061],
    [.191,.058],[.212,.064],[.231,.059],[.249,.063],[.265,.055],[.285,.058],
    [.310,.052],[.333,.054],[.351,.048],[.363,.052],[.375,.046],[.388,.045]
  ];
  const points=low?profile.filter((a,i)=>i%2===0||i===profile.length-1):profile;
  m.sweep(points.map(([y,r])=>[0,y,0,r,r*.93,1-.12*Math.pow(Math.sin(y*35+.4),4)]),face,p.cloth,n,.95,
    (row,a)=>1+.035*Math.cos(3*a+row*.56)+.043*Math.cos(2*a-row*.63));
  m.sweep([[0,.369,0,.049,.045],[0,.377,0,.051,.047],[0,.388,0,.048,.044],
    [0,.402,0,.044,.040],[0,.408,0,.043,.039],[0,.413,0,.039,.035]],face,p.web,n,.9);
  m.sweep([[0,.399,0,.045,.042],[0,.403,0,.046,.043],[0,.407,0,.045,.042],
    [0,.409,0,.043,.040]],face,p.edge,n);
  // Flexible glove gauntlet tucks into the sleeve and terminates at the palm.
  m.sweep([[0,.389,0,.039,.036],[0,.410,0,.038,.034],[0,.424,0,.032,.027],[0,.441,0,.027,.023]],
    face,p.leather,n,.92);
  // The ripstop reinforcement runs over the camera-facing side of the bent
  // forearm. It gathers at the cuff and shares the sleeve's joint weights.
  const patch=[[.230,.056,.007],[.241,.060,.014],[.263,.053,.026],[.287,.056,.027],
    [.309,.051,.026],[.334,.054,.025],[.356,.050,.023],[.371,.049,.017]];
  m.sweep(patch.map(([y,r,w])=>[side*.006,y,r*.93,w,.0032]),face,p.fold,low?6:9,.65);
  if(!low){
    for(const edge of [-1,1]){
      const line=patch.map(([y,r,w])=>[side*.006+w*edge*.83,y,r*.93+.0015,.0017,.0011]);
      m.sweep(line,face,p.high,5);
    }
    const seam=[[.02,.074],[.055,.075],[.09,.068],[.132,.064],[.164,.063],[.190,.058],[.208,.063],
      [.235,.060],[.267,.055],[.286,.058],[.313,.052],[.335,.053],[.352,.048],[.365,.051]];
    const path=seam.map(([y,r])=>[side*r*.83,y,-r*.49,.0038,.0023]);
    m.sweep(path,face,p.fold,5);
    // Corded wrist adjuster panel with a woven keeper.
    m.sweep([[side*.038,.374,-.014,.003,.005],[side*.046,.38,-.012,.006,.010],
      [side*.048,.395,-.006,.006,.009],[side*.043,.406,-.002,.004,.006]],face,p.fold,8,.65);
  }
  return m.geometry(true);
}

function geometry(kind,side,team,low){
  const key=[kind,side,team,low].join(':');
  if(!geometryCache.has(key)){
    const g=kind==='glove'?glove(side,palettes[team],low):sleeve(palettes[team],low,side);
    if(kind==='glove'&&side<0){
      const target=glove(side,palettes[team],low,true);
      g.morphAttributes.position=[target.attributes.position];
      g.morphAttributes.normal=[target.attributes.normal];
      g.computeBoundingSphere();
    }
    geometryCache.set(key,g);
  }
  return geometryCache.get(key);
}

const carryOrigin=new T.Vector3(0,.008,-.328),magOrigin=new T.Vector3(0,-.146,-.159);
const triggerWrist=new T.Vector3(.090,-.129,.114),supportWrist=new T.Vector3(-.086,-.065,.080);
const forward=new T.Quaternion(),magWrist=new T.Vector3(-.089,-.064,.062);
const wrist=new T.Vector3(),shoulder=new T.Vector3(),elbow=new T.Vector3(),dir=new T.Vector3(),next=new T.Vector3();

export function createServiceHands(team,low,gun){
  const rig=new T.Group();
  const arms=[];
  for(const side of [-1,1]){
    const gloveMesh=new T.Mesh(geometry('glove',side,team,low),gloveMaterial(false,low));
    gloveMesh.name=side===1?'Trigger glove':'Support glove';rig.add(gloveMesh);
    const cloth=new T.SkinnedMesh(geometry('sleeve',side,team,low),gloveMaterial(true,low));
    cloth.name=side===1?'Trigger sleeve':'Support sleeve';cloth.frustumCulled=false;
    const bones=[new T.Bone(),new T.Bone()];bones[1].position.y=joint;
    cloth.add(...bones);cloth.bind(new T.Skeleton(bones));rig.add(cloth);
    arms.push({side,glove:gloveMesh,bones});
  }
  rig.add(gun);rig.name='Service rifle and working hands';
  rig.userData={serviceHands:true,low,arms,props:new Map([['reload',gun]]),tip:gun.userData.tip,progress:0};
  poseServiceHands(rig,0);
  return rig;
}

function aimBone(bone,origin,target,length) {
  dir.subVectors(target,origin);
  const dist=dir.length();
  bone.position.copy(origin);bone.quaternion.setFromUnitVectors(up,dir.multiplyScalar(1/Math.max(.001,dist)));
  bone.scale.set(1,dist/length,1);
}

// Move the entire working rig so the magazine stays in the support hand.
// The outward turn keeps the barrel clear of the target through the pull.
export function poseServiceReload(held,progress) {
  const travel=Math.sin(Math.PI*progress);
  held.position.x+=travel*.155;
  held.position.y+=travel*.070;
  held.position.z-=travel*.300;
  held.rotation.set(held.rotation.x-travel*.235,held.rotation.y-travel*.46,held.rotation.z);
}

export function poseServiceHands(rig,progress) {
  const {arms,props}=rig.userData, gun=props.get('reload'), mag=gun.userData.magazine;
  const reach=Math.sin(progress*Math.PI);
  // The left hand closes around the seated magazine before the first pull
  // and lets go only after seating. Time comes exclusively from reloadUntil.
  const grasp=smooth(.028,.215,progress)*(1-smooth(.82,.985,progress));
  const pull=smooth(.226,.438,progress)*(1-smooth(.568,.773,progress));
  const turn=smooth(.30,.50,progress)*(1-smooth(.53,.738,progress));
  gun.position.set(-reach*.014,reach*.028,-reach*.032);
  gun.rotation.set(.24*reach,.50*reach,-.42*reach);
  mag.position.set(-.026*pull,-.136*pull,.043*pull);
  mag.rotation.set(-.11*turn,.18*turn,.135*pull);
  mag.updateMatrix();gun.updateMatrix();
  for(const {side,glove,bones} of arms){
    if(side===1){
      glove.position.copy(gun.position);glove.quaternion.copy(gun.quaternion);
      wrist.copy(triggerWrist);
    }else{
      next.copy(magOrigin).applyMatrix4(mag.matrix);
      glove.position.copy(carryOrigin).lerp(next,grasp);
      // Swing out clear of the receiver on the reach and return arcs.
      const open=Math.sin(Math.PI*grasp);
      glove.position.x-=.047*open;glove.position.y-=.022*open;
      glove.position.applyMatrix4(gun.matrix);
      glove.quaternion.copy(forward).slerp(mag.quaternion,grasp).premultiply(gun.quaternion);
      glove.morphTargetInfluences[0]=grasp;
      wrist.copy(supportWrist).lerp(magWrist,grasp);
    }
    wrist.applyQuaternion(glove.quaternion).add(glove.position);
    shoulder.set(side>0?.218:-.235,-.234,.41);
    elbow.copy(shoulder).lerp(wrist,.49);
    elbow.x+=side*(side===1?.061:.074);elbow.y-=.061;
    aimBone(bones[0],shoulder,elbow,joint);aimBone(bones[1],elbow,wrist,skinLength-joint);
  }
  rig.userData.progress=progress;
}
