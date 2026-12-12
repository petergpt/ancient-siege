// Registered inner-mid descent. The seven courses, verge trees and materials
// use the same ground samples as the walking surface on both graphics paths.
import * as T from 'three';
import {OBSTACLES,heightAt,rng} from '../game/map.js';
import {treeArt} from './woodland.js';
import {riverVerges} from './river-verge.js';
import {fieldCrown} from './field-views.js';

const banks=[
  {x:-50.84,z:46.13,axis:1,seeds:[2363,2368,448,459,462,545,561,577,639,650,676]},
  {x:46.82,z:-41.13,axis:-1,seeds:[1661,1700,1706,1742,2240,2243,2224,2225]}
];
const sites=[...banks,...riverVerges];
const trees=new Set(sites.flatMap(bank=>bank.seeds));
export const rampTree=o=>trees.has(o.seed);
const tau=2*Math.PI;
const v=(x,y,z)=>new T.Vector3(x,y,z);
const shade=(c,k)=>new T.Color(c).multiplyScalar(k);

class Faces{
  positions=[];colours=[];uvs=[];index=[];
  vertex(p,col,u=0,w=0){
    const c=col.isColor?col:new T.Color(col);
    this.positions.push(p.x,p.y,p.z);this.colours.push(c.r,c.g,c.b);this.uvs.push(u,w);
    return this.positions.length/3-1;
  }
  quad(a,b,c,d){this.index.push(a,b,d,d,b,c);}
  geometry(){
    const g=new T.BufferGeometry();g.setIndex(this.index);
    for(const [name,data,size] of [['position',this.positions,3],['color',this.colours,3],['uv',this.uvs,2]])g.setAttribute(name,new T.Float32BufferAttribute(data,size));
    g.computeVertexNormals();g.computeBoundingSphere();return g;
  }
}

function timber(surface,points,radii,sides,phase,base,solidRings=0){
  const tangent=v(0,1,0),side=v(0,0,1),cross=v(1,0,0);
  let previous=[];
  for(let j=0;j<points.length;j++){
    tangent.copy(points[Math.min(points.length-1,j+1)]).sub(points[Math.max(j-1,0)]).normalize();
    if(j<solidRings)tangent.set(0,1,0);
    side.set(0,0,1).cross(tangent).normalize();cross.crossVectors(side,tangent).normalize();
    const ring=[];
    for(let i=0;i<sides;i++){
      const a=phase+tau*i/sides;
      const radius=j<solidRings?radii[j]:radii[j]*(.955+.045*Math.sin(3*a+.4*j));
      const p=points[j].clone().addScaledVector(side,radius*Math.cos(a)).addScaledVector(cross,radius*Math.sin(a));
      const lit=(.74+.23*Math.cos(3*a+.21*j)+.08*Math.sin(5*a))*(j===0?.70:1);
      ring.push(surface.vertex(p,shade(base,lit),a/2,points[j].y*.66));
    }
    if(j)for(let i=0;i<sides;i++)surface.quad(previous[i],ring[i],ring[(i+1)%sides],previous[(i+1)%sides]);
    previous=ring;
  }
  for(let i=1;i<sides-1;i++)surface.index.push(previous[0],previous[i+1],previous[i]);
}

// Bent branch plates have a folded centre rib and open spaces between real
// leaflets. The four quadrants are two sessile-oak sprays, pine and autumn leaf.
function branchPlate(surface,origin,direction,width,length,rise,species,tone){
  const across=v(-direction.z,0,direction.x);
  const drop=width*.14;
  const points=[origin,origin.clone().addScaledVector(direction,length*.34).addScaledVector(across,width*.46),
    origin.clone().addScaledVector(direction,length*.94).addScaledVector(across,width*.55),
    origin.clone().addScaledVector(direction,length*1.03),
    origin.clone().addScaledVector(direction,length*.87).addScaledVector(across,-width*.52),
    origin.clone().addScaledVector(direction,length*.31).addScaledVector(across,-width*.48),
    origin.clone().addScaledVector(direction,length*.51)];
  const lifts=[0,rise*.32-drop,rise*.9-drop,rise,rise*.88-drop,rise*.3-drop,rise*.57+drop*.20];
  const coords=[[.5,.01],[.98,.31],[.99,.96],[.5,.99],[.01,.96],[.02,.31],[.50,.49]];
  const u0=species%2*.5,v0=species<2?.5:0;
  const ids=points.map((p,i)=>{p.y+=lifts[i];return surface.vertex(p,shade(tone,i===6?1.06:.95),u0+.5*coords[i][0],v0+.5*coords[i][1]);});
  for(let i=0;i<6;i++)surface.index.push(ids[i],ids[(i+1)%6],ids[6]);
}

