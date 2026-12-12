// The opaque cloud is a radial mesh measured once against the live collision scene.
// Samples are local metres on the server and renderer, with byte-quantized limits on the wire.
import {heightAt, rayCover} from './map.js';

const RADIUS=4, LAT=8, LON=16;
const directions=[0,-1,0],triangles=[];
for(let j=1;j<LAT;j++){
  const phi=Math.PI*j/LAT-Math.PI/2;
  for(let i=0;i<LON;i++){
    const a=2*Math.PI*i/LON;
    directions.push(Math.sin(a)*Math.cos(phi),Math.sin(phi),Math.cos(a)*Math.cos(phi));
  }
}
const top=directions.length/3;
directions.push(0,1,0);
const vertex=(row,col)=>1+(row-1)*LON+col%LON;
for(let i=0;i<LON;i++){
  triangles.push(0,vertex(1,i+1),vertex(1,i));
  for(let j=1;j<LAT-1;j++){
    const a=vertex(j,i),b=vertex(j,i+1),c=vertex(j+1,i),d=vertex(j+1,i+1);
    triangles.push(a,b,c,b,d,c);
  }
  triangles.push(vertex(LAT-1,i),vertex(LAT-1,i+1),top);
}
export const SMOKE_DIRECTIONS=new Float32Array(directions);
const indices=new Uint16Array(triangles),vertices=SMOKE_DIRECTIONS.length/3;
const cache=new WeakMap();

export function measureSmoke(effect,structures){
  const limits=new Array(vertices);
  let clipped=false;
  for(let i=0;i<vertices;i++){
    const dir={x:directions[i*3],y:directions[i*3+1],z:directions[i*3+2]};
    const hit=rayCover(effect,dir,RADIUS,structures);
    limits[i]=hit?Math.max(0,Math.floor((hit.distance-.025)/RADIUS*255)):255;
    if(limits[i]!==255)clipped=true;
  }
  return clipped?limits:null;
}

function mesh(effect,radius){
  let item=cache.get(effect);
  if(item?.radius===radius&&item.limits===effect.limits)return item;
  const positions=item?.positions??new Float32Array(directions.length);
  for(let i=0;i<vertices;i++){
    const r=Math.min(radius,(effect.limits?.[i]??255)*(RADIUS/255));
    positions[3*i]=r*directions[3*i];positions[3*i+1]=r*directions[3*i+1];positions[3*i+2]=r*directions[3*i+2];
  }
  item={radius,limits:effect.limits,positions,indices,faces:null};
  cache.set(effect,item);
  return item;
}

// positions are local offsets. Their length and index order stay fixed throughout the smoke's lifetime.
export function smokeGeometryData(effect){
  return mesh(effect,Math.max(0,effect.radius??RADIUS));
}

function planes(item){
  if(item.faces)return item.faces;
  // Triangle coordinates and barycentric dot products, shared by every sight test at this size.
  const faces=new Float64Array(indices.length/3*15),v=item.positions;
  for(let j=0,k=0;j<indices.length;j+=3,k+=15){
    const i0=3*indices[j],i1=3*indices[j+1],i2=3*indices[j+2];
    const ax=v[i0],ay=v[i0+1],az=v[i0+2];
    const ux=v[i1]-ax,uy=v[i1+1]-ay,uz=v[i1+2]-az;
    const vx=v[i2]-ax,vy=v[i2+1]-ay,vz=v[i2+2]-az;
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    const uu=ux*ux+uy*uy+uz*uz,uv=ux*vx+uy*vy+uz*vz,vv=vx*vx+vy*vy+vz*vz;
    faces[k]=ax;faces[k+1]=ay;faces[k+2]=az;
    faces[k+3]=ux;faces[k+4]=uy;faces[k+5]=uz;
    faces[k+6]=vx;faces[k+7]=vy;faces[k+8]=vz;
    faces[k+9]=nx;faces[k+10]=ny;faces[k+11]=nz;
    faces[k+12]=uu;faces[k+13]=uv;faces[k+14]=vv;
  }
  return item.faces=faces;
}

