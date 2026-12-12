import * as T from 'three';
import packedBillows from './veil-billows-rg8.js';
import {heightAt} from '../game/map.js';
import {smokeGeometryData,smokeReach,SMOKE_DIRECTIONS} from '../game/smoke.js';

const fullShell = new T.SphereGeometry(1, 30, 18);
const lowShell = new T.SphereGeometry(1, 24, 14);
const limitTexture = (data,width,height) => {
  const texture=new T.DataTexture(data,width,height,T.RedFormat);
  texture.magFilter=texture.minFilter=T.LinearFilter; texture.wrapS=T.RepeatWrapping; texture.needsUpdate=true;
  return texture;
};
const openAir=limitTexture(new Uint8Array([255]),1,1);
let turbulence;

function lattice(x, y, period) {
  let n = Math.imul(x % period + 37, 0x27d4eb2d) ^ Math.imul(y % period + 83, 0x165667b1);
  n = Math.imul(n ^ n >>> 15, 0x85ebca6b);
  return ((n ^ n >>> 13) >>> 0) / 4294967296;
}

function noise(u, v, period) {
  const x = (u - Math.floor(u)) * period, y = (v - Math.floor(v)) * period;
  const i = Math.floor(x), j = Math.floor(y);
  const dx = x-i, dy = y-j;
  const sx = dx*dx*(3-2*dx), sy = dy*dy*(3-2*dy);
  const a = T.MathUtils.lerp(lattice(i,j,period), lattice(i+1,j,period), sx);
  const b = T.MathUtils.lerp(lattice(i,j+1,period), lattice(i+1,j+1,period), sx);
  return T.MathUtils.lerp(a,b,sy);
}

// A tile of folded smoke, with a softer second scale in green. Both materials sample
// the same filtered density field. No random numbers or allocations in the draw loop.
function smokeTexture() {
  if (turbulence) return turbulence;
  const size = 128, data = new Uint8Array(size*size*4);
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const u = x/size, v = y/size;
    const warp = noise(u,v,3)-.5;
    const curl = noise(u+.22*warp,v-.19*warp,6);
    const broad = noise(u+.13*curl,v+.15*warp,4);
    const folds = 1-Math.abs(2*noise(u+.19*curl,v+.17*warp,9)-1);
    const fine = noise(u+.03*curl,v,24);
    const offset = (y*size+x)*4;
    data[offset] = 255*(.48*broad+.32*curl+.15*folds+.05*fine);
    data[offset+1] = 255*(.73*broad+.27*noise(u+.31,v+.18,3));
    data[offset+2] = 255*folds;
    data[offset+3] = 255;
  }
  turbulence = new T.DataTexture(data,size,size,T.RGBAFormat);
  turbulence.wrapS = turbulence.wrapT = T.RepeatWrapping;
  turbulence.magFilter = T.LinearFilter;
  turbulence.minFilter = T.LinearMipmapLinearFilter;
  turbulence.generateMipmaps = true;
  turbulence.needsUpdate = true;
  return turbulence;
}

