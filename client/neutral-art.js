// Remaining camp tiers share a single baked mesh per silhouette.
import {Color,DataTexture,LinearFilter,LinearMipmapLinearFilter,MathUtils,MeshLambertMaterial,RepeatWrapping,SRGBColorSpace} from 'three';
export {makeMarshFrog} from './marsh-frog.js';
export function sculptNeutral(s,tier) {
  if(tier==='medium'){
    const coat='#978766',dark='#4d5145',paws='#615d4d';
    s.round(coat,0,.76,.12,.87,.74,1.29,.08);
    s.round('#b1a181',0,.77,-.42,.70,.83,.71);
    s.round(coat,0,1.03,-.54,.75,.62,.65);
    s.round('#b8a887',0,.89,-.75,.56,.34,.43);
    s.ball(dark,0,.98,-.92,.29,.17,.12);
    s.rod(dark,[0,.83,.63],[.23,.94,.92],.16);
    s.rod(coat,[.23,.94,.92],[.38,1.09,1.02],.10);
    for(const side of [-1,1]){
      s.cone(dark,.26*side,1.40,-.42,.30,.43,.28,-.06,0,-side*.22);
      s.rod('#e3bf6d',[.19*side,1.11,-.82],[.29*side,1.15,-.75],.060);
      for(const z of [-.36,.43]){
        s.rod(coat,[.28*side,.73,z],[.36*side,.33,z+.06],.23);
        s.rod(paws,[.36*side,.33,z+.06],[.37*side,.09,z-.04],.14);
        s.round(paws,.37*side,.08,z-.09,.26,.16,.34);
      }
      for(const z of [.04,.27,.48])s.rod(dark,[.22*side,1.04,z],[.39*side,.80,z+.08],.063);
    }
    return;
  }
  if(tier==='hard'){
    const hide='#694f47',plate='#827e72',horn='#d4b88a';
    s.round(hide,0,.83,.08,1.44,1.14,1.63);
    s.round('#85766a',0,1.00,-.30,1.38,1.16,1.16);
    s.wedge('#665f59',0,.84,-.82,.88,.75,.80,-.17);
    s.round('#574841',0,.69,-1.04,.66,.40,.44);
    for(const z of [-.34,.03,.42])s.ball(plate,0,1.40-Math.abs(z)*.14,z,1.15,.49,.65);
    for(const side of [-1,1]){
      s.rod(horn,[.38*side,.68,-.95],[.53*side,.91,-1.19],.14);
      s.cone(horn,.51*side,1.00,-1.18,.15,.31,.14,.40);
      s.ball('#f3ab65',.36*side,1.02,-.99,.10,.08,.08);
      for(const z of [-.49,.45]){
        s.ball(plate,.54*side,.84,z,.48,.59,.67);
        s.rod(hide,[.46*side,.64,z],[.52*side,.15,z+.06],.32);
        s.round('#4d403c',.52*side,.10,z-.01,.38,.20,.42);
      }
      s.cone('#b6a48c',.43*side,1.54,-.20,.19,.35,.22,-.22,0,-side*.3);
    }
    return;
  }
  const basalt='#69736c',shadow='#49554f',moss='#8a9b73',vein='#d5b47e';
  s.ball(basalt,0,1.42,.06,1.25,1.28,.94);
  s.wedge(shadow,0,.88,.10,.72,.56,.73);
  s.ball(moss,0,1.91,.02,.78,.64,.67);
  s.wedge(basalt,0,2.02,-.14,.71,.50,.49,-.16);
  s.box(vein,0,1.96,-.40,.43,.064,.050);
  s.rod(vein,[-.22,1.70,-.34],[.08,1.54,-.45],.064);
  s.rod(vein,[.08,1.54,-.45],[-.04,1.29,-.43],.047);
  for(const side of [-1,1]){
    s.ball(shadow,.63*side,1.45,.05,.65,.85,.72);
    s.ball(moss,.62*side,1.73,.06,.74,.55,.76);
    s.ball(basalt,.81*side,1.01,-.15,.56,.69,.57);
    s.wedge(shadow,.85*side,.72,-.23,.48,.43,.62,.18);
    s.rod(shadow,[.23*side,.84,.10],[.35*side,.39,.12],.38);
    s.ball(basalt,.35*side,.41,.11,.51,.58,.53);
    s.wedge(basalt,.38*side,.15,-.02,.62,.31,.82);
    for(let i=0;i<3;i++)s.cone(i%2?moss:basalt,(.51+.10*i)*side,1.94,.02+.15*i,.20,.34-i*.04,.21,.15,0,-side*.33);
  }
}

