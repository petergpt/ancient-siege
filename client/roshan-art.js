// An original metre-scale rigid rig. Front faces -Z, the carapace faces +Z.
// Each pivot is driven by the existing scoped Roshan pose and attack clock.
import * as T from 'three';

const prepared = new WeakSet();
function prepareHide(material) {
  if(prepared.has(material))return;
  prepared.add(material);
  const blank=new T.DataTexture(new Uint8Array([153,139,128,128]),1,1);
  blank.needsUpdate=true;
  const surface={value:blank},ready={value:0};
  let disposed=false;
  if(typeof document!=='undefined')new T.TextureLoader().load(new URL('../assets/materials/roshan-hide.webp',import.meta.url).href,texture=>{
    if(disposed){texture.dispose();return}
    texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=2;
    surface.value=texture;ready.value=1;
  },undefined,()=>{});
  material.addEventListener('dispose',()=>{
    disposed=true;if(surface.value!==blank)surface.value.dispose();blank.dispose();
  });
  material.onBeforeCompile=shader=>{
    shader.uniforms.hideSurface=surface;shader.uniforms.hideReady=ready;
    shader.vertexShader='varying vec3 hidePoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n hidePoint=position;');
    shader.fragmentShader='varying vec3 hidePoint;uniform sampler2D hideSurface;uniform float hideReady;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
      #include <color_fragment>
      if(hideReady>.5){
        vec3 axis=abs(cross(dFdx(hidePoint),dFdy(hidePoint)));
        vec2 uv=axis.y>max(axis.x,axis.z)?hidePoint.xz:axis.x>axis.z?hidePoint.zy:hidePoint.xy;
        vec4 pattern=texture2D(hideSurface,uv*.68);
        float plate=max(smoothstep(.87,1.09,vColor.g/(vColor.r+.0001)),smoothstep(.42,.70,vColor.r));
        float flesh=.13+pattern.r*1.53+dot(pattern.ba-.5,vec2(-.37,.73));
        float keratin=.31+pattern.g*1.29;
        diffuseColor.rgb*=mix(flesh,keratin,plate);
        diffuseColor.rgb+=vec3(.035,.016,.009)*smoothstep(.53,.68,pattern.r)*(1.-plate);
      }`);
  };
  material.needsUpdate=true;
}

const skin='#6c4741',shadow='#493738',tendon='#a86e58',ivory='#e8d1a2';
const back=['#879187','#717e76','#a1a79a','#7d8983','#99a196'];
const crest=['#c8c9ac','#b5b89f','#c6c4a8','#bcbfa9'];
const dark=['#58655e','#626e62','#55645f'];
const add=(p,a,b,c,u,v,h)=>p.map((x,i)=>x+a[i]*u+b[i]*v+c[i]*h);

// A lapped osteoderm has a lip, an off-centre ridge and worn, tapering edges.
// It is a solid portion of the silhouette wherever it stands clear of the hide.
function scute(s,p,a,b,n,seed) {
  const k=Math.abs(seed|0),side=k%2?1:-1;
  const rim=[[-.70,-.75],[-.10,-.98],[.66,-.72],[.98,-.11],[.64,.48],[side*.15,1.0],[-.75,.48],[-.96,-.17]];
  const skew=((k*13)%7-3)*.045,span=.89+((k*5)%8)*.029;
  const at=(u,v,h)=>add(p,a,b,n,u*span+skew*v,v*(.95+.024*(k%5)),h);
  const lower=rim.map(([u,v])=>at(u*.92,v*.96,-.25));
  const edges=rim.map(([u,v],i)=>at(u,v,.07+(i===5?.21:0)));
  const shoulder=at(.05*side,-.52,1.0),ridge=at(.15*side,.39,.75);
  for(let i=0;i<8;i++){
    const j=(i+1)%8;
    s.clothFace(dark[(k+i)%3],lower[i],edges[i],edges[j],true,p);
    s.clothFace(dark[(k+i)%3],lower[i],edges[j],lower[j],true,p);
    const top=i===4||i===5?crest[(k+i)%4]:back[(k+(i>>1))%5];
    s.clothFace(top,edges[i],edges[j],i>=3&&i<=6?ridge:shoulder,true,p);
  }
  s.clothFace(crest[k%4],edges[3],ridge,shoulder,true,p);
  s.clothFace(back[(k+1)%5],shoulder,ridge,edges[7],true,p);
}

// Cross-sections follow the tangent of the horn or claw, so the point curls
// back into the outlined striking hand instead of ending in a straight cone.
function horn(s,points,radii,colors,sides=7) {
  const centers=points.map(p=>new T.Vector3(...p));
  const rows=centers.map((p,i)=>{
    const d=centers[Math.min(i+1,centers.length-1)].clone().sub(centers[Math.max(i-1,0)]).normalize();
    const axis=new T.Vector3(Math.abs(d.y)>.86?1:0,Math.abs(d.y)>.86?0:1,0);
    const a=axis.cross(d).normalize(),b=d.clone().cross(a);
    return Array.from({length:sides},(_,j)=>{
      const phi=j/sides*Math.PI*2;
      return p.clone().addScaledVector(a,Math.cos(phi)*radii[i]).addScaledVector(b,Math.sin(phi)*radii[i]*.90).toArray();
    });
  });
  for(let i=1;i<rows.length;i++)for(let j=0;j<sides;j++){
    const k=(j+1)%sides,c=colors[Math.min(i-1,colors.length-1)];
    const center=centers[i-1].clone().lerp(centers[i],.5).toArray();
    s.clothFace(c,rows[i-1][j],rows[i-1][k],rows[i][j],true,center);
    if(radii[i]>.002)s.clothFace(c,rows[i][j],rows[i-1][k],rows[i][k],true,center);
  }
}

function torso(s){
  s.round(skin,0,1.96,.03,2.04,2.04,1.50);
  s.round(shadow,0,2.76,.12,2.58,1.84,1.73);
  s.round('#534641',0,2.67,.35,2.55,1.95,1.77);
  s.round('#724b43',0,1.43,.05,1.57,1.04,1.29);
  for(let row=0;row<5;row++){
    const y=[1.57,1.97,2.36,2.75,3.12][row];
    const width=[.83,1.03,1.21,1.28,1.20][row],depth=[.67,.83,.96,1.,.80][row];
    for(let j=-2;j<=2;j++){
      const angle=j*.54+(row%2?.12:-.10),sn=Math.sin(angle),cs=Math.cos(angle);
      scute(s,[width*sn,y,.23+depth*cs],[.50*cs,0,-.50*sn],
        [sn*.04,-.34,cs*.08],[sn*.18,.12,cs*.24],row*7+j+4);
    }
  }
  for(let j=-2;j<=2;j++){
    const x=j*.39;
    scute(s,[x,3.32-.13*Math.abs(j),.27],[.32,0,0],[0,-.11,.46],[x*.035,.24,.11],19+j);
  }
  for(const side of [-1,1]){
    s.round('#916050',side*.50,2.36,-.69,1.02,.79,.48);
    for(let i=0;i<4;i++){
      const y=2.55-i*.25;
      const mid=[side*.39,y+.023,-.95+i*.047];
      const inner=[side*.065,y-.075,-.83+i*.043],outer=[side*(.84-i*.068),y+.15,-.68+i*.034];
      const high=[side*.40,y+.094,-.82+i*.043],low=[side*.36,y-.058,-.82+i*.043];
      s.clothFace('#8b5e4e',inner,mid,high,true);s.clothFace('#a3745c',mid,outer,high,true);
      s.clothFace('#68483f',inner,low,mid,true);s.clothFace('#775044',mid,low,outer,true);
    }
    for(let i=0;i<3;i++)scute(s,[side*(.44+i*.12),2.63-i*.26,-.80],
      [side*.27,0,.06],[0,-.18,-.02],[side*.04,.04,-.095],31+i);
  }
  scute(s,[0,2.16,-.82],[.22,0,0],[0,-.35,-.012],[0,.03,-.16],53);
  for(const side of [-1,1]){
    s.clothFace('#956d58',[side*.04,1.80,-.73],[side*.55,1.69,-.67],[side*.36,1.61,-.74],true);
  }
}

function head(s){
  s.round('#645646',0,3.04,-.61,1.54,1.34,1.38);
  s.round('#766150',0,3.03,-1.06,1.17,.79,.98);
  s.round('#392d32',0,2.91,-1.36,.97,.38,.68);
  s.round('#846650',0,3.10,-1.38,.98,.41,.53);
  s.round('#483739',0,3.16,-1.58,.53,.23,.20);
  for(const side of [-1,1]){
    s.round('#48383b',side*.38,3.28,-1.447,.45,.25,.30);
    scute(s,[side*.35,3.415,-1.385],[side*.27,.02,.04],[side*.03,-.10,-.23],[side*.03,.15,-.10],15);
    scute(s,[side*.58,3.12,-1.09],[side*.13,0,.28],[side*.06,-.28,.05],[side*.11,.04,-.08],24);
    s.round('#32282c',side*.17,3.17,-1.665,.13,.06,.06);
    horn(s,[[side*.57,3.42,-.70],[side*.93,3.58,-.51],[side*1.21,3.76,-.13],[side*1.23,3.82,.19],[side*1.08,3.76,.44]],
      [.245,.225,.153,.086,.001],['#6f6651','#a2946e','#bdab83',ivory],9);
    horn(s,[[side*.48,2.99,-1.40],[side*.58,2.88,-1.58],[side*.56,2.69,-1.72],[side*.43,2.61,-1.74]],
      [.115,.10,.065,.001],['#a89470','#dfc99e',ivory]);
    for(let j=0;j<3;j++)s.cone('#d7c8a9',side*(.09+.10*j),2.91,-1.63+j*.022,.063,.12,.065,Math.PI);
  }
  for(let i=-1;i<=1;i++)scute(s,[i*.31,3.56,-.64],[.25,0,0],[0,-.11,-.42],[i*.01,.19,-.10],8+i);
}

function jaw(s){
  s.round('#4c3636',0,-.01,-.22,1.01,.35,.63);
  s.round('#9f705b',0,.07,-.33,.86,.13,.53);
  for(const side of [-1,1]){
    scute(s,[side*.44,-.005,-.13],[side*.12,.03,.12],[0,-.18,-.12],[side*.08,.02,-.06],4);
    horn(s,[[side*.36,.08,-.48],[side*.40,.17,-.52],[side*.37,.26,-.54]],
      [.065,.048,.001],['#b4a183',ivory],6);
  }
}

function upperArm(s,side){
  s.round('#704b44',side*.10,-.32,-.03,.77,.96,.86);
  s.round('#754c43',side*.24,-.66,-.09,.70,.57,.71);
  scute(s,[side*.07,.09,.15],[side*.56,0,.03],[0,-.33,.26],[side*.13,.25,.23],42);
  scute(s,[side*.34,-.25,.06],[side*.26,.05,.11],[side*.07,-.37,.06],[side*.20,.055,.11],36);
  scute(s,[side*.03,.19,-.21],[side*.47,0,0],[0,-.16,-.32],[side*.055,.17,-.16],33);
  s.rod(tendon,[side*.06,-.17,-.40],[side*.26,-.74,-.27],.17,7);
}
function forearm(s,side){
  s.round(shadow,0,-.03,-.01,.68,.61,.64);
  s.round('#764d46',-side*.012,-.41,-.22,.74,1.07,.85,.42);
  s.round('#6a4d46',-side*.08,-.88,-.48,.81,.50,.78);
  for(let i=0;i<3;i++)scute(s,[side*(.16-i*.028),-.20-i*.24,.09-i*.17],
    [side*.29,.02,.065],[0,-.24,-.10],[side*.105,.08,.16],11+i);
  for(let k=0;k<2;k++)s.rod(k?'#b07e65':'#a26f5b',
    [side*(.14-.22*k),-.27,-.45],[side*(.19-.24*k),-.80,-.77],.077,6);
  scute(s,[side*.07,-.63,-.56],[side*.25,.02,0],[0,-.19,-.07],[side*.02,.02,-.12],40);
  for(let j=0;j<3;j++){
    const x=side*(-.31+j*.235),y=-.94+(j===1?-.045:0);
    s.round('#8e6651',x,y,-.58,.24,.29,.35);
    horn(s,[[x,y-.04,-.64],[x+side*.025,y-.17,-.75],[x,y-.27,-.79],[x-side*.03,y-.28,-.73]],
      [.112,.093,.054,.001],['#8e7e61','#c6b58c',ivory],6);
  }
  horn(s,[[-side*.35,-.76,-.44],[-side*.43,-.90,-.62],[-side*.36,-.99,-.71]],
    [.105,.08,.001],['#8d7c62',ivory],6);
}

function foot(s,side){
  s.round(skin,side*.02,-.45,-.04,.77,1.08,.76);
  s.rod('#80574a',[side*.04,-.34,.03],[side*.17,-1.10,.05],.53,8);
  scute(s,[side*.16,-.81,-.26],[.26,0,.04],[0,-.27,-.04],[side*.07,.035,-.14],27);
  s.round('#665148',side*.13,-1.26,-.07,.57,.65,.64);
  s.round('#463c39',side*.145,-1.602,-.26,.80,.185,.98);
  s.round('#8c7155',side*.15,-1.45,-.24,.83,.38,.89);
  for(let j=0;j<3;j++){
    const x=side*(-.07+j*.21),z=j===1?-.68:-.60;
    s.round('#aa8865',x,-1.52,z,.24,.22,.36);
    horn(s,[[x,-1.49,z-.07],[x,-1.53,z-.18],[x,-1.60,z-.28]],
      [.102,.079,.001],['#b5a17c',ivory],6);
  }
  scute(s,[side*.15,-1.15,.15],[side*.26,0,0],[0,-.24,.12],[side*.04,.04,.12],25);
}

export function makeRoshan(part,hide,unlit) {
  prepareHide(hide);
  const g=new T.Group(),chest=new T.Group(),upper=new T.Group(),arms=[],elbows=[],legs=[];
  chest.name='Roshan shoulders';chest.position.y=1.70;upper.position.y=-1.70;g.add(chest);chest.add(upper);
  upper.add(part('roshan-plated-body',s=>{torso(s);head(s)},hide));
  const lowerJaw=part('roshan-hinged-jaw',jaw,hide);lowerJaw.position.set(0,2.71,-1.10);upper.add(lowerJaw);
  const eyes=part('roshan-amber-eyes',s=>{
    for(const side of [-1,1]){
      s.round('#ff8a44',side*.39,3.265,-1.571,.245,.107,.082,0,side*.40,side*.21);
      s.round('#ffe8a4',side*.36,3.27,-1.617,.078,.055,.029);
    }
  },unlit);upper.add(eyes);
  for(const side of [-1,1]){
    const leg=part('roshan-cloven-foot'+side,s=>foot(s,side),hide);
    leg.name=side<0?'Roshan left foot':'Roshan right foot';leg.position.set(side*.66,1.70,.30);g.add(leg);legs.push(leg);
    const arm=new T.Group(),elbow=part('roshan-articulated-forearm'+side,s=>forearm(s,side),hide);
    arm.add(part('roshan-scapula'+side,s=>upperArm(s,side),hide),elbow);
    arm.name=side<0?'Roshan left shoulder':'Roshan right shoulder';
    elbow.name=side<0?'Roshan left foreclaw':'Roshan right foreclaw';
    elbow.position.set(side*.28,-.72,-.12);arm.position.set(side*1.10,2.74,-.015);
    upper.add(arm);arms.push(arm);elbows.push(elbow);
  }
  Object.assign(g.userData,{chest,arms,legs,elbows,jaw:lowerJaw});return g;
}
