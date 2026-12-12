// The original radial stone courses carry the fountain finish. A recessed
// bed closes wet and grated joints when the authored surface is available.
import * as T from 'three';
import {courtyardTiles} from './courtyard.js';
import {fountainChannelBed} from './fountain-channel-bed.js';

const finishes=[
  new URL('../assets/materials/radiant-court-limestone.webp',import.meta.url),
  new URL('../assets/materials/dire-court-basalt.webp',import.meta.url)
];

export function fountainPavement(site,palette,team,spacing,chooseTone,waterTime=null){
  const positions=[],colours=[],uvs=[];
  const tint=new T.Color();
  function surface(a,b,c,value) {
    for(const q of [a,b,c]){
      positions.push(...q);
      colours.push(value,value,value);
      uvs.push((q[0]-site.x)/12.32+.5,(q[2]-site.z)/12.32+.5);
    }
  }
  courtyardTiles(site,palette,(a,b,c,tone)=>{
    tint.set(tone);
    // Retain the independently coloured blocks even if the finish is missing.
    surface(a,b,c,.87+.18*(tint.r*.3+tint.g*.6+tint.b*.1));
  },chooseTone,spacing);
  const slabVertices=positions.length/3;
  fountainChannelBed(site,team,spacing,(a,b,c)=>surface(a,b,c,team ? .895 : .94));
  const geometry=new T.BufferGeometry();
  geometry.setDrawRange(0,slabVertices);
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  geometry.computeVertexNormals();
  const fallback=new T.DataTexture(new Uint8Array(team?[109,106,110,255]:[167,163,141,255]),1,1);
  fallback.colorSpace=T.SRGBColorSpace;fallback.needsUpdate=true;
  const material=new T.MeshLambertMaterial({map:fallback,vertexColors:true,flatShading:true});
  // The court is solid. The texture's spare alpha channel locates the water
  // and gives distance along the carved course, including the gaps in the grate.
  if(waterTime)material.onBeforeCompile=shader=>{
    shader.uniforms.courtWaterTime=waterTime;
    shader.fragmentShader='uniform float courtWaterTime;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',`#include <map_fragment>
      float stream=diffuseColor.a;
      float phase=(stream*255.-64.)*(6.2831853*8./112.);
      float resolved=1.-smoothstep(.7,2.5,fwidth(phase));
      float wet=1.-smoothstep(176./255.,.91,stream);
      if(wet>.0 && resolved>.0){
        float wave=cos(phase-2.65*courtWaterTime);
        float glint=smoothstep(.20,.95,wave);
        diffuseColor.rgb*=1.+wet*resolved*(.28*glint-.08);
      }
      diffuseColor.a=1.;`);
  };
  let disposed=false;
  if(typeof document!=='undefined')new T.TextureLoader().load(finishes[team].href,texture=>{
    if(disposed){texture.dispose();return;}
    texture.flipY=false;texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
    material.map=texture;fallback.dispose();
    geometry.setDrawRange(0,geometry.attributes.position.count);
  });
  material.addEventListener('dispose',()=>{disposed=true;material.map.dispose();});
  const mesh=new T.Mesh(geometry,material);
  mesh.name=(team?'Dire':'Radiant')+' courtyard';
  return mesh;
}
