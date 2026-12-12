// Shared, original pickup and channel silhouettes. Each site adds at most two draw calls.
import * as T from 'three';
import {watcherFinish,sculptWatcher} from './watcher-art.js';
import {supplyCarrier} from './field-relics.js';

const basic=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
// A cupped blade with a folded midrib gives the lotus a readable profile
// from the bank and from a crouch beside the pool.
function lotusBlade() {
  const positions=[],rows=[[0,.04,-.84],[.48,.14,-.40],[.57,.4,.21],[.32,.69,.64],[0,.91,.95]];
  for(let i=1;i<rows.length;i++) {
    const cross=([half,h,z])=>[[-half,h,z],[0,h-.12,z+.04],[half,h,z]];
    const lo=cross(rows[i-1]),hi=cross(rows[i]);
    for(let side=0;side<2;side++) positions.push(...lo[side],...hi[side],...hi[side+1],...lo[side],...hi[side+1],...lo[side+1]);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  return g;
}
const primitives={
  blade:lotusBlade(), coin:new T.CylinderGeometry(.5,.5,1,14), jewel:new T.OctahedronGeometry(1),petal:new T.IcosahedronGeometry(1,0),
  rod:new T.CylinderGeometry(.5,.5,1,6),block:new T.BoxGeometry(1,1,1),
  ring:new T.TorusGeometry(1,.055,5,32),point:new T.ConeGeometry(.5,1,5)
};
const shapes=new Map(),tau=Math.PI*2;
function shape(name,build){
  if(shapes.has(name))return shapes.get(name);
  const vertices=[],colors=[],m=new T.Matrix4(),v=new T.Vector3(),q=new T.Quaternion(),tint=new T.Color();
  function add(kind,color,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0){
    tint.set(color);q.setFromEuler(new T.Euler(rx,ry,rz));
    m.compose(new T.Vector3(x,y,z),q,new T.Vector3(sx,sy,sz));
    const source=primitives[kind],pos=source.attributes.position,n=source.index?.count??pos.count;
    for(let i=0;i<n;i++){
      const j=source.index?source.index.getX(i):i;
      v.fromBufferAttribute(pos,j).applyMatrix4(m);
      vertices.push(v.x,v.y,v.z);
      // Facet shading locks silhouette contrast to the rune across every lighting preset.
      const shade=.79+.21*Math.min(1,Math.max(0,pos.getY(j)+.5));
      colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
    }
  }
  build(add);
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeBoundingSphere();
  shapes.set(name,geo);return geo;
}
// The two flowers occupy different parts of the pool. Ground visibility and
// the shared mesh use the same offsets, even when only the far flower shows.
export const lotusOffsets=[[-.67,.15],[.85,.57]];
function lotus(mask){
  return shape('lotus-'+mask,add=>{
    for(let j=0;j<lotusOffsets.length;j++){
      if(!(mask&(1<<j)))continue;
      const [u,w]=lotusOffsets[j];
      add('coin','#446e5b',u,.15,w,1.05,.04,.94);
      for(let rank=0;rank<2;rank++){
        const petals=rank?5:8;
        for(let i=0;i<petals;i++){
          const angle=(i+.4*rank)*tau/petals,r=rank?.13:.23;
          add('blade',rank?'#fad9bb':i%2?'#d09492':'#e8aba9',u+Math.sin(angle)*r,.22+rank*.05,w+Math.cos(angle)*r,
            rank?.21:.28,rank?.34:.25,rank?.19:.27,0,angle);
        }
      }
      add('coin','#d0a047',u,.31,w,.17,.16,.17);
    }
  });
}
function rune(effect){
  return shape('rune-'+effect,add=>{
    if(effect==='haste'){
      for(let i=0;i<2;i++)for(const side of [-1,1])
        add('block',i?'#ffd277':'#ef9750',side*.15,.84+i*.30,0,.13,.54,.16,0,0,side*.68);
    }else if(effect==='regeneration'){
      add('rod','#bfe49a',0,.88,0,.09,.80,.09);
      for(let i=0;i<4;i++){const a=i*tau/4;add('petal','#74c693',Math.sin(a)*.18,.82+i*.055,Math.cos(a)*.18,.15,.25,.15,.5,a);}
      add('jewel','#e1eba0',0,1.22,0,.14,.19,.14);
    }else if(effect==='illusion'){
      for(const i of [-1,1]){
        add('jewel',i<0?'#ab8ade':'#daceef',i*.23,.9,0,.15,.37,.15);
        add('ring','#9582c4',i*.23,.92,0,.25,.44,.21,0,.25*i,.2*i);
      }
    }else{
      add('jewel','#abdfea',0,.88,0,.25,.43,.25);
      add('ring','#65c6d7',0,.82,0,.41,.41,.44,Math.PI*.44,-.12);
    }
  });
}
const ring=(color)=>shape('ring-'+color,add=>add('ring',color,0,0,0,1,1,1,Math.PI/2));
function siteGeometry(site,time){
  switch(site.type){
    case 'rune':return rune(site.effect||'water');
    case 'lotus':return lotus(site.visibleLotuses??(site.charge>=2?3:1));
    case 'bounty':return shape('reserve-carrier',supplyCarrier);
    case 'shrine':return shape('wisdom-dial',add=>{
      add('jewel','#d8c4ff',0,3.65,0,.29,.58,.29);
      add('ring','#b69a68',0,3.65,0,.42,.54,.31,.14,0,-.35);
      add('ring','#786a8d',0,3.65,0,.40,.53,.36,-.1,1.08,.42);
      for(const y of [3.07,4.23]) add('jewel','#e9d3a1',0,y,0,.12,.12,.12);
    });
    case 'watcher':{
      const finish=watcherFinish(site,time);
      return shape('watcher-'+finish,add=>sculptWatcher(add,finish));
    }
    case 'gate':return shape('gate-flare',add=>{
      for(let i=0;i<12;i++){
        const a=i*tau/12;add('jewel','#e3c9ff',Math.sin(a)*1.9,2.45+Math.cos(a)*2.05,0,.075,.18,.075,0,0,-a);
      }
    });
  }
}
export function fieldVisible(site,time){
  if(site.kind!=='site')return true;
  if(site.type==='gate')return site.flareUntil>time;
  if(site.type==='watcher')return true;
  return ['rune','lotus','bounty','shrine'].includes(site.type) && site.charge>0;
}
export function makeSiteSignal(){
  const group=new T.Group(),placeholder=primitives.jewel;
  const icon=new T.Mesh(placeholder,basic),pulse=new T.Mesh(placeholder,basic);
  group.add(icon,pulse);group.userData.fieldIcon=icon;group.userData.fieldPulse=pulse;
  return group;
}
export function fieldSignal(site,time,node){
  let icon=node.userData.fieldIcon,pulse=node.userData.fieldPulse;
  if(!icon){const fresh=makeSiteSignal();node.clear();node.add(...[...fresh.children]);node.userData.fieldIcon=icon=fresh.userData.fieldIcon;node.userData.fieldPulse=pulse=fresh.userData.fieldPulse;}
  node.visible=fieldVisible(site,time);
  if(!node.visible)return;
  icon.geometry=siteGeometry(site,time);node.rotation.y=0;
  const float=site.type==='rune'||site.type==='bounty';
  icon.position.y=float?Math.sin(time*2.1)*.10:0;
  icon.rotation.y=float?time*.8:0;
  const gate=site.type==='gate',owned=site.type==='watcher' && site.owner>=0 && !(site.darkUntil>time),collect=site.progress>0;
  pulse.visible=gate||collect||owned;
  if(pulse.visible){
    // The fixed bronze foot ring denotes ownership. Only the delivered team map signal pulses.
    pulse.geometry=ring(gate?'#c6a9f5':collect?'#e5d4a7':site.owner===0?'#85d4a3':'#f39c70');
    const fraction=(time*1.6)%1;
    pulse.position.y=gate?.24+fraction*.35:owned&&!collect?1.90:.24;
    pulse.scale.setScalar(gate?1.4+fraction*.8:collect?1.7+Math.min(1,site.progress/2)*.3:.39);
  }
}
export function warmFieldSignals(){
  const group=new T.Group();
  const cases=[
    ...['water','regeneration','haste','illusion'].map(effect=>({type:'rune',charge:1,effect})),
    {type:'bounty',charge:1},{type:'lotus',charge:1},{type:'lotus',charge:2,progress:1},
    {type:'shrine',charge:1,progress:1},{type:'gate',flareUntil:2},
    ...[-1,0,1].map(owner=>({type:'watcher',owner})),{type:'watcher',owner:-1,darkUntil:2}
  ];
  for(const spec of cases){const node=makeSiteSignal();fieldSignal({kind:'site',...spec},1,node);group.add(node);}
  return group;
}