const clock = {value:0}, night = {value:0};
// The full-quality view uses an offline-lit volume. Decoding the 27 KiB bake
// avoids rebuilding its light and density synchronously at first play.
function smokeVolume() {
  const bytes = Uint8Array.from(atob(packedBillows), ch => ch.charCodeAt(0));
  const texture = new T.Data3DTexture(bytes, 24, 24, 24);
  texture.format = T.RGFormat;
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

// The same rolling eddies run continuously from the opaque front into the
// scattering fringe. Their sampling coordinates are constant along an eye
// ray so the meeting point of the two meshes never draws a rim.
const eddies=`
  vec3 rollingLight(vec3 tangent,float seed){
    // Tangential coordinates stay well-conditioned even looking down the
    // axis of a projection. World-space lighting still follows the terrain.
    vec2 p=(mat3(viewMatrix)*tangent).xy;
    vec2 wind=clock*vec2(.023,.037);
    vec3 fold=texture2D(density,p*.133+seed-wind*.52).rgb;
    vec3 curl=texture2D(density,p*.274+.23*fold.gr+vec2(.31,.79)+wind*vec2(.38,-.78)).rgb;
    vec3 lace=texture2D(density,p*.49+.20*curl.rg+vec2(.37,.57)-wind).rgb;
    float shadow=smoothstep(.30,.70,.51*fold.g+.33*curl.g+.16*lace.r);
    float soft=smoothstep(-.10,.21,curl.r-fold.r+.31*(lace.g-.5));
    float sun=clamp(.15+.64*shadow+.21*soft+.046*tangent.y-.035*tangent.x,0.,1.);
    vec3 grade=mix(vec3(.049,.065,.081),vec3(.56,.55,.49),sun);
    grade*=.82+.21*lace.r+.13*curl.b;
    grade*=mix(vec3(1.),vec3(.35,.43,.54),night);
    return grade;
  }
`;
const lowCloudColor=eddies+`vec3 cloudColor(vec3 surface,vec3 ray,float seed){
        // A ray has one density profile across the opaque and feathered layers.
        vec3 tangent=surface-dot(surface,ray)*ray;
        vec3 offset=tangent+ray*(1.72+.35*sin(.69*tangent.y+.37*tangent.z));
        vec2 drift=vec2(-.012,.017)*clock;
        // Independent projections avoid stretching a sheet down the viewing ray.
        vec3 back=offset+ray*.38;
        vec3 front=texture2D(density,vec2(offset.x+.33*offset.y,offset.z+.18*offset.y)*.147+drift+seed).rgb;
        vec2 left=texture2D(density,vec2(.86*back.x+.5*back.z,back.y-.22*back.x)*.241
                                  +front.gb*.12+vec2(.27,.56)-drift*.74).rg;
        vec3 right=texture2D(density,vec2(-.52*back.x+.85*back.z,back.y+.23*back.z)*.218
                                  +left*.10+vec2(.65,.23)+drift*.52).rgb;
        float billow=smoothstep(.31,.66,.38*front.r+.33*left.r+.29*right.r);
        float fold=.65*left.r+.35*right.r;
        float crest=smoothstep(.46,.72,fold+.23*(right.g-left.g));
        float underside=(1.-crest)*smoothstep(.32,.62,front.g);
        float light=clamp(.065+billow*.47+.36*crest-.14*underside+clamp(offset.y*.022,-.07,.08),0.,1.);
        vec3 color=mix(vec3(.080,.097,.112),vec3(.476,.466,.412),light);
        return mix(color*mix(vec3(1.),vec3(.35,.43,.54),night),rollingLight(tangent,seed),.58);
  }`;

const cloudColor=eddies+`uniform highp sampler3D billows;
  vec3 cloudColor(vec3 surface,vec3 ray,float seed){
    vec3 tangent=surface-dot(surface,ray)*ray;
    vec3 span=tangent*.25;
    float chord=sqrt(max(.09,1.48*1.48-dot(span,span)));
    // Slow lateral drift stays within the stationary tactical cloud. The
    // seed decorrelates adjacent volumes without orienting them to a target.
    vec3 drift=vec3(.055*sin(clock*.42+seed*6.28),.045*sin(clock*.51),.061*cos(clock*.35+seed*6.28));
    vec3 uv=.5+(span+drift)/3.6, along=ray*chord/3.6;
    vec2 front=texture(billows,uv+.66*along).rg;
    vec2 middle=texture(billows,uv+.23*along).rg;
    float a=front.x,b=(1.-a)*middle.x;
    float sun=a*front.y+b*middle.y+(1.-a-b)*.47;
    // The undercut and bright rim share the same folded density sheet, softly
    // warped across the smaller rolls. Keep moderate contrast at the eye.
    vec3 texPos=tangent+ray*(1.75+.32*sin(.64*tangent.y+.43*tangent.z));
    vec2 fieldUV=vec2(dot(texPos,vec3(.51,.17,.84)),dot(texPos,vec3(-.13,.98,.24)))*.246+seed;
    vec2 layers=texture2D(density,fieldUV+vec2(-.011,.014)*clock).rg;
    vec2 otherUV=vec2(dot(texPos,vec3(.94,.14,-.31)),dot(texPos,vec3(.10,.99,.30)))*.29+seed;
    vec2 folds=texture2D(density,otherUV+layers*.33+vec2(.42,.18)+vec2(.009,-.015)*clock).rg;
    // Offset the smaller folds across each larger bank to give the rolling
    // windward edges a warm face and the pockets below them a cooler shade.
    float ridge=smoothstep(.23,.72,.56*layers.r+.44*folds.r+.34*(folds.g-layers.g));
    float hollow=(1.-ridge)*smoothstep(.23,.68,middle.x);
    float lit=clamp(.12+.42*smoothstep(.20,.89,sun)+.53*ridge-.18*hollow+.09*(front.y-middle.y),0.,1.);
    vec3 color=mix(vec3(.064,.082,.104),vec3(.488,.474,.405),lit);
    return mix(color*mix(vec3(1.),vec3(.35,.43,.54),night),rollingLight(tangent,seed),.58);
  }`;
const overheadColor=eddies+`
  vec3 cloudColor(vec3 surface,vec3 ray,float seed) {
    return rollingLight(surface-dot(surface,ray)*ray,seed);
  }`;
let coreMaterial, flankMaterial, insideMaterial, lowCoreMaterial, overheadMaterial;
const fullScreen=new T.BufferGeometry();
fullScreen.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
function prepareMaterials() {
  if (coreMaterial) return;
  const density = {value:smokeTexture()}, billows={value:smokeVolume()};
  coreMaterial = new T.ShaderMaterial({
    name:'Veil dense interior', side:T.DoubleSide,
    uniforms:{density, billows, clock, night},
    vertexShader:`varying vec3 offset; varying vec3 eyeRay; varying float seed;
      void main(){
        vec3 world=(modelMatrix*vec4(position,1.)).xyz;
        offset=world-modelMatrix[3].xyz; eyeRay=cameraPosition-world;
        seed=fract(dot(modelMatrix[3].xz,vec2(.031,.019)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`uniform sampler2D density; uniform float clock; uniform float night;
      varying vec3 offset; varying vec3 eyeRay; varying float seed;
      ${cloudColor}
      void main(){
        vec3 color=cloudColor(offset,normalize(eyeRay+.00001),seed);
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  });
  overheadMaterial=new T.ShaderMaterial({
    name:'Veil overhead interior',side:T.DoubleSide,
    uniforms:{density,clock,night},vertexShader:coreMaterial.vertexShader,
    fragmentShader:coreMaterial.fragmentShader.replace(cloudColor,overheadColor)
  });
  // First-person Low uses planar samples for the body and the fringe.
  lowCoreMaterial = coreMaterial.clone();
  lowCoreMaterial.name='Veil local body, Low';
  lowCoreMaterial.uniforms={...coreMaterial.uniforms, immersion:{value:0}};
  lowCoreMaterial.fragmentShader=coreMaterial.fragmentShader.replace(cloudColor,lowCloudColor)
    .replace('uniform sampler2D density;','uniform float immersion; uniform sampler2D density;')
    .replace('vec3 color=cloudColor(offset,normalize(eyeRay+.00001),seed);', `
        vec3 ray=normalize(eyeRay+.00001);
        vec2 sampleUV=vec2(.85*offset.x+.39*offset.z,.89*offset.y-.22*offset.x)*.14+seed;
        float mottling=texture2D(density,sampleUV+vec2(-.009,.016)*clock).g;
        vec3 deep=mix(vec3(.291,.300,.281),vec3(.411,.421,.393),smoothstep(.20,.76,mottling));
        deep*=mix(vec3(1.),vec3(.35,.43,.54),night);
        vec3 color=deep;
        if(immersion<1.)color=mix(cloudColor(offset,ray,seed),deep,immersion);`);
  flankMaterial = new T.ShaderMaterial({
    name:'Veil dissipating bank',transparent:true,depthWrite:false,depthTest:false,side:T.BackSide,
    uniforms:{density,billows,clock,night,worldDepth:{value:null},inverseSize:{value:new T.Vector2()},limitMap:{value:openAir},floorY:{value:-100},hullRadius:{value:4}},
    vertexShader:`varying vec3 localOffset; varying vec3 viewDir; varying float seed; varying float viewZ;
      void main(){
        localOffset=mat3(modelMatrix)*position;seed=fract(dot(modelMatrix[3].xz,vec2(.031,.019)));
        viewDir=cameraPosition-modelMatrix[3].xyz-localOffset;
        vec4 viewed=modelViewMatrix*vec4(position,1.); viewZ=viewed.z;
        gl_Position=projectionMatrix*viewed;
      }`,
    fragmentShader:`uniform mat4 projectionMatrix; uniform sampler2D worldDepth; uniform vec2 inverseSize; uniform sampler2D density; uniform sampler2D limitMap;
      uniform float clock; uniform float night; uniform float floorY; uniform float hullRadius;
      varying vec3 localOffset; varying vec3 viewDir; varying float seed; varying float viewZ;
      ${cloudColor}
      // One column of a tilted plume, integrated along the player's actual view ray.
      // x is any point on that line, in cloud radii. The support goes to zero
      // continuously at a pocket's edge. No billboard planes cross the solid.
      float column(vec3 x,vec3 ray,vec3 centre,vec3 invAxes,float erosion){
        vec3 p=(x-centre)*invAxes,d=ray*invAxes;
        float chord2=1.-dot(p,p)+dot(p,d)*dot(p,d)/dot(d,d)+erosion;
        return max(0.,chord2)/sqrt(dot(d,d));
      }
      void main(){
        if(inverseSize.x<=0.)discard;
        vec3 ray=normalize(viewDir+.00001);
        vec3 tangent=localOffset-dot(ray,localOffset)*ray;
        vec3 x=tangent/hullRadius;
        float b=length(x);
        // Resolve the front of the opaque volume and the top of the real floor
        // in the same view-ray coordinates. Clamping shell vertices to the
        // floor would expose straight triangles where the skirt meets it.
        float coreFront=sqrt(max(0.,1.-b*b));
        float base=1.-smoothstep(.08,.51,x.y+ray.y*coreFront-floorY/hullRadius);
        if(b<.55 && base<.001)discard;
        vec2 drift=vec2(-.012,.017)*clock;
        vec3 broad=texture2D(density,vec2(x.x+x.z*.42,x.y-x.z*.63)*.76+seed+drift).rgb;
        vec2 wrinkle=texture2D(density,vec2(x.z-.58*x.x,.79*x.y+.34*x.x)*1.63+broad.gb*.24-drift).rg;
        vec3 rag=texture2D(density,vec2(x.x+.58*x.z,x.y+.54*x.z)*3.1+.27*wrinkle.gr+drift*2.75).rgb;
        float curl=(broad.g-.5)*1.23+(wrinkle.r-.5)*.59+(rag.g-.5)*.29;
        float lift=.090*sin(clock*.83+seed*5.);
        float lean=.11*cos(clock*.66+seed*5.);
        // These lobes lean and separate as the upper cloud rises and the
        // lower bank spreads. Compact support leaves gaps in the outer drift.
        float mass=column(x,ray,vec3(.02+lean,.18+lift,-.68),vec3(1.43,1.87,1.43),curl)
                  +column(x,ray,vec3(-.24+lean,.84+lift,-.52),vec3(1.57,1.74,1.42),-.67*curl)
                  +column(x,ray,vec3(.11-lean,.65-lift,.35),vec3(1.75,1.63,1.88),curl)
                  +column(x,ray,vec3(-.40-lean,-.03,1.04),vec3(1.29,2.54,1.41),-.8*curl)
                  +column(x,ray,vec3(.61,-.12,.53),vec3(1.37,2.22,1.33),curl)
                  +column(x,ray,vec3(.26,-.14,-.88),vec3(1.55,2.30,1.45),-.8*curl);
        // A shallow ground-hugging roll peels away on the lee side, while
        // a smaller tongue rises behind it. Both stop on the same depth,
        // floor and sector boundaries as the main drifting cloud.
        mass+=.64*column(x,ray,vec3(-.73,-.24,.38),vec3(1.48,3.45,1.67),-.88*curl)
             +.59*column(x,ray,vec3(.41,.86+lift,-.34),vec3(2.01,2.45,2.12),curl);
        // Keep a dense seam exactly at the opaque core, then let the largest
        // curling tongues carry the medium and finer torn threads outward.
        float cover=smoothstep(.15,.81,.43*broad.g+.34*wrinkle.g+.23*rag.r);
        float bank=1.-smoothstep(.995,1.048+.19*cover,b);
        float fingers=smoothstep(.36,.68,.44*broad.r+.37*wrinkle.g+.19*rag.g);
        float windward=column(x,ray,vec3(.64-lean,.71+lift,-.18),vec3(1.95,2.04,2.27),curl*.75);
        float liftOff=column(x,ray,vec3(-.68+lean,.63-lift,-.14),vec3(1.71,1.90,2.07),-curl*.64);
        mass+=.66*(windward+liftOff);
        mass+=.88*column(x,ray,vec3(.29+lean,1.14+lift,-.10),vec3(2.32,2.73,2.04),-.77*curl)
             +.74*column(x,ray,vec3(-.83-lean,.47-lift,.64),vec3(1.83,2.66,2.04),curl);
        mass*=.33+.74*fingers;
        // The floor bounds the ray, not the projected radius of the plume.
        // Erode the outer banks over a broad interval; terminating a full lobe
        // at the short chord of an inner sphere makes a visible straight lip.
        float outer=1.-smoothstep(1.17+.13*cover,1.42+.19*cover,b);
        float front=sqrt(max(0.,1.68*1.68-b*b));
        float top=front, bottom=-front;
        if(ray.y>.0001)bottom=max(bottom,(floorY/hullRadius-x.y)/ray.y);
        else if(ray.y<-.0001)top=min(top,(floorY/hullRadius-x.y)/ray.y);
        // Integrate only the atmospheric column ahead of the opaque scene.
        // The source is this very pass's GPU depth, including actors and the
        // original dense smoke. No scene pixel or depth leaves the renderer.
        float eyeAt=dot(viewDir+localOffset,ray)/hullRadius;
        float depthSample=texture2D(worldDepth,gl_FragCoord.xy*inverseSize).r;
        float sceneZ=-projectionMatrix[3][2]/(2.*depthSample-1.+projectionMatrix[2][2]);
        float sceneAt=eyeAt-sceneZ*length(viewDir)/(viewZ*hullRadius);
        float depthFront=sqrt(max(.002,1.53*1.53-b*b));
        depthFront=min(depthFront,eyeAt-.015);
        // The opaque body already carries full density. Reach saturation
        // before its front so its original polygon facets never cut the mist.
        float depthBack=min(depthFront-.035,b<1.?coreFront+.08:0.);
        float portion=clamp((depthFront-sceneAt)/max(.03,depthFront-depthBack),0.,1.);
        if(portion<=0.)discard;
        float sampleAt=mix(depthBack,depthFront,.55);
        vec3 sampleOffset=(x+ray*sampleAt)*hullRadius;
        float reach=length(sampleOffset);
        vec3 dir=sampleOffset/max(.0001,reach);
        vec2 sector=vec2(fract(atan(dir.x,dir.z)*.159154943+1.),asin(clamp(dir.y,-1.,1.))*.318309886+.5);
        float limit=texture2D(limitMap,vec2(sector.x+1./32.,(sector.y*8.+.5)/9.)).r*8.;
        float cap=smoothstep(0.,.55,limit-reach);
        if(cap<.005)discard;
        float floorColumn=smoothstep(0.,.52,max(0.,top-bottom));
        float opacity=(1.-(1.-bank)*exp2(-4.2*mass))*floorColumn*outer*cap
                      *max(base,smoothstep(.56,.84,b));
        opacity*=smoothstep(0.,.92,portion);
        if(opacity<.004)discard;
        float roll=smoothstep(.80,1.20,b);
        vec3 color=cloudColor(localOffset,ray,seed);
        color*=1.+roll*((broad.r-.48)*.52+(wrinkle.r-.5)*.25+(rag.g-.5)*.20);
        gl_FragColor=vec4(color,opacity);
        #include <colorspace_fragment>
      }`
  });
  insideMaterial = new T.ShaderMaterial({
    name:'Veil local suspension',depthTest:false,depthWrite:false,transparent:true,
    uniforms:{density,clock,night,weight:{value:0}},
    vertexShader:`varying vec2 rayXY;
      void main(){rayXY=position.xy;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform sampler2D density; uniform float clock; uniform float night; uniform float weight;
      varying vec2 rayXY;
      void main(){
        vec2 drift=vec2(-.010,.015)*clock;
        float f=texture2D(density,rayXY*vec2(.31,.19)+drift).r;
        float h=texture2D(density,rayXY*vec2(.13,.23)-drift*.67+f*.09).g;
        vec3 color=mix(vec3(.118,.133,.132),vec3(.341,.351,.317),smoothstep(.28,.70,(h+f)*.5));
        color*=mix(vec3(1.),vec3(.35,.43,.54),night);
        gl_FragColor=vec4(color,weight*(.28+.35*h));
        #include <colorspace_fragment>
      }`
  });
}

// The overhead projector supplies only submitted front triangles it has already
// admitted. Positions are metres relative to the smoke origin, identical to the hull.
// This material writes opaque depth on either side, independently of face normals.
export function veilCoreMaterial(seconds, nightAmount=0, reducedMotion=false) {
  prepareMaterials();
  clock.value=reducedMotion?0:seconds;
  night.value=nightAmount;
  return overheadMaterial;
}

// The camera can see close scenery suspended in smoke. A locally admitted
// veil scatters that WORLD light before the first-person hands or HUD draw.
export function createVeilHaze() {
  prepareMaterials();
  const material=insideMaterial.clone();
  material.uniforms={...insideMaterial.uniforms,weight:{value:0}};
  const haze=new T.Mesh(fullScreen,material);
  haze.renderOrder=90;haze.frustumCulled=false;haze.visible=false;
  return haze;
}

// Every exterior cloud in the same submitted world pass reads one immutable
// opaque depth copy. A second view, target, size or render pass cannot reuse it.
const depthCopies=new WeakMap();
function forgetDepth(entry,store){
  // WebGL already destroyed these handles if its context was lost. Deleting
  // them in the newly restored context injects INVALID_OPERATION into its
  // otherwise valid first depth-copy check.
  if(entry.store===store)entry.target?.dispose();
  entry.target=null;entry.frame=-1;
}
function bindWorldDepth(shell){
  let owner=null,entry=null;
  const uniforms=shell.material.uniforms;
  function release(){
    if(entry&&--entry.users===0){forgetDepth(entry,owner.properties);depthCopies.delete(owner);}
    entry=owner=null;
  }
  shell.onBeforeRender=(renderer,scene,camera)=>{
    if(owner!==renderer){
      release();owner=renderer;
      entry=depthCopies.get(owner);
      if(!entry){entry={users:0,frame:-1,target:null};depthCopies.set(owner,entry);}
      entry.users++;
    }
    const gl=renderer.getContext(), src=renderer.getRenderTarget();
    const width=src?.width??gl.drawingBufferWidth,height=src?.height??gl.drawingBufferHeight;
    const frame=renderer.info.render.frame;
    // Three replaces its property store after a WebGL context restore. The
    // old framebuffer and any failed-format flag belong to that context.
    if(entry.store!==renderer.properties||entry.source!==src||entry.width!==width||entry.height!==height){
      forgetDepth(entry,renderer.properties);
      entry.store=renderer.properties;entry.source=src;entry.width=width;entry.height=height;entry.failed=false;
    }
    if(!entry.failed&&(entry.frame!==frame||entry.scene!==scene||entry.camera!==camera)){
      const original=src?renderer.properties.get(src).__webglFramebuffer:null;
      if(!entry.target){
        const bits=gl.getParameter(gl.DEPTH_BITS);
        // Browser drawing buffers use a packed depth/stencil image even when
        // stencil testing is disabled. Explicit Three targets expose the format.
        const stencil=src?Boolean(gl.getParameter(gl.STENCIL_BITS)):true;
        const type=stencil?T.UnsignedInt248Type:bits===16?T.UnsignedShortType:bits===32?T.FloatType:T.UnsignedIntType;
        const tex=new T.DepthTexture(width,height,type,undefined,T.ClampToEdgeWrapping,T.ClampToEdgeWrapping,
          T.NearestFilter,T.NearestFilter,1,stencil?T.DepthStencilFormat:T.DepthFormat);
        entry.target=new T.WebGLRenderTarget(width,height,{depthTexture:tex,stencilBuffer:stencil});
        entry.check=true;
      }
      renderer.initRenderTarget(entry.target);
      const dest=renderer.properties.get(entry.target).__webglFramebuffer;
      renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER,original);
      renderer.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER,dest);
      gl.blitFramebuffer(0,0,width,height,0,0,width,height,gl.DEPTH_BUFFER_BIT,gl.NEAREST);
      renderer.state.bindFramebuffer(gl.FRAMEBUFFER,original);
      renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER,original);
      if(entry.check){
        entry.check=false;
        if(gl.getError()!==gl.NO_ERROR){forgetDepth(entry,renderer.properties);entry.failed=true;}
      }
      entry.frame=frame;entry.scene=scene;entry.camera=camera;
    }
    uniforms.worldDepth.value=entry.target?.depthTexture??null;
    uniforms.inverseSize.value.set(entry.failed?0:1/width,1/height);
    shell.material.uniformsNeedUpdate=true;
  };
  return release;
}

