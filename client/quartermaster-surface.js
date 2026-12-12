// Four adjacent material swatches share one texture lookup across the carrier,
// figure and articulated extremities. The dye comes from the individual pieces.
import * as T from 'three';

const swatch = 64;
export const CANVAS = 0, LEATHER = 1, HARD = 2, SKIN = 3;
const surfaces = [];
function texture(bytes, color = false) {
  const tex = new T.DataTexture(bytes, swatch * 4, swatch);
  if (color) tex.colorSpace = T.SRGBColorSpace;
  tex.wrapT = T.RepeatWrapping;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
function maps() {
  const dye = new Uint8Array(4 * 4 * swatch * swatch);
  const grain = new Uint8Array(dye.length), finish = new Uint8Array(dye.length);
  function relief(kind, x, y) {
    const warp = Math.cos(Math.PI * x / 2), weft = Math.cos(Math.PI * y / 2);
    const diagonal = Math.sin((x + y) * Math.PI / 8);
    if (kind === CANVAS) return .5 * (warp * (.5 + .5 * diagonal) + weft * (.5 - .5 * diagonal));
    if (kind === LEATHER) return .34 * Math.cos((x * 3 + y * 5) * Math.PI / 8) * Math.cos((x - y) * Math.PI / 4);
    if (kind === HARD) return .075 * Math.cos((x - y) * Math.PI / 4) + .06 * weft;
    return .13 * warp * weft;
  }
  for (let y=0; y<swatch; y++) for (let x=0; x<swatch*4; x++) {
    const kind = Math.floor(x/swatch), u = x%swatch, i = 4*(x+y*swatch*4);
    const wash = Math.sin(u*Math.PI/32+1.1*Math.sin(y*Math.PI/16)) * Math.cos((u-y)*Math.PI/32);
    const fleck = Math.sin((u*23+y*19)*Math.PI/32) * Math.cos((u*17-y*11)*Math.PI/32);
    const wear = 4 * wash + 3 * fleck;
    const h = relief(kind,u,y);
    const v = (kind===CANVAS ? 226+10*wash+7*fleck : 237)+6*h+wear;
    dye.set([v,v,v,255],i);
    // G/GGX roughness and B/metalness follow the same mapped material boundaries.
    finish.set([255, [218,174,126,181][kind]+wear+9*h, [0,0,85,0][kind],255],i);
    grain.set([128-38*(relief(kind,u+1,y)-relief(kind,u-1,y)),128-38*(relief(kind,u,y+1)-relief(kind,u,y-1)),255,255],i);
  }
  const packed = texture(finish);
  return {map:texture(dye,true),normalMap:texture(grain),roughnessMap:packed,metalnessMap:packed};
}
export function operatorSurface(reduced) {
  if (!surfaces[0]) {
    const detail = maps();
    surfaces[0] = new T.MeshStandardMaterial({...detail, roughness:1, metalness:1, vertexColors:true, normalScale:new T.Vector2(.36,.36)});
    surfaces[1] = new T.MeshLambertMaterial({map:detail.map,vertexColors:true});
  }
  return surfaces[+reduced];
}

// An indexed continuous cut from pattern rings. Shared ring normals and
// rounded cross sections carry highlights across the shoulder, shin and pack.
export class Tailor {
  constructor(detail) {
    this.detail=detail;
    this.vertices=[];this.uv=[];this.indices=[];this.colors=[];this.joints=[];
    this.bone=0;
  }
  vertex(x,y,z,color,finish,u,v,shade=1) {
    const tint = new T.Color(color).multiplyScalar(shade);
    this.colors.push(tint.r,tint.g,tint.b);
    this.vertices.push(x,y,z);this.uv.push((finish+.04+.92*u)/4,v);
    this.joints.push(this.bone,0,0,0);
    return this.vertices.length/3-1;
  }
  // Ring records are [height, radius X, radius Z, center X, center Z].
  // Squareness belongs to the sewn panel or sole rather than a cube primitive.
  shell(rings,color,finish,segments,shape=1,wrinkle=0,panel=null) {
    const first=this.vertices.length/3;
    if(!this.detail && rings.length>4)rings=[rings[0],rings[Math.floor(rings.length*.36)],rings[Math.floor(rings.length*.69)],rings.at(-1)];
    const n=this.detail?segments:Math.max(4,Math.round(segments*.42));
    for (let h=0;h<rings.length;h++) {
      const [y,rx,rz,x=0,z=0,tiltX=0,tiltZ=0]=rings[h];
      const prev=rings[Math.max(0,h-1)],next=rings[Math.min(h+1,rings.length-1)];
      const seamShade=finish===CANVAS?Math.max(.66, 1-2.5*Math.max(0,(prev[1]+next[1])/(2*rx)-1)):1;
      for (let j=0;j<n;j++) {
        const a=j/n*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a),fold=Math.cos(3*a+.85*h);
        const radial=1+wrinkle*fold;
        const dx=rx*Math.sign(ca)*Math.pow(Math.abs(ca),shape)*radial;
        const dz=rz*Math.sign(sa)*Math.pow(Math.abs(sa),shape)*radial;
        // A sewn facing occupies the flat canvas between the original
        // top/bottom seams. The cloth wrapping the sides keeps its dye.
        const facing = panel && h>0 && h<rings.length-1 && sa*panel.side>.64;
        this.vertex(x+dx,y+ca*tiltX+sa*tiltZ,z+dz,facing?panel.dye:color,finish,j/n,y*2.7+.21*j/n,seamShade*(.97+.034*fold));
      }
    }
    for(let h=0;h<rings.length-1;h++)for(let j=0;j<n;j++){
      const a=first+h*n+j,b=first+h*n+(j+1)%n;
      this.indices.push(a,a+n,b, b,a+n,b+n);
    }
    for(const [h,up] of [[0,false],[rings.length-1,true]]){
      const [y,,,cx=0,cz=0]=rings[h],c=this.vertex(cx,y,cz,color,finish,.5,y*7);
      for(let j=0;j<n;j++){const a=first+h*n+j,b=first+h*n+(j+1)%n;this.indices.push(c,up?b:a,up?a:b);}
    }
  }
  // The local x-axis carries the rolled blanket, brim stitching and rolled
  // epaulettes. Keep all pieces in the same surfaces / skeleton draw.
  transform(start, apply) {
    for (let i=start*3;i<this.vertices.length;i+=3){
      const p=apply(this.vertices[i],this.vertices[i+1],this.vertices[i+2]);
      this.vertices[i]=p[0];this.vertices[i+1]=p[1];this.vertices[i+2]=p[2];
    }
  }
  roll(x,y,z,length,r,color,finish,segments){
    const start=this.vertices.length/3;
    this.shell([[-length/2,r*.83,r*.83],[-length*.44,r,r],[length*.44,r,r],[length/2,r*.82,r*.82]],color,finish,segments);
    this.transform(start,(a,b,c)=>[x+b,y-a,z+c]);
  }
  welt(path,radius,color,finish,n=6) {
    const start=this.vertices.length/3;
    for(let i=0;i<path.length;i++){
      const center=new T.Vector3(...path[i]);
      const tangent=new T.Vector3(...path[Math.min(i+1,path.length-1)]).sub(new T.Vector3(...path[Math.max(0,i-1)])).normalize();
      const cross=new T.Vector3(Math.abs(tangent.y)>.8?1:0,Math.abs(tangent.y)>.8?0:1,0).cross(tangent).normalize();
      const other=tangent.clone().cross(cross);
      for(let j=0;j<n;j++){
        const angle=2*Math.PI*j/n,v=center.clone().addScaledVector(cross,radius*Math.cos(angle)).addScaledVector(other,radius*Math.sin(angle));
        this.vertex(v.x,v.y,v.z,color,finish,j/n,i/path.length);
      }
    }
    for(let i=0;i<path.length-1;i++)for(let j=0;j<n;j++){
      const a=start+i*n+j,b=start+i*n+(j+1)%n;
      this.indices.push(a,b,a+n,b,b+n,a+n);
    }
  }
  band(path,width,depth,color,finish) {
    // Cross sections of a padded strap follow the chest/back surface.
    const first=this.vertices.length/3;
    for(const [x,y,z] of path)for(const [w,d] of [[-1,0],[-.83,1],[.83,1],[1,0]]){
      this.vertex(x+w*width/2,y,z+d*depth,color,finish,.5+.4*w,y*7,d?1:.78);
    }
    for(let i=0;i<path.length-1;i++)for(let j=0;j<3;j++){
      const a=first+i*4+j,b=a+1,c=a+4,d=c+1;
      if(depth<0)this.indices.push(a,b,c,b,d,c);
      else this.indices.push(a,c,b,b,c,d);
    }
  }
  geometry(skin=false) {
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(this.vertices,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    geo.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
    geo.setIndex(this.indices);geo.computeVertexNormals();geo.computeBoundingSphere();
    if(skin){
      const weights=new Float32Array(this.joints.length);
      for(let i=0;i<weights.length;i+=4)weights[i]=1;
      geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(this.joints,4));
      geo.setAttribute('skinWeight',new T.BufferAttribute(weights,4));
    }
    return geo;
  }
}