function addTree(wood,leaf,o,low){
  const art=treeArt(o),random=rng(o.seed*127+927);
  const {x,y,z,h,r}=o;
  const clearing=fieldCrown(o),height=h-clearing;
  const top=f=>clearing+height*f;
  const bark=art.dire?'#776765':art.pine?'#73674e':'#857960';
  const base=v(x,y-.07,z),topTurn=art.yaw+random()*.75;
  const bend=v(Math.sin(topTurn),0,Math.cos(topTurn));
  // At torso and sight heights the butt remains inside the registered trunk.
  const spine=[base,base.clone().add(v(0,.38,0)),base.clone().add(v(0,Math.max(clearing,Math.min(2.40,h*.49)),0)),
    base.clone().addScaledVector(bend,.12).add(v(0,top(.59),0)),base.clone().addScaledVector(bend,.26).add(v(0,top(.74),0)),
    base.clone().addScaledVector(bend,.22).add(v(0,top(.92),0))];
  for(let i=0;i<5;i++){
    const angle=art.yaw+tau*i/5,ray=v(Math.cos(angle),0,Math.sin(angle));
    const root=base.clone().addScaledVector(ray,r*.73);root.y+=.31;
    const ankle=base.clone().addScaledVector(ray,r*1.28);ankle.y=heightAt(ankle.x,ankle.z)+.045;
    const toe=base.clone().addScaledVector(ray,r*(1.48+.22*(i%3)));toe.y=heightAt(toe.x,toe.z)-.012;
    timber(wood,[root,ankle,toe],[r*.30,.078,.012],low?4:6,angle,bark);
  }
  timber(wood,spine,[r,r,r,r*.69,r*.45,.031],clearing?36:20,art.yaw,bark,3);
  const tierCount=art.pine?9:7;
  for(let j=0;j<tierCount;j++){
    const t=j/(tierCount-1),angle=art.yaw+j*2.39996+(random()-.5)*.46;
    const dir=v(Math.cos(angle),0,Math.sin(angle)),lat=v(-dir.z,0,dir.x);
    const origin=base.clone().addScaledVector(bend,.10+t*.12).add(v(0,top(art.pine?.45+.41*t:.39+.33*t),0));
    const width=h*(art.pine?.20-.104*t:.18+.04*Math.sin(t*Math.PI))*(.84+.24*random());
    const length=width*(art.bare?.93:.88);
    const elbow=origin.clone().addScaledVector(dir,length*.40).addScaledVector(lat,(random()-.5)*.20);
    elbow.y+=height*(art.pine?.055:.095);
    const joint=elbow.clone().addScaledVector(dir,length*.49);joint.y+=height*(art.pine?-.006:.07);
    const end=joint.clone().addScaledVector(dir,length*.23).addScaledVector(lat,.16*(j%2?1:-1));
    end.y+=height*(art.pine?-.024:.086);
    timber(wood,[origin,elbow,joint,end],[r*(.52-.16*t),r*.37,r*.20,.015],low?4:6,angle,bark);
    const count=low?2:4;
    for(let k=0;k<count;k++){
      const sign=k%2?-1:1;
      const s=elbow.clone().lerp(end,.23+.16*k);
      const d=dir.clone().multiplyScalar(.36+.08*k).addScaledVector(lat,sign*(.63+.14*(k%2))).normalize();
      const reach=width*(.28+.09*random());
      const tip=s.clone().addScaledVector(d,reach);tip.y+=art.pine?-.05:.21+.13*random();
      if(!low||art.bare)timber(wood,[s,s.clone().lerp(tip,.58).add(v(0,.06,0)),tip],[r*.16,r*.078,.009],4,angle,bark);
      if(art.bare){
        if(!low){const prong=tip.clone().addScaledVector(dir,.13).addScaledVector(lat,.17*sign);prong.y+=.22;timber(wood,[tip,prong],[.018,.003],4,angle,bark);}
        continue;
      }
      const species=art.pine?2:art.dire?3:(j+k)%2,tone=shade('#ffffff',(.80+.18*t+.15*random()));
      // Trusses overlap at the limb, then splay into separate frayed edges.
      const spread=width*(low?1.27:1.04);
      branchPlate(leaf,s,d,spread,width*.96,art.pine?-.12:.22,species,tone);
      if(!low)branchPlate(leaf,s.clone().addScaledVector(dir,-.06),d.clone().addScaledVector(dir,.36).normalize(),spread*.8,width*.81,.46,species,tone);
    }
    if(!art.bare)branchPlate(leaf,joint,dir,width*(low?1.24:1.16),width*.93,art.pine?-.13:.26,art.pine?2:art.dire?3:j%2,shade('#ffffff',.94+.1*t));
  }
}

