// World meshes own fixed world-space geometry. Camera-relative sky, lights
// and every moving match actor keep their ordinary transform updates.
import * as THREE from 'three';
import {heightAt} from '../game/map.js';
import {attachCampGround} from './camp-ground.js';
import {bindDireRoad} from './dire-middle-road.js';
import {bindApproachSurface} from './radiant-approach.js';

export function attachTerrain(scene,root,sky){
  scene.add(root);
  root.updateWorldMatrix(true,true);
  const groundMaterials=new Set(),approachMaterials=new Set(),direMaterials=new Set();
  root.traverse(object=>{
    if(!object.isMesh||object===sky)return;
    if(object.name==='Ground tile'||object.name==='Terrain and fortifications')groundMaterials.add(object.material);
    if(object.material?.userData?.direTimber)direMaterials.add(object.material);
    if(object.material?.userData?.approachFlag)approachMaterials.add(object.material);
    object.matrixAutoUpdate=false;
    object.matrixWorldAutoUpdate=false;
  });
  for(const material of groundMaterials){attachCampGround(material);approachMaterials.add(material);direMaterials.add(material);}
  bindApproachSurface(approachMaterials);
  bindDireRoad(direMaterials);
}

// The plateau at the South Watcher ends at the junction of nav columns 188/189
// and rows 116/117. The broken beds turn with its two rejected shoulders.
const watcherX=1856/83, watcherZ=3264/83;
export function hasSouthWatcherBank(x0,z0,x1,z1) {
  return x0<=watcherX && watcherX<x1 && z0<=watcherZ && watcherZ<z1;
}

export function southWatcherBank(origin,step) {
  const positions=[],normals=[],colors=[];
  const normal=new THREE.Vector3(),edge=new THREE.Vector3(),color=new THREE.Color();
  const plateau=heightAt(watcherX,watcherZ);
  function triangle(a,b,c,tint,light=1,patina) {
    normal.subVectors(b,a).cross(edge.subVectors(c,a)).normalize();
    for(const v of [a,b,c]) {
      color.set(tint);
      if(patina){
        const wet=.5+.5*Math.sin(v.x*4.1-v.z*2.3+Math.sin(v.z*3.2));
        color.lerp(patina,.17+.45*wet);
      }
      color.multiplyScalar(light);
      positions.push(v.x,v.y,v.z);
      normals.push(normal.x,normal.y,normal.z);
      colors.push(color.r,color.g,color.b);
    }
  }

  // Ground tiles on all three grids use the same NE/SW diagonal. Bury the
  // lower skirt in the rendered triangles, including the distant Low grid.
  function floor(x,z) {
    const i=Math.floor((x-origin)/step),j=Math.floor((z-origin)/step);
    const a=origin+i*step,b=origin+j*step,u=(x-a)/step,v=(z-b)/step;
    const east=heightAt(a+step,b),south=heightAt(a,b+step);
    return u+v<=1 ? (1-u-v)*heightAt(a,b)+u*east+v*south
      : (u+v-1)*heightAt(a+step,b+step)+(1-u)*south+(1-v)*east;
  }

  // Each survey outline lists east, north and crown height from the lip.
  // Across the bedding a thin ochre wash gives way to a chipped, mossy cap.
  function bed(outline,cap,moss) {
    const count=outline.length;
    const centre=outline.reduce((sum,[e,n,h])=>sum.add(new THREE.Vector3(e,h,n)),new THREE.Vector3()).divideScalar(count);
    const rings=[[],[],[],[],[]];
    for(const [e,n,h] of outline) {
      const point=(scale,y)=>new THREE.Vector3(watcherX+centre.x+(e-centre.x)*scale,y,
        watcherZ-centre.z-(n-centre.z)*scale);
      const foot=point(1,0);
      foot.y=Math.min(floor(foot.x,foot.z),heightAt(foot.x,foot.z),plateau+h-.49)-.32;
      rings[0].push(foot);
      const seam=plateau+h-.30-.12*(n-centre.z)+.05*(e-centre.x);
      rings[1].push(point(.96,seam-.04));
      rings[2].push(point(.945,seam));
      rings[3].push(point(.955,plateau+h-.068));
      rings[4].push(point(.935,plateau+h));
    }
    const tones=['#63685d','#95866d','#7c8075','#a3a28c'];
    for(let row=0;row<tones.length;row++) {
      const lo=rings[row],hi=rings[row+1];
      for(let i=0;i<count;i++) {
        const j=(i+1)%count,shade=.92+.07*((2*i+row)%3);
        triangle(lo[i],lo[j],hi[j],tones[row],shade);
        triangle(lo[i],hi[j],hi[i],tones[row],shade);
      }
    }
    const ridge=new THREE.Vector3(watcherX+centre.x,plateau+centre.y+.024,watcherZ-centre.z);
    const patina=new THREE.Color(moss);
    for(let i=0;i<count;i++)
      triangle(rings[4][i],rings[4][(i+1)%count],ridge,cap,.975+.018*(i%3),patina);
  }

  // Broken bedding runs across the bank. A short notch in the high course
  // opens onto the far stair; the northwest plate follows the grid return.
  bed([[.18,.055,.54],[.46,.035,.61],[.735,.11,.70],[.764,.47,.81],
    [.72,.757,.96],[.43,.764,.95],[.30,.751,.77],[.19,.62,.72]],'#94968b','#778267');
  bed([[-.98,.36,.26],[-.73,.21,.48],[-.30,.22,.62],[-.023,.42,.69],
    [-.012,1.39,.65],[-.17,1.52,.66],[-.65,1.52,.61],[-.98,1.24,.49],
    [-1.13,.83,.33]],'#93978b','#738366');
  bed([[-.63,.09,.33],[-.34,.024,.54],[.005,.024,.59],[.34,.12,.58],
    [.37,.59,.68],[.235,.755,.72],[.054,.762,.92],[-.23,.76,.79],[-.49,.63,.61]],
    '#8e9184','#707d63');
  bed([[-2.12,.055,-.16],[-1.57,.025,.02],[-.93,.084,.25],[-.65,.28,.38],
    [-.69,.64,.37],[-1.15,.96,.24],[-1.78,.88,.06],[-2.21,.49,-.14]],'#8b9082','#6c795e');
  bed([[.037,-.78,-.08],[.25,-1.39,-.16],[.78,-1.52,-.09],[1.18,-1.18,-.01],
    [1.38,-.68,.17],[1.17,-.17,.28],[.725,-.06,.35],[.69,.13,.37],[.27,.15,.29],[.069,-.17,.12]],
    '#888e82','#65765e');
  return {positions,normals,colors};
}
