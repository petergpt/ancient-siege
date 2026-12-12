import {DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace} from 'three';

// Map a single painted surface across the head, shoulders and folded haunches.
// The strip at the edge of the atlas is clean for the eyes, lip and foot web.
const width=128, extent=1.80, margin=.06;
const patterns=[
  [.11,-.45,.040,.060], [.20,-.38,.055,.078], [.07,-.28,.034,.056],
  [.29,-.20,.062,.095], [.17,-.09,.055,.086], [.07,.03,.041,.071],
  [.26,.10,.064,.100], [.12,.23,.049,.068], [.34,.29,.074,.102],
  [.20,.40,.050,.081], [.08,.51,.035,.062], [.51,.39,.046,.088],
  [.48,.18,.047,.097], [.52,-.12,.034,.071]
];
const saturate=x=>Math.max(0,Math.min(1,x));
function makeDorsalMap(){
  const pixels=new Uint8Array(width*width*4);
  for(let row=0;row<width;row++)for(let col=0;col<width;col++){
    const u=(col+.5)/width,v=(row+.5)/width;
    const x=(u-margin)/(1-2*margin)*extent-extent/2,z=(v-.5)*extent;
    const xx=Math.abs(x+.011*Math.sin(12*z+8*x)+.009*Math.sin(23*z-16*x));
    const zz=z+.013*Math.sin(x*19+z*6)+.009*Math.cos(x*3-z*29);
    let dark=0;
    for(const [a,b,rx,rz] of patterns){
      const dx=(xx-a)/rx,dz=(zz-b)/rz;
      const r=dx*dx+dz*dz;
      if(r<1.5)dark=Math.max(dark,saturate((1.45-r)*1.5)*(.78+.17*Math.sin(z*32+19*x)));
    }
    const temple=.14+.27*saturate((z+.70)/.41);
    const stripe=saturate(1-Math.abs(xx-temple)/.055)*saturate((-z-.1)/.19)*saturate((z+.74)/.13);
    dark=Math.max(dark,.86*stripe);
    const granule=.015*Math.sin(col*1.93+row*2.19)+.022*Math.cos(col*.37-row*.26);
    const intensity=1+granule;
    const dorsal=u>margin*.6 && u<1-margin*.6;
    const i=(row*width+col)*4;
    pixels[i]=dorsal?Math.round(Math.min(255,(248-133*dark)*intensity)):250;
    pixels[i+1]=dorsal?Math.round(Math.min(255,(247-120*dark)*intensity)):250;
    pixels[i+2]=dorsal?Math.round(Math.min(255,(230-107*dark)*intensity)):247;
    pixels[i+3]=255;
  }
  const map=new DataTexture(pixels,width,width);
  map.colorSpace=SRGBColorSpace;map.generateMipmaps=true;
  map.minFilter=LinearMipmapLinearFilter;map.magFilter=LinearFilter;map.needsUpdate=true;
  return map;
}
let mappedSkin;
export function applyMarshPigment(mesh){
  // The software profile deliberately keeps its original untextured program.
  if(!mesh.material.map)return;
  if(!mappedSkin){
    mappedSkin=mesh.material.clone();
    mappedSkin.map=makeDorsalMap();
    mappedSkin.name='Marsh frog skin';
  }
  mesh.material=mappedSkin;
}
export function writeMarshSkinUv(vertices,first,top){
  for(let i=first;i<vertices.length;i+=11){
    const x=vertices[i],z=vertices[i+2];
    vertices[i+9]=top?margin+(x/extent+.5)*(1-2*margin):.015;
    vertices[i+10]=top?z/extent+.5:.5;
  }
}