const ashlar=[
  ['#9b9b84','#a8a38a','#8e9680','#aaa591','#9a9985','#a8a58e'],
  ['#68636b','#756d70','#5e5a65','#807371','#67626c','#786c6c']
];

// Recover the native terrain triangle beneath a joint. Collision uses a
// continuous survey; its render mesh interpolates these same grid samples.
export function renderedHeight(x,z,grid){
  const ix=Math.floor((x-grid.origin)/grid.step),iz=Math.floor((z-grid.origin)/grid.step);
  const u=grid.origin+ix*grid.step,w=grid.origin+iz*grid.step;
  const a=(x-u)/grid.step,b=(z-w)/grid.step;
  const right=heightAt(u+grid.step,w),far=heightAt(u,w+grid.step);
  if(a+b<=1)return heightAt(u,w)*(1-a-b)+right*a+far*b;
  return heightAt(u+grid.step,w+grid.step)*(a+b-1)+right*(1-b)+far*(1-a);
}

function pave(surface,bank,team,grid){
  const random=rng(45137+team),dir=bank.axis;
  function local(s,q,lift){
    const x=bank.x+dir*(.721*s+.693*q),z=bank.z+dir*(-.693*s+.721*q);
    return v(x,renderedHeight(x,z,grid)+lift,z);
  }
  function stone(s0,s1,a,b,kerb=false){
    const corners=[.043+.13*random(),.037+.09*random(),.02+.10*random(),.025+.08*random()];
    const verts=[[s0,a+corners[0]],[s0,b-corners[1]],[s0+corners[1]*.68,b],[s1-corners[2]*.48,b],
      [s1,b-corners[2]],[s1,a+corners[3]],[s1-corners[3]*.47,a],[s0+corners[0]*.39,a]];
    const rotation=random()*tau,cs=Math.cos(rotation),sn=Math.sin(rotation),uOffset=random()*4,wOffset=random()*4;
    const add=(p,c)=>surface.vertex(p,c,(p.x*cs+p.z*sn)*.80+uOffset,(-p.x*sn+p.z*cs)*.80+wOffset+p.y*.13);
    const colour=ashlar[team][Math.floor(random()*6)],tone=.88+.20*random(),sideTone=shade(colour,.82*tone);
    const top=[],outer=[],lower=[],sMid=(s0+s1)*.5,qMid=(a+b)*.5;
    // Shallow crown and forward lip ride the underlying slope; only the kerb
    // uses a taller bedding course at the verge outside the walking strip.
    for(const [s,q] of verts){
      const si=s+(sMid-s)*.07,qi=q+(qMid-q)*Math.min(.11,.032/Math.max(.06,b-a)*2);
      const edge=s<sMid?.019:.042,cap=kerb?.037:0;
      top.push(add(local(si,qi,edge+cap+.017),shade(colour,tone)));
      outer.push(add(local(s,q,edge+cap-.006),shade(colour,tone*.92)));
      lower.push(add(local(s,q,-.08),sideTone));
    }
    // Split the central face across the depth and width to hold terrain bends.
    const center=local(sMid,qMid,(kerb?.085:.048));
    const mid=add(center,shade(colour,tone*1.013));
    for(let i=0;i<8;i++){const n=(i+1)%8;surface.index.push(top[i],top[n],mid);surface.quad(outer[i],outer[n],top[n],top[i]);surface.quad(lower[i],lower[n],outer[n],outer[i]);}
  }
  const width=team?4.55:4.85;
  // Dark aggregate in the open joints sits on a fine tessellation of the
  // current terrain mesh. It also beds each chipped corner on both approaches.
  const bed=team?'#6b6366':'#858572',columns=39,lines=21,levels=[];
  for(let row=0;row<=lines;row++){
    const strip=[];
    for(let col=0;col<=columns;col++){
      const q=(col/columns*2-1)*(width+.40),s=-2.192+row/lines*4.485;
      const p=local(s,q,.019);strip.push(surface.vertex(p,shade(bed,.92+.07*random()),p.x,p.z));
    }
    if(row)for(let i=0;i<columns;i++)surface.quad(levels.at(-1)[i],levels.at(-1)[i+1],strip[i+1],strip[i]);
    levels.push(strip);
  }
  for(let row=0;row<11;row++){
    const s=-2.19+row*.407;let q=-width;
    while(q<width-.01){
      let span=1.18+random()*.69;
      if(q===-width)span*=row%2?.51:.96;
      if(width-(q+span)<.44)span=width-q;
      stone(s+.008,s+.398,q+.012,Math.min(width,q+span)-.011);q+=span;
    }
    for(const sign of [-1,1]){
      const a=sign*width,b=sign*(width+.39);stone(s+.01,s+.392,Math.min(a,b)+.007,Math.max(a,b)-.007,true);
    }
  }
  // Small split stones at the side carry rain towards the foot of the stair.
  // Irregular untouched soil between them keeps the limits of the paving clear.
  for(const sign of [-1,1])for(let i=0;i<27;i++){
    const s=-1.8+random()*4.2,q=sign*(width+.54+random()*1.22);
    const centre=local(s,q,-.008),angle=random()*tau,span=.12+.23*random();
    const tone=ashlar[team][Math.floor(random()*6)],rim=[],foot=[];
    for(let j=0;j<6;j++){
      const a=angle+tau*j/6,size=span*(.68+.26*random()),xx=s+Math.cos(a)*size*.65,zz=q+Math.sin(a)*size;
      const p=local(xx,zz,.013+.03*random()),b=local(xx,zz,-.045);
      rim.push(surface.vertex(p,shade(tone,.82+.11*random()),p.x*.72,p.z*.72));
      foot.push(surface.vertex(b,shade(tone,.59),b.x*.72,b.z*.72));
    }
    centre.y+=.074;const cap=surface.vertex(centre,shade(tone,.92),centre.x*.72,centre.z*.72);
    for(let k=0;k<6;k++){const n=(k+1)%6;surface.index.push(rim[n],rim[k],cap);surface.quad(foot[n],foot[k],rim[k],rim[n]);}
  }
}

