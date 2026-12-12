// A world-space light field for the two terrain renderers. Everything here is
// derived from scenery and public tower life. No combatants or equipment
// are ever sampled, including for the broken reflections on the river.
import * as T from 'three';
import {heightAt, WATER_HEIGHT, BUILDINGS, OBSTACLES, LANDMARKS, FOUNTAIN_EMITTERS, rng, walkableGround} from '../game/map.js';
import {treeArt} from './woodland.js';
import {bends} from './lane-landmarks.js';
import {fordPoint,fordStandards} from './ford-landmarks.js';
import {valleyHorizon} from './valley-ridges.js';

const span=240, clamp=n=>Math.max(0,Math.min(1,n));
function texture(data,size,name,repeat=false){
  const t=new T.DataTexture(data,size,size);
  t.name=name;
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
  if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping;
  t.generateMipmaps=true;t.needsUpdate=true;
  return t;
}

// Pack the sun projection, foot contact, distance to the dry bank and rocky
// shelf into one texture. Each tree has a tapered trunk and a set of offset
// boughs aligned with the light. Bare trees keep the open spaces between limbs.
export function* valleySurvey(due=()=>false,size=1024){
  const data=new Uint8Array(size*size*4),scale=size/span,step=1/scale;
  const random=rng(37197);
  function lobe(x,z,rx,rz,angle,channel,opacity,hardness){
    const u=(x/span+.5)*size-.5,v=(z/span+.5)*size-.5;
    const c=Math.cos(angle),s=Math.sin(angle),sx=step/rx,sz=step/rz;
    const w=(Math.abs(c)*rx+Math.abs(s)*rz)*scale,h=(Math.abs(s)*rx+Math.abs(c)*rz)*scale;
    const left=Math.max(0,Math.ceil(u-w)),right=Math.min(size-1,Math.floor(u+w));
    const top=Math.max(0,Math.ceil(v-h)),bottom=Math.min(size-1,Math.floor(v+h));
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      const a=((i-u)*c+(j-v)*s)*sx,b=((j-v)*c-(i-u)*s)*sz;
      const d=1-a*a-b*b;
      if(d>0){
        const k=(j*size+i)*4+channel;
        data[k]=Math.max(data[k],255*opacity*Math.min(1,d*hardness));
      }
    }
  }
  const direction=Math.atan2(48,58);
  for(const o of OBSTACLES){
    if(due())yield 'forest';
    const {x,z,h,r}=o;
    if(o.type==='defender-field')continue;
    // A destroyed tower leaves its stone foundation, but no tall shadow.
    if(o.buildingId){
      lobe(x,z,r*1.68,r*1.68,0,1,.93,1.48);
      continue;
    }
    lobe(x,z,r*1.65+.64,r*1.55+.52,direction,1,.78,1.14);
    if(o.type!=='tree'){
      lobe(x+h*.32,z+h*.27,r+h*.43,r*1.05,direction,0,.85,3.1);
      continue;
    }
    const art=treeArt(o),reach=h*.72;
    lobe(x+reach*.39,z+reach*.32,reach*.54,r*.86+.08,direction,0,.93,3.2);
    const u=x+h*.50,v=z+h*.418;
    if(art.bare){
      for(let i=0;i<4;i++){
        const a=art.yaw+i*2.149,len=.35+random()*.78;
        lobe(u+Math.cos(a)*len,v+Math.sin(a)*len,len+.24,.085+random()*.10,a,0,.77,2.4);
      }
    }else{
      const wide=h*(art.pine?.255:art.bamboo?.192:.304);
      lobe(u,v,wide*1.03,wide*.87,direction,0,.74,2.4);
      for(let i=0;i<8;i++){
        const a=art.yaw+i*2.394,radius=wide*(.48+.59*random());
        lobe(u+Math.cos(a)*radius,v+Math.sin(a)*radius,wide*(.40+random()*.36),wide*.39,a,0,.69+random()*.31,2.95);
      }
    }
  }
  // Contact shadows and angled mast shadows land in the same light map
  // as nearby canopy and bushes, including their silhouettes on the river.
  for(const {run,side,ring} of fordStandards){
    const [x,,z]=fordPoint(run,side,0),length=ring*.75;
    lobe(x,z,1.03,.97,0,1,.87,1.62);
    lobe(x+.36*length,z+.30*length,length*.55,.10,direction,0,.81,2.2);
    lobe(x+.75*length,z+.62*length,.40,1.01,direction,0,.66,1.28);
  }
  // The bells cast a compact roof shadow. Two narrower lobes follow the
  // swept wings of each heron. These sit in the existing static sun field.
  for(const bend of bends)for(const [seed,dx,dz] of bend.trees){
    const t=OBSTACLES.find(o=>o.type==='tree'&&o.seed===seed);
    const reach=(bend.top?1.91:2.47)/Math.hypot(dx,dz),h=bend.top?5.1:4.55;
    const x=t.x+dx*reach+h*.70,z=t.z+dz*reach+h*.58;
    if(bend.top)lobe(x,z,1.22,1.16,direction,0,.78,2.2);
    else{
      const a=Math.atan2(dz,dx);
      lobe(x,z,1.42,.30,a,0,.71,2.0);
      lobe(x,z,.36,1.68,a,0,.70,2.0);
    }
  }
  for(const site of LANDMARKS){
    const radius={shop:2.3,shrine:1.4,watcher:.76,outpost:1.55,lotus:1.45}[site.kind];
    if(!radius)continue;
    const {x,z}=site;
    lobe(x,z,radius*1.25,radius,0,1,.88,1.61);
    lobe(x+radius*.68,z+radius*.55,radius*1.45,radius*.94,direction,0,.89,2.54);
  }
  for(const {x,z} of FOUNTAIN_EMITTERS){
    lobe(x,z,3.8,3.5,0,1,.92,1.38);
    lobe(x+1.56,z+1.28,4.02,2.31,direction,0,.87,2.11);
  }
  for(let j=0;j<size;j++){
    if(due())yield 'terrain';
    const z=(j+.5)*step-span/2;
    for(let i=0;i<size;i++){
      const x=(i+.5)*step-span/2,k=(j*size+i)*4;
      const y=heightAt(x,z);
      data[k+2]=y<WATER_HEIGHT?255:0;
      data[k+3]=walkableGround(x,z)?0:255;
    }
  }
  // Distance to shore in six metres. Chamfer sweeps follow every river turn,
  // including islands and small inlets outside the hand-painted Mid survey.
  const axial=Math.round(step*255/6),diagonal=Math.round(axial*Math.SQRT2);
  for(const sign of [1,-1])for(let row=0;row<size;row++){
    if(due())yield 'river';
    const j=sign===1?row:size-1-row;
    for(let col=0;col<size;col++){
      const i=sign===1?col:size-1-col,k=(j*size+i)*4+2,above=k-sign*size*4;
      if(!data[k])continue;
      let d=data[k];
      if(col)d=Math.min(d,data[k-sign*4]+axial);
      if(row){
        d=Math.min(d,data[above]+axial);
        if(col)d=Math.min(d,data[above-sign*4]+diagonal);
        if(col<size-1)d=Math.min(d,data[above+sign*4]+diagonal);
      }
      data[k]=d;
    }
  }
  return texture(data,size,'Valley · crowns, contact, river and shelf');
}

