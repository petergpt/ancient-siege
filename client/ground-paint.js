import {GRID,LIMIT,PALETTE,CELLS} from './ground-paint-data.js';
const grid=Uint8Array.from(atob(CELLS),ch=>ch.charCodeAt(0)),colors=PALETTE.flatMap(rgb=>rgb.map(b=>{
  const c=b/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
}));
export function mixGroundPaint(base,x,z,strength){
  if(Math.abs(x)>=LIMIT||Math.abs(z)>=LIMIT)return;
  const u=Math.max(0,Math.min(GRID-1.001,(x/LIMIT+1)*GRID*.5-.5));
  const v=Math.max(0,Math.min(GRID-1.001,(z/LIMIT+1)*GRID*.5-.5));
  const i=u|0,j=v|0,k=j*GRID+i,dx=u-i,dz=v-j;
  let r=0,g=0,b=0,valid=0;
  for(let n=0;n<4;n++){
    const xx=n%2,zz=n>>1,entry=grid[k+xx+zz*GRID];
    if(!entry)continue;
    const w=(xx?dx:1-dx)*(zz?dz:1-dz);
    r+=colors[entry*3]*w;g+=colors[entry*3+1]*w;b+=colors[entry*3+2]*w;valid+=w;
  }
  const keep=1-strength*valid;base.r=base.r*keep+r*strength;base.g=base.g*keep+g*strength;base.b=base.b*keep+b*strength;
}