// The southern hollow pack keeps the existing medium silhouette and pose. Blend a
// slate saddle, warm guard hairs and pale cheek ruff on the shared baked vertices.
export function sculptHollowProwler(s) {
  sculptNeutral(s,'medium');
  const saddle=new Color('#535d57'), guard=new Color('#847b68'), flank=new Color('#aa9c82');
  const ruff=new Color('#d3c5a7'), mask=new Color('#413b35'), paws=new Color('#534e45');
  const color=new Color(), smooth=MathUtils.smoothstep;
  const v=s.vertices;
  for(let i=0;i<v.length;i+=11){
    const x=Math.abs(v[i]),y=v[i+1],z=v[i+2];
    const back=smooth(y+.042*Math.sin(z*15+x*9),.82,1.12);
    color.copy(flank).lerp(saddle,back);
    if(z<-.36 && y>.65){
      const cheek=smooth(x,.09,.28)*(1-smooth(y,1.17,1.32));
      color.lerp(guard,.38).lerp(ruff,cheek);
      if(z<-.83)color.lerp(mask,smooth(-z,.83,.98));
      // Dark hairs run behind the eye; the light ruff starts below the jaw.
      const brow=Math.exp(-((y-1.11+.13*(z+.72))**2)/.008);
      color.lerp(mask,brow*smooth(x,.12,.24)*.82);
    }
    if(y>1.29)color.lerp(mask,smooth(y,1.29,1.48));
    if(z>.64)color.lerp(ruff,smooth(z,.66,.94));
    if(y<.43)color.lerp(paws,1-smooth(y,.13,.43));
    // The original eye sliver stays a matte ochre highlight.
    if(v[i+6]>.64 && v[i+7]>.38 && v[i+8]<.25)color.set('#a18a48');
    // Guard hairs sweep back over the body and down the limbs.
    v[i+9]=y>.53 ? (z+y*.32)*1.85 : -y*1.9;
    v[i+10]=(v[i]+y*.8)*2.2;
    color.toArray(v,i+6);
  }
}

// Shared once by the pair. The previous medium-inhabitant donor's guard-hair
// scale and mip chain keep the coat smooth at distance and textured up close.
let hollowMaterial;
export function hollowPelt(){
  if(hollowMaterial)return hollowMaterial;
  const size=128,rgba=new Uint8Array(size*size*4);
  let seed=38191;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<rgba.length;i+=4){
    const base=210+Math.floor(18*random());
    rgba.set([base,base,base,255],i);
  }
  for(let i=0;i<2000;i++){
    const x=random()*size,y=random()*size,length=4+random()*15,tilt=(random()-.43)*.53;
    const pigment=(random()>.54?32:-42)*(.5+.5*random());
    for(let k=0;k<length;k++){
      const px=Math.floor(x+k)%size,py=(Math.floor(y+k*tilt)+size)%size;
      const index=(py*size+px)*4;
      const value=MathUtils.clamp(rgba[index]+pigment*Math.sin(Math.PI*(k+.4)/(length+.8)),137,251);
      rgba[index]=rgba[index+1]=rgba[index+2]=value;
    }
  }
  const texture=new DataTexture(rgba,size,size);
  texture.wrapS=texture.wrapT=RepeatWrapping;texture.colorSpace=SRGBColorSpace;
  texture.generateMipmaps=true;texture.magFilter=LinearFilter;texture.minFilter=LinearMipmapLinearFilter;texture.needsUpdate=true;
  hollowMaterial=new MeshLambertMaterial({map:texture,vertexColors:true,emissive:'#151a1d',emissiveIntensity:.72});
  return hollowMaterial;
}
