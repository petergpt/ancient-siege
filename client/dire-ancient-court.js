// The Dire Ancient's reliefs are cut into the existing twelve-faced plinth.
// The paving uses the same local origin, Lambert material, and draw as the shrine.
import * as T from 'three';
import {heightAt, rng} from '../game/map.js';

const basalt=['#5c585c','#655e60','#655d5e','#6b6566','#5c585a','#726b69'];
const heatOxide=['#70594d','#816857','#6e5a50','#796256'];
const paleLip=['#8d8274','#82786e','#948878','#81786c'];
const flags=['#666368','#69696a','#6e6a6c','#6c6969','#656569','#6b686a','#73706f','#69686b'];

function blend(a,b,t){
  return a.map((v,i)=>v+(b[i]-v)*t);
}
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
function quad(face,a,b,c,d,ink,shade=1){
  face(a,b,c,ink,0,shade);face(c,b,d,ink,0,shade);
}

// An applied Dire sigil, faceted along its spine like the copper ferrules below it.
const sigil=[[0,.49],[.43,.21],[.28,.11],[.40,-.15],[.12,-.04],[0,-.49],[-.12,-.04],[-.40,-.15],[-.28,.11],[-.43,.21]];

export function dressAncientFace(face, a,b,c,d, panel, course, part, reduced) {
  const major=part==='claw', rise=Math.abs(b[1]-a[1]);
  const seed=(panel*7+course*13+(major?7:0));
  if(reduced){
    const ink=rise<.19?heatOxide[seed%heatOxide.length]:basalt[seed%basalt.length];
    quad(face,a,b,c,d,ink,major?.79+(panel%3)*.035:1);
    return;
  }
  if(major && (panel!==0&&panel!==5 || course!==2&&course!==3&&course!==5)){
    quad(face,a,b,c,d,basalt[seed%basalt.length],.79+(panel%3)*.035);
    return;
  }
  const u=b.map((v,i)=>v-a[i]),v=c.map((e,i)=>e-a[i]);
  const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  const length=Math.sqrt(dot(n,n))||1;
  function world(x,y,relief=0){
    const point=blend(blend(a,c,x),blend(b,d,x),y);
    return point.map((q,i)=>q+n[i]/length*relief);
  }
  if(rise<.19){
    quad(face,a,b,c,d,heatOxide[seed%heatOxide.length],.90);
    return;
  }
  // Keep the broad planes and original corner points. A continuous mortar bed
  // and cut edges leave shallow joints even where two asymmetrical faces meet.
  const inset=major?.043:.036, chip=.018+(seed%4)*.014;
  const border=[[inset,.035],[inset,.88],[inset+chip,.968],[.83,.968],[.966,.91],[.966,.09],[.91,.035]];
  const fill=basalt[seed%basalt.length];
  quad(face,a,b,c,d,major?'#413d41':'#4e4949');
  const points=border.map(([x,y])=>world(x,y,.010));
  const center=world(.51,.50,.012);
  for(let k=0;k<points.length;k++){
    const j=(k+1)%points.length;
    const x=border[k][0],y=border[k][1],xx=border[j][0],yy=border[j][1];
    const edge=(xv,yv)=>world(.5+(xv-.5)*1.035,.5+(yv-.5)*1.025,.001);
    if(!reduced && k<5)quad(face,edge(x,y),edge(xx,yy),points[k],points[j],
      k===1||k===2?paleLip[seed%paleLip.length]:'#59514a',k===0?.91:1);
    face(points[k],points[j],center,fill,0,major?.94:1);
  }

}

export function direClawCrest(face,turn,reduced=false){
  const cs=Math.cos(turn),sn=Math.sin(turn);
  function cast(u,v,relief){
    const y=1.58+v*.98;
    const hi=y>1.83,t=hi?(y-1.83)/.57:(y-.65)/1.18;
    const middle=hi?1.37+.17*t:1.16+.21*t;
    const radius=hi?.61-.03*t:.67-.06*t;
    const width=hi?.50+.04*t:.57-.07*t, lateral=u*.82;
    const end=lateral<width*Math.sin(.16)?-.8872:1.2072;
    const k=(lateral/width-Math.sin(.16))/(Math.sin(end)-Math.sin(.16));
    const r=middle+radius*(Math.cos(.16)+k*(Math.cos(end)-Math.cos(.16)))+relief;
    return [cs*r-sn*lateral,y,sn*r+cs*lateral];
  }
  const edge=sigil.map(([u,v])=>cast(u,v,.020)),rim=sigil.map(([u,v])=>cast(u*.89,v*.90,.028));
  const ridge=cast(0,.055,.047);
  for(let i=0;i<sigil.length;i++){
    const j=(i+1)%sigil.length;
    if(!reduced)quad(face,edge[i],rim[i],edge[j],rim[j],i<5?'#745d4f':'#b28a65');
    const front=reduced?edge:rim;
    face(front[i],ridge,front[j],i<5?'#a67c57':'#bb966a');
  }
}