export function createVeilCloud(software) {
  prepareMaterials();
  const group = new T.Group();
  const core=new T.Mesh(software?lowShell:fullShell,software?lowCoreMaterial.clone():coreMaterial);
  if(software)core.material.uniforms={...lowCoreMaterial.uniforms,immersion:{value:0}};
  const material=flankMaterial.clone();
  // Keep the sculpted bank on software, with the cheaper planar density shading.
  if(software)material.fragmentShader=material.fragmentShader.replace(cloudColor,lowCloudColor);
  material.uniforms={...flankMaterial.uniforms,worldDepth:{value:null},inverseSize:{value:new T.Vector2()},limitMap:{value:openAir},floorY:{value:-100},hullRadius:{value:4}};
  // A convex proxy avoids a folded triangle or a depth seam in the skirt.
  // Per-fragment terrain and sector limits decide where density can exist.
  const border=new T.Mesh(software ? lowShell : fullShell,material);
  const releaseDepth=bindWorldDepth(border);
  const haze=createVeilHaze();
  border.scale.setScalar(1.68);
  group.add(core,border,haze);
  group.userData.haze=haze;
  group.userData.disposeCloud=()=>{
    group.userData.deformed?.dispose(); group.userData.sectors?.dispose();
    releaseDepth();border.material.dispose();haze.material.dispose();
    if(software)core.material.dispose();
  };
  return group;
}