// Project the crown and shaft down the world sun vector onto the same field
// as the forest. A tower can fall or be restored on a replay seek. Keep the
// underlying red samples for just these footprints, including the overlapping
// inner towers. No shadow pass, extra sampler or per-frame upload is needed.
export function* towerSunlight(survey,due=()=>false){
  const {data,width:size}=survey.image,step=span/size,stamps=[];
  const run=Math.hypot(58,48),ux=58/run,uz=48/run;
  for(const tower of BUILDINGS){
    if(tower.type!=='tower')continue;
    if(due())yield 'structures';
    const floor=heightAt(tower.x,tower.z);
    const col=Math.floor((tower.x+span/2)/step),row=Math.floor((tower.z+span/2)/step);
    const start=-Math.ceil(2/step),stop=Math.ceil(7.6/step);
    const pixels=[],under=[],cast=[];
    for(let j=row+start;j<=row+stop;j++)for(let i=col+start;i<=col+stop;i++){
      const x=(i+.5)*step-span/2,z=(j+.5)*step-span/2,dx=x-tower.x,dz=z-tower.z;
      const across=Math.abs(dx*uz-dz*ux);
      if(across>1.85)continue;
      const along=dx*ux+dz*uz+(heightAt(x,z)-floor)*run/83;
      if(along<0||along>6.55)continue;
      const neck=clamp((along-2.6)*1.5),crown=clamp((along-3.6)*1.5);
      const width=1.38-.46*neck+.52*crown;
      const tip=6.15-.70*across-.48*clamp(1-Math.abs(across-.52)*4);
      const shade=clamp((Math.min(width-across,tip-along)+.26)/.52);
      const k=4*(j*size+i),value=Math.round(244*shade);
      if(value<=data[k])continue;
      pixels.push(k);under.push(data[k]);cast.push(value);
    }
    stamps.push({pixels:Uint32Array.from(pixels),under:Uint8Array.from(under),cast:Uint8Array.from(cast)});
  }
  function project(towers){
    for(const {pixels,under} of stamps)for(let i=0;i<pixels.length;i++)data[pixels[i]]=under[i];
    for(let s=0;s<stamps.length;s++){
      if(towers&&!towers[s].alive)continue;
      const {pixels,cast}=stamps[s];
      for(let i=0;i<pixels.length;i++)data[pixels[i]]=Math.max(data[pixels[i]],cast[i]);
    }
    survey.needsUpdate=true;
  }
  project();
  return project;
}

