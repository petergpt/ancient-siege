import * as T from 'three';

// A 23.8 cm repeat at the equipment meshes' existing UV density. The large
// dye variation survives mipmapping; finer twill and abrasion resolve up close.
function equipmentMap(fabric){
  const size=128,values=new Uint8Array(size*size),rgba=new Uint8Array(size*size*4);
  let seed=fabric?731:1729;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const dyes=Array.from({length:64},()=>random());
  function dye(x,y){return dyes[(x%8)+8*(y%8)];}
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const col=x>>4,row=y>>4,fx=(x%16)/16,fy=(y%16)/16;
    const a=dye(col,row)*(1-fx)+dye(col+1,row)*fx;
    const b=dye(col,row+1)*(1-fx)+dye(col+1,row+1)*fx;
    const clouds=a*(1-fy)+b*fy,noise=random();
    const twill=((x+2*(y>>1))%8)<3;
    const stitch=(x%24===1||y%24===1)&&((x+y)%7<5);
    const value=fabric?178+41*clouds+(twill?23:0)+noise*10+(stitch?15:0):
      201+31*clouds+noise*12+((y%3===0)?4:0);
    values[x+y*size]=Math.round(value);
  }
  if(!fabric){
    for(let n=0;n<64;n++){
      const x=Math.floor(random()*size),y=Math.floor(random()*size),slope=(random()-.5)*1.4;
      const run=2+Math.floor(random()*9),value=n%3===0?179:244;
      for(let i=0;i<run;i++)values[((y+Math.round(i*slope)+size)%size)*size+(x+i)%size]=value;
    }
  }
  for(let i=0;i<values.length;i++){
    const v=values[i],pos=i*4;rgba[pos]=v;rgba[pos+1]=v;rgba[pos+2]=v;rgba[pos+3]=255;
  }
  const map=new T.DataTexture(rgba,size,size);
  map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.needsUpdate=true;
  return map;
}
const gunMap=equipmentMap(false),weave=equipmentMap(true);
export const fieldFinish=new T.MeshStandardMaterial({map:gunMap,vertexColors:true,roughness:.78,metalness:.23,flatShading:true});
export const lowFieldFinish=new T.MeshLambertMaterial({map:gunMap,vertexColors:true,flatShading:true});
export const fieldWeave=new T.MeshLambertMaterial({map:weave,vertexColors:true,flatShading:true});

export function sewnSleeve(s,team,side,from,to){
  const root=new T.Vector3(...from),wrist=new T.Vector3(...to),along=wrist.clone().sub(root).normalize();
  const right=new T.Vector3(0,1,0).cross(along).normalize(),up=along.clone().cross(right);
  const cloth=team===1?'#833f37':'#295667',light=team===1?'#a85c45':'#447a83';
  const seam=team===1?'#e3af6d':'#dfb97c',shadow=team===1?'#382833':'#192a38';
  const sections=[[0,.078],[.22,.068],[.36,.072],[.47,.059],[.54,.066],[.68,.054],[.79,.050],[.86,.047]];
  let previous;
  for(const [t,r] of sections){
    const center=root.clone().lerp(wrist,t);
    const ring=Array.from({length:10},(_,j)=>{
      const angle=j*Math.PI/5,crease=r*(1+.04*Math.cos(3*angle+5*t));
      return center.clone().addScaledVector(right,Math.cos(angle)*crease).addScaledVector(up,Math.sin(angle)*r*.91).toArray();
    });
    if(previous)for(let j=0;j<ring.length;j++){
      const k=(j+1)%ring.length,color=t===.47||t===.68?shadow:j===1||j===2?light:cloth;
      s.clothFace(color,previous[j],previous[k],ring[k],true);
      s.clothFace(color,previous[j],ring[k],ring[j],true);
    }
    previous=ring;
  }
  const near=t=>root.clone().lerp(wrist,t);
  const closed=team===1?'#44343b':'#293f47';
  s.rod(closed,near(.79).toArray(),near(.97).toArray(),.105,10);
  for(const [a,b,width,color] of [[.795,.823,.111,shadow],[.882,.934,.112,closed],[.910,.922,.114,seam]]){
    s.rod(color,near(a).toArray(),near(b).toArray(),width,10);
  }
  for(const t of [.25,.31,.37,.43,.49,.55,.61]){
    const a=near(t).addScaledVector(right,side*.03).addScaledVector(up,.049);
    const b=near(t+.028).addScaledVector(right,side*.03).addScaledVector(up,.049);
    s.rod(seam,a.toArray(),b.toArray(),.0055,4);
  }
}

export function gripGlove(s,p,team,side,to){
  const [x,y,z]=to,palm=team===1?'#635247':'#49574f',seam=team===1?'#aa9070':'#8f9c8d';
  s.round(palm,x,y,z,.094,.088,.112,.12,0,-side*.12);
  s.round(p.plate,x+side*.009,y+.032,z+.005,.081,.034,.082,.12,0,-side*.18);
  // The backed stitching and four curled segments wrap toward the grip. CT's
  // dark fingertips and T's short leather tips use the same contact locations.
  for(let i=0;i<4;i++){
    const at=z-.034+i*.019,lift=.032-.004*Math.abs(1.4-i);
    const knuckle=[x-side*.017,y+lift,at],joint=[x-side*.041,y+lift-.006,at-.004];
    const end=[x-side*.043,y+lift-.025,at+.001];
    s.rod(palm,knuckle,joint,.028,7);
    s.rod(team===1?p.skin:p.plate,joint,end,.022,7);
    s.wedge(p.armor,x-side*.007,y+lift+.013,at,.028,.013,.016,.05,0,-side*.24,6);
  }
  s.rod(seam,[x+side*.032,y+.026,z-.028],[x+side*.032,y+.034,z+.023],.006,5);
  s.round(palm,x+side*.033,y+.017,z-.035,.039,.044,.071,-.34,side*.34);
}
