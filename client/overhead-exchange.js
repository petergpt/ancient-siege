import * as T from 'three';

const limit=32;
const valid=p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
const point=p=>({x:p.x,y:p.y,z:p.z});
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});

// Participant handles describe a single moving point. An interrupted flight
// starts again as a point. Never infer an origin, a destination or a collision
// from the first or last sample. Only join two consecutive observed receipts.
export function createVisibleFlights(){
  let history=new Map(),prior=null;
  function clear(){history.clear();prior=null;}
  function sample(state,owner,epoch,now,receivedAt,allows,draw){
    const age=now-receivedAt;
    if(typeof allows!=='function'||!(age>=0&&age<=100)||state?.phase!=='live'||state.paused||state.result||
       !state.matchId||!Number.isFinite(state.time)||!Number.isSafeInteger(state.tick)||
       !owner||owner.id!==state.observerId||!(owner.hp>0)||owner.connected===false||
       owner.flashUntil>state.time){clear();return;}
    const same=prior&&prior.match===state.matchId&&prior.epoch===epoch&&prior.id===owner.id&&
      prior.life===owner.deaths&&prior.team===owner.team&&now>=prior.now&&now-prior.now<=100;
    const repeat=same&&state.tick===prior.tick&&receivedAt===prior.receivedAt&&state.time===prior.time;
    const span=same?(state.time-prior.time)*1000:0;
    const next=same&&state.tick>prior.tick&&span>0&&span<=100&&receivedAt>prior.receivedAt&&receivedAt-prior.receivedAt<=100;
    const shown=new Map();
    for(const e of state.effects??[]){
      if(shown.size===limit)break;
      if(e.kind!=='bolt'||e.type!=='bolt'||typeof e.id!=='string'||!/^visible-bolt-[1-9]\d*$/.test(e.id)||
         ![-1,0,1].includes(e.team)||!valid(e)||e.active===false||'toX' in e||'ends' in e||shown.has(e.id)||
         allows(e,e.id)!==true)continue;
      const end=point(e),old=history.get(e.id);
      let from=null,ms=0;
      if(old?.team===e.team){
        if(next){from=old.end;ms=span;}
        else if(repeat){from=old.from;ms=old.ms;}
      }
      let centre=end,tail=null;
      if(from){
        const distance=Math.hypot(end.x-from.x,end.y-from.y,end.z-from.z);
        const t=Math.min(1,age/ms),at=mix(from,end,t);
        const back=mix(from,end,Math.max(0,t-.92/distance));
        // Revalidate the old sample and the actual displayed segment under
        // the current camera and cover. A failed ray loses the whole join.
        if(distance>.001&&distance<=4.5&&allows(from,e.id)===true&&allows(at,e.id)===true&&
           allows(back,e.id)===true&&allows(mix(back,at,.5),e.id)===true){
          centre=at;tail=back;
        }else from=null;
      }
      shown.set(e.id,{team:e.team,end,from,ms});
      draw(centre,tail,e.team);
    }
    history=shown;
    prior={match:state.matchId,epoch,id:owner.id,life:owner.deaths,team:owner.team,now,receivedAt,tick:state.tick,time:state.time};
  }
  return {sample,clear};
}

const color=hex=>new T.Color(hex);
const ink=color('#372938'),white=color('#fffae4'),gold=color('#ffc669');
const palettes=[
  [color('#154f56'),color('#3be5ba'),color('#baffdf')],
  [color('#741f25'),color('#ff642d'),color('#ffe086')],
  [color('#633f16'),color('#e2ae48'),color('#fff0ac')]
];

// One depth-tested pass for cut-glass heads, tapered wakes and brief flecks
// knocked off a witnessed living creep. These translucent triangles do not
// write the depth texture used to resolve cursor positions or body witnesses.
export function createOverheadExchange(scene){
  const flights=createVisibleFlights(),geometry=new T.BufferGeometry();
  const capacity=limit*96;
  const positions=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  const colors=new T.BufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position',positions);geometry.setAttribute('color',colors);
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false});
  material.forceSinglePass=true;
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Visible lane exchange';mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=1;
  scene.add(mesh);
  const right=new T.Vector3(),up=new T.Vector3(),normal=new T.Vector3(),axis=new T.Vector3(),side=new T.Vector3();
  const centre=new T.Vector3(),end=new T.Vector3(),v=new T.Vector3();
  let n=0,reduced=false;
  function vertex(p,c,a=1){
    positions.setXYZ(n,p.x,p.y,p.z);colors.setXYZW(n++,c.r,c.g,c.b,a);
  }
  function local(x,y,c,a){
    vertex(v.copy(centre).addScaledVector(axis,x).addScaledVector(side,y),c,a);
  }
  function kite(front,width,back,c,a=1){
    local(front,0,c,a);local(0,width,c,a);local(-back,0,c,a);
    local(-back,0,c,a);local(0,-width,c,a);local(front,0,c,a);
  }
  function flight(at,tail,team){
    const [dark,body,light]=palettes[team===0?0:team===1?1:2];
    centre.copy(at);
    axis.copy(right);side.copy(up);
    if(tail&&!reduced){
      end.copy(tail);
      axis.subVectors(centre,end).projectOnPlane(normal);
      if(axis.lengthSq()>.003){
        axis.normalize();side.crossVectors(normal,axis);
        local(0,.104,dark,.93);local(0,-.104,dark,.93);vertex(end,dark,.25);
        local(0,.073,body);local(0,-.073,body);vertex(end,body,.5);
        local(0,.025,light);local(0,-.025,light);vertex(end,body,0);
      }else axis.copy(right);
    }
    // A dark edge keeps the facet readable on pale paving and water.
    kite(.18,.139,.16,ink,.86);
    kite(.15,.116,.14,body);
    kite(.118,.071,.085,light);
    kite(.083,.039,.042,white);
  }
  function begin(state,owner,epoch,now,receivedAt,allows,camera,reduce){
    n=0;mesh.visible=false;reduced=reduce;
    right.setFromMatrixColumn(camera.matrixWorld,0);
    up.setFromMatrixColumn(camera.matrixWorld,1);
    normal.setFromMatrixColumn(camera.matrixWorld,2);
    flights.sample(state,owner,epoch,now,receivedAt,allows,flight);
  }
  function contact(row,pose){
    if(!pose||reduced||n+48>capacity)return;
    const t=pose.elapsedSeconds/pose.durationSeconds;
    if(!(t>=0&&t<1))return;
    const a=1-t*t;
    for(let i=0;i<4;i++){
      const angle=[.49,1.22,2.74,3.64][i],length=i%2?.72:1;
      axis.copy(right).multiplyScalar(Math.cos(angle)).addScaledVector(up,Math.sin(angle));
      side.crossVectors(normal,axis);
      centre.set(row.x,row.y+.8,row.z).addScaledVector(axis,.29+length*.55*(1-(1-t)**2));
      centre.y-=.09*t*t;
      kite(length*.14*a,.069*a,length*.19*a,ink,.76*a);
      kite(length*.11*a,.046*a,length*.16*a,i%2?gold:white,a);
    }
  }
  function finish(){
    mesh.visible=n>0;
    geometry.setDrawRange(0,n);
    if(!n)return;
    for(const attribute of [positions,colors]){
      attribute.clearUpdateRanges();attribute.addUpdateRange(0,n*attribute.itemSize);
      attribute.needsUpdate=true;
    }
  }
  function clear(){n=0;mesh.visible=false;flights.clear();}
  function dispose(){clear();scene.remove(mesh);geometry.dispose();material.dispose();}
  return {begin,contact,finish,clear,dispose};
}