// Keep the original hull in front of its contents. Fade the decorative
// fringe against the floor and cut sectors rather than clipping whole billboards.
// At every angular vertex the least adjacent sector distance gives a conservative
// continuous wall bound. At ground hits use the depth-tested terrain itself.
function bakeLimits(limits,row) {
  const reach=new Uint8Array(limits.length);
  for(let k=0;k<reach.length;k++){
    const metres=limits[k]*4/255, j=k*3;
    const x=row.x+metres*SMOKE_DIRECTIONS[j], y=row.y+metres*SMOKE_DIRECTIONS[j+1], z=row.z+metres*SMOKE_DIRECTIONS[j+2];
    const floor=Number.isFinite(x)&&SMOKE_DIRECTIONS[j+1]<0&&Math.abs(y-heightAt(x,z))<.16;
    reach[k]=limits[k]===255||floor ? 255 : Math.floor(limits[k]*.48);
  }
  const data=new Uint8Array(16*9);
  const vertex=(r,c)=>r<=0 ? 0 : r>=8 ? 113 : 1+(r-1)*16+(c+16)%16;
  for(let y=0;y<=8;y++) for(let x=0;x<16;x++){
    let room=reach[vertex(y,x)];
    for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)room=Math.min(room,reach[vertex(y+j,x+i)]);
    data[y*16+x]=room;
  }
  return limitTexture(data,16,9);
}

