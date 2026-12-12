// Foliage stays attached to the existing branch transforms. Folded boughs
// seen from the lane also present a full fan to the overhead camera.
import * as T from 'three';
import {rng} from '../game/map.js';

function sprayAtlas(){
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=256;
  const pen=canvas.getContext('2d'),rand=rng(38497);
  function stroke(x,y,u,v,w,shade){
    pen.strokeStyle=shade;pen.lineWidth=w;pen.beginPath();pen.moveTo(x,y);pen.lineTo(u,v);pen.stroke();
  }
  function blade(x,y,dx,dy,w,shade){
    const f=w/Math.hypot(dx,dy),nx=dy*f,ny=-dx*f;
    pen.fillStyle=shade;pen.beginPath();pen.moveTo(x,y);
    pen.lineTo(x+dx*.54+nx,y+dy*.54+ny);
    pen.lineTo(x+dx,y+dy);
    pen.lineTo(x+dx*.39-nx*.78,y+dy*.39-ny*.78);pen.fill();
  }
  // At the root, needles sit in blue shade. Longer side shoots catch
  // progressively warmer light as they turn up towards the outer tip.
  const fir=['#475862','#647a7f','#878e92','#989f94','#b9bdad','#d3cdb6','#e2dabf'];
  const oak=['#596978','#707e87','#89978d','#a1ad9a','#babc9a','#d7ceaa','#f2e7b7'];
  const tone=(ramp,t)=>ramp[Math.max(0,Math.min(6,Math.floor(t)))];
  stroke(128,1,128,239,5,'#806553');
  for(let k=0;k<22;k++)for(const side of [-1,1]){
    const root=2+k*10.05+rand()*6,span=(21+73*Math.sin(.56+2.54*k/22))*(.55+.45*rand());
    const end=root+(1-root/274)*(64+rand()*48);
    stroke(128,root,128+side*span,end,3,'#655c50');
    for(let j=0;j<20;j++){
      const t=j/20,x=128+side*span*t,y=root+(end-root)*t;
      const value=1.3+t*2.2+Math.sin(k*1.16)+rand();
      for(const d of [-1,1]){
        const u=side*(4+rand()*10+d*7),v=(10+rand()*18-d*9)*(1-.48*k/22);
        blade(x,y,u,v,3.2+rand()*2.5,tone(fir,value+rand()*1.5-1.2));
        blade(x,y,u*.88,v*.76,1.3,tone(fir,value+1));
      }
    }
  }
  pen.translate(256,0);
  // Broad leaves overlap in irregular fans growing off three forks.
  for(const [cx,cy,r] of [[62,113,47],[192,114,45],[113,65,49],[164,58,42],[90,174,56],[177,167,53],[139,195,41],[123,123,66]]){
    stroke(128,3,cx,cy,5,'#79644b');
    for(let i=0;i<138;i++){
      const a=rand()*Math.PI*2,d=Math.sqrt(rand())*r,x=cx+d*Math.cos(a),y=cy+d*Math.sin(a);
      const slope=(x-128)*.011+rand()*1.4-.7,len=9+rand()*18;
      const u=Math.sin(slope)*len,v=Math.cos(slope)*len;
      const light=3.4+(y-cy)/r+rand()*3-1.6;
      blade(x,y,u,v,len*.40,tone(oak,light));
      blade(x,y,u*.84-v*.13,v*.84+u*.13,len*.16,tone(oak,light+.95));
    }
  }
  const tex=new T.CanvasTexture(canvas);
  tex.anisotropy=2;
  return tex;
}

export function sprayMaterial(){
  // Retain depth writes, normal fog and day/night lighting. Hard alpha
  // cutouts avoid the sorting cost of translucent, interleaved branches.
  const mat=new T.MeshLambertMaterial({map:sprayAtlas(),alphaTest:.38,side:T.DoubleSide,vertexColors:true});
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      // Both faces of a thin branch share the same sky illumination.
      normal*=faceDirection;
    `);
  };
  return mat;
}

export function sprayGeometry(pine,roadside=false){
  const xyz=[],uv=[],rgb=[],normals=[],indices=[],rand=rng(roadside?2145:pine?87238:6437);
  const tiers=roadside?
    [[7,-.175,-.46,.435,.211],[6,.04,-.27,.369,.172],[5,.23,-.09,.286,.13],[4,.39,.11,.209,.11],[3,.49,.24,.12,.07]]:pine?
    [[7,-.16,-.48,.417,.195],[6,.09,-.26,.34,.177],[5,.32,-.03,.25,.125],[4,.49,.18,.155,.085]]:
    [[5,.06,-.36,.34,.275],[6,.15,.085,.39,.285],[4,.09,.43,.235,.212]];
  for(const [rank,[count,base,tip,reach,width]] of tiers.entries()){
    for(let k=0;k<count;k++){
      const phase=k*Math.PI*2/count+rank*2.23+rand()*.23;
      const x=Math.cos(phase),z=Math.sin(phase),r=reach*(.86+.14*rand()),w=width*(.91+.09*rand());
      const low=tip+(.5-rand())*(pine?.038:.073),light=(pine?.99:1.04)+rank*.15+rand()*.22;
      const offset=xyz.length/3;
      for(const t of [0,1])for(const side of [-1,1]){
        const along=t?r:-.018,across=side*w;
        xyz.push(x*along-z*across,t?low:base,z*along+x*across);
        uv.push((pine?0:.5)+(side<0?.002:.498),t?.004:.996);
        const gain=light*(t?1.52:.79);
        rgb.push(gain*(pine?.88:1.06),gain,gain*(pine?1.11:.94));
        const n=new T.Vector3(x*.5-z*side*.27,.94-.20*t,z*.5+x*side*.27).normalize();
        normals.push(n.x,n.y,n.z);
      }
      indices.push(offset,offset+1,offset+2,offset+1,offset+3,offset+2);
    }
  }
  const g=new T.BufferGeometry();
  for(const [name,a,size] of [['position',xyz,3],['normal',normals,3],['color',rgb,3],['uv',uv,2]])g.setAttribute(name,new T.Float32BufferAttribute(a,size));
  g.setIndex(indices);g.computeBoundingSphere();
  return g;
}
