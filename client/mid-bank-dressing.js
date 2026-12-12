// Fixed scenery for the two ends of the Mid ford. Both renderers share
// one opaque draw, including the standards, masonry, plants and wet stones.
import * as T from 'three';
import {rng, WATER_HEIGHT, walkableGround, OBSTACLES} from '../game/map.js';
import {renderedHeight} from './ramp-corner.js';
import {fordPoint,fordStandards,dressStandard,dressTimber} from './ford-landmarks.js';

const chalk=['#bbb99c','#c1baa2','#b5b69a','#bbb28d','#a7ac91'];
const slate=['#817a81','#78757e','#747680','#898489','#7a767c'];
const tau=Math.PI*2;
function bankMaterial(mineral){
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true});
  if(!mineral)return material;
  // Share the basin's already-resident mineral plate. The standard's luminous
  // enamel uses vertex albedo and emits no light onto heroes or other geometry.
  material.onBeforeCompile=shader=>{
    shader.uniforms.bankRock=mineral;
    shader.vertexShader='attribute float finish;varying vec4 bankFace;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n bankFace=vec4(position,finish);');
    shader.fragmentShader='varying vec4 bankFace;uniform sampler2D bankRock;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
        #include <color_fragment>
        if(bankFace.w< -1.5){
          vec3 p=bankFace.xyz;
          vec3 grain=texture2D(bankRock,vec2((p.x+p.z)*1.62,p.y*.175)).rgb;
          float fiber=.73+.27*smoothstep(.25,.56,grain.r)+.78*(grain.b-.51);
          diffuseColor.rgb*=clamp(fiber,.60,1.30)*mix(vec3(.54,.60,.55),vec3(1.),smoothstep(1.55,2.1,p.y));
        }else if(bankFace.w<-.5){
          vec3 p=bankFace.xyz;
          vec3 n=abs(normalize(cross(dFdx(p),dFdy(p))));
          vec2 at=n.y>.57?p.xz:vec2(n.x>n.z?p.z:p.x,p.y);
          vec3 grit=texture2D(bankRock,mat2(.65,.27,-.27,.65)*at).rgb;
          float detail=dot(grit-vec3(.54,.5,.5),vec3(.76,-.32,.51));
          float wet=1.-smoothstep(.18,.55,p.y+grit.r*.17);
          diffuseColor.rgb*=clamp(1.+detail,.50,1.42)*mix(vec3(1.),vec3(.38,.54,.59),wet);
        }
      `).replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        totalEmissiveRadiance+=diffuseColor.rgb*max(0.,bankFace.w);
      `);
  };
  return material;
}

// Match the two differently tessellated terrain meshes at the joints. A
// shallow nosing catches light without changing the continuous walk slope.
function paveFlight(tri,ground,side,random){
  const dire=side>0,colors=dire?slate:chalk;
  const width=dire?3.28:3.41,centre=dire?-.86:-.10;
  const foot=dire?-.36:-5.54;
  for(let row=0;row<4;row++){
    const from=foot+side*row*.55,to=from+side*.545;
    let start=centre-width;
    while(start<centre+width-.05){
      const remaining=centre+width-start;
      const span=remaining<1.56?remaining:Math.min(remaining-.54,.78+random()*.80);
      const left=start+.009,right=start+span-.009;
      const nick=.03+.06*random(),corner=.04+.07*random();
      const shape=[[left+nick,0],[right-corner,0],[right,corner],[right,.94],[right-.077,1],[left+.07,1],[left,1-nick],[left,nick]];
      const middle=(left+right)*.5;
      const face=(s,t,lift)=>{
        const u=from+(to-from)*t;
        const level=ground(u,s);
        // At a convex crest a raised lip would hide eye-level rays grazing
        // the ramp. Seat it into the hill before it meets the upper course.
        const lip=1-T.MathUtils.smoothstep(level,.84,1.29);
        return fordPoint(u,s,level+lift*lip-.065*(1-lip));
      };
      const trim=shape.map(([s,t])=>face(s,t,.016+.061*(1-t)));
      const inner=shape.map(([s,t])=>face(s+(middle-s)*.055,t*.90+.05,.030+.064*(1-t)));
      const hub=face(middle,.5,.066);
      const tone=colors[Math.floor(random()*colors.length)],grain=.94+.12*random();
      for(let j=0;j<8;j++){
        const k=(j+1)%8;
        tri(inner[j],inner[k],hub,tone,grain);
        tri(trim[j],inner[j],inner[k],tone,j===0?1.23:.83);
        tri(trim[j],inner[k],trim[k],tone,j===0?1.16:.87);
        const flank=(j===6 && start===centre-width)||(j===2 && remaining===span);
        if(j!==0 && j!==7 && !flank)continue;
        // Bury each rim to avoid daylight between adjacent rendered triangles.
        const a=trim[j],b=trim[k],u=[a[0],a[1]-.24,a[2]],v=[b[0],b[1]-.24,b[2]];
        tri(u,v,a,tone,.43);tri(v,b,a,tone,.62);
      }
      start+=span;
    }
  }
}

