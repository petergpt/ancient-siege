// Held Service pistol surfaces, authored in the existing first-person coordinates.
// Closed cross-sections carry actual bevel normals in both lighting profiles.
import {Vector3} from 'three';
import {slideInlays} from './arsenal-art.js';
import {sewnSleeve} from './equipment-surfaces.js';

function insideProfileEdge(a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1];
  return [a[0]-dy,a[1]+dx,a[2]];
}
function panels(s,rings,tint,orderedXY=false,capTint=null){
  const edges=rings[0].length;
  const center=ring=>ring.reduce((p,v)=>p.add(new Vector3(...v)),new Vector3()).multiplyScalar(1/edges);
  const centers=rings.map(center);
  for(let j=1;j<rings.length;j++){
    const inner=centers[j-1].clone().lerp(centers[j],.5).toArray();
    for(let i=0;i<edges;i++){
      const next=(i+1)%edges,c=tint(j,i);
      const a=rings[j-1][i],b=rings[j-1][next],d=rings[j][i],e=rings[j][next];
      s.clothFace(c,a,b,e,true,orderedXY?insideProfileEdge(a,b):inner);
      s.clothFace(c,a,e,d,true,orderedXY?insideProfileEdge(d,e):inner);
    }
  }
  for(const j of [0,rings.length-1]){
    const inner=centers[j===0?1:j-1].toArray(),p=centers[j].toArray();
    for(let i=0;i<edges;i++)s.clothFace(capTint??tint(j,i),p,rings[j][i],rings[j][(i+1)%edges],true,inner);
  }
}

function lower(s,team){
  const oxide=team?'#68564a':'#53645e',grip=team?'#483e39':'#3c4b47';
  const frame=[[-.165,.016,-.010,.014],[-.152,.023,-.017,.016],[-.105,.025,-.018,.016],
    [-.078,.026,-.018,.016],[-.051,.024,-.012,.014],[-.017,.025,-.015,.015],
    [.018,.024,-.017,.016],[.026,.018,-.008,.015]];
  const rings=frame.map(([z,w,b,t])=>[[-w+.006,b,z],[w-.006,b,z],[w,b+.006,z],[w,t-.003,z],
    [w-.003,t,z],[-w+.003,t,z],[-w,t-.003,z],[-w,b+.006,z]]);
  panels(s,rings,(j,i)=>i===3||i===5?'#677470':i===1||i===7?'#343d3b':oxide,false,'#4c5755');
  // The handle swells below the web of the hand and tapers at the magazine shoe.
  const handle=[[-.124,.024,.025,.023],[-.116,.027,.023,.028],[-.081,.029,.015,.032],
    [-.045,.027,.008,.028],[-.019,.022,.007,.024],[-.010,.018,.009,.019]];
  panels(s,handle.map(([y,w,z,d])=>[[-w+.006,y,z+d],[w-.006,y,z+d],[w,y,z+d-.008],
    [w,y,z-d+.009],[w-.006,y,z-d],[-w+.006,y,z-d],[-w,y,z-d+.009],[-w,y,z+d-.008]]),
    (j,i)=>i===2||i===6?grip:i===4?'#2e3635':oxide);
  s.rod('#47504e',[0,-.012,-.080],[0,-.050,-.060],.010,6);
  s.rod('#58605b',[0,-.050,-.060],[0,-.049,-.008],.010,6);
  // A fixed narrow rib catches a different light underneath the moving upper.
  s.rod('#727d79',[0,.027,-.178],[0,.027,-.019],.026,10);
  for(const side of [-1,1]){
    s.rod('#3a4240',[side*.025,-.014,-.13],[side*.025,-.013,-.084],.0045,5);
    s.rod('#776e5e',[side*.024,-.002,-.060],[side*.024,-.001,-.029],.005,6);
  }
}
function upper(s,team,low){
  const steel='#637279',crown='#829092',bevel='#a3aca5',dark='#414d52';
  // The inspection recess is part of the upper surface. Longitudinal sections
  // turn down into its floor and back out to the grazing-light edge.
  const rows=[[-.177,.019,.044,0],[-.168,.024,.051,0],[-.137,.025,.053,0],
    [-.103,.025,.053,0],[-.096,.025,.053,.0065],[-.062,.025,.053,.0065],
    [-.057,.025,.053,0],[-.033,.025,.053,0]];
  for(let i=0;i<(low?3:5);i++){
    const z=-.030+i*(low?.011:.007);
    rows.push([z,.025,.053,0],[z+.0025,.023,.053,0]);
  }
  rows.push([.011,.0254,.053,0],[.017,.024,.0515,0],[.022,.020,.046,0]);
  const rings=rows.map(([z,w,t,well])=>[[-w+.005,.0105,z],[w-.005,.0105,z],[w,.016,z],
    [w,t-.014,z],[w-.006,t-.0035,z],[.011,t,z],[.009,t-well,z],
    [-.008,t-well,z],[-.010,t,z],[-w+.006,t-.0035,z],[-w,t-.014,z],[-w,.016,z]]);
  panels(s,rings,(j,i)=>{
    if(i===5||i===7)return rows[j][3]?'#444e50':crown;
    if(i===6)return rows[j][3]?'#434e53':crown;
    if(i===3||i===9)return bevel;
    if(i===4||i===8)return crown;
    return i===2||i===10?(j>=8&&j<rows.length-3&&j%2?dark:steel):'#374348';
  },true);
  // These are the named Service sight blades and inserts, in the same positions.
  const edge=team?'#bda27e':'#95aca1';
  for(const side of [-1,1]){
    s.box('#35403d',side*.019,.060,.007,.013,.020,.020);
    s.box(edge,side*.019,.067,.018,.008,.006,.003);
  }
  s.box('#323b3a',0,.059,-.159,.012,.021,.021);
  s.box(edge,0,.068,-.151,.008,.005,.005);
  s.box('#738389',0,.030,.023,.035,.026,.005);
  slideInlays(s,false);
}
export function sculptServicePistol(s,team,slide,low){
  if(slide)upper(s,team,low);else lower(s,team);
}