// Periodic, seeded multi-scale noise. The first two channels are signed
// slopes. Separate channels carry a broad cloud mask and small flecks. The
// surface can flow through itself at two speeds without a large normal map.
export function* valleyDetail(due=()=>false){
  const size=256,n=size*size,random=rng(442786),bytes=new Uint8Array(n*4);
  const relief=new Float32Array(n);
  for(let cells=4;cells<=128;cells*=2){
    const values=Float32Array.from({length:cells*cells},()=>random()-.5);
    const gain=(4/cells)**.72,unit=cells/size,mask=cells-1;
    for(let j=0;j<size;j++){
      if(j%16===0&&due())yield 'textures';
      const v=j*unit,b=v|0,fy=v-b,ty=fy*fy*(3-2*fy),row=b*cells,next=((b+1)&mask)*cells;
      for(let i=0;i<size;i++){
        const u=i*unit,a=u|0,x1=(a+1)&mask,fx=u-a,tx=fx*fx*(3-2*fx);
        const x=values[row+a]*(1-tx)+values[row+x1]*tx;
        const y=values[next+a]*(1-tx)+values[next+x1]*tx;
        const k=j*size+i;
        relief[k]+=gain*(x+(y-x)*ty);
        if(cells===16)bytes[k*4+2]=clamp(.5+relief[k]*.92)*255;
        if(cells===128)bytes[k*4+3]=clamp(.5+relief[k]*.38+(x+(y-x)*ty)*.72)*255;
      }
    }
  }
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const k=j*size+i,dx=relief[j*size+((i+1)&255)]-relief[j*size+((i-1)&255)];
    const dz=relief[((j+1)&255)*size+i]-relief[((j-1)&255)*size+i];
    bytes[k*4]=clamp(.5+dx*3.35)*255;
    bytes[k*4+1]=clamp(.5+dz*3.35)*255;
  }
  return texture(bytes,size,'Valley · flow and mottling',true);
}

export function* valleyLight(due){
  const survey=yield* valleySurvey(due);
  const projectShadows=yield* towerSunlight(survey,due);
  const detail=yield* valleyDetail(due);
  return {projectShadows,uniforms:{valleyMap:{value:survey},flowMap:{value:detail},valleyNight:{value:0}},
    dispose(){survey.dispose();detail.dispose();}};
}
export const valleyTextures=/* glsl */`
uniform sampler2D valleyMap, flowMap;
uniform float valleyNight;
vec2 valleyUV(vec2 p){return p/${span.toFixed(1)}+.5;}
`;

export const valleyFloor=valleyTextures+/* glsl */`
vec3 lightValley(vec3 soil,vec3 pos){
  vec2 p=pos.xz;
  vec4 cloud=texture2D(flowMap,p*.043);
  vec4 fleck=texture2D(flowMap,mat2(.39,.13,-.13,.39)*p);
  vec4 field=texture2D(valleyMap,valleyUV(p+(fleck.rg-.5)*.22));
  float radiant=smoothstep(-6.,6.,p.y-p.x*.73+1.5);
  float shade=clamp(field.r*(.61+.58*fleck.a)+field.g*.61,0.,1.);
  // Cool reflected skylight under the leaves, amber light in the clearings.
  // Retain a moonlit silhouette at night without double-darkening the forest.
  vec3 sunlight=mix(vec3(1.10,.94,.98),vec3(1.07,1.11,1.03),radiant);
  vec3 shadow=mix(vec3(.27,.33,.57),vec3(.24,.46,.60),radiant);
  vec3 light=mix(sunlight,shadow,shade*(1.-.46*valleyNight));
  float moss=smoothstep(.18,.70,cloud.b+.21*(fleck.a-.5));
  vec3 stain=mix(vec3(.75,.78,.93),vec3(1.15,.97,.91),moss);
  vec3 leaves=mix(vec3(.72,.98,.83),vec3(1.12,1.12,.87),moss);
  float grass=smoothstep(-.042,.026,soil.g-soil.r);
  vec3 tint=mix(stain,leaves,radiant);
  soil*=mix(vec3(1.),tint,.38+.62*grass);
  soil*=.84+cloud.a*.25+fleck.a*.11+.145*(fleck.r+fleck.g-1.);
  // An exposed slate edge indicates where walkable ground actually ends.
  float rim=4.*field.a*(1.-field.a);
  vec3 ledge=mix(vec3(.100,.081,.094),vec3(.091,.124,.077),radiant);
  soil=mix(soil,ledge*(.77+.45*fleck.a),.46*field.a*smoothstep(.24,.51,pos.y));
  soil*=1.-.24*rim;
  return soil*light*(1.-.47*field.g);
}
`;