// A radial shell has exactly one surface on a ray from its center. General segments
// only need to establish that some triangle is crossed, so either query can exit early.
function intersection(item,ox,oy,oz,dx,dy,dz,max,nearest=false){
  const f=planes(item);let first=Infinity;
  for(let k=0;k<f.length;k+=15){
    const nx=f[k+9],ny=f[k+10],nz=f[k+11],den=dx*nx+dy*ny+dz*nz;
    if(Math.abs(den)<1e-10)continue;
    const x=ox-f[k],y=oy-f[k+1],z=oz-f[k+2];
    const t=-(nx*x+ny*y+nz*z)/den;
    if(t<0||t>max)continue;
    const px=x+t*dx,py=y+t*dy,pz=z+t*dz;
    const u=px*f[k+3]+py*f[k+4]+pz*f[k+5],v=px*f[k+6]+py*f[k+7]+pz*f[k+8];
    const uu=f[k+12],uv=f[k+13],vv=f[k+14],det=uu*vv-uv*uv;
    if(det<1e-15)continue;
    const bu=u*vv-v*uv,bv=v*uu-u*uv,tolerance=det*1e-6;
    if(bu>=-tolerance&&bv>=-tolerance&&bu+bv<=det+tolerance){
      if(!nearest)return t;
      first=Math.min(first,t);
    }
  }
  return first;
}

export function smokeReach(effect,direction){
  const radius=effect.radius??RADIUS;
  if(!effect.limits)return radius;
  const value=intersection(mesh(effect,radius),0,0,0,direction.x,direction.y,direction.z,radius+.01);
  return Number.isFinite(value)?value:0;
}

function activeRadius(e,time){
  if((e.kind!=='smoke'&&e.type!=='smoke')||e.burst===false||(e.burstAt??-Infinity)>time||(e.ends??e.expires??Infinity)<=time)return 0;
  return e.radius??(e.burstAt===undefined?RADIUS:RADIUS*Math.max(0,Math.min(1,(time-e.burstAt)/.7)));
}

// Direction is the actual unit firing ray. The nearest opaque surface depends only
// on the cloud and public geometry, even when a concealed body stopped the bullet.
export function smokeRayEntry(game,origin,dir,limit){
  let first=Infinity;
  for(const e of game.effects){
    const radius=activeRadius(e,game.time);
    if(radius<=0)continue;
    const ox=origin.x-e.x,oy=origin.y-(e.y??heightAt(e.x,e.z)+1.25),oz=origin.z-e.z;
    const d2=ox*ox+oy*oy+oz*oz,along=-(ox*dir.x+oy*dir.y+oz*dir.z);
    const half2=radius*radius-(d2-along*along);
    if(half2<=0)continue;
    const half=Math.sqrt(half2),near=Math.max(0,along-half);
    if(along+half<=0||near>limit||near>=first)continue;
    if(!e.limits){first=near;continue;}
    const shell=mesh(e,radius);
    if(d2<1e-12)return 0;
    if(d2<radius*radius){
      const d=Math.sqrt(d2),rim=intersection(shell,0,0,0,ox/d,oy/d,oz/d,radius+.01);
      if(d<=rim&&rim!==Infinity)return 0;
    }
    first=Math.min(first,intersection(shell,ox,oy,oz,dir.x,dir.y,dir.z,Math.min(limit,first),true));
  }
  return first;
}

export function smokeOccludes(game,a,b){
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,length2=dx*dx+dy*dy+dz*dz;
  for(const e of game.effects){
    const radius=activeRadius(e,game.time);
    if(radius<=0)continue;
    const ox=a.x-e.x,oy=a.y-(e.y??heightAt(e.x,e.z)+1.25),oz=a.z-e.z;
    const t=length2?Math.max(0,Math.min(1,-(ox*dx+oy*dy+oz*dz)/length2)):0;
    const x=ox+t*dx,y=oy+t*dy,z=oz+t*dz;
    const d2=x*x+y*y+z*z;
    if(d2>=radius*radius)continue;
    if(!e.limits)return true;
    const geometry=mesh(e,radius);
    if(intersection(geometry,ox,oy,oz,dx,dy,dz,1)!==Infinity)return true;
    // Both endpoints can be inside. Test the point nearest the center against the radial shell.
    if(d2<1e-10)return true;
    const distance=Math.sqrt(d2);
    const limit=intersection(geometry,0,0,0,x/distance,y/distance,z/distance,radius+.01);
    if(distance<limit&&Number.isFinite(limit))return true;
  }
  return false;
}