// Cross-sections follow each distinct glove digit all the way to its contact.
function finger(s,points,width,cloth,leather,low,pad=null){
  const count=low?5:7,axis=new Vector3(0,1,0);
  const centers=points.map(v=>new Vector3(...v));
  const rings=centers.map((v,j)=>{
    const tangent=centers[Math.min(j+1,centers.length-1)].clone().sub(centers[Math.max(j-1,0)]).normalize();
    const u=axis.clone().addScaledVector(tangent,-tangent.y).normalize(),across=tangent.clone().cross(u);
    const r=width*(pad?[.76,1.17,.95,.80,.49]:[.80,1,.96,.83,.49])[j];
    return Array.from({length:count},(_,k)=>{
      const theta=2*Math.PI*k/count;
      return v.clone().addScaledVector(u,.81*r*Math.cos(theta)).addScaledVector(across,r*Math.sin(theta)).toArray();
    });
  });
  panels(s,rings,(j,i)=>{
    if(j<=2&&(i===0||i===count-1))return pad??cloth;
    return j>=3?leather:i<=1?cloth:leather;
  },false,leather);
}
export function sculptServicePistolHand(s,team,side,low){
  const cloth=team?'#826855':'#777775',leather=team?'#514039':'#42454b',rubber='#28292f';
  const pad=team?'#a47952':'#467580';
  const right=side===1;
  const wrist=right?[.065,-.111,.077]:[-.088,-.078,-.016];
  sewnSleeve(s,team,side,right?[.20,-.29,.32]:[-.21,-.29,.18],wrist);
  const x=right?.046:-.043,z=right?.028:.009;
  // Oval padded palm with a lighter side gusset and a separate knuckle panel.
  const palm=right?[
    [-.128,.019,.027,.039],[-.117,.018,.025,.019],[-.106,.025,.034,.012],
    [-.082,.026,.039,.003],[-.056,.025,.035,-.004],[-.040,.018,.024,-.006]
  ].map(([y,w,d,dz])=>[y,x+.015*Math.max(0,(-.07-y)/.05),z+dz,w,d]):[
    [-.103,-.082,.003,.022,.024],[-.080,-.084,-.011,.028,.034],[-.060,-.077,-.023,.030,.041],
    [-.043,-.068,-.033,.028,.037],[-.029,-.055,-.044,.025,.029],[-.022,-.040,-.054,.014,.018]
  ];
  panels(s,palm.map(([y,cx,cz,w,d])=>Array.from({length:8},(_,i)=>{
    const a=i*Math.PI/4;
    return [cx+w*Math.cos(a),y,cz+d*Math.sin(a)];
  })),(j,i)=>j===1?rubber:i<=4?cloth:leather,false,cloth);
  // Three fingers on the far grip, four on the facing glove. The offset rows
  // interlock under the frame without forming a single block across the wrist.
  if(right){
    for(const y of [-.052,-.073,-.094]){
      finger(s,[[.047,y+.004,.003],[.043,y,-.013],[.032,y-.002,-.021],
        [.013,y-.003,-.023],[-.005,y-.002,-.019]],.010,cloth,leather,low);
    }
  }else{
    // The support hand is rolled upwards. Each padded knuckle crests on the
    // back of the same glove, then the fingertip curls onto the far grip.
    const knuckles=[[-.066,-.025,-.046,-.056],[-.078,-.034,-.034,-.073],
      [-.088,-.045,-.024,-.090],[-.091,-.061,-.015,-.105]];
    knuckles.forEach(([kx,ky,kz,y],i)=>{
      const path=[[kx+.008,ky-.006,kz+.012],[kx,ky,kz],[kx+.012,ky-.003,kz-.012],
        [-.018,y-.003,-.040],[.005,y-.002,-.036]];
      finger(s,path,i===3?.008:.012,cloth,leather,low,i===3?null:pad);
    });
  }
  const thumb=right?[[.050,-.070,.043],[.042,-.055,.045],[.027,-.039,.042],[.013,-.033,.038],[-.001,-.033,.032]]:
    [[-.056,-.079,.019],[-.053,-.060,-.001],[-.047,-.044,-.020],[-.037,-.032,-.044],[-.028,-.022,-.064]];
  finger(s,thumb,right?.014:.015,cloth,leather,low);
  if(right)finger(s,[[.050,-.049,.018],[.046,-.038,-.008],[.039,-.033,-.031],[.030,-.027,-.051],[.025,-.023,-.064]],.010,cloth,leather,low);
  if(right&&!low)s.rod(cloth,[x+.018,-.091,z+.030],[x+.018,-.057,z+.022],.004,5);
}

// The existing presented shot starts on this picture. Return the travelling
// piece to its seat within a tenth of a second using the existing view clock.
export function servicePistolTravel(age){
  if(!(age>=0&&age<.10))return 0;
  const t=age/.10;
  return .033*(1-t*t*(3-2*t));
}