// Round river shingle, chipped stone shelves and splayed marginal plants
// follow the actual water contour. Large masses sit on impassable ground.
function dressShore(tri,ground,side,sign,random,low){
  const dire=side>0,colors=dire?slate:chalk;
  const start=dire?(sign<0?5.95:2.98):(sign<0?4.27:3.89);
  const stone=(u,v,rad,depth,y,top,large)=>{
    const tone=colors[Math.floor(random()*5)],count=large?6:4,phase=random()*tau;
    const foot=[],rim=[],cap=fordPoint(u-.06*rad,v-.14*depth,top+.11*rad);
    for(let i=0;i<count;i++){
      const a=i*tau/count+phase,k=.80+.26*random(),du=Math.cos(a)*rad*k,dv=Math.sin(a)*depth*k;
      foot.push(fordPoint(u+du,v+dv,y-.08));
      rim.push(fordPoint(u+du*.84+side*.07*rad,v+dv*.89,top-rad*(.06+random()*.21)));
    }
    for(let i=0;i<count;i++){
      const j=(i+1)%count;
      const lower=.44+.16*random(),edge=.55+.20*random(),light=(dire?.74:.80)+random()*.21;
      if(rad<.28){
        // Small stones are mostly submerged. One worn face reaches from
        // the buried edge to the crown on each side.
        tri(foot[i],foot[j],cap,tone,light);
      }else{
        tri(foot[i],foot[j],rim[j],tone,lower);
        tri(foot[i],rim[j],rim[i],tone,edge);
        tri(rim[i],rim[j],cap,tone,light);
      }
    }
  };
  const tufts=(u,v,y,wet)=>{
    const tint=dire?['#8d5238','#c18043','#ad843e','#775143']:['#658547','#87a853','#a5b657','#43683d'];
    for(let i=0;i<(low?6:11);i++){
      const a=random()*tau,r=.15+random()*.33,h=(wet?.27:.15)+random()*(wet?.39:.25);
      const dx=Math.cos(a),dz=Math.sin(a),w=.026+.023*random(),x=u+dx*r*.15,z=v+dz*r*.15;
      const root=fordPoint(x,z,y-.08),base=fordPoint(x+dx*r*.38,z+dz*r*.38,y+h*.65);
      const p=fordPoint(x+dx*r*.38-dz*w,z+dz*r*.38+dx*w,y+h*.55);
      const tip=fordPoint(x+dx*r,z+dz*r,y+h*(.60+random()*.48));
      if(i%3!==0)tri(root,p,tip,tint[i%4],.98,0);
      else{
        tri(root,p,base,tint[i%4],.78,0);
        tri(p,base,tip,tint[i%4],1.13,0);
      }
      if(wet&&i%5===0){
        const stem=fordPoint(x+.08*dx,z+.08*dz,y+h+.13);
        const bud=fordPoint(x+.10*dx,z+.10*dz,y+h+.26);
        const edge=fordPoint(x+.08*dx+.031,z+.08*dz+.01,y+h+.10);
        tri(root,stem,edge,'#877e43',1,0);tri(stem,edge,bud,dire?'#db9656':'#d9b569',1.2,0);
      }
    }
  };
  let distance=start;
  while(distance<14.8){
    const span=.83+random()*1.23,v=(distance+span*.45)*sign;
    // Search outwards from the submerged centre of the channel.
    let from=-3.8,to=dire?5.5:-14;
    for(let i=0;i<11;i++){
      const m=(from+to)*.5;
      if(ground(m,v)>WATER_HEIGHT)to=m;else from=m;
    }
    const lip=(from+to)/2,ledge=lip+side*.68;
    const [x,,z]=fordPoint(ledge,v,0);
    if(!walkableGround(x,z)){
      const y=ground(ledge,v),high=Math.min(1.53,y+.16+random()*.19);
      stone(ledge,v,.55+random()*.27,span*.74,-.11,high,true);
      stone(ledge-side*.19,v-.23,.58,span*.52,-.1,high*.62,false);
      tufts(ledge+side*.39,v,ground(ledge+side*.39,v),false);
    }
    for(let n=0;n<(low?2:4);n++){
      const a=lip-side*random()*.86,b=v+random()*span-.43*span,y=ground(a,b);
      const r=n===0?.29+random()*.12:.10+random()*.17;
      stone(a,b,r,r*(.76+random()*.69),y-.13,y+r*.54,false);
    }
    tufts(lip-side*.16,v,ground(lip-side*.16,v)-.04,true);
    distance+=span;
  }
  // Paired edge stones and lost chips tuck each flight into the bank.
  // Keep the highest worn edge outside the clear centre of the ramp.
  const curb=(dire?-.86:-.1)+sign*(dire?3.46:3.60);
  for(let j=0;j<6;j++){
    const u=(dire?-.36:-5.54)+side*(j+.42)*.55;
    const v=curb+sign*(random()-.4)*.13;
    const y=ground(u,v);
    stone(u,v,.37,.24,y-.32,y+.13+random()*.074,true);
    if(j%2===0)tufts(u,v+.27*sign,ground(u,v+.27*sign),false);
  }
  // A handful of lily rafts collect in the protected Radiant shallows.
  if(dire)return;
  for(const [u,v] of [[-6.33,4.64],[-6.03,5.56],[-7.94,-6.63],[-7.64,-7.13]]){
    if(Math.sign(v)!==sign)continue;
    for(let n=0;n<6;n++){
      const a=n*2.395+random(),r=.12+.16*random(),dx=u+Math.cos(a)*n*.145,dz=v+Math.sin(a)*n*.145;
      if(ground(dx,dz)>.16)continue;
      const origin=fordPoint(dx,dz,WATER_HEIGHT+.013);
      const p=t=>fordPoint(dx+r*Math.cos(t),dz+r*.86*Math.sin(t),WATER_HEIGHT+.022+.003*n);
      for(let i=0;i<8;i++)tri(origin,p(a+i*.72),p(a+(i+1)*.72),n%2?'#78943f':'#527951',i<3?1.1:.85,0);
      if(n===0||n===3)for(let i=0;i<9;i++){
        const t=i*tau/9,y=WATER_HEIGHT+.046;
        const petal=(a,r,h)=>fordPoint(dx+r*Math.cos(a),dz+r*Math.sin(a),y+h);
        tri(origin,petal(t-.63,.073,.01),petal(t,.107,.10),i%2?'#fff1be':'#f1a59b',1,.39);
        tri(origin,petal(t,.107,.10),petal(t+.63,.073,.01),'#fff6d8',1,.28);
      }
    }
  }
}

export function midBankDressing(grid={origin:-125,step:250/282},mineral,low=false){
  const xyz=[],rgb=[],finishes=[],tint=new T.Color();
  const tri=(a,b,c,tone,k=1,finish=-1)=>{
    tint.set(tone).multiplyScalar(k);
    for(const p of [a,b,c]){
      xyz.push(p[0],p[1],p[2]);rgb.push(tint.r,tint.g,tint.b);finishes.push(finish);
    }
  };
  function ground(u,v){
    const [x,,z]=fordPoint(u,v,0);
    return renderedHeight(x,z,grid);
  }
  for(const site of fordStandards)dressStandard(tri,site);
  dressTimber(tri,OBSTACLES.find(o=>o.id==='mid-planks'));
  for(const side of [-1,1]){
    paveFlight(tri,ground,side,rng(4194+side));
    for(const sign of [-1,1])dressShore(tri,ground,side,sign,rng(14930+side*10+sign),low);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  g.setAttribute('finish',new T.Float32BufferAttribute(finishes,1));
  g.computeVertexNormals();g.computeBoundingSphere();
  const mesh=new T.Mesh(g,bankMaterial(mineral));
  mesh.name='Mid river banks';
  return mesh;
}
