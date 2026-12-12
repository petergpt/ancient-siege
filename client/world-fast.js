import {createCanopyWindow} from './overhead-canopy.js';
import {valleyGarden} from './valley-garden.js';
import {valleyLight,valleyFloor,valleyRiver,valleySky,placeValleySky} from './valley-light.js';
// Low-overhead WebGL2 presentation for CPU rasterizers. Server-owned locations,
// terrain samples and occluders are shared with the hardware renderer.
import {siegeRoadPaint} from './siege-road.js';
import {innerFaces,innerTurn} from './inner-structures.js';
import {midTowerFaces} from './mid-tower.js';
import {outerMasonry,outerStonePaint,outerStoneUV} from './outer-masonry.js';
import {attachTerrain,hasSouthWatcherBank,southWatcherBank} from './static-terrain.js';
import {createGroundArtSight} from './overhead-art-sight.js';
import {midCrossingPaint} from './mid-crossing.js';
import {roadCoordinates,sideRoadPaint,outerTurn} from './side-roads.js';
import {buildHomeSanctums} from './home-sanctums.js';
import {twinGateDistrict} from './twin-gate-district.js';
import {pitFloorPaint} from './pit-floor.js';
import {midFordSurvey,midFordWater} from './mid-ford-surface.js';
import {northWaterPaint} from './north-river-water.js';
import {riverBasins,pitStoneTone} from './river-basins.js';
import {supplyTray} from './field-relics.js';
import {mediumCampFloor} from './medium-camp-floor.js';
import {outpostLandmarks} from './outposts.js';
import {midBankDressing} from './mid-bank-dressing.js';
import {oldFordFlag} from './ford-landmarks.js';
import {laneLandmarks,formerBendFlag,showLaneLandmarks} from './lane-landmarks.js';
import {rampTree,buildRampCorners} from './ramp-corner.js';
import * as T from 'three';
import {towerShutters} from './tower-shutters.js';
import {defenderFields} from './defender-fields.js';
import * as M from '../game/map.js';
import {counterStamp} from './market-relief.js';
import {canopyAtlas,canopyMaterial,canopyGeometry} from './tree-canopy.js';
import {treeArt,watersideProps} from './woodland.js';
import {direRoadStand} from './dire-middle-road.js';
import {southernWood,bottomRoadWood,woodSurface,woodFinish} from './southern-wood.js';
import {riverPlants} from './river-plants.js';
import {mixGroundPaint} from './ground-paint.js';
import {courtyardTiles} from './courtyard.js';
import {fountainPavement} from './fountain-pavement.js';
import {fieldCrown as crownFloor,fieldBark,fieldAperture} from './field-views.js';
import {rockFaces,distantRockFaces} from './field-stone.js';

const farSteps=3,nearSteps=11;
// Stitch two samples of the same edge. Progress along the finer and coarser
// strips in order, omitting the two degenerate triangles at their shared
// endpoints. Both sides use vertices already present in the terrain batch.
export function terrainJoin(edge,coarseStart,fineStart){
  function index(start,n,i){
    const step=n+1;
    if(edge===0)return start+i;
    if(edge===1)return start+i*step+n;
    if(edge===2)return start+n*step+i;
    return start+i*step;
  }
  const indices=[];
  let low=0,high=0;
  while(low<farSteps||high<nearSteps){
    const a=index(coarseStart,farSteps,low),b=index(fineStart,nearSteps,high);
    const advance=(low+1)*nearSteps<=(high+1)*farSteps;
    const next=advance?index(coarseStart,farSteps,++low):index(fineStart,nearSteps,++high);
    if(low+high>1&&low+high<farSteps+nearSteps)indices.push(a,b,next);
  }
  return Uint32Array.from(indices);
}