// Both water paths use the same shoreline and moving highlights. The optical
// normal only affects colour. The bed, picking depth and walk plane stay put.
export const valleyRiver=valleyTextures+/* glsl */`
vec4 riverLight(vec3 underlying,vec2 p,vec3 eye,float elapsed){
  vec2 q=mat2(.73,-.684,.684,.73)*p;
  vec2 drift=vec2(elapsed*.033,elapsed*.011);
  vec4 swell=texture2D(flowMap,q*vec2(.078,.124)-drift);
  vec4 chop=texture2D(flowMap,q.yx*vec2(.205,.094)+drift.yx*.81+.047*swell.rg);
  vec2 slope=(swell.rg-.5)+.53*(chop.gr-.5);
  vec3 norm=normalize(vec3(.22*slope.x+.11*slope.y,1.,.17*slope.x-.21*slope.y));
  vec3 ray=reflect(-eye,norm);
  vec4 shore=texture2D(valleyMap,valleyUV(p+.19*slope));
  float depth=smoothstep(.012,.74,shore.b+.104*(swell.b-.5));
  float fresnel=pow(1.-clamp(dot(norm,eye),0.,1.),3.);
  float shoal=1.-smoothstep(.02,.29,shore.b);
  // Reflected colour is obtained from the static silhouette of the opposite
  // bank, broken by the ripple normals. No additional scene pass is needed.
  vec2 reflectedAt=p+ray.xz*(6.7/max(.36,ray.y));
  vec4 bank=texture2D(valleyMap,valleyUV(reflectedAt));
  float canopy=clamp(.86*bank.r+.37*bank.g+.27*bank.a,0.,1.);
  vec3 sky=mix(vec3(.85,.70,.51),vec3(.061,.34,.55),clamp(ray.y,0.,1.));
  vec3 mirror=mix(sky,vec3(.039,.112,.126),canopy);
  vec3 pool=mix(vec3(.064,.372,.315),vec3(.009,.110,.194),depth);
  pool=mix(pool,vec3(.205,.371,.264),shoal*.69);
  pool*=.76+.40*swell.b+.12*chop.a;
  vec3 water=mix(pool,underlying,.19);
  water=mix(water,mirror,.115+.76*fresnel);
  float ribbon=abs(.51*swell.r+.49*chop.b-.51);
  float caustic=(1.-smoothstep(.006,.040,ribbon))*(.19+.81*swell.a);
  float froth=1.-smoothstep(.0,.049,abs(shore.b-.08+.082*(swell.b-.5)));
  float glint=pow(max(0.,dot(ray,normalize(vec3(-.58,.83,-.48)))),115.);
  float crest=smoothstep(.27,.49,slope.y)*smoothstep(.38,.71,chop.a);
  water+=vec3(.092,.18,.146)*caustic*(1.-depth*.8)*(1.-fresnel);
  water+=vec3(.54,.79,.75)*froth*smoothstep(.19,.88,chop.a);
  water*=1.-.39*shore.r-.17*shore.g;
  water+=vec3(.55,.76,.82)*crest*(.44+.56*fresnel);
  water+=vec3(1.,.86,.59)*glint*.58;
  vec4 result=vec4(water,mix(.65,.89,depth)+fresnel*.09);
  #ifdef MID_FORD
    return finishMidFord(result,p,eye,swell,chop,fresnel);
  #else
    return result;
  #endif
}
`;

