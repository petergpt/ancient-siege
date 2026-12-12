// The paired outposts share the round enclosure and oblique central axis seen in the
// registered overhead. The stone bearing and violet glass are eye-height interpretations.
import * as T from 'three';
import {heightAt, LANDMARKS} from '../game/map.js';

const tau = Math.PI * 2;

export function outpostLandmarks() {
  const group = new T.Group();
  group.name = 'Outpost bearings';
  const material = new T.MeshLambertMaterial({vertexColors:true, side:T.DoubleSide});
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float glass; varying float lightGlass;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n lightGlass=glass;');
    shader.fragmentShader = 'varying float lightGlass;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance+=diffuseColor.rgb*lightGlass;'
    );
  };

  for (const site of LANDMARKS.filter(s => s.kind === 'outpost')) {
    const west = site.x < 0;
    const stone = west ? ['#6e776b','#879184','#5a665d'] : ['#6e6477','#807b85','#544e60'];
    const bronze = west ? '#8c805d' : '#9b816b';
    const bronzeEdge = west ? '#baaa79' : '#bfa693';
    const iron = '#403e49';
    const glass = west ? ['#65699d','#9098bd','#b9c1da'] : ['#71659f','#9e8ec2','#cbc4df'];
    const xyz = [], rgb = [], brilliance = [], tone = new T.Color();
    function face(a,b,c,color,lit=0,shade=1) {
      tone.set(color).multiplyScalar(shade);
      for (const p of [a,b,c]) {
        xyz.push(...p);
        rgb.push(tone.r,tone.g,tone.b);
        brilliance.push(lit);
      }
    }
    function quad(a,b,c,d,color,lit=0,shade=1) {
      face(a,b,c,color,lit,shade);
      face(a,c,d,color,lit,shade);
    }
    const around = (a,r,y,s=0) => [r*Math.cos(a)-s*Math.sin(a),y,r*Math.sin(a)+s*Math.cos(a)];

    // Segmented foundation voussoirs with sloped noses, countersunk mortar and a
    // worn inner shoulder. Gaps terminate against the next course instead of the ground.
    function course(count,turn,y0,y1,r0,r1,tones) {
      for(let i=0;i<count;i++) {
        const a=turn+i*tau/count+.006, b=turn+(i+1)*tau/count-.006;
        const A=around(a,r0,y0),B=around(b,r0,y0),C=around(b,r1,y1-.035),D=around(a,r1,y1-.035);
        const E=around(a,r1-.035,y1),F=around(b,r1-.035,y1);
        const color=tones[i%tones.length];
        quad(A,D,C,B,color);
        quad(D,E,F,C,color,0,1.08);
        face(E,[0,y1,0],F,color,0,.97);
      }
    }
    course(12,.12,-.08,.18,1.12,1.15,[stone[2],stone[0],stone[2]]);
    course(12,.12+Math.PI/12,.16,.34,1.10,1.01,stone);
    course(10,.08,.32,.64,.75,.67,[iron,stone[2]]);
    course(10,.08,.62,.75,.68,.65,[bronze,stone[0],bronze]);
    course(8,.04,.72,1.67,.52,.36,[stone[0],stone[2],stone[0],stone[1]]);
    course(8,.04,1.64,1.82,.40,.54,[iron,bronze,stone[0]]);

    // The paired stone cheeks carry the pivots. Empty space between them leaves
    // the silhouette open behind the instrument at standing height.
    const bearing = west ? -.68 : -.83;
    for(let i=0;i<4;i++) {
      const a=bearing+i*Math.PI/2, tall=i%2===0;
      const profile=tall?[[.49,.35,.29,.18],[.53,.66,.24,.16],[.41,1.17,.16,.13],
        [.47,1.55,.14,.11],[.68,1.84,.13,.13],[.79,2.27,.13,.12],[.75,2.42,.11,.10]]:
        [[.54,.36,.28,.19],[.55,.57,.22,.16],[.49,.95,.14,.11],[.38,1.19,.07,.06]];
      const sides=6;
      const rings=profile.map(([r,y,half,depth]) => Array.from({length:sides},(_,j)=>{
        const t=(j+.5)*tau/sides;
        return around(a,r+depth*Math.cos(t),y,half*Math.sin(t));
      }));
      for(let j=1;j<rings.length;j++) for(let k=0;k<sides;k++) {
        const n=(k+1)%sides, ink=j===2?stone[2]:j>4?bronze:stone[k%3===0?1:0];
        quad(rings[j-1][k],rings[j][k],rings[j][n],rings[j-1][n],ink);
      }
      const top=profile.at(-1),last=rings.at(-1);
      for(let k=0;k<sides;k++)face(last[k],around(a,top[0],top[1]),last[(k+1)%sides],bronzeEdge);
    }

    // Inclinable armillary hoop. The continuous dark rear band and broken brass
    // front register as a metal channel. Two raised index shoes mark the hinge.
    function hoop(angle,tilt,inner,outer,halfWidth,start,end,count,color) {
      const at=(t,r,w)=>{
        const u=Math.cos(t)*r,v=Math.sin(t)*r;
        return around(angle,u,2.93+v*Math.cos(tilt)-w*Math.sin(tilt),v*Math.sin(tilt)+w*Math.cos(tilt));
      };
      for(let j=0;j<count;j++){
        const a=start+(end-start)*j/count,b=start+(end-start)*(j+1)/count;
        const top=[at(a,outer,halfWidth),at(b,outer,halfWidth),at(b,inner,halfWidth),at(a,inner,halfWidth)];
        const back=[at(a,outer,-halfWidth),at(b,outer,-halfWidth),at(b,inner,-halfWidth),at(a,inner,-halfWidth)];
        quad(...top,color);
        quad(back[3],back[2],back[1],back[0],color);
        quad(back[0],back[1],top[1],top[0],color,0,1.08);
        quad(top[3],top[2],back[2],back[3],color,0,.72);
      }
    }
    hoop(bearing,.33,.76,.88,.075,0,tau,26,iron);
    for(let i=0;i<6;i++){
      const start=i*tau/6+.035,end=(i+1)*tau/6-.035;
      hoop(bearing,.33,.80,.86,.081,start,end,4,i%3?bronze:bronzeEdge);
    }
    hoop(bearing+1.08,1.08,.49,.55,.038,0,tau,20,bronze);
    const facets=7;
    const prism=([r,y,off],i)=>around(bearing+.37+i*tau/facets,r,y,off);
    const crystal=[[.035,2.16,0],[.30,2.81,.018],[.34,3.08,.035],[.12,3.40,.035],[.012,3.58,.075]];
    for(let j=1;j<crystal.length;j++) for(let i=0;i<facets;i++) {
      const a=crystal[j-1],b=crystal[j],k=(i+1)%facets;
      quad(prism(a,i),prism(b,i),prism(b,k),prism(a,k),glass[(i+j)%3],.26);
    }

    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    g.setAttribute('glass',new T.Float32BufferAttribute(brilliance,1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mesh=new T.Mesh(g,material);
    mesh.name=site.id;
    mesh.position.set(site.x,heightAt(site.x,site.z),site.z);
    group.add(mesh);
  }
  return group;
}
