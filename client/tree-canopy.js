// Distant tree silhouettes retain the registered trunk position, species and canopy height.
import * as T from 'three';
import {rng} from '../game/map.js';
import {ATLAS_VARIANTS,treeArt} from './woodland.js';
import {woodLocation,woodFinish} from './southern-wood.js';
import {fieldCrown as crownFloor,exposedBark} from './field-views.js';
const TAU=2*Math.PI;
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
export function canopyAtlas(){
  const width=128,height=160,variants=ATLAS_VARIANTS,c=document.createElement('canvas');c.width=width*variants;c.height=height;
  const ctx=c.getContext('2d');
  for(let n=0;n<variants;n++){
    ctx.save();ctx.translate(n*width,0);const random=rng(n*127+871),z=n%4;
    const oak=n<4,pine=n>=4&&n<8,bare=n>=8&&n<11;
    const shades=oak?['#405e45','#607a4d','#79945b','#8ca266','#a1ae72']:pine?['#354f43','#48684f','#668466','#78916d']:['#735450','#8b6053','#ac795d','#c58f69'];
    function poly(pts,c){ctx.fillStyle=c;ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();}
    function limb(x1,y1,x2,y2,r,tone){ctx.strokeStyle=tone;ctx.lineCap='round';ctx.lineWidth=r;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();}
    const centre=64+z*1.15;
    if(n>=12){
      for(let j=0;j<7;j++){
        const root=centre+(j-3)*1.6,tip=centre+(j-3)*8+random()*3,top=6+random()*44;
        limb(root,157,tip,top,2.1,'#7c8955');
        for(let k=2;k<=6;k++){
          const t=k/7,x=root+(tip-root)*t,y=157+(top-157)*t;
          limb(x-1.3,y,x+1.3,y-.4,1,'#afaf76');
          if(k<3)continue;
          const side=(j+k)%2?1:-1,l=(8+random()*10)*side;
          limb(x,y,x+l,y-7,1,'#71824e');
          for(let b=0;b<4;b++){const xx=x+l*(.22+b*.22),yy=y-7*(.22+b*.22);
            poly([[xx,yy],[xx+side*6,yy-5],[xx+side*13,yy-4+b*1.5],[xx+side*4,yy-1]],b%2?'#8ea36c':'#688a57');}
        }
      }
      ctx.restore();continue;
    }
    poly([[centre-6,157],[centre-3.0,73],[centre-1,51],[centre+3,74],[centre+5.2,157]],bare?'#4d4443':'#705e49');
    poly([[centre-5,157],[centre-2.2,74],[centre+.5,55],[centre+1,148]],bare?'#675757':'#8b7858');
    if(pine){
      for(let j=0;j<4;j++){
        const ax=centre+(random()-.5)*5,y=98-j*19,span=52-j*9;
        const pts=[[ax,Math.max(4,y-54)]];for(let i=0;i<12;i++)pts.push([ax+span-(i/11)*span*2,y+(i%2?4:-1)+random()*5]);
        poly(pts,shades[j]);
        poly([[ax,y-51],[ax+span*-.24,y-18],[ax-span,y+1],[ax-span*.4,y-7]],shades[Math.min(3,j+1)]);
      }
    }else{
      const ends=[];
      for(let j=0;j<7;j++){
        const sign=j%2?1:-1,sy=91-j*5,ex=clamp(centre+sign*(14+random()*35),8,120),ey=15+random()*49;
        const mx=(ex+centre)/2+sign*5,my=sy-12-random()*14;
        limb(centre,sy,mx,my,4.4,bare?'#514747':'#675642');limb(mx,my,ex,ey,2.5,bare?'#655651':'#826e4e');
        if(bare){limb(mx,my,ex-sign*6,ey-13,1.5,'#635650');limb(ex-sign*4,ey+6,ex+sign*7,ey-8,1.2,'#655650');}
        ends.push([ex,ey]);
      }
      if(!bare){
        ends.push([64,26]);
        for(const [cx,cy] of ends){
          const r=oak?18+random()*6:15+random()*6;
          for(let j=0;j<3;j++){
            const xx=cx+(j-1)*3,yy=cy-j*2,pts=[];
            for(let i=0;i<13;i++){const a=i/13*TAU,rad=r*(.72+random()*.32)*(1-j*.16);pts.push([xx+Math.cos(a)*rad,yy+Math.sin(a)*rad*.75]);}
            poly(pts,shades[clamp(j+Math.floor(random()*1.8),0,shades.length-1)]);
          }
        }
      }
    }
    ctx.restore();
  }
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
  // Reuse the same sampler and buffer dimensions when the painted material
  // arrives. Either the native card batch or the conservative renderer owns it.
  const image=new Image();
  // An iframe without allow-same-origin has an opaque origin. Decoding a
  // non-CORS image succeeds there, but uploading it to WebGL then throws.
  // When the server denies CORS, retain the generated canopy above.
  image.crossOrigin='anonymous';
  image.decoding='async';
  const release=()=>{image.onload=null;image.onerror=null;tex.removeEventListener('dispose',release);};
  tex.addEventListener('dispose',release);
  image.onload=()=>{if(image.naturalWidth===c.width && image.naturalHeight===c.height){tex.image=image;tex.needsUpdate=true;}release();};
  image.onerror=release;
  image.src=new URL('../assets/materials/woodland-crowns.webp',import.meta.url).href;
  return tex;
}
export function canopyMaterial(treeTex,fog,timber){
  return new T.ShaderMaterial({
    uniforms:{woodBark:timber.woodBark,woodReady:timber.woodReady,atlas:{value:treeTex},tint:{value:new T.Color(1,1,1)},fogCol:{value:fog}},
    vertexShader:woodLocation+`varying vec4 groveCard;attribute vec2 corner;attribute vec2 extent;attribute vec3 treeTint;varying vec2 texUV;varying vec3 leafTint;varying float fogDist;void main(){
      vec4 eye=viewMatrix*vec4(position+vec3(0.,corner.y*extent.y,0.),1.);eye.x+=corner.x*extent.x;
      // Keep the trunk planted while turning the upper leaf fan toward a
      // high camera. A cylindrical card alone collapses into a strip above.
      float tilt=1.-clamp(viewMatrix[1].y,0.,1.);
      eye.y+=max(0.,corner.y-.44)*extent.y*tilt*.91;
      eye.x+=corner.x*extent.x*tilt*.19;
      groveCard=vec4(corner,southernGrove(position.xz),fract(dot(position.xz,vec2(.213,.417))));texUV=uv;leafTint=treeTint;fogDist=-eye.z;gl_Position=projectionMatrix*eye;}`,
    fragmentShader:woodFinish+`varying vec4 groveCard;uniform sampler2D atlas;uniform vec3 tint,fogCol;varying vec2 texUV;varying vec3 leafTint;varying float fogDist;
      void main(){vec4 c=texture2D(atlas,texUV);if(c.a<.46)discard;
      if(groveCard.z>.5){
        float height=groveCard.y;
        // Bark on the existing trunk card carries the same raised scale as the
        // solid shaft. Never use pigment to change the atlas alpha test.
        float stem=(1.-smoothstep(.041,.20,abs(groveCard.x)))*(1.-smoothstep(.38,.71,height));
        float variant=floor(texUV.x*14.);float pine=step(4.,variant)*(1.-step(8.,variant));
        if(stem>.01)c.rgb*=mix(vec3(1.),woodPigment(vec2(groveCard.w+groveCard.x*3.2,height*4.0+groveCard.w),pine,height*7.),stem);
        float under=1.-smoothstep(.38,.83,height);
        float green=clamp((c.g-c.r)*13.+.37,0.,1.);
        vec3 foliage=mix(vec3(.82,.89,.90),vec3(1.08,1.14,1.04),smoothstep(.09,.31,c.g));
        foliage*=mix(vec3(1.04,1.02,.97),vec3(.75,.84,.91),under*.68);
        c.rgb*=mix(vec3(1.),foliage,green*(1.-stem));
        if(height>.30 && green>.08 && woodReady>.5){
          vec3 leaf=woodPlate(groveCard.xy*vec2(2.8,3.4)+groveCard.w,pine,1.);
          float mass=clamp(.62+1.80*c.g,.63,1.41);
          c.rgb=mix(c.rgb,leaf*leaf*mass,.48*green*(1.-stem));
        }
      }
      float top=smoothstep(.42,.95,groveCard.y);
      vec3 light=mix(vec3(.53,.66,.75),vec3(1.16,1.10,.88),top);
      light*=1.-.29*groveCard.x;
      float density=mix(.0055,.0116,smoothstep(.58,.86,viewMatrix[1].y));
      float fog=1.-exp(-density*density*fogDist*fogDist);
      gl_FragColor=vec4(mix(c.rgb*leafTint*tint*light,fogCol,fog),1.);
      #include <colorspace_fragment>
      }`,side:T.DoubleSide
  });
}
export function* canopyGeometry(sites,due,solidTrunks){
    const positions=[],uv=[],corners=[],extent=[],tints=[],idx=[];
    for(const o of sites){
      if(due())yield 'forest';
      const art=treeArt(o),typ=art.atlas;
      const width=(art.bamboo?.55:.70)*o.h*(.56+.5*art.scale);
      // The camera-facing upper branches have the same canopy top as the
      // model. Opaque near trunks keep the registered collision diameter.
      const floor=crownFloor(o)/o.h,join=floor+(1-floor)*.36;
      for(const [left,right,lo,hi,from,to] of [[-.065,.065,0,join,0,.36],[-.5,.5,join,1,.36,1]]){
        const base=positions.length/3;
        // A solid trunk supplies the low silhouette on this surveyed grazing sightline.
        const cardWidth=lo===0 && (exposedBark(o)||solidTrunks?.has(o.seed))?0:width;
        for(const [cx,cy] of [[left,lo],[right,lo],[left,hi],[right,hi]]){
          positions.push(o.x,o.y,o.z);corners.push(cx,cy);extent.push(cardWidth,o.h);tints.push(...art.tint);
          const u=Math.cos(art.yaw)<0?-cx:cx;
          uv.push((typ+clamp(u+.5,.002,.998))/ATLAS_VARIANTS,clamp(cy===lo?from:to,.005,.995));
        }
        idx.push(base,base+1,base+2,base+2,base+1,base+3);
      }
    }
    const g=new T.BufferGeometry();g.setIndex(idx);g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('corner',new T.Float32BufferAttribute(corners,2));g.setAttribute('extent',new T.Float32BufferAttribute(extent,2));g.setAttribute('treeTint',new T.Float32BufferAttribute(tints,3));g.computeBoundingSphere();g.boundingSphere.radius+=11;
    return g;
}