// Both renderers use the same camera-relative sky. A world-space direction
// keeps the cloud banks, sun and stars stable through first-person turns.
export function valleySky(light){
  const sky=new T.Mesh(valleyHorizon(),new T.ShaderMaterial({
    side:T.DoubleSide,depthWrite:false,depthTest:true,uniforms:light.uniforms,
    vertexShader:`
      attribute vec4 ridgeInk;
      varying vec3 skyDir;
      varying vec4 ridge;
      void main(){
        skyDir=position;ridge=ridgeInk;
        vec4 p=projectionMatrix*((ridgeInk.a>0.?viewMatrix:modelViewMatrix)*vec4(position,1.));
        gl_Position=p.xyww;
      }`,
    fragmentShader:`
      varying vec3 skyDir;
      varying vec4 ridge;
      uniform sampler2D flowMap;
      uniform float valleyNight;
      void main(){
        if(ridge.a>.5){
          vec3 alpineNight=ridge.rgb*vec3(.106,.181,.339)+vec3(.009,.017,.036);
          gl_FragColor=vec4(mix(ridge.rgb,alpineNight,valleyNight),1.);
          #include <colorspace_fragment>
          return;
        }
        vec3 d=normalize(skyDir);
        float h=clamp(d.y,0.,1.);
        vec2 uv=.15*d.xz/(h+.135);
        vec4 cloud=texture2D(flowMap,uv);
        float billow=texture2D(flowMap,2.86*uv+.08*cloud.rg).b;
        float body=.60*cloud.b+.17*cloud.a+.23*billow;
        float haze=smoothstep(.46,.68,body)*smoothstep(.04,.30,d.y);
        float sun=max(dot(d,normalize(vec3(-.58,.83,-.48))),0.);
        vec3 day=vec3(0.),moon=vec3(0.);
        if(valleyNight<1.){
          day=mix(vec3(1.,.73,.44),vec3(.038,.26,.48),smoothstep(.045,.62,h));
          day=mix(day,vec3(.012,.106,.249),smoothstep(.46,1.,h));
          vec3 vapour=mix(vec3(.36,.51,.61),vec3(1.,.87,.65),smoothstep(.33,.87,body));
          day=mix(day,vapour,haze*.75);
          day+=vec3(.28,.16,.066)*(1.-smoothstep(.13,.39,h));
          day+=vec3(1.,.69,.31)*(.24*pow(sun,9.)+.59*pow(sun,100.)+smoothstep(.998,.999,sun));
        }
        if(valleyNight>0.){
          moon=mix(vec3(.119,.172,.272),vec3(.008,.027,.086),pow(h,.51));
          moon+=haze*vec3(.043,.068,.110);
          vec2 cell=floor(d.xz*490.);
          float speck=fract(sin(dot(cell,vec2(127.1,311.7)))*17418.273);
          moon+=vec3(.59,.72,1.)*smoothstep(.9976,1.,speck)*smoothstep(.17,.54,h)*(1.-haze*.7);
          moon+=vec3(.47,.73,1.)*(pow(sun,34.)*.28+smoothstep(.998,.999,sun)*.72);
        }
        gl_FragColor=vec4(mix(day,moon,valleyNight),1.);
        #include <colorspace_fragment>
      }`
  }));
  // Opaque terrain writes depth first, so buried sky pixels never run.
  sky.name='Valley sky';sky.renderOrder=.5;sky.frustumCulled=false;
  return sky;
}

// An overhead view enclosed by continuous ground never sees the horizon.
// Test the four frustum corners against a plane below the lowest possible
// height sample. A pan over the edge, wide aspect or shallow tilt keeps sky.
export function placeValleySky(sky,camera){
  sky.position.copy(camera.position);
  sky.visible=true;
  if(!camera.isPerspectiveCamera||camera.fov>32)return;
  const {x,y,z}=camera.position;
  if(Math.max(Math.abs(x),Math.abs(z))>=115||y<=-15)return;
  camera.updateMatrixWorld();
  const m=camera.matrixWorld.elements,p=camera.projectionMatrix.elements;
  for(let i=0;i<4;i++){
    const u=((i&1?1:-1)+p[8])/p[0],v=((i&2?1:-1)+p[9])/p[5];
    const dy=m[1]*u+m[5]*v-m[9];
    if(dy>=0)return;
    const t=(-15-y)/dy;
    if(t>=camera.far||Math.abs(x+t*(m[0]*u+m[4]*v-m[8]))>=115||
        Math.abs(z+t*(m[2]*u+m[6]*v-m[10]))>=115)return;
  }
  sky.visible=false;
}
