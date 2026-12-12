// A cylindrical rubbing follows the six original tower meshes. Each half of
// the sheet paints 6.9 metres of facade from foot to finial.
import * as T from 'three';

const unpainted=new Set([
  '#668f84','#87c4b5','#b3f3dd','#cbaa70',
  '#ab5146','#db7050','#ffae6c','#df784d'
]);
export function outerStoneUV(team,face){
  const [a,b,c,tone]=face;
  if(unpainted.has(tone))return null;
  const points=[a,b,c],us=points.map(p=>Math.atan2(p[2],p[0])/(2*Math.PI)+.5);
  // Unwrap only within the current triangle. A cap centre has no longitude.
  if(Math.max(...us)-Math.min(...us)>.5)for(let i=0;i<3;i++)if(us[i]<.5)us[i]++;
  for(let i=0;i<3;i++)if(Math.hypot(points[i][0],points[i][2])<1e-5)us[i]=(us[(i+1)%3]+us[(i+2)%3])*.5;
  return points.map((p,i)=>[us[i],(1-team)*.5+Math.min(1,Math.max(0,p[1]/6.9))*.5]);
}

export function outerMasonry(){
  const uniforms={outerStoneSheet:{value:null},outerStoneReady:{value:0}};
  let disposed=false;
  if(typeof document!=='undefined'){
    new T.TextureLoader().load(new URL('../assets/materials/outer-masonry.webp',import.meta.url).href,texture=>{
      if(disposed){texture.dispose();return;}
      texture.wrapS=T.RepeatWrapping;texture.anisotropy=4;
      uniforms.outerStoneSheet.value=texture;uniforms.outerStoneReady.value=1;
    });
  }
  return {uniforms,dispose(){disposed=true;uniforms.outerStoneSheet.value?.dispose();}};
}

export const outerStonePaint=`
uniform sampler2D outerStoneSheet;
uniform float outerStoneReady;
// The engraved faces point down the road. Every lane shares the same local
// carving and UV origin, even where the entire sculpture has been turned.
vec3 keeperInlay(vec3 stone,vec2 tile){
  bool dire=tile.y<.5;
  float h=(tile.y-(dire?0.:.5))*13.8;
  float x=abs(fract(tile.x-(dire?.8805:.3805)+.5)-.5)*6.2831853;
  vec2 aa=clamp(fwidth(vec2(x,h)),vec2(.005),vec2(.09));
  float stroke=max(aa.x,aa.y);
  // Inset bronze, thin dark reveal and a cut gemstone near the crown.
  vec3 bronze=dire?vec3(.45,.152,.053):vec3(.59,.351,.111);
  vec3 enamel=dire?vec3(1.65,.33,.056):vec3(.064,.93,.84);
  float cut,gem;
  if(dire){
    float blade=abs(h-5.24-.24*x);
    float tip=abs(x-.34);
    cut=max(blade+tip*.31-.134,tip-.25);
    gem=max(blade+tip*.26-.068,tip-.215);
    float crest=x+abs(h-5.68)*.37;
    cut=min(cut,crest-.13);
    gem=min(gem,crest-.067);
  }else{
    float crown=x+abs(h-5.21)*.47;
    float feather=max(abs(h-4.87-.54*x)+abs(x-.48)*.24-.135,abs(x-.48)-.31);
    cut=min(crown-.208,feather);
    gem=min(crown-.121,feather+.074);
  }
  float scale=1.-smoothstep(.038,.092,stroke);
  stone*=1.-.51*(1.-smoothstep(.006,.04+stroke,cut))*scale;
  stone=mix(stone,bronze,(1.-smoothstep(-stroke,stroke,cut))*scale);
  stone=mix(stone,enamel,(1.-smoothstep(-stroke,stroke,gem))*scale);
  // Recessed house insignia on the two approaches, below moving panels.
  // Keep these pigments matte so they cannot mimic an active shield.
  float u=min(x,abs(3.14159265-x));
  float panel=max(u-.37,max(h-2.11,.84+.70*u-h));
  float field=1.-smoothstep(-stroke,stroke,panel+.042);
  vec3 house=dire?vec3(.25,.021,.016):vec3(.014,.153,.152);
  vec3 plate=mix(bronze,house,field);
  float v=h-1.54;
  float mark=dire?abs(u+abs(v)*.65-.18)-.036:
    max(abs(v+(.25-u*1.35))-.062,u-.225);
  mark=min(mark,u+abs(v-.167)*.50-.079);
  plate=mix(plate,vec3(.87,.59,.24),1.-smoothstep(-stroke,stroke,mark));
  return mix(stone,plate,.90*(1.-smoothstep(-stroke,stroke,panel)));
}
vec3 paintOuterStone(vec3 base,vec2 tile) {
  vec3 rubbing=texture2D(outerStoneSheet,tile).rgb;
  vec3 carved=base*(.125+1.75*rubbing);
  // Pale fracture planes lift mineral colour on the dark basalt. The crown,
  // collars, lamp and recessed joints keep their underlying materials.
  if(tile.y<.5){
    float shaft=1.-smoothstep(.27,.34,tile.y);
    float ash=smoothstep(.47,.85,rubbing.g)*shaft;
    carved=mix(carved,vec3(.21,.22,.24),ash*.32);
  }
  return keeperInlay(mix(base,carved,outerStoneReady),tile);
}`;
