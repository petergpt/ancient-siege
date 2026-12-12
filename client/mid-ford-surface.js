// Material registration for the ordinary Mid ford. None of these samples are
// used for targeting, movement, object selection or a dynamic map overlay.
import {DataTexture,LinearFilter} from 'three';
import {heightAt,walkableGround,WATER_HEIGHT} from '../game/map.js';
import {fordStandards} from './ford-landmarks.js';

const size=128, span=32, step=span/size, count=size*size;
const byte=n=>Math.round(Math.max(0,Math.min(1,n))*255);

export function midFordSurvey() {
  const data=new Uint8Array(count*4), dryDistance=new Float32Array(count);
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const at=z*size+x, px=(x+.5)*step-span/2, pz=(z+.5)*step-span/2;
    const altitude=heightAt(px,pz);
    data[4*at]=byte(altitude/2);
    data[4*at+2]=walkableGround(px,pz)?0:255;
    data[4*at+3]=255;
    dryDistance[at]=altitude>=WATER_HEIGHT?0:span;
  }
  // Estimate distance from a submerged sample to the first emergent bank.
  // Two static chamfer sweeps follow the registered waterline around bends.
  const diagonal=step*Math.SQRT2;
  for(const direction of [1,-1]){
    for(let j=0;j<size;j++)for(let i=0;i<size;i++){
      const x=direction===1?i:size-1-i, z=direction===1?j:size-1-j;
      const at=z*size+x, previous=at-size*direction;
      let distance=dryDistance[at];
      if(i)distance=Math.min(distance,dryDistance[at-direction]+step);
      if(j){
        distance=Math.min(distance,dryDistance[previous]+step);
        if(i)distance=Math.min(distance,dryDistance[previous-direction]+diagonal);
        if(i+1<size)distance=Math.min(distance,dryDistance[previous+direction]+diagonal);
      }
      dryDistance[at]=distance;
    }
  }
  for(let i=0;i<count;i++)data[i*4+1]=byte(dryDistance[i]/3.5);
  const atlas=new DataTexture(data,size,size);
  atlas.minFilter=atlas.magFilter=LinearFilter;
  atlas.name='Mid ford height and shore';atlas.needsUpdate=true;
  return atlas;
}

// The river only reflects fixed landmarks. Project the viewing ray onto
// each bank to find the reflected standard, then break the reflection with
// the same two waves as the surrounding water. No additional render pass.
const lens=fordStandards.map(s=>`vec3(${s.run.toFixed(2)},${s.side.toFixed(2)},${(s.ring-WATER_HEIGHT).toFixed(3)})`);
export const midFordWater = /* glsl */ `
#define MID_FORD
uniform sampler2D fordSurvey;
vec4 finishMidFord(vec4 water,vec2 p,vec3 eye,vec4 swell,vec4 chop,float fresnel){
  float extent=max(abs(p.x),abs(p.y));
  if(extent>=15.5)return water;
  vec2 forward=vec2(.775,-.632),across=vec2(.632,.775);
  vec2 site=texture2D(fordSurvey,p/32.+.5).rg;
  vec2 lane=vec2(dot(p,forward),dot(p,across));
  vec2 wave=swell.rg-.5+.41*(chop.gr-.5);
  float distanceToBank=site.g*3.5;
  float clear=smoothstep(.06,2.35,distanceToBank+.16*wave.x);
  float reach=smoothstep(.24,.83,eye.y);
  // The light sand and scattered shingle show through at the ends of each
  // stair. The thalweg picks up a cooler reflection of the open sky.
  vec3 bed=mix(vec3(.112,.318,.219),vec3(.008,.142,.180),clear);
  bed*=.72+.39*swell.b+.17*chop.a;
  float broken=smoothstep(.31,.77,chop.a+wave.y*.46);
  float band=distanceToBank+.15*wave.y+.09*wave.x;
  float rim=(1.-smoothstep(.016,.088,abs(band-.245)))*broken;
  float curl=abs(.54*swell.b+.46*chop.r-.61);
  float light=(1.-smoothstep(.003,.031,curl))*smoothstep(.25,.83,swell.a);
  vec3 c=mix(bed,water.rgb,clamp(.36+.47*fresnel,.3,.83));
  c+=vec3(.36,.60,.51)*rim+vec3(.19,.30,.22)*light*(.22+.60*reach);
  c*=mix(vec3(.72,.83,.80),vec3(1.),smoothstep(.0,.33,distanceToBank));
  // A low, broken reflection at each wet edge. The glints are wider than
  // one pixel at gameplay scale and fade out in the elevated view.
  float facing=-dot(eye.xz,forward);
  if(abs(facing)>.22 && eye.y<.83){
    bool dire=facing>0.;
    vec3 stand=dire?(lane.y< -1.55?${lens[2]}:${lens[3]}):(lane.y<0.?${lens[0]}:${lens[1]});
    float span=(stand.x-lane.x)/facing;
    float w=lane.y-stand.y-span*dot(eye.xz,across)+wave.x*(.60+.073*span);
    float h=span*eye.y-stand.z+wave.y*(1.41+.13*span);
    float gleam=1.-smoothstep(.03,1.,w*w*2.2+h*h*.74);
    float tint=(1.-smoothstep(.23,1.38,abs(w)))*(1.-smoothstep(.53,1.88,abs(h)));
    float shade=1.-smoothstep(.09,.35,abs(w));
    float reflection=(1.-reach)*smoothstep(.15,1.0,span);
    c*=1.-reflection*(.44*tint+.28*shade*step(h,.0));
    vec3 lamp=dire?vec3(1.,.224,.025):vec3(.174,.95,.74);
    c+=lamp*reflection*(.10*tint+gleam*(.32+.92*broken));
  }
  float a=mix(.39,.81,clear)+.13*fresnel+.15*rim;
  return mix(water,vec4(c,clamp(a,.33,.96)),1.-smoothstep(11.6,15.5,extent));
}
`;
