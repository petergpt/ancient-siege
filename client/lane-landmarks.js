// A call of "bells" or "herons" should identify the turn from either approach.
// The brackets attach directly to existing solid trunks. Everything that
// projects past the trunk is overhead. Nothing new stands in the road.
import * as T from 'three';
import {OBSTACLES} from '../game/map.js';

export const bends=[
  {name:'Top bells',top:true,x:-73.35,z:-65.17,trees:[[1879,.97,.25],[1807,-.52,-.85]]},
  {name:'Bottom herons',top:false,x:70.89,z:69.28,trees:[[296,-.82,-.57],[382,.65,.76]]}
];
export const formerBendFlag=s=>s.kind>=2&&bends.some(b=>Math.hypot(s.x-b.x,s.z-b.z)<7);
const tau=2*Math.PI,brass='#cf9147',gold='#ffdb80',bronze='#855127',iron='#372735';
const ivory='#ffefcd',shade='#8caeaf',teal='#147575',jade='#65dabc';

function ornament(tri,tree,dx,dz,top){
  // Local X points out from the tree, Z goes across the bracket.
  const length=Math.hypot(dx,dz);
  dx/=length;dz/=length;
  let offset=0;
  const at=(x,y,z=0)=>[tree.x+dx*(x+offset)-dz*z,tree.y+y,tree.z+dz*(x+offset)+dx*z];
  const face=(a,b,c,color,k=1,g=0)=>tri(at(...a),at(...b),at(...c),color,k,g);
  function quad(a,b,c,d,color,k=1,g=0){
    face(a,b,c,color,k,g);face(a,c,d,color,k,g);
  }
  // Turned metal, with hand-varied panels and a dark return inside the bell.
  function spin(x,z,rows,n=8){
    const p=(i,[y,r])=>[x+r*Math.cos(tau*i/n),y,z+r*Math.sin(tau*i/n)];
    for(let j=1;j<rows.length;j++){
      const a=rows[j-1],b=rows[j],[,,col,glow=0]=b;
      for(let i=0;i<n;i++){
        const k=.94+.16*Math.sin(i*2.7);
        if(a[1])face(p(i,a),p(i+1,a),p(i,b),col,k,glow);
        if(b[1])face(p(i,b),p(i+1,a),p(i+1,b),col,k,glow);
      }
    }
  }
  // A folded edge keeps the back of each carving readable on the reverse trip.
  function blade(path,light,dark,glow=0){
    let prev;
    for(let i=0;i<path.length;i++){
      const [x,y,z,r,d=r*.63]=path[i],a=path[Math.max(0,i-1)],b=path[Math.min(i+1,path.length-1)];
      const u=b[0]-a[0],v=b[1]-a[1],w=r/Math.hypot(u,v);
      const ring=[[x-v*w,y+u*w,z],[x,y,z+d],[x+v*w,y-u*w,z],[x,y,z-d]];
      if(prev)for(let j=0;j<4;j++){
        const m=(j+1)%4,c=j===0||j===3?light:dark;
        if(path[i-1][3])face(prev[j],prev[m],ring[j],c,1,glow);
        if(r)face(ring[j],prev[m],ring[m],c,1,glow);
      }
      prev=ring;
    }
  }
  function silk(x,y,z,len,width,drift){
    const p=(t,u)=>[x+drift*t*t+width*(u-.5),y-len*t-.19*u*t,
      z+.16*Math.sin(t*5+u*2)+.12*t];
    const hem=[0,.10,.54,.91,1];
    for(let i=1;i<hem.length;i++)for(let j=0;j<5;j++){
      const l=hem[i-1],r=hem[i],a=j/5,b=(j+1)/5;
      quad(p(a,l),p(a,r),p(b,r),p(b,l),i===1||i===4?brass:top?'#cf3925':teal,i===2?.86:1.1,.13);
    }
  }
  const y=top?5.35:3.55;
  // Distant trees shorten their trunk beneath a canopy card. A timber
  // backing inside the registered trunk keeps the iron bands attached.
  spin(0,0,[[2.48,tree.r*.75],[y+.13,tree.r*.83,'#513939',-2],[y+.15,0,bronze]]);
  for(const h of [y-.55,y])spin(0,0,[[h-.12,tree.r+.045],[h+.02,tree.r+.045,bronze],[h+.06,tree.r+.047,gold,.17]]);
  blade([[0,y-.63,0,.13],[.72,y-.22,0,.13],[1.21,y,0,0]],brass,bronze);
  blade([[-.19,y,0,.14],[1.84,y,0,.13],[2.46,y+.23,0,0]],top?'#8d4231':teal,iron);
  blade([[.06,y+.11,0,.026],[1.84,y+.11,0,.028],[2.47,y+.235,0,0]],gold,brass,.22);
  if(top){
    const x=1.91;
    // Tiered copper eaves turn upwards at the corners. Open space beneath
    // the lip separates the suspended clapper from the red streamers.
    spin(x,0,[[5.85,0],[5.65,.14,gold,.24],[5.36,.12,bronze],[5.00,.067,iron],
      [4.90,.31,brass],[4.77,.41,gold,.22],[4.16,.49,brass,-1],[3.99,.64,bronze,-1],
      [3.93,.72,gold,.48],[3.84,.72,brass],[3.84,.63,bronze],[4.15,.39,iron],[4.19,0,bronze]],12);
    spin(x,0,[[4.20,.044],[3.81,.054,bronze],[3.69,.135,'#ffab48',.72],[3.55,0,gold,.8]]);
    const roof=(i,r,h)=>[x+r*Math.cos(tau*i/8),h+(.18*(1-Math.abs(i%2-1)))*r*r,r*Math.sin(tau*i/8)];
    for(let i=0;i<8;i++){
      quad(roof(i,.06,6.23),roof(i+1,.06,6.23),roof(i+1,.62,5.68),roof(i,.62,5.68),'#68243a');
      quad(roof(i,.62,5.68),roof(i+1,.62,5.68),roof(i+1,1.16,5.44),roof(i,1.16,5.44),'#ad3731',i%2?.80:1);
      quad(roof(i,1.16,5.44),roof(i+1,1.16,5.44),roof(i+1,1.16,5.36),roof(i,1.16,5.36),gold,1,.22);
      // Seamed copper panels under the gilt eaves.
      const seam=(j,r,h)=>roof(j,r,h+.015);
      quad(seam(i,.08,6.23),seam(i+.035,.08,6.23),seam(i+.035,.62,5.68),seam(i,.62,5.68),brass);
      quad(seam(i,.62,5.68),seam(i+.035,.62,5.68),seam(i+.035,1.16,5.44),seam(i,1.16,5.44),brass);
      if(i%2){
        const a=roof(i,1.16,5.4);
        spin(a[0],a[2],[[a[1],.019],[a[1]-.36,.021,brass],[a[1]-.52,.075,gold,.34],[a[1]-.74,0,'#ec5428',.39]],4);
      }
      const a=tau*(i+.5)/8;
      const p=(h,w,r)=>[x+r*Math.cos(a+w),h,r*Math.sin(a+w)];
      quad(p(4.62,0,.51),p(4.41,.12,.51),p(4.27,0,.51),p(4.41,-.12,.51),gold,1,.45);
    }
    spin(x,0,[[5.63,.2],[6.17,.07,iron],[6.29,.14,brass],[6.68,0,gold,.25]]);
    silk(.58,5.29,.09,1.91,.39,-.27);
    silk(.85,5.29,-.09,1.49,.23,.17);
  }else{
    blade([[1.15,y,0,.13],[2.48,y,0,.14],[3.38,y+.21,0,0]],teal,iron);
    blade([[1.18,y+.13,0,.03],[2.48,y+.14,0,.03],[3.39,y+.22,0,0]],gold,brass,.24);
    blade([[.09,y-.56,0,.12],[1.54,y-.27,0,.12],[2.38,y,0,0]],brass,bronze);
    offset=1.01;
    // A long beak, S neck, and individually folded flight feathers make a
    // bird in silhouette, including when seen almost directly from above.
    blade([[.17,4.33,0,0],[1.04,4.07,0,.23],[1.54,4.14,0,.37,.32],[1.94,4.29,0,.22],
      [2.08,4.55,0,.13],[1.94,4.83,0,.11],[2.10,5.03,0,.14],[2.36,5.03,0,.075],[2.45,5,0,0]],ivory,shade,.30);
    blade([[2.31,5.03,0,.084],[3.14,4.99,0,0]],gold,brass,.27);
    blade([[2.27,5.14,0,.035],[2.02,5.16,0,.054],[1.53,5.29,0,0]],gold,brass,.24);
    blade([[1.55,3.57,0,.12],[1.54,4.09,0,.06]],gold,bronze);
    for(const sign of [-1,1]){
      face([2.18,5.09,sign*.105],[2.25,5.045,sign*.105],[2.17,5.01,sign*.105],iron);
      blade([[1.70,4.08,sign*.14,.23],[1.31,4.65,sign*.66,.25],[.78,4.97,sign*1.16,0]],teal,jade,.17);
      for(let i=0;i<5;i++){
        const a=i*.21;
        blade([[1.70-a*.47,4.12,sign*.18,.083],[1.44-a*.46,4.61-a*.38,sign*(.68+a*.24),.24],
          [1.31-a*.96,5.01-a*.65,sign*(1.15+a*.29),.19],[1.20-a*1.32,5.85-a*1.28,sign*(1.69+a*.22),0]],
          i===4?gold:ivory,i===4?brass:shade,.30);
      }
      blade([[1.61,4.1,sign*.13,.04],[1.17,3.93,sign*.39,.066],[.36,3.86,sign*.65,0]],gold,brass,.19);
      silk(.50,3.56,sign*.12,.51,.32,-.19);
    }
  }
}

export function laneLandmarks(material){
  return bends.map(b=>{
    const xyz=[],rgb=[],finish=[],color=new T.Color();
    const tri=(a,c,d,tone,k,g)=>{
      color.set(tone).multiplyScalar(k);
      for(const p of [a,c,d]){
        xyz.push(...p);rgb.push(color.r,color.g,color.b);finish.push(g);
      }
    };
    for(const [seed,x,z] of b.trees)ornament(tri,OBSTACLES.find(t=>t.type==='tree'&&t.seed===seed),x,z,b.top);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    g.setAttribute('finish',new T.Float32BufferAttribute(finish,1));
    g.computeVertexNormals();g.computeBoundingSphere();
    const mesh=new T.Mesh(g,material);mesh.name=b.name;return mesh;
  });
}


// A tall bracket can cover the road when viewed from the south. In the
// tactical camera the matching flush inlay carries the landmark on its own.
// The original ground-eye sight check still includes the suspended carvings.
export function showLaneLandmarks(meshes,camera){
  const visible=camera?.name!=='Local overhead camera';
  for(const mesh of meshes)mesh.visible=visible;
}