const toEye=new T.Vector3();
export function poseVeilCloud(group,row,seconds,software,nightAmount=0,reducedMotion=false,eye=null){
  const clipped=row.burst && row.limits, radius=row.radius??4;
  const core=group.children[0];
  if(clipped && group.userData.radius!==radius){
    const {positions,indices}=smokeGeometryData(row);
    let shell=group.userData.deformed;
    if(!shell){
      shell=new T.BufferGeometry();
      shell.setIndex(new T.BufferAttribute(indices,1));
      shell.setAttribute('position',new T.BufferAttribute(positions.slice(),3).setUsage(T.DynamicDrawUsage));
      group.userData.deformed=core.geometry=shell;

    }else{
      shell.attributes.position.array.set(positions);
      shell.attributes.position.needsUpdate=true;
    }
    shell.computeBoundingSphere();

    if(!group.userData.sectors) {
      group.userData.sectors=bakeLimits(clipped,row);
      group.children[1].material.uniforms.floorY.value=Number.isFinite(row.y)?heightAt(row.x,row.z)-row.y:-100;
      group.children[1].material.uniforms.limitMap.value=group.userData.sectors;
    }

    group.userData.radius=radius;
  }
  group.scale.setScalar(clipped?1:row.burst?Math.max(.01,radius):.11);
  group.children[1].scale.setScalar(1.68*(clipped?radius:1));
  group.children[1].material.uniforms.hullRadius.value=radius;
  let immersion=0;
  if(eye && row.burst && Math.abs(eye.y-row.y)<radius) {
    toEye.set(eye.x-row.x,eye.y-row.y,eye.z-row.z);
    const distance=toEye.length();
    if(distance<radius){
      const reach=distance<.0001?radius:smokeReach(row,toEye.multiplyScalar(1/distance));
      immersion=T.MathUtils.smoothstep(reach-distance,0,.65);
    }
  }
  const haze=group.userData.haze;
  haze.visible=!software&&immersion>0;haze.material.uniforms.weight.value=immersion;
  if(software)core.material.uniforms.immersion.value=immersion;
  group.children[1].visible=immersion<1;
  clock.value=reducedMotion?0:seconds;
  night.value=nightAmount;
  return software?immersion:0;
}