const TAU=Math.PI*2;
const palette=[
 {stone:'#bfb598',trim:'#d5c49d',shadow:'#717b68',metal:'#8d754e',roof:'#397f79',glow:'#8ee9c5',wood:'#685b47'},
 {stone:'#776d6c',trim:'#b19887',shadow:'#514b50',metal:'#9d7358',roof:'#734844',glow:'#ffae73',wood:'#544340'}
];
// These trees border field arenas and the Radiant top ranged barracks.
// A solid trunk follows the registered footprint in place of the lower bark card.
const surveyedTrunks=new Set([202,239,353,1917,1919,2391]);
const solidCoverBark=tree=>fieldBark(tree)||surveyedTrunks.has(tree.seed);
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
class Surface {
  p=[];c=[];uv=[];weights=[];detail='stone';barkTree=null;barkPine=0;
  tri(a,b,c,tone,bright=1,facade=null){
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],ex=c[0]-a[0],ey=c[1]-a[1],ez=c[2]-a[2];
    const nx=dy*ez-dz*ey,ny=dz*ex-dx*ez,nz=dx*ey-dy*ex,len=Math.hypot(nx,ny,nz)||1;
    const k=(.64+Math.max(0,(-.49*nx+.74*ny-.46*nz)/len)*.56)*bright;
    const rgb=new T.Color(tone),ground=Math.abs(ny)>.7*len;
    const points=[a,b,c],tree=this.barkTree;
    let angles;
    if(tree){
      angles=points.map(v=>Math.atan2(v[2]-tree.z,v[0]-tree.x)/TAU);
      if(Math.max(...angles)-Math.min(...angles)>.5)angles=angles.map(u=>u<0?u+1:u);
    }
    for(let i=0;i<3;i++){
      const v=points[i];
      this.p.push(...v);this.c.push(rgb.r*k,rgb.g*k,rgb.b*k);
      if(tree){
        const base=v[1]-tree.y;
        this.uv.push(angles[i]+tree.seed*.387,base/(tree.r*TAU)+tree.seed*.143);
        this.weights.push(base,-2,this.barkPine);continue;
      }
      if(facade){
        this.uv.push(...facade[i]);this.weights.push(0,-1,0);continue;
      }
      const u=ground||Math.abs(nz)>Math.abs(nx)?v[0]:v[2],t=ground?v[2]:v[1];
      this.uv.push(u*.52,t*.52);
      this.weights.push(this.detail==='soil'?1:0,this.detail==='stone'?1:0,this.detail==='bark'?1:0);
    }
  }
  taper(x,y,z,bottom,top,h,tone,n=6,sx=1,sz=1,turn=0){
    const at=(j,r,up)=>[x+Math.cos(j/n*TAU+turn)*r*sx,y+up,z+Math.sin(j/n*TAU+turn)*r*sz];
    for(let j=0;j<n;j++){
      const a=at(j,bottom,0),b=at(j+1,bottom,0),c=at(j,top,h),d=at(j+1,top,h);
      this.tri(a,c,b,tone);if(top){this.tri(b,c,d,tone);this.tri(c,[x,y+h,z],d,tone);}
    }
  }
  box(x,y,z,w,h,d,color){this.taper(x,y,z,Math.SQRT1_2,Math.SQRT1_2,h,color,4,w,d,Math.PI/4);}
  plaque(x,y,z,angle,w,h,p,team){
    const dx=Math.cos(angle),dz=Math.sin(angle),at=(u,v,off)=>[x+u*dx-off*dz,y+v,z+u*dz+off*dx];
    const quad=(a,b,c,d,col)=>{this.tri(a,b,c,col);this.tri(c,b,d,col);};
    quad(at(-w,0,0),at(w,0,0),at(-w,h,0),at(w,h,0),p.roof);
    this.tri(at(-w,0,0),at(w,0,0),at(0,-.28*h,0),p.roof);
    quad(at(-w*1.09,h*.92,.02),at(w*1.09,h*.92,.02),at(-w*1.09,h*1.03,.02),at(w*1.09,h*1.03,.02),p.metal);
    const tip=team?.17*h:.75*h,root=team?.75*h:.16*h;
    for(const sign of [-1,1])this.tri(at(sign*w*.73,tip,.026),at(0,root,.026),at(sign*w*.23,h*.60,.026),p.trim,1.32);
  }
  gem(x,y,z,r,h,col){
    const prior=this.detail;this.detail='';const p=[];for(let i=0;i<5;i++)p.push([x+r*Math.cos(i*TAU/5),y+h*.45,z+r*Math.sin(i*TAU/5)]);
    for(let i=0;i<5;i++){
      this.tri(p[i],[x+r*.17,y+h,z],p[(i+1)%5],col,1.33);
      this.tri(p[(i+1)%5],[x,y,z],p[i],col,1.10);
    }
    this.detail=prior;
  }
  mesh(mat){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));g.setAttribute('detailUV',new T.Float32BufferAttribute(this.uv,2));g.setAttribute('weights',new T.Float32BufferAttribute(this.weights,3));g.computeBoundingSphere();return new T.Mesh(g,mat);
  }
}
export function* buildFastWorld(scene,due,options={}){
  const root=new T.Group();
  const surfaceMat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const fordSurvey={value:midFordSurvey()};
  const valley=yield* valleyLight(due);
  const blank=new T.DataTexture(new Uint8Array([186,186,186,255]),1,1);blank.needsUpdate=true;
  const timber=woodSurface(),keeperPaint=outerMasonry(),tileDetail={value:blank};let disposed=false;
  new T.TextureLoader().load(new URL('../assets/materials/surface-detail.webp',import.meta.url).href,tex=>{
    if(disposed){tex.dispose();return;}
    tex.wrapS=tex.wrapT=T.RepeatWrapping;tileDetail.value=tex;
  });
  surfaceMat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,valley.uniforms);shader.uniforms.fordSurvey=fordSurvey;shader.uniforms.surfaceDetails=tileDetail;shader.uniforms.woodBark=timber.woodBark;shader.uniforms.woodReady=timber.woodReady;Object.assign(shader.uniforms,keeperPaint.uniforms);
    shader.vertexShader='attribute vec2 detailUV; attribute vec3 weights; varying vec2 uvGrain; varying vec3 grainWeight; varying vec3 groundPoint;\n'+
      shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nuvGrain=detailUV;grainWeight=weights;groundPoint=position;');
    shader.fragmentShader=woodFinish+outerStonePaint+midCrossingPaint+sideRoadPaint+pitFloorPaint+siegeRoadPaint+valleyFloor+'\nuniform sampler2D surfaceDetails; varying vec2 uvGrain; varying vec3 grainWeight; varying vec3 groundPoint;\n'+
      shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nif(grainWeight.y<-1.5){diffuseColor.rgb*=grainWeight.z>2.5?turnoutBark(uvGrain,grainWeight.x):grainWeight.z>1.5?direBarkGrain(uvGrain):woodPigment(uvGrain,grainWeight.z,grainWeight.x);}else if(grainWeight.y<-.5){diffuseColor.rgb=paintOuterStone(diffuseColor.rgb,uvGrain);}else{vec3 detailSample=texture2D(surfaceDetails,uvGrain).rgb;diffuseColor.rgb*=1.+dot(detailSample-vec3(.73),grainWeight.x>.5?vec3(1,0,0):grainWeight)*1.28;\nif(grainWeight.x>.5)diffuseColor.rgb=paintSiegeRoad(paintPitFloor(paintSideRoad(paintMidCrossing(diffuseColor.rgb/diffuse,groundPoint,detailSample.r*1.38),groundPoint,vec3(grainWeight.yz,grainWeight.x-1.),detailSample.r*1.38),groundPoint,detailSample.r*1.38),groundPoint,detailSample.r*1.38)*diffuse;\nif(grainWeight.x>.5)diffuseColor.rgb=lightValley(diffuseColor.rgb,groundPoint);}');
  };
  const groups=new Map(),structures=new Map(),filters=[],trees=new Map(),seams=[],groundTiles=[],structureLife=[];
  const colours=[new T.Color('#abc2c5'),new T.Color('#50658a')];
  const baseCol=new T.Color(),targetCol=new T.Color(),nightTint=new T.Color('#a3bde2'),dayTint=new T.Color('white');
  const groupFor=(x,z)=>{const k=Math.floor(x/26)+','+Math.floor(z/26);let g=groups.get(k);if(!g)groups.set(k,g=new Surface());return g;};
  // Match the normal renderer's tilted riverbanks, base gradients and major stone roads.
  const segments=[];
  for(const path of M.PATHS)for(let i=1;i<path.points.length;i++){
    const a=path.points[i-1],b=path.points[i],dx=b.x-a.x,dz=b.z-a.z;
    segments.push({a,dx,dz,den:dx*dx+dz*dz||1,w:path.width});
  }
  const tile=15,side=16,cache=new Map(),zone=120;
  const nearRoad=new Map(),shadeGrid=new Map();
  for(const o of M.OBSTACLES){
    if(due())yield 'obstacles';
    if(!['tree','building','core','rock','cliff','pillar'].includes(o.type))continue;
    const radius=o.type==='tree'?2.9:o.r+1.6,ox=o.x+radius*.41,oz=o.z+radius*.36;
    for(let i=Math.floor((ox-radius)/tile);i<=Math.floor((ox+radius)/tile);i++)
      for(let j=Math.floor((oz-radius)/tile);j<=Math.floor((oz+radius)/tile);j++){
        const k=i+','+j;if(!shadeGrid.has(k))shadeGrid.set(k,[]);shadeGrid.get(k).push([ox,oz,radius]);
      }
  }
  for(const s of segments){
    const b={x:s.a.x+s.dx,z:s.a.z+s.dz},r=s.w+1;
    for(let i=Math.floor((Math.min(b.x,s.a.x)-r)/tile);i<=Math.floor((Math.max(b.x,s.a.x)+r)/tile);i++)
      for(let j=Math.floor((Math.min(b.z,s.a.z)-r)/tile);j<=Math.floor((Math.max(b.z,s.a.z)+r)/tile);j++){
        const k=i+','+j;if(!nearRoad.has(k))nearRoad.set(k,[]);nearRoad.get(k).push(s);
      }
  }
  function vertex(x,z){
    const k=x+','+z;let sample=cache.get(k);if(sample)return sample;
    const y=M.heightAt(x,z),r=M.riverDistance(x,z),dire=r<0;
    let wear=0;
    for(const s of nearRoad.get(Math.floor(x/tile)+','+Math.floor(z/tile))||[]){
      const t=clamp(((x-s.a.x)*s.dx+(z-s.a.z)*s.dz)/s.den,0,1),d=Math.hypot(x-s.a.x-s.dx*t,z-s.a.z-s.dz*t);
      wear=Math.max(wear,clamp((s.w-d)*.40,0,1));
    }
    const slopeX=(M.heightAt(x+.6,z)-M.heightAt(x-.6,z))/1.2,slopeZ=(M.heightAt(x,z+.6)-M.heightAt(x,z-.6))/1.2;
    let shade=.95+.058*Math.sin(x*.42+Math.cos(z*.25))+.05*Math.sin(z*.33)+clamp((slopeX+slopeZ)*.13,-.28,.2);
    let occlusion=0;
    for(const [cx,cz,r] of shadeGrid.get(Math.floor(x/tile)+','+Math.floor(z/tile))||[])
      occlusion=Math.max(occlusion,1-((x-cx)**2+(z-cz)**2)/(r*r));
    shade*=1-.31*occlusion;
    baseCol.set(dire?'#62675b':'#718958');targetCol.set(dire?'#afa094':'#c7b893');
    baseCol.lerp(targetCol,wear);
    if(Math.abs(r)<8 && y<1.5)baseCol.lerp(targetCol.set('#71978a'),.5);
    for(const s of M.SOCKETS){const d=Math.hypot(x-s.x,z-s.z);if(d<23)baseCol.lerp(targetCol.set(dire?'#a39a91':'#cbbd9e'),.74*(1-d/25));}
    if(options.referencePaint!==false)mixGroundPaint(baseCol,x,z,.72-.23*wear);
    baseCol.multiplyScalar(shade);sample={y,c:[baseCol.r,baseCol.g,baseCol.b]};cache.set(k,sample);return sample;
  }
  function ground(x,z,n){
    const positions=[],col=[],ids=[],uv=[],weights=[];
    for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
      const px=x+tile*i/n,pz=z+tile*j/n,v=vertex(px,pz);positions.push(px,v.y,pz);col.push(...v.c);uv.push(px*.57,pz*.57);const course=roadCoordinates(px,pz);weights.push(1+Math.abs(course[1]),...course);
      if(i<n&&j<n){const k=j*(n+1)+i,c=k+n+1;ids.push(k,c,k+1,c,c+1,k+1);}
    }
    if(hasSouthWatcherBank(x,z,x+tile,z+tile)){
      const bank=southWatcherBank(-zone,tile/n),offset=positions.length/3;
      for(let i=0;i<bank.positions.length;i+=3){
        const px=bank.positions[i],py=bank.positions[i+1],pz=bank.positions[i+2];
        const nx=bank.normals[i],ny=bank.normals[i+1],nz=bank.normals[i+2];
        const shade=.64+.56*Math.max(0,-.49*nx+.74*ny-.46*nz);
        positions.push(px,py,pz);col.push(bank.colors[i]*shade,bank.colors[i+1]*shade,bank.colors[i+2]*shade);
        const flat=Math.abs(ny)>.7;
        uv.push(.52*(flat||Math.abs(nz)>Math.abs(nx)?px:pz),.52*(flat?pz:py));
        weights.push(0,1,0);ids.push(offset+i/3);
      }
    }
    const g=new T.BufferGeometry();g.setIndex(ids);g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.setAttribute('detailUV',new T.Float32BufferAttribute(uv,2));g.setAttribute('weights',new T.Float32BufferAttribute(weights,3));g.computeBoundingSphere();return g;
  }
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    if(due())yield 'terrain';
    const x=i*tile-zone,z=j*tile-zone;
    const coarse=ground(x,z,farSteps),fine=ground(x,z,nearSteps),mesh=new T.Mesh(coarse,surfaceMat);mesh.name='Terrain';root.add(mesh);
    groundTiles.push({mesh,coarse,fine,x:x+tile/2,z:z+tile/2,grid:j*side+i});
  }
  const water=new Surface(),shallowWater=new Surface(),dry=M.LANDMARKS.filter(s=>s.kind==='pit'||s.kind==='chasm'),wl=M.WATER_HEIGHT??-.28;
  water.detail='';
  const step=2.5;
  for(let z=-110;z<110;z+=step)for(let x=-110;x<110;x+=step){
    if(due())yield 'river';
    const k=x+step*.5,l=z+step*.5;
    const inMidChannel=Math.max(Math.abs(k),Math.abs(l))<17.5;
    if((!inMidChannel && M.heightAt(k,l)>wl+.53)||(!M.REFERENCE&&Math.abs(M.riverDistance(k,l))>7.2)||dry.some(s=>Math.hypot(s.x-k,s.z-l)<(s.kind==='pit'?9.4:6)))continue;
    const a=[x,wl,z],b=[x,wl,z+step],c=[x+step,wl,z],d=[x+step,wl,z+step];
    const tone=Math.sin(k*.18+l*.31)>.1?'#46867f':'#508e86';
    const ribbon=inMidChannel?shallowWater:water;
    ribbon.tri(a,b,c,tone);ribbon.tri(c,b,d,tone);
  }
  // These water cells are opaque in the packed renderer. Use the same fork
  // finish on both sides of the Mid shallows boundary while preserving depth.
  const forkTime={value:0};
  const riverSkin=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const shallows=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false});
  for(const waterMaterial of [riverSkin,shallows]){
    const ford=waterMaterial===shallows;
    waterMaterial.customProgramCacheKey=()=>ford?'ford-current':'river-current';
    waterMaterial.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,valley.uniforms,{forkTime,fordSurvey});
      shader.vertexShader='varying vec3 riverPoint;\n'+shader.vertexShader.replace(
        '#include <project_vertex>','#include <project_vertex>\nriverPoint=position;');
      shader.fragmentShader='varying vec3 riverPoint; uniform float forkTime;\n'+northWaterPaint+
        (ford?midFordWater:'')+valleyRiver+shader.fragmentShader.replace('#include <color_fragment>',`
        vec2 p=riverPoint.xz;
        vec3 eye=normalize(cameraPosition-riverPoint);
        vec3 pool=vec3(.026,.172,.206);
        pool=paintNorthWater(pool,p,eye,forkTime);
        vec4 river=riverLight(pool,p,eye,forkTime);
        diffuseColor.rgb=river.rgb*mix(vec3(1.),vec3(.32,.51,.81),valleyNight);
        ${ford?'diffuseColor.a=mix(river.a,1.,smoothstep(12.,17.4,max(abs(p.x),abs(p.y))));':''}
      `);
    };
  }
  root.add(water.mesh(riverSkin));
  const ford=shallowWater.mesh(shallows);ford.name='Mid river shallows';ford.renderOrder=-2;root.add(ford);
  const grid={origin:-zone,step:tile/11};
  if(due())yield 'terrain';
  const ramps=yield* buildRampCorners(true,grid,due);root.add(ramps.root);
  if(due())yield 'ramps';
  const homes=yield* buildHomeSanctums(true,due);
  if(due())yield 'shrines';
  const gateCourts=twinGateDistrict(true);
  if(due())yield 'gates';
  const basins=riverBasins(true);
  if(due())yield 'basins';
  const outposts=outpostLandmarks();
  if(due())yield 'outposts';
  const shoulders=midBankDressing(grid,basins.userData.bankMineral,true);
  if(due())yield 'river';
  const bends=laneLandmarks(shoulders.material);
  root.add(shoulders,...bends,homes,gateCourts,basins,outposts);
  const treeTex=canopyAtlas(),treeMat=canopyMaterial(treeTex,colours[0],timber);
  const cliffs=[rockFaces(0,true),rockFaces(1,true)],distantCliffs=[distantRockFaces(0),distantRockFaces(1)],lips=new Map();
  for(const o of M.OBSTACLES){
    if(due())yield 'obstacles';
    const {x,y,z,r,h}=o,p=palette[o.team??+(x>z)],g=groupFor(x,z);
    if(o.type==='tree'){
      if(solidCoverBark(o)){
        const art=treeArt(o),prior=g.detail;g.detail='bark';
        const turnout=bottomRoadWood(x,z);
        g.barkTree=turnout||southernWood(x,z)?o:null;g.barkPine=turnout?3:+art.pine;
        g.taper(x,y-.25,z,r,r,h+.25,art.bark,20,1,1,art.yaw);g.barkTree=null;g.detail=prior;
      }
      if(rampTree(o))continue;
      const k=Math.floor(x/28)+','+Math.floor(z/28);if(!trees.has(k))trees.set(k,[]);trees.get(k).push(o);
      continue;
    }
    if(o.type==='building')continue;
    if(o.type==='core'){
      const s=M.SOCKETS[o.team];g.taper(s.x,M.heightAt(s.x,s.z),s.z,1.18,1.18,.14,p.metal,8);
    }else if(o.type==='defender-post'){
      g.taper(x,y,z,.43,.33,.4,p.metal,6);g.taper(x,y+.4,z,.32,.28,1.66,p.stone);g.taper(x,y+2.06,z,.4,0,.72,p.shadow,4);g.gem(x,y+2.57,z,.16,.52,p.glow);
    }else if(o.type==='fence'){
      g.box(x,y,z,o.halfX*2,1.58,o.halfZ*2,p.stone);g.box(x,y+1.58,z,o.halfX*2+.05,.11,o.halfZ*2+.05,p.trim);
      if(o.sourceNode%2===0)g.box(x,y+1.68,z,.41,.24,.41,p.shadow);
    }else if(o.type==='wall'){g.box(x,y,z,o.halfX*2,2.3,o.halfZ*2,p.stone);
      for(let i=-1;i<=1;i++)g.box(x+(o.axis?0:i*1.4),y+2.3,z+(o.axis?i*1.4:0),o.axis?1.2:.64,.39,o.axis?.64:1.2,p.trim);
    }else if(o.type==='pillar'||o.type==='gate-post'){g.taper(x,y,z,r,r*.79,h*.77,p.stone,6);g.taper(x,y+h*.76,z,r*1.18,0,h*.25,p.roof,4);}
    else if(o.type==='cliff'){
      const c=Math.cos(o.yaw),s=Math.sin(o.yaw),stone=o.site==='chasm'?'#766b79':pitStoneTone(o);
      const vertex=([u,v,w],radius)=>[x+(u*c+w*s)*radius*2,y+(v+.5)*h,z+(w*c-u*s)*radius*2];
      const site=o.id.split('-cliff-')[0],variant=+(o.site==='chasm');
      if(!lips.has(site))lips.set(site,{anchor:M.LANDMARKS.find(s=>s.id===site),near:new Surface(),far:new Surface()});
      const lip=lips.get(site);
      // SwiftShader fills a north-pit tangent 2.4 mm outside this thin
      // registered cell at 65 m. Its distant shell is inset by 6 mm.
      const farRadius=o.id==='pit-top-cliff-106-206'?r-.006:r;
      for(const [surface,faces,radius] of [[lip.near,cliffs[variant],r],[lip.far,distantCliffs[variant],farRadius]]){
        for(const [a,b,end,shade] of faces)surface.tri(vertex(a,radius),vertex(b,radius),vertex(end,radius),stone,shade);
      }

    }else if(o.type==='rock'){g.taper(x,y-.06,z,r,r*.84,h*.70,o.site==='chasm'?'#706b74':'#85897b',5);g.taper(x,y+h*.66,z,r*.84,r*.18,h*.34,'#999a86',5);}
    // The registered Mid timber is drawn in the shared riverbank batch.
  }
  for(const {anchor,near,far} of lips.values()){
    const mesh=near.mesh(surfaceMat),coarse=far.mesh(surfaceMat).geometry;
    root.add(mesh);groundTiles.push({mesh,coarse,fine:mesh.geometry,x:anchor.x,z:anchor.z,range:40});
  }
  for(const b of M.BUILDINGS){
    if(due())yield 'structures';
    const p=palette[b.team],y=M.heightAt(b.x,b.z),s=new Surface(),{x,z}=b;
    const outer=b.type==='tower' && b.tier===1,turn=outer?outerTurn(b):innerTurn(b);
    const ca=Math.cos(turn),sn=Math.sin(turn);
    const at=p=>[x+ca*p[0]+sn*p[2],y+p[1],z+ca*p[2]-sn*p[0]];
    const faces=outer?midTowerFaces(b.team,b.lane!=='mid'):innerFaces(b);
    for(const face of faces){
      const [a,c,d,tone]=face;
      s.tri(at(a),at(c),at(d),tone,1,outer?outerStoneUV(b.team,face):null);
    }
    groupFor(x,z).taper(x,y-.02,z,b.radius*1.1,b.radius*1.1,.16,p.shadow,5);
    const mesh=s.mesh(surfaceMat);mesh.name=b.id;root.add(mesh);structures.set(b.id,mesh);
    const seam=new Surface();seam.taper(x,y+(b.type==='tower'?2.43:1.52),z,b.type==='tower'?1.33:1.7,b.type==='tower'?1.33:1.7,.08,'#ffd569',6);
    const light=seam.mesh(surfaceMat);light.visible=false;root.add(light);seams.push([b.id,light]);
    const life={id:b.id,alive:true};
    structureLife.push(life);
    mesh.userData.overheadStructure=light.userData.overheadStructure=life;
  }
  for(const s of M.LANDMARKS){
    if(due())yield 'field';
    const {x,z,kind}=s,y=M.heightAt(x,z),p=palette[+(x>z)],g=groupFor(x,z);
    if(kind==='gate'){
      for(const side of [-1,1]){g.taper(x+side*3.15,y,z,1.04,.73,4.9,p.stone);g.taper(x+side*2.7,y+4.9,z,1.4,0,1.90,p.trim,4);}
      g.box(x,y+5.28,z,5.65,.71,1.11,p.trim);g.gem(x,y+5.75,z,.60,1.69,'#8bdada');
    }else if(kind==='shop'){const place=([u,v,w])=>[x+u,y+.48+v,z+w];
      counterStamp((a,b,c,tone)=>g.tri(place(a),place(b),place(c),tone));g.box(x,y,z,3,.91,1.2,p.wood);for(const side of [-1,1])g.box(x+side*1.32,y,z,.17,2.75,.17,p.wood);
      g.taper(x,y+2.68,z,.71,0,1.04,p.roof,4,3.9,3.2,Math.PI/4);
    }else if(['watcher','shrine'].includes(kind)){
      const n=kind==='watcher'?.58:1.04;g.taper(x,y,z,n,.57*n,2.48*n,p.stone);g.taper(x,y+2.48*n,z,.80*n,.68*n,.29,p.metal);
    }else if(kind==='bounty')supplyTray((u,v,w,width,height,depth,color)=>g.box(x+u,y+v-height*.5,z+w,width,height,depth,color));
    else if(kind==='rune'&&s.id!=='rune-top')g.taper(x,y+.02,z,.84,.84,.19,p.metal,6);
    else if(kind==='camp' && s.tier!=='small'){
      if(mediumCampFloor(s,(u,w,length,width,rise,yaw,color)=>{
        g.taper(u,M.heightAt(u,w)-.005,w,.5,.38,rise,color,5,length,width,yaw);
      }))continue;
      g.taper(x,y+.01,z,.85,.75,.23,p.shadow);g.gem(x,y+.18,z,.31,.61,'#f7b364');
    }
  }
  // Use the registered courtyard alone at long range. Its coarse tiles
  // share the static stone draw; the close finish uses the same floor points.
  const courts=M.FOUNTAINS.map((site,team)=>{
    const clay=new Surface(),paletteForTeam=palette[team];
    clay.detail='stone';
    courtyardTiles(site,paletteForTeam,(a,b,c,tone)=>clay.tri(a,b,c,tone),undefined,.80);
    const far=clay.mesh(surfaceMat),near=fountainPavement(site,paletteForTeam,team,.80);
    near.visible=false;
    root.add(far,near);
    return {site,far,near};
  });
  const banks=new Map();
  for(const s of watersideProps){
    if(oldFordFlag(s)||formerBendFlag(s))continue;
    if(due())yield 'river';
    const ground=M.heightAt(s.x,s.z),sn=Math.sin(s.yaw),cs=Math.cos(s.yaw);
    if(s.kind>=2){
      const team=s.kind-2,p=palette[team],scale=team?.69:.82,g=groupFor(s.x,s.z);
      const start=g.p.length;
      g.taper(s.x,ground,s.z,.054*scale,.045*scale,4.46*scale,p.metal,4);
      g.plaque(s.x+cs*.74*scale,ground+2.44*scale,s.z-sn*.74*scale,-s.yaw,.66*scale,1.75*scale,p,team);
      if(fieldAperture(s.x,s.z,.12)<ground+3.65){
        for(let i=start;i<g.p.length;i+=3)g.p[i+2]+=.19*(g.p[i+1]-ground);
      }
      continue;
    }
    const cell=Math.floor(s.x/14)+','+Math.floor(s.z/14);
    if(!banks.has(cell))banks.set(cell,new Surface());
    const g=banks.get(cell);
    const base=s.kind===1?Math.max(s.y,ground+.012,M.WATER_HEIGHT+.017):Math.max(s.y,ground-.08);
    const turn=([u,v,w])=>[s.x+cs*u+sn*w,base+v,s.z-sn*u+cs*w],prior=g.detail;g.detail='';
    for(const [a,b,c,tone] of riverPlants[s.kind])g.tri(turn(a),turn(b),turn(c),tone,1.08);
    g.detail=prior;
  }
  for(const g of banks.values()){const mesh=g.mesh(surfaceMat);root.add(mesh);filters.push(mesh);}
  for(const g of groups.values())if(g.p.length){const m=g.mesh(surfaceMat);m.name='Masonry';root.add(m);}
  for(const sites of trees.values()){
    if(due())yield 'forest';
    root.add(new T.Mesh(yield* canopyGeometry(sites,due,surveyedTrunks),treeMat));
    const trunks=new Surface();trunks.detail='bark';
    for(const o of sites){if(solidCoverBark(o))continue;const art=treeArt(o),floor=crownFloor(o);const dire=art.dire&&direRoadStand(o.x,o.z),turnout=bottomRoadWood(o.x,o.z);trunks.barkTree=dire||turnout||southernWood(o.x,o.z)?o:null;trunks.barkPine=turnout?3:dire?2:+art.pine;trunks.taper(o.x,o.y,o.z,o.r,o.r*.60,floor+(o.h-floor)*.51,art.bark,5,1,1,art.yaw);}
    const solid=trunks.mesh(surfaceMat);root.add(solid);filters.push(solid);
  }
  const sky=valleySky(valley);root.add(sky);
  scene.fog=new T.FogExp2('#abc2c5',.0116);
  const hemi=new T.HemisphereLight('#d4eaff','#777389',1.75),key=new T.DirectionalLight('#ffdfac',2.45);key.position.set(-58,83,-48);root.add(hemi,key);
  // A software GL draw submission is expensive even for a tiny static tile.
  // Pack geometry once and change only its active index range as the eye turns.
  // Keep per-sector bounds, near/far surfaces and live building state on CPU.
  const tileByMesh=new Map(groundTiles.map(tile=>[tile.mesh,tile]));
  const sourceMeshes=root.children.filter(m=>m.isMesh);
  const sourceGroups=mat=>sourceMeshes.filter(m=>m.material===mat);
  function* pack(meshes,mat){
    const rows=[],borderTiles=[],values=new Map(),sizes=new Map();let n=0,indexCount=0;
    function append(source,geo,gate){
      const attrs=geo.attributes,start=n;n+=attrs.position.count;
      for(const [name,a] of Object.entries(attrs)){
        if(!values.has(name)){values.set(name,[]);sizes.set(name,a.itemSize);}
        values.get(name).push(a.array);
      }
      const len=geo.index?.count??attrs.position.count,idx=new Uint32Array(len);
      for(let i=0;i<len;i++)idx[i]=start+(geo.index?.array[i]??i);
      rows.push({source,gate,idx,center:geo.boundingSphere.center.clone(),radius:geo.boundingSphere.radius});
      indexCount+=len;
    }
    for(const m of meshes){
    if(due())yield 'pack';
      const tile=tileByMesh.get(m);
      if(tile){
        const low=n;
        append(m,tile.coarse,()=>m.geometry===tile.coarse);
        const high=n;
        append(m,tile.fine,()=>m.geometry===tile.fine);
        if(tile.grid!==undefined){
          // Only the fine side can submit a join. Equal-resolution neighbours
          // share their entire border and need no extra indices.
          const k=tile.grid,adjacent=[k-side,k%side===side-1?-1:k+1,k+side,k%side?k-1:-1];
          const joins=[];borderTiles.push({tile,joins});
          for(let edge=0;edge<4;edge++){
            const neighbour=groundTiles[adjacent[edge]];
            if(neighbour?.grid===undefined)continue;
            const idx=terrainJoin(edge,low,high);
            joins.push({neighbour,idx});indexCount+=idx.length;
          }
        }
      }else append(m,m.geometry,null);
      root.remove(m);
    }
    const g=new T.BufferGeometry();
    for(const [name,arrays] of values){
    if(due())yield 'pack';
      const result=new Float32Array(n*sizes.get(name));let at=0;for(const a of arrays){result.set(a,at);at+=a.length;}
      g.setAttribute(name,new T.BufferAttribute(result,sizes.get(name)));
    }
    const indices=new Uint32Array(indexCount);
    const attr=new T.BufferAttribute(indices,1);attr.setUsage(T.DynamicDrawUsage);g.setIndex(attr);g.setDrawRange(0,0);
    const mesh=new T.Mesh(g,mat);mesh.frustumCulled=false;mesh.name=mat===treeMat?'Canopy atlas':'Terrain and fortifications';mesh.userData.overheadPacked=true;root.add(mesh);
    return {rows,g,attr,indices,borderTiles};
  }
  const packs=[yield* pack(sourceGroups(surfaceMat),surfaceMat),yield* pack(sourceGroups(treeMat),treeMat)];
  const frustum=new T.Frustum(),matrix=new T.Matrix4(),sphere=new T.Sphere();
  const lastEye=new T.Vector3(Infinity,Infinity,Infinity),lastFacing=new T.Quaternion();
  let lastFov=0,lastAspect=0;
  function submit(camera,dirty){
    if(!dirty && lastAspect===camera.aspect && lastEye.distanceToSquared(camera.position)<.05 && lastFacing.angleTo(camera.quaternion)<.04 && Math.abs(lastFov-camera.fov)<1)return;
    lastEye.copy(camera.position);lastFacing.copy(camera.quaternion);lastFov=camera.fov;lastAspect=camera.aspect;
    camera.updateMatrixWorld();frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const p of packs){
      let used=0;
      const selected=p.rows.filter(row=>{
        sphere.center.copy(row.center);sphere.radius=row.radius+2;
        return row.source.visible&&(!row.gate||row.gate())&&frustum.intersectsSphere(sphere);
      });
      if(p===packs[1])selected.sort((a,b)=>a.center.distanceToSquared(lastEye)-b.center.distanceToSquared(lastEye));
      for(const row of selected){p.indices.set(row.idx,used);used+=row.idx.length;}
      // At a steep transition the seam can enter the frame before the
      // fine tile's bounding sphere. Submit this small ring independently.
      for(const {tile,joins} of p.borderTiles)if(tile.mesh.geometry===tile.fine)
        for(const {neighbour,idx} of joins)if(neighbour.mesh.geometry===neighbour.coarse){
          p.indices.set(idx,used);used+=idx.length;
        }
      p.attr.clearUpdateRanges();if(used)p.attr.addUpdateRange(0,used);p.attr.needsUpdate=true;p.g.setDrawRange(0,used);
    }
  }
  let lastStructures=null,oldNight=-1;
  // Source meshes survive packing even after a tower falls. Resolve public
  // life before the first ground ray, independently of camera submission.
  // A missing row stays solid. Snapshots usually keep the map's order.
  function setStructureLife(state){
    for(let i=0;i<structureLife.length;i++){
      const life=structureLife[i];
      let row=state?.[i];
      if(row?.id!==life.id){
        row=undefined;
        for(let j=0;j<(state?.length??0);j++)if(state[j].id===life.id){row=state[j];break;}
      }
      life.alive=!Number.isFinite(row?.hp)||row.hp>0;
    }
  }
  const gateFields=defenderFields(root),shutters=towerShutters(root,valley.projectShadows);
  const garden=yield* valleyGarden(root,valley,due);
  function update(t=0,camera,state,sockets,team,reducedMotion=false){
    showLaneLandmarks(bends,camera);
    garden.update(t,reducedMotion);gateFields.update(t,team);shutters.update(t,state,reducedMotion);forkTime.value=reducedMotion?0:Math.max(0,t);
    const phase=Math.floor(Math.max(0,t)/300),a=clamp(Math.max(0,t)%300/10,0,1),night=phase===0?0:phase%2?a:1-a;
    if(night!==oldNight){valley.uniforms.valleyNight.value=night;scene.fog.color.copy(colours[0]).lerp(colours[1],night);
      surfaceMat.color.copy(dayTint).lerp(nightTint,night);treeMat.uniforms.tint.value.copy(dayTint).lerp(nightTint,night);treeMat.uniforms.fogCol.value.copy(scene.fog.color);
      hemi.intensity=1.75-.33*night;key.intensity=2.45-1.19*night;
      key.color.set('#ffdfac').lerp(targetCol.set('#aacaff'),night);
      hemi.color.set('#d4eaff').lerp(targetCol.set('#c3d5ff'),night);oldNight=night;}
    if(camera)placeValleySky(sky,camera);
    if(camera)for(const tile of groundTiles)tile.mesh.geometry=(camera.position.x-tile.x)**2+(camera.position.z-tile.z)**2<(tile.range??31)**2?tile.fine:tile.coarse;
    if(camera)for(const t of filters)t.visible=camera.position.distanceToSquared(t.geometry.boundingSphere.center)<(25+t.geometry.boundingSphere.radius)**2;
    let dirty=false;
    if(state && lastStructures!==state){
      setStructureLife(state);
      lastStructures=state;const byId=new Map(state.map(o=>[o.id,o]));
      for(const [id,m] of structures){const alive=(byId.get(id)?.hp??1)>0;if(m.visible!==alive){m.visible=alive;dirty=true;}}
      for(const [id,m] of seams){const open=!!byId.get(id)?.shieldOpen&&(byId.get(id)?.hp??0)>0;if(m.visible!==open){m.visible=open;dirty=true;}}
    }
    if(camera){
      for(const {site,far,near} of courts){
        const dx=camera.position.x-site.x,dz=camera.position.z-site.z;
        const distance=near.visible?28:26;
        const visible=dx*dx+dz*dz<distance*distance;
        if(near.visible!==visible){near.visible=visible;far.visible=!visible;dirty=true;}
      }
      ramps.update(camera);submit(camera,dirty);
    }
  }
  function dispose(){homes.disposeAncients();fordSurvey.value.dispose();valley.dispose();garden.dispose();garden.plantMaterial.dispose();garden.dustMaterial.dispose();for(const {near} of courts)near.material.dispose();timber.dispose();ramps.dispose();keeperPaint.dispose();gateFields.dispose();shutters.dispose();for(const piece of gateCourts.children)piece.material.dispose();for(const group of [homes,basins,outposts])group.children[0].material.dispose();shallows.dispose();riverSkin.dispose();shoulders.material.dispose();disposed=true;if(tileDetail.value!==blank)tileDetail.value.dispose();blank.dispose();root.removeFromParent();const geos=new Set(sourceMeshes.map(m=>m.geometry));root.traverse(o=>{if(o.geometry)geos.add(o.geometry);});for(const t of groundTiles){geos.add(t.fine);geos.add(t.coarse);}for(const g of geos)g.dispose();treeMat.dispose();treeTex.dispose();surfaceMat.dispose();sky.material.dispose();}
  attachTerrain(scene,root,sky);
  for(const {mesh} of groundTiles)mesh.userData.overheadAlternate=true;
  return {frameCanopy:createCanopyWindow(treeMat),update,dispose,setStructureLife,updateAncients:homes.updateAncients,groundArtSight:createGroundArtSight(root,sourceMeshes)};
}
