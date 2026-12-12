import {createCanopyWindow} from './overhead-canopy.js';
import {sprayGeometry,sprayMaterial} from './forest-sprays.js';
import {valleyGarden} from './valley-garden.js';
import {valleyLight,valleyFloor,valleyRiver,valleySky,placeValleySky} from './valley-light.js';
// Original Confluence battlefield art. Instanced masonry, foliage and road dressing
// all use the gameplay map's coordinates, including standing structure footprints.
import {onSiegeRoad,siegeRoadPaint} from './siege-road.js';
import {innerFaces,innerShape,innerTurn} from './inner-structures.js';
import {buildingMesh,midTowerMesh} from './mid-tower.js';
import {outerMasonry,outerStonePaint} from './outer-masonry.js';
import {groundBatch,instanceBatch} from './ground-batch.js';
import {attachTerrain,hasSouthWatcherBank,southWatcherBank} from './static-terrain.js';
import {createGroundArtSight} from './overhead-art-sight.js';
import {looseDireLandingFlag,midCrossingPaint} from './mid-crossing.js';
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
import {campWood,brokenBoughs} from './district-boughs.js';
import {marketRelief} from './market-relief.js';
import {pineMaterial} from './pine-boughs.js';
import {bottomFirSeed,firInstances,firMaterial,firPlate} from './bottom-fir.js';
import * as THREE from 'three';
import {towerShutters} from './tower-shutters.js';
import {defenderFields} from './defender-fields.js';
import {buildFastWorld} from './world-fast.js';
import {canopyAtlas,canopyMaterial,canopyGeometry} from './tree-canopy.js';
import {treeArt,watersideProps} from './woodland.js';
import {southernWood,woodSurface,woodlandCrown,woodlandShaft,turnoutShaft} from './southern-wood.js';
import {riverPlants} from './river-plants.js';
import {bambooGeometry} from './bamboo.js';
import {mixGroundPaint} from './ground-paint.js';
import {fountainPavement} from './fountain-pavement.js';
import {direRoadStand,direBarkMaterial,direSnagGeometry} from './dire-middle-road.js';
import {onRadiantApproach,flagstoneMaterial} from './radiant-approach.js';
import {isRoadPine} from './middle-spruce.js';
import {bottomFirCrown,bottomFirBoughs} from './bottom-fir-boughs.js';
import {fieldCrown as crownFloor,fieldBark,fieldAperture,exposedBark} from './field-views.js';
import {rockMesh,striatedStone} from './field-stone.js';
import * as registration from '../game/map.js';
import {LANDMARKS, LANES, SOCKETS, FOUNTAINS, BUILDINGS, OBSTACLES, LIMIT, PATHS, heightAt, riverDistance, roadDistance, rng} from '../game/map.js';