// A clipped overhead view admits only fragments of the near shell. Emit one
// short-lived, depth-tested wisp per unique *admitted* sample, never from the
// rest of the cloud. The projection can neither write picking depth nor
// unmask anything behind the unchanged opaque front.
export function createVeilWisps(capacity){
  prepareMaterials();
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));
  geometry.setIndex([0,1,2,2,1,3]);
  const anchors=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
  anchors.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('samplePoint',anchors);
  const touched=new Uint8Array(capacity);
  const material=new T.ShaderMaterial({
    name:'Veil witnessed wisps',transparent:true,depthTest:true,depthWrite:false,
    uniforms:{...overheadMaterial.uniforms,radius:{value:0}},
    vertexShader:`
      attribute vec4 samplePoint;
      uniform float clock,radius;
      varying vec2 uvPuff;
      varying float seed,cloudSeed; varying vec3 sampleOffset,eyeRay;
      void main(){
        seed=fract(samplePoint.w*.618034+dot(modelMatrix[3].xz,vec2(.033,.079)));
        float age=clock*.64+seed*6.283;
        vec4 eye=modelViewMatrix*vec4(samplePoint.xyz,1.);
        float size=min(1.94,radius*(.36+.116*seed+.032*sin(age)));
        uvPuff=position.xy;
        // All displacement stays in the image plane, at the witnessed depth.
        vec2 curl=vec2(.098*sin(age),.093*cos(age*.68));
        vec2 shift=size*(uvPuff*vec2(1.08,.96)+curl);
        eye.xy+=shift;
        sampleOffset=samplePoint.xyz+vec3(dot(viewMatrix[0].xy,shift),
          dot(viewMatrix[1].xy,shift),dot(viewMatrix[2].xy,shift));
        eyeRay=cameraPosition-modelMatrix[3].xyz-sampleOffset;
        cloudSeed=fract(dot(modelMatrix[3].xz,vec2(.031,.019)));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform sampler2D density;
      uniform float clock,night;
      varying vec2 uvPuff;
      varying float seed,cloudSeed; varying vec3 sampleOffset,eyeRay;
      ${overheadColor}
      void main(){
        float d2=dot(uvPuff,uvPuff);
        if(d2>=1.) discard;
        vec2 drift=clock*vec2(.023,.033);
        vec3 curl=texture2D(density,.31*uvPuff-drift+seed).rgb;
        vec3 detail=texture2D(density,.68*uvPuff+curl.gb*.22+drift*vec2(.5,-.86)+seed).rgb;
        float eddy=.57*curl.g+.43*detail.r;
        float edge=.52+.42*eddy;
        float alpha=(1.-smoothstep(.04,edge,d2+.26*(detail.g-.5)+.19*(curl.r-.5)));
        alpha*=.54+.39*smoothstep(.25,.68,eddy);
        if(alpha<.008)discard;
        // Use the same projected field for every overlapping puff and the
        // opaque face. A front-facing fragment cannot print the edge of a
        // deeper triangle onto another lobe as the camera rotates.
        vec3 color=cloudColor(sampleOffset,normalize(eyeRay+.00001),cloudSeed);
        gl_FragColor=vec4(color,alpha);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Witnessed mist';mesh.frustumCulled=false;
  // Mark each sample once, even when six faces share it. No past-frame
  // positions survive a smaller draw list, a lost sightline or a withdrawal.
  function update(points,indices,radius){
    touched.fill(0);
    let n=0;
    for(const i of indices){
      if(touched[i])continue;
      touched[i]=1;
      anchors.setXYZW(n++,points[i*3],points[i*3+1],points[i*3+2],i);
    }
    geometry.instanceCount=n;
    anchors.needsUpdate=true;
    material.uniforms.radius.value=radius;
  }
  return {mesh,update,dispose(){geometry.dispose();material.dispose();}};
}
