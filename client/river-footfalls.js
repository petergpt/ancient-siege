// Local water response for already drawn allied bodies. A mark stays attached
// to its original step in world space, never to a moving actor or a hidden row.
import * as T from 'three';
import {sightClear} from '../game/combat.js';
import {WATER_HEIGHT} from '../game/map.js';
import {waterDepth} from './river-audio.js';

function makeSpray(){
  const geometry=new T.BufferGeometry();
  const positions=[-1,0,-1, -1,0,1, 1,0,1, 1,0,-1],spray=Array(12).fill(0);
  const indices=[0,1,2,0,2,3];
  for(let i=0;i<11;i++){
    const j=positions.length/3,a=i*2.4,r=.4+(i*7%11)*.031;
    const w=.018+.012*(i%3),h=.037+.011*(i%4);
    positions.push(-w,0,0, 0,h,0, w,0,0, 0,-h,0, 0,0,w, 0,0,-w);
    for(let k=0;k<6;k++)spray.push(r*Math.cos(a),.16+.034*(i%5),r*Math.sin(a));
    for(let k=0;k<4;k++)indices.push(j+k,j+4,j+(k+1)%4,j+k,j+(k+1)%4,j+5);
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('spray',new T.Float32BufferAttribute(spray,3));
  geometry.setIndex(indices);
  return geometry;
}

export function createRiverFootfalls(capacity=32){
  const geometry=makeSpray(),progress=new T.InstancedBufferAttribute(new Float32Array(capacity),1);
  geometry.setAttribute('progress',progress.setUsage(T.DynamicDrawUsage));
  const material=new T.ShaderMaterial({
    transparent:true,depthTest:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      attribute vec3 spray;
      attribute float progress;
      varying vec2 local;
      varying float age,drop;
      void main(){
        age=progress;local=position.xz;drop=step(.01,spray.y);
        vec3 p=position;
        if(drop>.5){
          float t=min(1.,age*(1.55+spray.y));
          p*=1.-t*t;
          p.xz+=spray.xz*(.23+.8*t);
          p.y+=4.*spray.y*t*(1.-t);
        }
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 local;
      varying float age,drop;
      void main(){
        float opacity=1.-smoothstep(.32,1.,age);
        vec3 tint=vec3(.82,.99,1.);
        if(drop<.5){
          float r=length(local),wave=.19+.7*age;
          vec2 n=local/max(.001,r);
          float w=sin(n.x*8.+n.y*6.+age*4.)+.56*sin(n.x*16.-n.y*17.);
          float dist=r-wave+.022*w;
          float aa=min(.14,fwidth(r));
          float rim=1.-smoothstep(.012,.049+aa,abs(dist));
          float inner=1.-smoothstep(.01,.065+aa,abs(dist+.147));
          float broken=smoothstep(-1.2,.65,w+.3);
          float foam=rim*(.18+.82*broken)+.40*inner*(1.-broken);
          float hollow=1.-smoothstep(.024,.108+aa,abs(dist+.057));
          tint=mix(vec3(.018,.28,.33),tint,min(1.,foam*1.8));
          opacity*=max(.46*hollow,foam*.93);
        }
        if(opacity<.02)discard;
        gl_FragColor=vec4(tint,opacity);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.InstancedMesh(geometry,material,capacity);
  mesh.name='River footfalls';mesh.count=0;mesh.frustumCulled=false;mesh.renderOrder=4;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const matrix=new T.Matrix4();
  let frame=0,epoch=0,live=false,team,state,eye,life,observer,match,now;
  function begin(source,me,origin,disabled){
    mesh.count=0;frame++;
    state=source;eye=origin;
    live=!disabled&&state.phase==='live'&&!state.paused&&me.hp>0&&state.observerId===me.id&&
      !(me.flashUntil>state.time)&&Number.isFinite(state.time);
    if(!live||me.deaths!==life||observer!==me.id||match!==state.matchId||state.time<now||state.time-now>.16)epoch++;
    now=state.time;life=me.deaths;observer=me.id;match=state.matchId;team=me.team;
  }
  function offer(actor,row,dist){
    if(!live||dist>16||row.team!==team||!(row.hp>0)||row.grounded===false)return;
    const pool=actor.ripples??={marks:[],index:0};
    const continuous=pool.frame===frame-1&&pool.epoch===epoch&&pool.life===row.deaths&&
      (row.x-actor.lastX)**2+(row.z-actor.lastZ)**2<.65**2;
    pool.frame=frame;pool.epoch=epoch;pool.life=row.deaths;
    if(!continuous){pool.marks.length=0;pool.index=0;return;}
    const feet=actor.travel?.feet??actor.mesh.userData.stride?.feet??actor.waveFeet;
    if(feet)for(const foot of feet){
      if(!foot.touch)continue;
      const depth=waterDepth(foot.point);if(depth<.014)continue;
      const mark=pool.marks[pool.index]??={};
      mark.x=foot.point.x;mark.z=foot.point.z;mark.y=WATER_HEIGHT+.018;
      mark.born=now;mark.size=(row.kind==='creep'?.46:.64)*(.8+.2*Math.min(1,depth/.11));
      mark.yaw=Math.atan2(row.x-actor.lastX,row.z-actor.lastZ);
      pool.index=(pool.index+1)%3;
    }
    for(const mark of pool.marks){
      const age=(now-mark.born)/.49;
      if(!(age>=0&&age<1)||mesh.count>=capacity)continue;
      if(!sightClear(state,eye,mark)){mark.born=-Infinity;continue;}
      const c=Math.cos(mark.yaw)*mark.size,s=Math.sin(mark.yaw)*mark.size;
      matrix.set(c*.84,0,s*1.12,mark.x,0,mark.size,0,mark.y,-s*.84,0,c*1.12,mark.z,0,0,0,1);
      mesh.setMatrixAt(mesh.count,matrix);progress.setX(mesh.count++,age);
    }
  }
  function finish(){
    if(mesh.count)mesh.instanceMatrix.needsUpdate=progress.needsUpdate=true;
  }
  function dispose(){geometry.dispose();material.dispose();mesh.dispose();}
  return {mesh,begin,offer,finish,dispose};
}