const TAU=Math.PI*2;
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
function crystalGeometry(){
  const vertices=[],colors=[],profile=[[0,-.5],[.34,-.27],[.47,.22],[.30,.32],[0,.65]];
  for(let j=0;j<4;j++)for(let i=0;i<6;i++){
    const p=(j,i)=>{const [r,y]=profile[j];return [Math.cos(i*TAU/6)*r+y*.12,y,Math.sin(i*TAU/6)*r];};
    const lo=p(j,i),hi=p(j+1,i),next=p(j,(i+1)%6),nh=p(j+1,(i+1)%6);
    const tone=[.61,.8,.98,.71,.57,.85][i]*(.78+j*.09);
    for(const xyz of [lo,hi,next,next,hi,nh]){vertices.push(...xyz);colors.push(tone,tone,tone);}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
}
function plants(fern){
  const geo=new THREE.BufferGeometry(),verts=[],colors=[],indices=[],r=rng(fern?223:4571);
  function blade(start,tip,width,c,leaflet=false){
    const d=tip.clone().sub(start),n=v(-d.z,0,d.x).normalize().multiplyScalar(width/2);
    if(n.lengthSq()<.01*width*width)n.set(width/2,0,0);
    const middle=start.clone().lerp(tip,.46),ridge=middle.clone().add(v(0,width*.23,0));
    const n0=verts.length/3;
    if(leaflet){
      for(const [p,h] of [[start,.57],[middle.clone().add(n),.96],[tip,1.05],[middle.clone().sub(n),.79]]){
        verts.push(p.x,p.y,p.z);colors.push(c*h,c*h,c*h);
      }
      indices.push(n0,n0+1,n0+2,n0,n0+2,n0+3);return;
    }
    for(const [p,h] of [[start,.53],[middle.clone().add(n),.82],[ridge,1],[middle.clone().sub(n),.78],[tip,1.08]]){
      verts.push(p.x,p.y,p.z);colors.push(h*c,h*c,h*c);
    }
    indices.push(n0,n0+2,n0+1,n0+1,n0+2,n0+4,n0,n0+3,n0+2,n0+2,n0+3,n0+4);
  }
  for(let j=0;j<(fern?7:10);j++){
    const a=j*2.39+r()*.49,d=v(Math.cos(a),0,Math.sin(a)),n=v(-d.z,0,d.x),wide=.57+r()*.43,high=.64+r()*.72;
    const start=d.clone().multiplyScalar(r()*.15),tip=d.clone().multiplyScalar((fern?.75:.29)*wide).add(v(0,high*(fern?.65:.47),0));
    blade(start,tip,fern?.035:.073,.85+r()*.15);
    if(fern)for(let k=1;k<=4;k++){
      const t=k/5,mid=start.clone().lerp(tip,t),breadth=.18*Math.sin(t*Math.PI)*wide;
      for(const sign of [-1,1])blade(mid,mid.clone().addScaledVector(n,breadth*sign).addScaledVector(d,.14).add(v(0,.065,0)),.07*(1.2-t*.3),.85+r()*.15,true);
    }
  }
  geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();return geo;
}
function emblem(dire){
  const coords=dire?[[0,.51],[.44,.22],[.29,.12],[.42,-.17],[.12,-.04],[0,-.52],[-.12,-.04],[-.42,-.17],[-.29,.12],[-.44,.22]]:[[0,-.5],[-.18,-.1],[-.47,.21],[-.39,.42],[-.26,.14],[-.12,.11],[0,.50],[.12,.11],[.26,.14],[.39,.42],[.47,.21],[.18,-.10]];
  const q=new THREE.Shape();coords.forEach(([x,y],i)=>i?q.lineTo(x,y):q.moveTo(x,y));q.closePath();return new THREE.ExtrudeGeometry(q,{depth:.045,bevelEnabled:false});
}
function riverPlant(kind){
  const positions=[],colors=[];
  for(const [a,b,c,tone] of riverPlants[kind]){
    const color=new THREE.Color(tone);
    for(const p of [a,b,c]){positions.push(...p);colors.push(color.r,color.g,color.b);}
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
}
function* makeTerrain(due,paint){
  const side=registration.REFERENCE?250:238,count=registration.REFERENCE?282:178;
  const cells=count+1,total=cells*cells,step=side/count,geo=new THREE.BufferGeometry();
  const bank=southWatcherBank(-side*.5,step),vertexCount=total+bank.positions.length/3;
  const position=new Float32Array(vertexCount*3),normal=new Float32Array(vertexCount*3),uv=new Float32Array(vertexCount*2);
  const districtCoords=new Float32Array(vertexCount*3);
  const colors=new Float32Array(vertexCount*3),exposure=new Float32Array(vertexCount),base=new THREE.Color(),tmp=new THREE.Color();
  geo.userData.segments=count;
  const bankA=new THREE.Color('#627d50'),bankB=new THREE.Color('#59625b'),roadA=new THREE.Color('#b7aa7f'),roadB=new THREE.Color('#948b81');
  const slopeA=new THREE.Color('#928f79'),slopeB=new THREE.Color('#716763');
  const riverBed=new THREE.Color('#518473'),courtyardA=new THREE.Color('#cfbe98'),courtyardB=new THREE.Color('#8c8482');
  // Index road segments near each patch before assigning terrain vertex paint.
  const bins=new Map(),cell=12;
  const key=(i,j)=>i*128+j;
  for(const path of PATHS)for(let k=1;k<path.points.length;k++){
    if(due())yield 'terrain';
    const a=path.points[k-1],b=path.points[k],r=path.width;
    const dx=b.x-a.x,dz=b.z-a.z,d=dx*dx+dz*dz;
    for(let i=Math.floor((Math.min(a.x,b.x)-r)/cell);i<=Math.floor((Math.max(a.x,b.x)+r)/cell);i++)
      for(let j=Math.floor((Math.min(a.z,b.z)-r)/cell);j<=Math.floor((Math.max(a.z,b.z)+r)/cell);j++){
        let items=bins.get(key(i,j));if(!items)bins.set(key(i,j),items=[]);items.push({a,dx,dz,d,r});
      }
  }
  // Baked ambient contact and sun-cast silhouettes. This lighting is shared by
  // both competitive presets and costs no per-frame shadow-map passes.
  const shadeBins=new Map(),shadeCell=10;
  for(const o of OBSTACLES){
    if(due())yield 'forest';
    if(!['tree','rock','core','wall','pillar','cliff'].includes(o.type))continue;
    const tree=o.type==='tree',reach=tree?o.h*.47:o.h*.38;
    const cx=o.x+reach,cz=o.z+reach*.61,r=tree?o.h*.37:o.r*1.39;
    const strength=tree?(o.z>o.x?.47:.26):.34;
    const caster={cx,cz,r,strength};
    for(let i=Math.floor((cx-r*1.2)/shadeCell);i<=Math.floor((cx+r*1.2)/shadeCell);i++)
      for(let j=Math.floor((cz-r)/shadeCell);j<=Math.floor((cz+r)/shadeCell);j++){
        const k=key(i,j);let items=shadeBins.get(k);if(!items)shadeBins.set(k,items=[]);items.push(caster);
      }
  }
  // Reuse the row constants. This pass runs on every launch, including
  // browsers that cannot start a worker to help with background work.
  const empty=[];
  let grainOffset,grainWeight,rowTint;
  for(let i=0;i<total;i++){
    if((i%128===0) && due())yield 'terrain';
    const col=i%cells,row=(i/cells)|0,x=col*step-side*.5,z=row*step-side*.5,h=heightAt(x,z),rd=riverDistance(x,z),dire=rd<0;
    const course=roadCoordinates(x,z);
    districtCoords[i*3]=course[0];districtCoords[i*3+1]=course[1];districtCoords[i*3+2]=Math.abs(course[1]);
    position[i*3]=x;position[i*3+1]=h;position[i*3+2]=z;
    uv[i*2]=col/count;uv[i*2+1]=1-row/count;
    const dx=heightAt(x+.34,z)-heightAt(x-.34,z),dz=heightAt(x,z+.34)-heightAt(x,z-.34);
    const len=Math.hypot(dx,.68,dz);
    normal[i*3]=-dx/len;normal[i*3+1]=.68/len;normal[i*3+2]=-dz/len;
    if(col===0){grainOffset=Math.cos(z*.72);grainWeight=Math.cos(z*.54);rowTint=.04*Math.sin(z*.51);}
    const grain=Math.sin(x*.96+grainOffset)*grainWeight+.6*Math.sin(x*1.7-z*2.2);
    const variation=.93+.052*grain+.07*Math.sin(x*.24+z*.14)+rowTint;
    base.copy(dire?bankB:bankA);
    if(registration.REFERENCE){
      const grade=Math.hypot(dx,dz)/.68;
      if(grade>.39)base.lerp(dire?slopeB:slopeA,Math.min(1,(grade-.39)*.86));
    }
    let road=0;
    for(const s of bins.get(key(Math.floor(x/cell),Math.floor(z/cell)))||empty){
      const t=THREE.MathUtils.clamp(((x-s.a.x)*s.dx+(z-s.a.z)*s.dz)/s.d,0,1);
      const rx=x-s.a.x-t*s.dx,rz=z-s.a.z-t*s.dz,radius=s.r+grain*.38;
      if(rx*rx+rz*rz>radius*radius)continue;
      road=Math.max(road,THREE.MathUtils.clamp((radius-Math.hypot(rx,rz))*.51,0,1));
      if(road===1)break;
    }
    exposure[i]=road;base.lerp(dire?roadB:roadA,road);
    if(Math.abs(rd)<9)base.lerp(riverBed,Math.min(1,(9-Math.abs(rd))*.11));
    for(const socket of SOCKETS){
      const sx=socket.x-x,sz=socket.z-z;
      if(sx*sx+sz*sz>=27*27)continue;
      const dist=Math.hypot(sx,sz);
      const moss=.5+.22*Math.sin(x*.34+Math.cos(z*.32))+.16*Math.sin(z*.48+x*.21)+.12*grain;
      const wear=THREE.MathUtils.clamp(.42+moss*.63+road*.32,0,1);
      base.lerp(dire?courtyardB:courtyardA,Math.min(1,(27-dist)*.105)*wear);
    }
    if(paint)mixGroundPaint(base,x,z,.72-.23*road);
    let shade=1;
    const edge=1+grain*.11;
    for(const o of shadeBins.get(key(Math.floor(x/shadeCell),Math.floor(z/shadeCell)))||empty){
      const sx=(x-o.cx)*.84,sz=z-o.cz,radius=edge*o.r;
      if(sx*sx+sz*sz>radius*radius)continue;
      const dist=Math.hypot(sx,sz)/o.r;
      shade=Math.min(shade,1-THREE.MathUtils.clamp((edge-dist)*2.9,0,1)*o.strength);
    }
    tmp.copy(base).multiplyScalar(variation*shade);colors[i*3]=tmp.r;colors[i*3+1]=tmp.g;colors[i*3+2]=tmp.b;
  }
  position.set(bank.positions,total*3);
  normal.set(bank.normals,total*3);
  colors.set(bank.colors,total*3);
  exposure.fill(.88,total);
  for(let i=total;i<vertexCount;i++){
    const x=position[i*3],z=position[i*3+2],course=roadCoordinates(x,z);
    districtCoords.set([course[0],course[1],Math.abs(course[1])],i*3);
    uv.set([.5+x/side,.5-z/side],i*2);
  }
  geo.setAttribute('position',new THREE.BufferAttribute(position,3));
  geo.setAttribute('normal',new THREE.BufferAttribute(normal,3));
  geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  geo.setAttribute('districtCourse',new THREE.BufferAttribute(districtCoords,3));
  geo.setAttribute('roadWear',new THREE.BufferAttribute(exposure,1));
  geo.setAttribute('color',new THREE.BufferAttribute(colors,3));
  // A repeating, authored mineral-grain texture keeps close terrain from becoming
  // a flat sheet at operator eye height. Traversal and foliage stay preset-independent.
  const size=256,data=new Uint8Array(size*size*4),r=rng(33277);
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    if(x===0 && due())yield 'textures';
    const i=(z*size+x)*4, stria=Math.sin(x*TAU/size*9+Math.cos(z*TAU/size*5)*3);
    const q=Math.min(255,Math.max(160,228+(r()-.5)*31+stria*2.8-((x*19+z*53)%137===0?37:0)));data[i]=data[i+1]=data[i+2]=q;data[i+3]=255;
  }
  const tex=new THREE.DataTexture(data,size,size);tex.colorSpace=THREE.SRGBColorSpace;tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(83,83);
  tex.anisotropy=8;tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;
  return new THREE.Mesh(geo,new THREE.MeshLambertMaterial({vertexColors:true,map:tex}));
}
function* buildWorld(scene,options,due){
  if(options.software)return yield* buildFastWorld(scene,due,options);
  const root=new THREE.Group();root.name='Confluence';
  const rand=rng(184211), rr=(a,b)=>a+(b-a)*rand(),pick=a=>a[Math.floor(rand()*a.length)];
  const shapes={
    bottomFir:bottomFirBoughs(),needleFan:sprayGeometry(true),leafFan:sprayGeometry(false),roadSpruce:sprayGeometry(true,true),direSnag:direSnagGeometry(THREE),
    radiantKeeper:midTowerMesh(0),direKeeper:midTowerMesh(1),
    radiantLaneKeeper:midTowerMesh(0,true),direLaneKeeper:midTowerMesh(1,true),
    box:new THREE.BoxGeometry(1,1,1),pole:new THREE.CylinderGeometry(.5,.5,1,10),
    oct:new THREE.CylinderGeometry(.5,.5,1,8),fieldRock:rockMesh(0),fieldShard:rockMesh(1),fieldTrunk:new THREE.CylinderGeometry(.5,.5,1,20),taper:new THREE.CylinderGeometry(.36,.5,1,8),
    trunk:new THREE.CylinderGeometry(.32,.52,1,7,1,true), spire:new THREE.ConeGeometry(.5,1,7),
    roof:new THREE.ConeGeometry(.71,1,4,1,false,Math.PI/4), round:new THREE.IcosahedronGeometry(.5,1),
    rough:new THREE.IcosahedronGeometry(.52,0),leaf:new THREE.DodecahedronGeometry(.5,0),
    gem:crystalGeometry(), grass:plants(false),fern:plants(true),cattails:riverPlant(0),lilies:riverPlant(1),bambooA:bambooGeometry(0),bambooB:bambooGeometry(1),radiantMark:emblem(false),direMark:emblem(true),ring:new THREE.TorusGeometry(.46,.045,6,16),
    disc:new THREE.CylinderGeometry(.5,.5,1,20),shade:new THREE.CircleGeometry(.5,10).rotateX(-Math.PI/2)
  };
  const matte=new THREE.MeshLambertMaterial({flatShading:true}),gemMat=new THREE.MeshBasicMaterial({vertexColors:true}),glow=new THREE.MeshBasicMaterial(),shadowMat=new THREE.MeshBasicMaterial({color:0x342e2c,transparent:true,opacity:.14,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  const batches=new Map(),dynamic=new Map(),m=new THREE.Object3D(),color=new THREE.Color();
  const forest=new Map(),cellSize=37;
  let group=null,masonry=false,treeCell='',treeTint=null,crownRows=null,curated=false,shaftFinish='bark',firSeed=0;
  function add(shape,x,y,z,w,h,d,c,ry=0,rz=0,rx=0,material='matte'){
    // Consume the same seeded forest sequence for the other 7.42 props.
    if(curated && treeCell)return {mat:new THREE.Matrix4()};
    if(material==='matte' && (shape==='fern'||shape==='grass')){
      material='plant';h=Math.min(h,Math.max(.025,fieldAperture(x,z,Math.max(w,d)*.70)-y-.14));
    }
    if(material==='matte' && masonry)material='masonry';
    const vegetation=material==='matte'&&['leaf','round','rough','trunk','spire'].includes(shape)&&!group;
    const bucket=treeCell?'/forest/'+treeCell:(vegetation||material==='plant'||material==='cliff')?'/'+Math.floor(x/60)+','+Math.floor(z/60):'';
    if(treeCell && shape==='leaf')material='paintedLeaves';
    if((shape==='trunk'||shape==='direSnag') && material==='matte')material=treeCell?shaftFinish:'bark';
    const k=shape+'/'+material+bucket;if(!batches.has(k))batches.set(k,[]);
    m.position.set(x,y,z);m.rotation.set(rx,ry,rz,'YXZ');m.scale.set(w,h,d);m.updateMatrix();
    const row={mat:m.matrix.clone(),color:new THREE.Color(c),group};
    if(firSeed && (shape==='trunk'||shape==='fieldTrunk'||shape==='needleFan'||shape==='roadSpruce'||shape==='spire'||shape==='bottomFir'))row.firSeed=firSeed;
    if(treeCell && treeTint && material!=='shadow')row.color.multiply(treeTint);
    if(crownRows)crownRows.push(row);
    batches.get(k).push(row);
    return row;
  }
  const shaft=(shape,p,q,width,color,depth=width,twist=0)=>{
    const d=q.clone().sub(p),l=d.length(),mpos=p.clone().add(q).multiplyScalar(.5);
    const o=add(shape,mpos.x,mpos.y,mpos.z,width,l,depth,color);
    const rot=new THREE.Quaternion().setFromUnitVectors(v(0,1,0),d.normalize());
    if(twist)rot.multiply(new THREE.Quaternion().setFromAxisAngle(v(0,1,0),twist));
    o.mat.compose(mpos,rot,v(width,l,depth));
  };
  function shadow(x,z,r,s=1){add('shade',x,heightAt(x,z)+.036,z,r*2,.012,r*2*s,'#ffffff',0,0,0,'shadow');}
  const terrain=yield* makeTerrain(due,options.referencePaint!==false),loadedArt=[],art={};
  const fordSurvey={value:midFordSurvey()};
  const valley=yield* valleyLight(due);
  let disposed=false;
  const leafPaintReady={value:0},pinePaintReady={value:0};
  const materialURLs={
    leafPaint:new URL('../assets/materials/canopy-leaf-paint.webp',import.meta.url),
    pinePaint:new URL('../assets/materials/pine-boughs.webp',import.meta.url),
    understory:new URL('../assets/materials/understory.webp',import.meta.url),
    trail:new URL('../assets/materials/trail.webp',import.meta.url),
    masonry:new URL('../assets/materials/masonry.webp',import.meta.url),
    bark:new URL('../assets/materials/bark.webp',import.meta.url)
  };
  for(const [name,url] of Object.entries(materialURLs)){
    art[name]={value:terrain.material.map};
    if(typeof document==='undefined')continue;
    new THREE.TextureLoader().load(url.href,texture=>{
      if(disposed){texture.dispose();return;}
      texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=6;
      art[name].value=texture;loadedArt.push(texture);
      if(name==='leafPaint')leafPaintReady.value=1;
      if(name==='pinePaint')pinePaintReady.value=1;
    });
  }
  terrain.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,valley.uniforms);shader.uniforms.fordSurvey=fordSurvey;shader.uniforms.understory=art.understory;shader.uniforms.trail=art.trail;
    shader.vertexShader='attribute vec3 districtCourse; varying vec3 street; attribute float roadWear; varying float pathWear;varying vec3 groundPoint;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nstreet=districtCourse;pathWear=roadWear;groundPoint=position;');
    shader.fragmentShader=midCrossingPaint+sideRoadPaint+pitFloorPaint+siegeRoadPaint+valleyFloor+'\nvarying vec3 street; varying float pathWear;varying vec3 groundPoint;uniform sampler2D understory,trail;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 bank=texture2D(understory,groundPoint.xz*.58).rgb;
      vec3 track=texture2D(trail,groundPoint.xz*.43).rgb;
      diffuseColor.rgb *= .14+1.13*mix(bank,track,smoothstep(.04,.94,pathWear));
    `).replace('#include <color_fragment>', `
      #include <color_fragment>
      diffuseColor.rgb = paintMidCrossing(diffuseColor.rgb, groundPoint, track.r * 1.38);
      diffuseColor.rgb = paintSideRoad(diffuseColor.rgb,groundPoint,street,track.r*1.38);
      diffuseColor.rgb = paintPitFloor(diffuseColor.rgb,groundPoint,track.r*1.38);
      diffuseColor.rgb = paintSiegeRoad(diffuseColor.rgb,groundPoint,track.r*1.38);
      diffuseColor.rgb = lightValley(diffuseColor.rgb,groundPoint);
    `);
  };
  // Share the sampled vertex buffers across terrain tiles. Restrict each tile's
  // bounds to its indexed surface, so the GPU sees the sector ahead of the eye.
  const terrainGeo=terrain.geometry,cols=terrainGeo.userData.segments,rows=cols,vertices=terrainGeo.attributes.position;
  const tiles=[],tile=20,sample=new THREE.Vector3();
  for(let j=0;j<rows;j+=tile)for(let i=0;i<cols;i+=tile){
    if(due())yield 'terrain';
    const ex=Math.min(cols,i+tile),ez=Math.min(rows,j+tile),ix=[],bounds=new THREE.Box3();
    for(let zz=j;zz<=ez;zz++)for(let xx=i;xx<=ex;xx++){
      const k=zz*(cols+1)+xx;bounds.expandByPoint(sample.fromBufferAttribute(vertices,k));
      if(zz<ez&&xx<ex){const c=k+cols+1;ix.push(k,c,k+1,c,c+1,k+1);}
    }
    if(hasSouthWatcherBank(bounds.min.x,bounds.min.z,bounds.max.x,bounds.max.z)){
      for(let k=(cols+1)*(rows+1);k<vertices.count;k++){
        ix.push(k);bounds.expandByPoint(sample.fromBufferAttribute(vertices,k));
      }
    }
    tiles.push({indices:new Uint32Array(ix),box:bounds});
  }
  const ground=groundBatch(terrain,tiles,Math.ceil(cols/tile));
  // Draw opaque foreground cover before expensive terrain paint, then the
  // sky at .5. The depth test skips the ground hidden by trees and stone.
  for(const mesh of ground.meshes)mesh.renderOrder=.25;
  root.add(...ground.meshes);
  const grid={origin:vertices.getX(0),step:vertices.getX(1)-vertices.getX(0)};
  if(due())yield 'terrain';
  const ramps=yield* buildRampCorners(false,grid,due);root.add(ramps.root);
  if(due())yield 'ramps';
  const homes=yield* buildHomeSanctums(false,due);
  if(due())yield 'shrines';
  const basins=riverBasins();
  if(due())yield 'basins';
  const shoulders=midBankDressing(grid,basins.userData.bankMineral);
  if(due())yield 'river';
  const bends=laneLandmarks(shoulders.material);
  if(due())yield 'landmarks';
  const gateCourts=twinGateDistrict(false);
  if(due())yield 'gates';
  root.add(shoulders,...bends,homes,gateCourts,basins,outpostLandmarks());
  if(due())yield 'outposts';
  const sky=valleySky(valley);root.add(sky);
  const sun=new THREE.DirectionalLight('#ffdfac',2.45);sun.position.set(-58,83,-48);root.add(sun);
  const hemi=new THREE.HemisphereLight('#d4eaff','#777389',1.75);root.add(hemi);
  scene.fog=new THREE.FogExp2('#abc2c5',.0116);
  // A single water ribbon follows the same winding centre line as the banks.
  const waterVerts=[],ind=[],waterColors=[];
  for(let i=0;i<=200;i++){
    const k=-124+i*1.24,offset=2.3*Math.sin(2*k*.046)*.707;
    for(const w of [-1,1]){
      waterVerts.push(k-offset-w*5.4,-.28,k+offset+w*5.4);
      waterColors.push(.082,.34+.019*Math.sin(i*.23),.37);
    }
    if(i){const a=i*2;ind.push(a-2,a-1,a,a-1,a+1,a);}
  }
  const waterG=new THREE.BufferGeometry();waterG.setAttribute('position',new THREE.Float32BufferAttribute(waterVerts,3));waterG.setIndex(ind);waterG.computeVertexNormals();
  const drySites=LANDMARKS.filter(s=>s.kind==='pit'||s.kind==='chasm').map(s=>new THREE.Vector3(s.x,s.z,s.kind==='pit'?11.1:7.7));
  const waterM=new THREE.ShaderMaterial({side:THREE.FrontSide,transparent:true,depthWrite:false,uniforms:{...valley.uniforms,fordSurvey,forkTime:{value:0},drySites:{value:drySites}},vertexShader:`varying vec3 pos;void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 pos;uniform float forkTime;uniform vec3 drySites[4];
    ${northWaterPaint}
    ${midFordWater}
    ${valleyRiver}
    void main(){
      vec2 p=pos.xz;
      for(int i=0;i<4;i++){if(distance(p,drySites[i].xy)<drySites[i].z)discard;}
      vec3 eye=normalize(cameraPosition-pos);
      vec3 pool=paintNorthWater(vec3(.026,.172,.206),p,eye,forkTime);
      vec4 river=riverLight(pool,p,eye,forkTime);
      gl_FragColor=vec4(river.rgb*mix(vec3(1.),vec3(.32,.51,.81),valleyNight),river.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`});
  if(registration.REFERENCE){
    waterG.dispose();
    const waterPlane=new THREE.PlaneGeometry(228,228).rotateX(-Math.PI/2).translate(0,registration.WATER_HEIGHT,0);
    root.add(new THREE.Mesh(waterPlane,waterM));
  }else root.add(new THREE.Mesh(waterG,waterM));
  const palettes=[
    {stone:'#c5b79a',shade:'#8e8c75',edge:'#ded4b2',dark:'#435a56',roof:'#438c83',gold:'#cda95f',light:'#8ceac8',cloth:'#2b6563',gem:'#75e1bf'},
    {stone:'#736c6e',shade:'#524e55',edge:'#a0948c',dark:'#413e46',roof:'#6e4c49',gold:'#bc8869',light:'#ffab67',cloth:'#803c39',gem:'#ff925a'}
  ];
  function stack(x,y,z,levels,rot=0){for(const [shape,base,w,h,d,c] of levels)add(shape,x,y+base+h/2,z,w,h,d,c,rot);}
  function lamp(x,y,z,team,scale=1){
    const p=palettes[team],s=scale;
    stack(x,y,z,[['oct',0,.91*s,.22*s,.91*s,p.shade],['taper',.20*s,.43*s,1.25*s,.43*s,p.dark],['oct',1.42*s,.75*s,.16*s,.75*s,p.gold],['oct',1.57*s,.6*s,.15*s,.6*s,p.stone]]);
    add('gem',x,y+2.06*s,z,.48*s,.88*s,.48*s,p.light,0,0,0,'gem');
    for(let i=0;i<3;i++){const a=i*TAU/3;add('spire',x+Math.cos(a)*.24*s,y+1.94*s,z+Math.sin(a)*.24*s,.13*s,.7*s,.13*s,p.dark);}
  }
  function flag(x,y,z,team,scale=1,ang=0){
    const p=palettes[team],s=scale,c=Math.cos(ang),sn=Math.sin(ang);
    add('pole',x,y+2.25*s,z,.10*s,4.5*s,.10*s,p.gold);
    shaft('pole',v(x,y+4.24*s,z),v(x+c*1.52*s,y+4.24*s,z-sn*1.52*s),.08*s,p.gold);
    for(let k=0;k<6;k++){
      const dx=(k+.5)*.22*s+ .08*s,dz=.07*s*Math.sin(k*1.3),h=(1.73+.46*(1-Math.abs(2*k/5-1)))*s;
      add('box',x+c*dx+sn*dz,y+4.16*s-h/2,z-sn*dx+c*dz,.24*s,h,.045*s,k%2?p.cloth:team?'#864442':'#326f6b',ang);
      if(k>0&&k<5){const mark=.23*s*Math.abs(k-2.5);add('box',x+c*dx+sn*(dz+.026*s),y+3.63*s-mark,z-sn*dx+c*(dz+.026*s),.22*s,.14*s,.021*s,p.gold,ang);}
    }
    add('gem',x,y+4.58*s,z,.2*s,.42*s,.2*s,p.light,0,0,0,'gem');
  }
  for(const b of BUILDINGS){
    if(due())yield 'structures';
    const {x,z,team}=b,y=heightAt(x,z),p=palettes[team];
    shadow(x,z,b.type==='tower'?2.5:2.65);
    // Fallen ruins remain low dressing; the obstructing model is removed as a unit.
    add('oct',x,y+.04,z,3.48,.15,3.48,p.shade);
    group=b.id;masonry=true;
    if(b.type==='tower' && b.tier===1)add(b.lane==='mid'?(team?'direKeeper':'radiantKeeper'):(team?'direLaneKeeper':'radiantLaneKeeper'),x,y,z,1,1,1,'#ffffff',outerTurn(b),0,0,'sculpture');
    else {
      const name=innerShape(b);
      if(!shapes[name])shapes[name]=buildingMesh(innerFaces(b));
      add(name,x,y,z,1,1,1,'#ffffff',innerTurn(b),0,0,'innerStone');
    }
    group=null;masonry=false;
  }
  for(const o of OBSTACLES){
    if(due())yield 'forest';
    treeCell='';firSeed=0;
    const {x,y,z,h,r}=o,team=z<x?1:0,p=palettes[o.team??team];
    masonry=['pillar','core','wall'].includes(o.type);
    if(o.type==='defender-post'){
      const c=palettes[o.team];masonry=true;
      stack(x,y,z,[['oct',0,.85,.28,.85,c.shade],['oct',.28,.7,.16,.7,c.gold],['taper',.44,.61,1.68,.61,c.stone],['oct',2.12,.76,.23,.76,c.edge],['spire',2.35,.65,.69,.65,c.dark]]);
      add('gem',x,y+2.81,z,.25,.63,.25,c.gem,0,0,0,'gem');
    }
    if(o.type==='fence'){
      const c=palettes[o.team];masonry=true;
      const w=o.halfX*2,d=o.halfZ*2;
      stack(x,y,z,[['box',0,w+.04,.23,d+.04,c.shade],['box',.23,w,1.27,d,c.stone],['box',1.5,w+.06,.16,d+.06,c.edge]]);
      if(o.sourceNode%2===0)add('box',x,y+1.76,z,o.alongX?.43:.42,.32,o.alongX?.42:.43,c.shade);
    }
    if(o.type==='pillar'){
      stack(x,y,z,[['box',0,2.21,.55,2.21,p.shade],['box',.55,1.77,.26,1.77,p.edge],['taper',.81,1.65,3.8,1.65,p.stone],['oct',4.61,1.83,.36,1.83,p.gold],['oct',4.97,1.68,.5,1.68,p.dark],['roof',5.47,2.72,1.30,2.72,p.roof]]);
      add('spire',x,y+7.06,z,.3,1.11,.3,p.gold);shadow(x,z,1.5);
    }
    if(o.type==='core'){
      shadow(x,z,3);
      const s=SOCKETS[o.team];add('disc',s.x,heightAt(s.x,s.z)+.06,s.z,2.42,.12,2.42,p.gold);add('disc',s.x,heightAt(s.x,s.z)+.13,s.z,2,.05,2,p.dark);
      add('ring',s.x,heightAt(s.x,s.z)+.18,s.z,1.36,1.36,1.36,p.light,0,0,Math.PI/2,'glow');
    }
    // The registered Mid timber is drawn in the shared riverbank batch.
    if(o.type==='cliff'){
      const previousTone=pick(o.site==='chasm'?['#615261','#756b75','#585865','#756c79']:['#7b7867','#8a806b','#7d7d72','#81756b']);
      add(o.site==='chasm'?'fieldShard':'fieldRock',x,y+h*.5,z,r*2,h,r*2,o.site==='chasm'?previousTone:pitStoneTone(o),o.yaw,0,0,'cliff');
      if(o.index%3===0){
        const ang=o.yaw,xx=x+Math.cos(ang)*r*.99,zz=z+Math.sin(ang)*r*.99;
        add('gem',xx,y+h*.61,zz,r*.40,h*.44,.018,o.site==='pit'?'#9c8d79':'#aa93db',Math.PI*.5-ang);
      }
    }
    if(o.type==='wall'){
      const ww=o.halfX*2,dd=o.halfZ*2;
      stack(x,y,z,[['box',0,ww+.19,.32,dd+.19,p.shade],['box',.32,ww,1.72,dd,p.stone],['box',2.04,ww+.15,.20,dd+.15,p.edge]]);
      for(let i=-1;i<=1;i++)add('box',x+(o.axis?0:i*1.41),y+2.46,z+(o.axis?i*1.41:0),o.axis?1.26:.69,.46,o.axis?.69:1.26,p.shade);
      if(o.id.endsWith('4')||o.id.endsWith('8'))flag(x,y+2.24,z,o.team,.65);
    }
    if(o.type==='rock'){add('leaf',x,y+h*.45,z,r*2,h*1.13,r*1.92,pick(team?['#746b66','#625c60','#817775']:['#8a9181','#718575','#9b9c83']),x*.37,.15,.12);shadow(x,z,r*1.15);}
    if(o.type!=='tree')continue;
    treeCell=Math.floor(x/cellSize)+','+Math.floor(z/cellSize);
    if(!forest.has(treeCell))forest.set(treeCell,{sites:[],full:[],near:null});
    curated=rampTree(o);
    if(!curated)forest.get(treeCell).sites.push(o);
    const art=treeArt(o),bark=art.bark,evergreen=art.pine,dead=art.bare;
    firSeed=bottomFirSeed(o,art);
    const direStand=art.dire && direRoadStand(x,z) && !fieldBark(o);
    shaftFinish=direStand?'direTimber':southernWood(x,z)?(art.pine?'southernPine':'southernOak'):'bark';
    const verge=campWood(x,z) && !fieldBark(o);
    treeTint=color.fromArray(art.tint);
    if(fieldBark(o)){
      const cell=treeCell;treeCell='';
      add('fieldTrunk',x,y+(h-.25)*.5,z,r*2,h+.25,r*2,bark,art.yaw,0,0,shaftFinish);treeCell=cell;
    }
    const distantSparse=o.registered && o.seed%3!==0;
    shadow(x,z,dead?1.4:2.58,.85);
    if(art.bamboo){
      const spread=h*(.56+.5*art.scale),floor=crownFloor(o);
      if(floor && !fieldBark(o))add('fieldTrunk',x,y+floor*.5,z,r*2,floor,r*2,bark,art.yaw,0,0,shaftFinish);
      add(art.model.endsWith('02')?'bambooB':'bambooA',x,y+floor,z,spread,h-floor,spread,'#ffffff',art.yaw,0,0,'grove');continue;
    }
    const floor=crownFloor(o),trunkLength=floor+(h-floor)*.62;
    if(!exposedBark(o))add(floor?'fieldTrunk':'trunk',x,y+trunkLength*(floor?.5:.47),z,r*2,trunkLength,r*2,bark,art.yaw,0,0,shaftFinish);
    if(floor)crownRows=[];
    for(let j=0;j<(distantSparse?2:dead?4:3);j++){
      const a=-art.yaw+j*2.18,c=Math.cos(a),s=Math.sin(a),extent=(j===0?.37:1)*h*rr(.16,.29)*(.56+.5*art.scale);
      const start=v(x,y+h*rr(.32,.48),z),end=v(x+c*extent,y+h*(j===0?.97:rr(.60,.89)),z+s*extent);
      shaft('trunk',start,end,r*rr(.60,1.0),bark);
      if(dead){
        const tip=v(end.x+c*.18,end.y+rr(.8,2.1),end.z-s*.55),spur=v(end.x-s*.76,end.y+.55,end.z+c*.76);
        if(direStand && start.y+(end.y-start.y)*.65>y+2.65){
          const diameter=r*(.86+.08*((o.seed+j)%4));
          shaft('direSnag',end,tip,diameter,bark,diameter,art.yaw+j*2.18);
          shaft('spire',start.clone().lerp(end,.65),spur,r*.48,bark);
         }else brokenBoughs(start,end,o.seed,j,r,bark,shaft,tip,spur);
      }else if(evergreen){
        const road=isRoadPine(o);
        const lower=road&&end.y-y-2.38>2.55,upper=road&&end.y-y-.96>2.55;
        const lowerShape=bottomFirCrown(o,end.y-y-2.38)?'bottomFir':lower?'roadSpruce':'needleFan';
        const upperShape=bottomFirCrown(o,end.y-y-.96)?'bottomFir':upper?'roadSpruce':'needleFan';
        add(lowerShape,end.x,end.y-.64,end.z,3.6,3.48,3.52,pick(['#416e56','#50795b','#688661']),a,0,0,'spray');
        add(upperShape,end.x,end.y+.51,end.z,2.35,2.94,2.32,'#68916a',a+.32,0,0,'spray');
      }else{
        const broad=h*.39*(.56+.5*art.scale);
        const leaves=art.dire?['#b76a47','#985046','#89454a','#c8824c']:['#678d56','#84a449','#4a804f','#a7b563','#5c9658','#719450'];
        const tier=verge && j===0 ? 1-(o.seed%4)*.066 : 1;
        add('leafFan',end.x,y+(end.y-y)*tier,end.z,broad,rr(.52,.80)*broad,broad*.89,pick(leaves),a,.22,.11,'spray');
        add('leafFan',end.x-.43,y+(end.y-y)*tier+broad*.18,end.z-.2,broad*.63,broad*.44,broad*.65,pick(leaves),a+.5,.11,0,'spray');
        for(let l=0;l<(distantSparse?0:3);l++){
          const ang=a+l*2.13,dist=broad*.33;
          add('leafFan',end.x+Math.cos(ang)*dist,end.y+rr(-.35,.35),end.z+Math.sin(ang)*dist,broad*.46,broad*.39,broad*.45,pick(leaves),ang,.28,0,'spray');
        }

      }
    }
    if(crownRows){
      const scale=(h-floor)/h,transform=new THREE.Matrix4().makeScale(1,scale,1);
      transform.setPosition(0,y+floor-y*scale,0);
      for(const row of crownRows)row.mat.premultiply(transform);
      crownRows=null;
    }
    if(!dead&&!distantSparse&&rand()<.46){
      for(let k=0;k<2;k++){
        const u=x+rr(-1.2,1.2),lift=rr(.20,.48),w=z+rr(-1.2,1.2);
        const width=rr(1,1.75),ht=rr(.63,1.04),depth=rr(1,1.9),tone=pick(['#647b4a','#8e9559','#707f58']),yaw=rr(0,6);
        const ceiling=fieldAperture(u,w,Math.max(width,depth)*.70);
        const ground=Number.isFinite(ceiling)?heightAt(u,w):y;
        const scale=Math.max(.025,Math.min(1,(ceiling-ground-.13)/(lift+ht*.65)));
        add('leaf',u,ground+lift*scale,w,width,ht*scale,depth,tone,yaw);
      }
    }
  }
  treeCell='';masonry=false;curated=false;firSeed=0;
  // Ruined retaining arches frame the rim gates. The centre and exits stay clear.
  for(const s of LANDMARKS){
    if(due())yield 'field';
    const {x,z,kind}=s,y=heightAt(x,z),team=z<x?1:0,p=palettes[team],a=kind==='gate'?Math.PI*.25:0;
    if(kind==='outpost'||kind==='lotus'||s.id==='rune-top')continue;
    if(kind==='gate'){
      for(const sign of [-1,1]){
        const u=x+sign*3.15;
        stack(u,y,z,[['oct',0,2.5,.52,2.5,p.shade],['taper',.52,1.72,4.27,1.72,p.stone],['oct',4.79,2.1,.31,2.1,p.gold],['spire',5.1,1.6,1.84,1.6,p.edge]]);
        shaft('box',v(u,y+4.1,z),v(x+sign*.32,y+6.65,z),.94,p.stone);
        shaft('box',v(u,y+4.72,z),v(x+sign*.32,y+7.18,z),.41,p.gold);
      }
      add('gem',x,y+6.69,z,1.07,2.34,1.07,'#8ddcd9',a,0,0,'gem');
      add('ring',x,y+.11,z,4.7,4.7,4.7,p.gold,0,0,Math.PI/2);
      continue;
    }
    if(kind==='pit'||kind==='chasm'){
      if(registration.REFERENCE){
        // Shale fragments gather around the active arena. Walkable centre
        // stones sit flush with the measured bed and leave the approaches clear.
        const rngSite=rng(Math.round((x+115)*742+z));
        for(let j=0;j<23;j++){
          const a=rngSite()*TAU,r=2.1+rngSite()*3.2,u=x+Math.cos(a)*r,w=z+Math.sin(a)*r;
          add('rough',u,heightAt(u,w)+.04,w,.22+rngSite()*.39,.08+rngSite()*.11,.23+rngSite()*.50,kind==='pit'?'#756e60':'#787084',a);
        }
      }
      // Pit lips and return-damage cover are shared obstacles, rendered above.
      continue;

    }
    if(kind==='camp'){
      if(mediumCampFloor(s,(u,w,length,width,rise,yaw,color)=>{
        add('rough',u,heightAt(u,w)+rise*.25,w,length,rise,width,color,yaw);
      }))continue;
      if(s.tier==='small'){
        // Keep the frog's feet and real supply crate on the surveyed terrain.
        for(let i=0;i<4;i++){
          const a=1.7+i*1.84,u=x+2.7*Math.cos(a),w=z+2.4*Math.sin(a);
          add('rough',u,heightAt(u,w)+.018,w,.48+i*.041,.13,.37,i%2?'#6c7560':'#796f60',a);
        }
        continue;
      }
      for(let j=0;j<6;j++){
        const a=j*TAU/6,u=x+Math.cos(a)*.7,w=z+Math.sin(a)*.7;
        const h=Math.min(.43,Math.max(.055,(fieldAperture(u,w,.39)-y-.12)*.8));
        add('rough',u,y+h*.40,w,.51,h,.49,'#79786b',a);
      }
      add('spire',x,y+.36,z,.59,.73,.59,'#ffb168',0,0,0,'glow');
      add('box',x+2.2,y+.4,z-.8,1.2,.8,.8,'#8d704c',.22);
      if(s.tier==='ancient')add('gem',x-2.4,y+1.12,z+2.6,1.8,3.5,1.6,'#97a7ac');
      continue;
    }
    if(kind==='shop'){
      marketRelief(root,THREE,x,y+.59,z);
      stack(x,y,z,[['box',0,3.48,.16,3.01,p.shade],['box',.16,3.22,.87,1.18,'#8d7355']]);
      for(const dx of [-1.4,1.4])for(const dz of [-1,1])add('pole',x+dx,y+1.5,z+dz,.15,3,.15,'#665747');
      add('roof',x,y+3.0,z,3.96,1.2,3.26,p.cloth);flag(x+2.15,y,z,team,.64);
      for(let i=0;i<5;i++)add('gem',x-1+i*.5,y+1.22,z,.3,.49,.3,i%2?p.light:p.gold);
    } else if(kind==='watcher'||kind==='shrine'){
      const scale=kind==='watcher'?.58:1.04;
      stack(x,y,z,[['oct',0,2.22*scale,.28,2.22*scale,p.shade],['taper',.28,1.48*scale,2.38*scale,1.48*scale,p.stone],['oct',.28+2.38*scale,1.72*scale,.31,1.72*scale,p.gold]]);
      add('ring',x,y+3.45*scale,z,1.77*scale,1.77*scale,1.77*scale,p.gold,.6);
    }else if(kind==='bounty'){
      supplyTray((u,v,w,width,height,depth,color)=>add('box',x+u,y+v,z+w,width,height,depth,color));
    }else add('oct',x,y+.09,z,1.86,.21,1.86,kind==='rune'?'#7daca2':p.gold);
  }
  const fountainWaterTime={value:0};
  for(const [team,s] of FOUNTAINS.entries()){
    const {x,z}=s,y=heightAt(x,z),p=palettes[team],sign=team?-1:1;
    root.add(fountainPavement(s,p,team,.42,()=>pick([p.stone,p.shade,p.edge,p.stone]),fountainWaterTime));
    add(team?'direMark':'radiantMark',x,y+.078,z,1.75,1.8,.35,team?'#a47f66':'#a99d76',team?Math.PI*.78:-.78,0,-Math.PI/2);


  }
  // Chipped pavers break up paths. Reserve the broad swept silhouette of lane
  // roads and expose moss and dirt between individual stones.
  for(const path of PATHS.filter(p=>p.kind==='lane')){
    if(due())yield 'roads';
    for(let i=1;i<path.points.length;i++){
      const a=path.points[i-1],b=path.points[i],dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
      for(let t=0;t<l;t+=rr(1.0,1.8)){
        const f=t/l,cx=a.x+dx*f,cz=a.z+dz*f,baseNear=Math.min(...SOCKETS.map(s=>Math.hypot(cx-s.x,cz-s.z)));
        for(let k=-2;k<=2;k++){
          if(rand()<(baseNear<25?.13:.61))continue;
          const off=k*1.02+rr(-.23,.23),x=cx+off*dz/l,z=cz-off*dx/l,y=heightAt(x,z);
          if(Math.abs(riverDistance(x,z))<8)continue;
          const h=rr(.045,.12);
          const slopeX=(heightAt(x+.1,z)-heightAt(x-.1,z))*5,slopeZ=(heightAt(x,z+.1)-heightAt(x,z-.1))*5;
          const stone=pick(z>x?['#b4af94','#acaa8e','#c0b99d','#a9aa8d']:['#96918a','#a1998e','#948e88','#9c958d']);
          const finish=onRadiantApproach(x,z)?'approachFlag':'matte';
          const paver=add('box',x,y+h*.25,z,rr(.71,1.03),h,rr(.72,1.21),stone,yaw+rr(-.19,.19),0,0,finish);
          const normal=v(-slopeX,1,-slopeZ).normalize(),q=new THREE.Quaternion().setFromUnitVectors(v(0,1,0),normal);
          q.multiply(new THREE.Quaternion().setFromAxisAngle(v(0,1,0),yaw+rr(-.14,.14)));
          m.matrix.copy(paver.mat).decompose(m.position,m.quaternion,m.scale);paver.mat.compose(m.position,q,m.scale);
          const along=x*.775-z*.632,across=x*.632+z*.775;
          if((along>-24 && along<18 && Math.abs(across)<3.7)||looseDireLandingFlag(along,across)||Math.abs(roadCoordinates(x,z)[1])<3.7||onSiegeRoad(x,z))paver.mat.makeScale(0,0,0);
        }
      }
    }
  }
  // Ground clutter clusters at roots and ramp shoulders, preserving crouched
  // sightlines. Fronds have a midrib and paired leaflets with a single material.
  for(const o of OBSTACLES){
    if(due())yield 'forest';
    if(!['tree','rock','wall','pillar','core','cliff'].includes(o.type) || (o.registered && o.seed%3))continue;
    const green=o.z>o.x,architecture=['wall','pillar','core'].includes(o.type);
    for(let j=0;j<(architecture?6:3);j++){
      const a=rr(0,TAU),extent=o.r+rr(.27,1.79),x=o.x+extent*Math.cos(a),z=o.z+extent*Math.sin(a),y=heightAt(x,z);
      if(roadDistance(x,z,true)<3.9)continue;
      const type=rand()<(green?.50:.17)?'fern':'grass',size=rr(.64,1.42);
      const tone=green?pick(['#759452','#829d61','#526e4b','#607b50','#8aa16a']):pick(['#89805e','#7d7664','#6a715f','#9b8a6b']);
      add(type,x,y+.017,z,size,size,size,tone,a);
      if(j===0&&green && rand()<.26)for(let f=0;f<3;f++){
        const u=x+rr(-.24,.24),w=z+rr(-.24,.24),h=rr(.12,.35);
        add('grass',u,y,w,.51,h*2.7,.50,'#749264',a);
        add('rough',u,y+h,w,.10,.07,.11,pick(['#e0c18d','#cec3c0','#d6c892']),a);
      }
    }
  }
  for(const [team,socket] of SOCKETS.entries())for(let i=0;i<135;i++){
    if(due())yield 'roads';
    const a=rr(0,TAU),r=rr(6,25),x=socket.x+Math.cos(a)*r,z=socket.z+Math.sin(a)*r,y=heightAt(x,z);
    if(roadDistance(x,z,true)<2.8 || Math.hypot(x-FOUNTAINS[team].x,z-FOUNTAINS[team].z)<6.5 || Math.abs(x)>LIMIT||Math.abs(z)>LIMIT)continue;
    if(i%4===0){
      add('grass',x,y+.015,z,1.4,rr(.6,1.3),1.2,team?'#89826c':'#85936a',a);
    }else{
      for(let k=0;k<3;k++)add('rough',x+rr(-.45,.45),y+.034,z+rr(-.42,.42),rr(.1,.60),rr(.055,.15),rr(.12,.54),pick(team?['#908782','#7d776e']:['#a7a58e','#aba68e','#9d9f85']),a);
    }
  }
  // Tall gateposts and pennants distinguish each entrance when seen from the road.
  for(const [team] of FOUNTAINS.entries())for(const line of Object.values(LANES)){
    const pts=team?[...line].reverse():line,a=pts[1],b=pts[2],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
    for(const sign of [-1,1]){
      const x=a.x+sign*5.8*dz/len,z=a.z-sign*5.8*dx/len;
      if(sign===-1)lamp(x,heightAt(x,z),z,team,1.08);
    }
  }
  for(const [x,z] of [[-26,16],[-15,25],[14,-20],[21,-12]]){
    let u=x,w=z;
    if(fieldAperture(x,z,.64)<heightAt(x,z)+2.70){
      for(let i=0;i<16;i++){
        const a=i*TAU/16,xx=x+1.5*Math.cos(a),zz=z+1.5*Math.sin(a);
        if(fieldAperture(xx,zz,.65)>heightAt(xx,zz)+2.70){u=xx;w=zz;break;}
      }
    }
    lamp(u,heightAt(u,w),w,w<u?1:0,1.16);
  }
  // The tree line sits in front of the three ranges in the shared sky.
  for(let i=0;i<670;i++){
    if(due())yield 'horizon';
    const a=i*TAU/670,l=rr(LIMIT+13,LIMIT+48)/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a))),x=Math.cos(a)*l,z=Math.sin(a)*l,h=rr(4.3,9.5),base=2+Math.sin(a*11)*1.3;
    add('trunk',x,base+h*.42,z,.68,h*.78,.68,'#635f54',a);
    const width=rr(2.55,5.1);
    if((x>z&&rand()<.55)||rand()<.49){
      add('spire',x,base+h*.69,z,width,h*.81,width,'#627e6d',a);
      add('spire',x,base+h*.89,z,width*.67,h*.56,width*.67,'#77907b',a+.2);
    }else add('leaf',x,base+h*.77,z,width*1.36,h*.48,width,pick(['#879671','#7f9175','#768c72','#86977a']),a);
  }
  for(let i=0;i<7;i++){
    const a=i*TAU/7+.31,u=Math.cos(a)*165,w=Math.sin(a)*165,p=palettes[u>w?1:0],size=rr(.78,1.14);
    // Narrow, broken watchspires rise through the tree silhouette.
    stack(u,0,w,[['rough',0,11*size,9*size,10*size,'#78847c'],['taper',7*size,3.53*size,4.6*size,3.53*size,p.shade],['oct',11.6*size,3.91*size,.52*size,3.91*size,p.edge],['taper',12.12*size,2.82*size,3.54*size,2.82*size,p.stone],['spire',15.66*size,2.73*size,4.93*size,2.73*size,p.roof]],a);
    for(let j=0;j<3;j++)add('spire',u+Math.cos(j*2.1)*1.5,11.2*size,w+Math.sin(j*2.1)*1.5,.78,2.2,.78,p.dark,a);
  }
  for(const s of watersideProps){
    if(oldFordFlag(s)||formerBendFlag(s))continue;
    if(due())yield 'river';
    const ground=heightAt(s.x,s.z);
    if(s.kind>=2){
      const lean=fieldAperture(s.x,s.z,.12)<ground+3.65;
      if(lean)crownRows=[];
      flag(s.x,ground,s.z,s.kind-2,s.kind===2?.82:.69,s.yaw);
      if(lean){
        const bend=new THREE.Matrix4().makeShear(0,0,0,.19,0,0);
        bend.elements[14]=-.19*ground;
        for(const row of crownRows)row.mat.premultiply(bend);
        crownRows=null;
      }
      continue;
    }
    const y=s.kind===1?Math.max(s.y,ground+.012,registration.WATER_HEIGHT+.017):Math.max(s.y,ground-.08);
    add(s.kind?'lilies':'cattails',s.x,y,s.z,1,1,1,'#ffffff',s.yaw,0,0,'plant');
  }
  const firFinish=firPlate();
  const timber=woodSurface(),stoneMat=matte.clone(),barkMat=matte.clone();
  // World-aligned mortar courses remain metrically consistent across tapered
  // buttresses and low ramparts. Mipmapped grain supplies local weathering.
  const grainTex=terrain.material.map;
  function weather(material,stone,bark=false){
    material.customProgramCacheKey=()=>stone?'stone-courses':bark?'bark-grain':'natural-grain';
    material.onBeforeCompile=shader=>{
      shader.uniforms.grainMap=stone?art.masonry:bark?art.bark:{value:grainTex};
      shader.vertexShader='varying vec3 landscapePoint;\n'+shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n landscapePoint=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;');
      shader.fragmentShader='varying vec3 landscapePoint; uniform sampler2D grainMap;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 face=abs(normalize(cross(dFdx(landscapePoint),dFdy(landscapePoint))));
        vec2 uv=face.y>max(face.x,face.z)?landscapePoint.xz:vec2(face.x>face.z?landscapePoint.z:landscapePoint.x,landscapePoint.y);
        float grit=texture2D(grainMap,uv*${stone?'0.47':bark?'vec2(1.05,.66)':'0.72'}).r;
        diffuseColor.rgb*=${(stone||bark)?'.14+grit*1.16':'.8+grit*.32'};
        ${stone?`float course=uv.y*2.35;float odd=mod(floor(course),2.);
          vec2 brick=vec2(uv.x*.72+odd*.5,course);
          vec2 edge=.5-abs(fract(brick)-.5);
          vec2 aa=fwidth(brick);
          float crease=min(smoothstep(.008,.008+max(.006,aa.x),edge.x),smoothstep(.017,.017+max(.007,aa.y),edge.y));
          diffuseColor.rgb*=.80+.20*crease;
          float patina=fract(sin(dot(floor(brick),vec2(17.13,51.71)))*4375.42);
          diffuseColor.rgb*=.93+.10*patina;`:''}
      `);
    };
  }
  weather(matte,false);weather(stoneMat,true);weather(barkMat,false,true);turnoutShaft(barkMat,timber);
  const plantMat=new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:true,flatShading:true});
  function leafMaterial(base){
    const material=base.clone();
    material.customProgramCacheKey=()=>'broadleaf-paint';
    material.onBeforeCompile=shader=>{
      shader.uniforms.leafPaint=art.leafPaint;shader.uniforms.leafPaintReady=leafPaintReady;
      shader.vertexShader='varying vec3 leafPoint;\n'+shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\nleafPoint=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;');
      shader.fragmentShader='varying vec3 leafPoint;uniform sampler2D leafPaint;uniform float leafPaintReady;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 leafUV=vec2(leafPoint.x*.40+leafPoint.z*.21,leafPoint.y*.45+leafPoint.z*.33-leafPoint.x*.16);
        float light=texture2D(leafPaint,leafUV).r;
        vec3 tint=mix(vec3(.36,.57,.66),vec3(1.54,1.47,1.12),light);
        diffuseColor.rgb*=mix(vec3(1.),tint,leafPaintReady);
      `);
    };
    return material;
  }
  const paintedLeaves=leafMaterial(matte);
  const paintedPine=pineMaterial(matte,art.pinePaint,pinePaintReady);
  woodlandCrown(paintedLeaves,timber,false);
  woodlandCrown(paintedPine,timber,true);
  const keeperPaint=outerMasonry(),keeperMat=plantMat.clone();
  keeperMat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,keeperPaint.uniforms);
    shader.vertexShader='varying vec2 facadeUV;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfacadeUV=uv;');
    shader.fragmentShader=outerStonePaint+'\nvarying vec2 facadeUV;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nif(facadeUV.y>=0.)diffuseColor.rgb=paintOuterStone(diffuseColor.rgb,facadeUV);');
  };
  const innerStone=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,flatShading:true});
  innerStone.onBeforeCompile=shader=>{
    shader.uniforms.carvingGrain=art.masonry;
    shader.vertexShader='varying vec3 carvePoint; varying vec3 carveNormal; varying vec3 carveTint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n carvePoint=position;carveNormal=normal;carveTint=color;');
    shader.fragmentShader='uniform sampler2D carvingGrain; varying vec3 carvePoint; varying vec3 carveNormal; varying vec3 carveTint;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 n=abs(normalize(carveNormal));
      vec2 uv=n.y>max(n.x,n.z)?carvePoint.xz:n.x>n.z?carvePoint.zy:carvePoint.xy;
      vec3 rock=texture2D(carvingGrain,uv*.63).rgb;
      float crystal=max(step(.53,carveTint.g)*step(.48,carveTint.b)*step(carveTint.r,.57),step(.76,carveTint.r)*step(carveTint.b,.16));
      float relief=clamp(.39+dot(rock,vec3(.36,.48,.16))*1.05+.14*(rock.g-rock.b),.60,1.34);
      diffuseColor.rgb*=mix(relief,1.,crystal*.9);
    `).replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance+=carveTint*crystal*.26;');
  };
  const cliffMat=new THREE.MeshLambertMaterial({flatShading:true,vertexColors:true});striatedStone(cliffMat,art.masonry);
  const materials={matte,spray:sprayMaterial(),direTimber:direBarkMaterial(barkMat),approachFlag:flagstoneMaterial(matte),paintedLeaves,innerStone,sculpture:keeperMat,cliff:cliffMat,bark:barkMat,southernPine:woodlandShaft(matte,timber,true),southernOak:woodlandShaft(matte,timber,false),plant:plantMat,grove:plantMat,masonry:stoneMat,gem:gemMat,glow,shadow:shadowMat};
  const details=[],distantCliffs=[rockMesh(0,true),rockMesh(1,true)],cliffMeshes=[];let vegetationDistance=56,lastDistance;
  const firFinishes=new Map(),staticGroups=new Map(),staticSources=[],staticDraws=[];
  for(const [k,rows] of batches){
    if(due())yield 'batches';
    const [shape,type,layer]=k.split('/');
    let finish=materials[type];
    if(layer==='forest' && (shape==='spire'||shape==='bottomFir'))finish=paintedPine;
    let geometry=shapes[shape];
    if(rows.some(r=>r.firSeed)){
      const stem=shape==='trunk'||shape==='fieldTrunk';
      if(!firFinishes.has(finish))firFinishes.set(finish,firMaterial(finish,firFinish,stem));
      finish=firFinishes.get(finish);geometry=firInstances(geometry,rows);
    }
    const mesh=new THREE.InstancedMesh(geometry,finish,rows.length);
    for(let i=0;i<rows.length;i++){
    if((i%128===0) && due())yield 'batches';
      const r=rows[i];mesh.setMatrixAt(i,r.mat);mesh.setColorAt(i,r.color);
      if(r.group){if(!dynamic.has(r.group))dynamic.set(r.group,[]);dynamic.get(r.group).push({mesh,i,matrix:r.mat});}
    }
    if(k.includes('/forest/'))forest.get(k.split('/').at(-1)).full.push(mesh);
    mesh.computeBoundingSphere();if(type==='cliff')cliffMeshes.push({mesh,near:mesh.geometry,far:distantCliffs[+(shape==='fieldShard')]});
    if(type==='plant')details.push(mesh);
    mesh.name=k;
    // Sources with building lifetime, changing LOD geometry, transparent
    // draw ordering or per-instance paint attributes need their own draw.
    // Field trunks overlap the surveyed ground-eye cylinders. Their sector
    // sort keeps the intended bark on that coincident surface.
    if(type==='cliff'||shape==='fieldTrunk'||finish.transparent||geometry.hasAttribute('firSeed')||rows.some(r=>r.group)){
      root.add(mesh);continue;
    }
    const key=geometry.id+'/'+finish.id;
    if(!staticGroups.has(key))staticGroups.set(key,[]);
    staticGroups.get(key).push(mesh);
  }
  for(const sources of staticGroups.values()){
    if(due())yield 'batches';
    if(sources.length===1&&sources[0].count<16){root.add(sources[0]);continue;}
    const batch=instanceBatch(sources);
    staticDraws.push(batch);staticSources.push(...sources);root.add(batch.mesh);
  }
  const farAtlas=canopyAtlas(),farMaterial=canopyMaterial(farAtlas,scene.fog.color,timber);
  const farBark=new THREE.MeshLambertMaterial({flatShading:true}),farTrunk=new THREE.CylinderGeometry(.32,.5,1,4,1,true);
  const sites=[];
  for(const [id,sector] of forest){
    if(due())yield 'forest';
    const [ix,iz]=id.split(',').map(Number);
    sector.x=(ix+.5)*cellSize;sector.z=(iz+.5)*cellSize;
    sector.first=sites.length;sites.push(...sector.sites);
  }
  const crownGeo=yield* canopyGeometry(sites,due),cards=new THREE.Mesh(crownGeo,farMaterial);
  cards.name='Distant crowns';cards.frustumCulled=false;root.add(cards);
  const crownIndex=crownGeo.index,originalIndex=crownIndex.array.slice(),indicesPerTree=originalIndex.length/sites.length;
  crownIndex.setUsage(THREE.DynamicDrawUsage);
  const trunks=new THREE.InstancedMesh(farTrunk,farBark,sites.length);trunks.name='Distant solid trunks';
  sites.forEach((o,i)=>{
    const art=treeArt(o),floor=crownFloor(o),ht=floor+(o.h-floor)*.50;m.position.set(o.x,o.y+ht*.50,o.z);m.rotation.set(0,art.yaw,0);m.scale.set(o.r*2,ht,o.r*2);
    if(exposedBark(o))m.scale.setScalar(0);
    m.updateMatrix();
    trunks.setMatrixAt(i,m.matrix);trunks.setColorAt(i,color.set(art.bark));
  });
  trunks.frustumCulled=false;root.add(trunks);
  const matrices=trunks.instanceMatrix.array.slice(),trunkColours=trunks.instanceColor.array.slice();
  trunks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);trunks.instanceColor.setUsage(THREE.DynamicDrawUsage);
  function updateForest(camera){
    let changed=false;
    for(const sector of forest.values()){
      const dx=Math.max(0,Math.abs(camera.position.x-sector.x)-cellSize*.5),dz=Math.max(0,Math.abs(camera.position.z-sector.z)-cellSize*.5);
      const near=dx*dx+dz*dz<(sector.near?48:42)**2;
      if(near!==sector.near){for(const mesh of sector.full)mesh.visible=near;sector.near=near;changed=true;}
    }
    if(!changed)return;
    let count=0;
    for(const {near,sites,first} of forest.values()){
      if(near)continue;
      const end=first+sites.length;
      crownIndex.array.set(originalIndex.subarray(first*indicesPerTree,end*indicesPerTree),count*indicesPerTree);
      trunks.instanceMatrix.array.set(matrices.subarray(first*16,end*16),count*16);
      trunks.instanceColor.array.set(trunkColours.subarray(first*3,end*3),count*3);
      count+=sites.length;
    }
    crownGeo.setDrawRange(0,count*indicesPerTree);trunks.count=count;
    for(const [attr,length] of [[crownIndex,count*indicesPerTree],[trunks.instanceMatrix,count*16],[trunks.instanceColor,count*3]]){
      attr.clearUpdateRanges();if(length)attr.addUpdateRange(0,length);attr.needsUpdate=true;
    }
  }
  // Shield status is shown as a seam around each structure. Exposed objectives
  // pulse warm. Intact shields keep a cool, restrained light.
  const seams=new THREE.InstancedMesh(shapes.ring,glow,BUILDINGS.length);
  const basemat=[],vis=new Map();
  for(let i=0;i<BUILDINGS.length;i++){
    const b=BUILDINGS[i],floor=heightAt(b.x,b.z);
    m.position.set(b.x,floor+(b.type==='tower'?2.27:1.25),b.z);
    m.rotation.set(Math.PI/2,0,0);m.scale.setScalar(b.type==='tower'?2.82:3.29);m.updateMatrix();basemat.push(m.matrix.clone());
    seams.setMatrixAt(i,m.matrix);seams.setColorAt(i,color.set('#86bdb7'));
  }
  seams.computeBoundingSphere();root.add(seams);
  const hiddenMatrix=new THREE.Matrix4().makeScale(0,0,0),dayFog=new THREE.Color('#abc2c5'),nightFog=new THREE.Color('#50658a');
  let prevNight=-1;
  const standing=new Uint8Array(BUILDINGS.length).fill(1);
  // The overhead eye queries the same masonry before the world draw.
  // A fallen tower must leave the index on that first frame. Only use
  // shield information later, from the rows approved for presentation.
  function setStructureLife(structures,drawSeams=false){
    for(let i=0;i<BUILDINGS.length;i++){
      const id=BUILDINGS[i].id;
      const s=structures?.[i]?.id===id?structures[i]:structures?.find(e=>e.id===id);
      const alive=Number.isFinite(s?.hp)&&s.hp<=0?0:1;
      if(standing[i]!==alive){
        standing[i]=alive;
        for(const r of dynamic.get(id)||[]){
          r.mesh.setMatrixAt(r.i,alive?r.matrix:hiddenMatrix);
          r.mesh.instanceMatrix.needsUpdate=true;
        }
      }
      if(!drawSeams)continue;
      const state=alive&&s?.shieldOpen?2:alive;
      if(vis.get(id)===state)continue;
      vis.set(id,state);
      seams.setMatrixAt(i,state?basemat[i]:hiddenMatrix);seams.instanceMatrix.needsUpdate=true;
      seams.setColorAt(i,color.set(state===2?'#ffbf51':'#86bdb7'));seams.instanceColor.needsUpdate=true;
    }
  }
  const gateFields=defenderFields(root),shutters=towerShutters(root,valley.projectShadows);
  const garden=yield* valleyGarden(root,valley,due);
  function update(time=0,camera,structures,sockets,team,reducedMotion=false){
    showLaneLandmarks(bends,camera);
    garden.update(time,reducedMotion);gateFields.update(time,team);shutters.update(time,structures,reducedMotion);
    const local=Math.max(0,time),cycle=Math.floor(local/300),blend=THREE.MathUtils.clamp(local%300/10,0,1);
    const night=cycle===0?0:cycle%2?blend:1-blend;
    if(camera){
      placeValleySky(sky,camera);
      const moved=ground.update(camera);
      ramps.update(camera);updateForest(camera);
      for(const {mesh,near,far} of cliffMeshes){
        const bound=mesh.boundingSphere;
        mesh.geometry=camera.position.distanceToSquared(bound.center)<(35+bound.radius)**2?near:far;
      }
      if(moved||lastDistance!==vegetationDistance){
        lastDistance=vegetationDistance;
        for(const mesh of details){
          const sphere=mesh.boundingSphere;
          mesh.visible=camera.position.distanceToSquared(sphere.center)<(sphere.radius+vegetationDistance)**2;
        }
        for(const batch of staticDraws)batch.update(ground.frustum);
      }
    }
    valley.uniforms.valleyNight.value=night;
    waterM.uniforms.forkTime.value=reducedMotion?0:local;
    if(night!==prevNight){
      scene.fog.color.copy(dayFog).lerp(nightFog,night);farMaterial.uniforms.tint.value.setRGB(1-.49*night,1-.41*night,1-.25*night);
      sun.intensity=2.45-night*1.19;hemi.intensity=1.75-night*.33;sun.color.set('#ffdfac').lerp(color.set('#aacaff'),night);
      hemi.color.set('#d4eaff').lerp(color.set('#c3d5ff'),night);prevNight=night;
    }
    if(structures)setStructureLife(structures,true);
  }
  function dispose(){
    homes.disposeAncients();fordSurvey.value.dispose();valley.dispose();garden.dispose();firFinish.dispose();timber.dispose();ramps.dispose();shutters.dispose();gateFields.dispose();keeperPaint.dispose();disposed=true;farAtlas.dispose();for(const tex of loadedArt)tex.dispose();scene.remove(root);const geometry=new Set([...Object.values(shapes),...distantCliffs]),materials=new Set();
    root.traverse(o=>{if(o.geometry)geometry.add(o.geometry);if(o.material)materials.add(o.material);if(o.isInstancedMesh)o.dispose();});
    for(const g of geometry)g.dispose();for(const m of materials){m.map?.dispose();m.dispose();}
  }
  function setQuality(preset){ramps.setQuality(preset);vegetationDistance=preset==='low'?22:56;}
  const frameCanopy=createCanopyWindow(paintedLeaves,paintedPine,materials.spray,farMaterial);
  attachTerrain(scene,root,sky);return {frameCanopy,update,dispose,setQuality,setStructureLife,updateAncients:homes.updateAncients,fountainWaterTime,groundArtSight:createGroundArtSight(root,staticSources)};
}

// Survey captures can build synchronously. In a match, mesh preparation shares
// the main thread with the lobby, manual, settings and the browser compositor.
export function createWorld(scene,options={}){
  const steps=buildWorld(scene,options,()=>false);
  let next=steps.next();
  while(!next.done)next=steps.next();
  return next.value;
}
export async function createWorldAsync(scene,options={}){
  let started=performance.now();
  const steps=buildWorld(scene,options,()=>performance.now()-started>=8);
  const timing={slices:0,cpuMs:0,maxSliceMs:0,phases:{},longestByPhase:{}};
  for(;;){
    started=performance.now();const next=steps.next(),cost=performance.now()-started;
    timing.slices++;timing.cpuMs+=cost;timing.maxSliceMs=Math.max(timing.maxSliceMs,cost);
    options.progress?.();
    const name=next.done?'finish':next.value;
    timing.phases[name]=(timing.phases[name]??0)+cost;
    timing.longestByPhase[name]=Math.max(timing.longestByPhase[name]??0,cost);
    if(next.done){next.value.construction=timing;return next.value;}
    if(globalThis.scheduler?.yield)await globalThis.scheduler.yield();
    else await new Promise(done=>setTimeout(done,0));
  }
}