function twigFallback(){
  const s=64,pixels=new Uint8Array(s*s*4);
  for(let y=0;y<s;y++)for(let x=0;x<s;x++){
    const i=(y*s+x)*4,u=((x%32)+.5)/32,v=((y%32)+.5)/32;
    const distance=Math.abs(u-.5),teeth=Math.abs(((v*7+u*.45)%1)-.5);
    const opaque=distance<.029||(v>.10&&v<.96&&distance<Math.sin(v*Math.PI)*.45&&teeth<.25);
    pixels.set([106,131,84,opaque?255:0],i);
  }
  const tex=new T.DataTexture(pixels,s,s);tex.needsUpdate=true;tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.colorSpace=T.SRGBColorSpace;return tex;
}

export function* buildRampCorners(reduced,grid,due){
  const root=new T.Group(),rows=[],fallback=twigFallback(),textures=[fallback];
  const woodMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.96});
  const leafMat=new T.MeshLambertMaterial({map:fallback,vertexColors:true,alphaTest:.37,side:T.DoubleSide});
  const stoneMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.89,normalScale:new T.Vector2(.54,.54)});
  // Skylight through back-lit lamina stays green under a bough. Use the
  // actual world's changing hemisphere light for the transmission term.
  leafMat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
#if NUM_HEMI_LIGHTS > 0
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*hemisphereLights[0].skyColor*.22;
#endif`);
  };
  let disposed=false;
  if(typeof document!=='undefined'){
    const loader=new T.TextureLoader();
    loader.load(new URL('../assets/materials/ramp-branchlets.webp',import.meta.url).href,t=>{
      if(disposed){t.dispose();return;}t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;leafMat.map=t;textures.push(t);
    });
    const coat=(path,material,bark)=>loader.load(path.href,t=>{
      if(disposed){t.dispose();return;}t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;t.wrapS=t.wrapT=T.RepeatWrapping;
      material.map=t;if(bark){material.bumpMap=t;material.bumpScale=.024;}
      material.needsUpdate=true;textures.push(t);
    });
    coat(new URL('../assets/materials/ramp-bark.webp',import.meta.url),woodMat,true);
    coat(new URL('../assets/materials/ramp-limestone.webp',import.meta.url),stoneMat,false);
    loader.load(new URL('../assets/materials/ramp-cleft.webp',import.meta.url).href,t=>{
      if(disposed){t.dispose();return;}t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;stoneMat.normalMap=t;stoneMat.needsUpdate=true;textures.push(t);
    });
  }
  stoneMat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