export function dressAncientCourt(face,at,floor,reduced){
  const random=rng(170342), angle=-.29,cs=Math.cos(angle),sn=Math.sin(angle);
  function ground(x,z,lift){
    const px=x*cs-z*sn,pz=x*sn+z*cs;
    return [px,heightAt(at.x+px,at.z+pz)-floor+lift,pz];
  }
  const radius=8.1;
  let lo=-7.84;
  while(lo<7.75){
    const hi=Math.min(7.88,lo+.76+random()*.33), y=(lo+hi)*.5;
    const span=Math.sqrt(Math.max(1,radius*radius-y*y));
    const start=-span+random()*.91, end=span-random()*.83;
    let left=start;
    while(left<end-.21){
      const right=Math.min(left+1.39+random()*1.12,end);
      const width=right-left,dx=.015,dz=.012;
      const chip=.026+random()*.065,wear=.02+random()*.013;
      const edges=[[left+dx,lo+dz+chip],[left+dx,hi-dz],[right-dx-chip,hi-dz],
        [right-dx,hi-dz-chip],[right-dx,lo+dz],[left+dx+chip,lo+dz]];
      const cx=(left+right)*.5,cz=(lo+hi)*.5;
      // The original socket sits just above this pavement. The cracks follow a
      // stone's own edges, so the adjoining courses can stay nearly flush.
      if(Math.hypot(cx,cz)>1.16 && width>.24){
        const outer=Math.hypot(cx,cz)>6.65;
        const fill=outer?['#696263','#625e60','#696768'][Math.floor(random()*3)]:flags[Math.floor(random()*flags.length)];
        if(reduced){
          const x1=left+dx,x2=right-dx,z1=lo+dz,z2=hi-dz;
          quad(face,ground(x1,z1,wear),ground(x1,z2,wear),
            ground(x2,z1,wear),ground(x2,z2,wear),fill);
        }else{
          const rim=edges.map(([x,z])=>ground(x,z,.016));
          const cap=edges.map(([x,z])=>ground(x+(cx-x)*.026,z+(cz-z)*.038,wear));
          const middle=ground(cx,cz,wear+.0025);
          for(let i=0;i<rim.length;i++){
            const j=(i+1)%rim.length;
            if(!reduced && (i===1||i===3))quad(face,rim[i],cap[i],rim[j],cap[j],i===1?'#797677':'#666369');
            face(cap[i],cap[j],middle,fill,0,1);
          }
        }
        if(random()<.095 && width>1.3){
          const flip=random()>.5?1:-1,edge=flip===1?left:right;
          const z=lo+.15+random()*(hi-lo)*.59;
          const a=ground(edge+flip*.09,z,wear+.006),b=ground(edge+flip*(.25+random()*.2),z+.06,wear+.006),
            c=ground(edge+flip*.12,z+.012,wear+.006);
          if(!reduced)face(a,b,c,'#6b645d');
        }
      }
      left=right;
    }
    lo=hi;
  }
}


// The same small mipmapped field supplies stone aggregate and shallow relief;
// it is generated once for the scene and does not depend on an asset request.
export function ancientGrit(){
  const size=128,data=new Uint8Array(size*size*4),random=rng(13711);
  function noiseGrid(n){return Float32Array.from({length:n*n},()=>random());}
  const layers=[4,8,16,32,64].map(n=>({n,values:noiseGrid(n)}));
  function value(layer,x,y){
    const {n,values}=layer,u=x*n/size,v=y*n/size,i=Math.floor(u),j=Math.floor(v);
    let s=u-i,t=v-j;s=s*s*(3-2*s);t=t*t*(3-2*t);
    const get=(a,b)=>values[((b+n)%n)*n+(a+n)%n];
    return (get(i,j)*(1-s)+get(i+1,j)*s)*(1-t)+(get(i,j+1)*(1-s)+get(i+1,j+1)*s)*t;
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const cloudy=value(layers[0],x,y),coarse=value(layers[2],x,y),quartz=value(layers[4],x,y);
    const pores=Math.max(0,.30-quartz)*2.2;
    const pit=cloudy*.22+coarse*.31+quartz*.25+random()*.22;
    const i=(y*size+x)*4;
    data[i]=Math.min(255,Math.max(0,126+(cloudy-.5)*41+(coarse-.5)*72+(quartz-.5)*47-pores*102+(random()-.5)*57));
    data[i+1]=Math.round(255*pit);data[i+2]=0;data[i+3]=255;
  }
  const texture=new T.DataTexture(data,size,size);texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.generateMipmaps=true;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;
  texture.anisotropy=4;texture.needsUpdate=true;return texture;
}