#ifdef USE_NORMALMAP
      float rind=texture2D(normalMap,vNormalMapUv).a;
      roughnessFactor=clamp(.47+.47*rind,.6,.95);
      diffuseColor.rgb*=.88+.16*rind;
#endif`);
  };
  const mesh=(geo,material,name)=>{const m=new T.Mesh(geo.geometry(),material);m.name='Ramp '+name;return m;};
  for(const [team,bank] of sites.entries()){
    let steps=null;
    if(bank.axis){
      const rocks=new Faces();pave(rocks,bank,team,grid);
      steps=mesh(rocks,stoneMat,'dressed stair '+team);root.add(steps);
    }
    const near=new T.Group(),far=new T.Group();root.add(near,far);
    const localTrees=OBSTACLES.filter(o=>o.type==='tree'&&bank.seeds.includes(o.seed));
    for(const [group,low] of (reduced?[[far,true]]:[[near,false],[far,true]])){
      const wood=new Faces(),leaf=new Faces();
      for(const tree of localTrees){
        if(due())yield 'ramps';
        addTree(wood,leaf,tree,low);
      }
      group.add(mesh(wood,woodMat,'forked trunks '+team+' '+(low?'low':'near')),mesh(leaf,leafMat,'leaf sprays '+team+' '+(low?'low':'near')));
    }
    rows.push({bank,near,far,steps});
  }
  let economical=reduced;
  return {root,setQuality(preset){economical=reduced||preset==='low';},update(camera){
    for(const {bank,near,far,steps} of rows){
      const dx=camera.position.x-bank.x,dz=camera.position.z-bank.z;
      if(steps)steps.visible=!reduced||dx*dx+dz*dz<24**2;
      near.visible=!economical&&dx*dx+dz*dz<(near.visible?33:30)**2;far.visible=!near.visible;
    }
  },dispose(){disposed=true;for(const t of textures)t.dispose();for(const m of [stoneMat,leafMat,woodMat])m.dispose();}};
}
