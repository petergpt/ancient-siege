// All surfaces are baked into a shared rigid draw. The detachable magazine uses
// the original weapon-local origin so the existing hand and reload poses apply.
import * as T from 'three';
import {rampartStamp} from './arsenal-art.js';

const finishes=new WeakMap();
const COATING=0, POLYMER=1, RUBBER=2, METAL=3;
const paint=new T.Color(),matCache=new Map(),geometryCache=new Map(),maps=new Map();
const gunmetal='#647078',deep='#374044',edge='#899393',steel='#849397',rubber='#394044',black='#252d2f';
const palettes=[
  {body:'#76847b',side:'#5e7068',cheek:'#505f59',inset:'#46544f',stripe:'#aab7a3'},
  {body:'#a1876d',side:'#8c725d',cheek:'#61544a',inset:'#635346',stripe:'#c6b398'}
];
// Held finishes share the same atlas. The field models retain their softer
// colours and fewer accents when another operator carries the gun.
const issued=[
  {body:'#839c91',side:'#729186',cheek:'#506960',inset:'#324a51',stripe:'#bdd1c4',enamel:'#32c8c3'},
  {body:'#b69979',side:'#a37b5d',cheek:'#725548',inset:'#563e37',stripe:'#ead5b2',enamel:'#ee995b'}
];
const navy='#233f53',alloy='#99afb7',gold='#ffca62';
function material(low){
  if(matCache.has(low))return matCache.get(low);
  const mat=low?new T.MeshLambertMaterial({vertexColors:true}):
    new T.MeshStandardMaterial({vertexColors:true,metalness:.36,roughness:.63});
  mat.name=low?'Service rifle / diffuse':'Service rifle / coated metal and composite';
  matCache.set(low,mat);
  if(low==='far'||typeof document==='undefined')return mat;
  // The loader immediately returns the texture whose pixels may arrive much
  // later. A compile-only material describes the finished shader layout. The
  // real weapon still uses its ordinary fallback / partial / completed maps.
  const finish=mat.clone();finishes.set(mat,finish);
  function load(key,url,colorSpace,ready){
    let row=maps.get(key);
    if(!row){
      row={pending:[],texture:null};maps.set(key,row);
      row.requested=new T.TextureLoader().load(url.href,tex=>{
        tex.colorSpace=colorSpace;tex.anisotropy=2;row.texture=tex;
        for(const fn of row.pending)fn(tex);row.pending.length=0;
      },undefined,()=>{row.failed=true;row.pending.length=0;});
    }
    if(row.texture)ready(row.texture);else if(!row.failed)row.pending.push(ready);
    return row.requested;
  }
  finish.map=load('coat',new URL('../assets/materials/service-rifle-coat.webp',import.meta.url),T.SRGBColorSpace,t=>{mat.map=t;mat.needsUpdate=true;});
  if(!low){
    finish.roughnessMap=finish.metalnessMap=load('finish',new URL('../assets/materials/service-rifle-finish.webp',import.meta.url),T.NoColorSpace,t=>{
      mat.roughnessMap=t;mat.metalnessMap=t;mat.roughness=1;mat.metalness=.84;mat.needsUpdate=true;
    });
    finish.normalMap=load('normal',new URL('../assets/materials/service-rifle-normal.webp',import.meta.url),T.NoColorSpace,t=>{
      mat.normalMap=t;mat.normalScale.set(.55,.55);mat.needsUpdate=true;
    });
  }
  return mat;
}

export function pendingServiceFinish(mat){
  const finish=finishes.get(mat);
  if(finish&&(mat.map!==finish.map||mat.normalMap!==finish.normalMap||mat.roughnessMap!==finish.roughnessMap))return finish;
  return null;
}

function collector(){
  const xyz=[],normals=[],uv=[],rgb=[],indices=[];
  const ax=new T.Vector3(),ay=new T.Vector3(),az=new T.Vector3(),normal=new T.Vector3();
  function add(g,tint,tile,shoulder){
    const pos=g.attributes.position,n=g.attributes.normal,off=xyz.length/3;g.computeBoundingBox();const b=g.boundingBox;
    const sx=Math.max(.012,b.max.x-b.min.x),sy=Math.max(.018,b.max.y-b.min.y),sz=Math.max(.025,b.max.z-b.min.z);
    paint.set(tint);
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),nx=n.getX(i),ny=n.getY(i),nz=n.getZ(i);
      if(shoulder)paint.set(ny>.25&&ny<.93?shoulder:tint);
      xyz.push(x,y,z);normals.push(nx,ny,nz);rgb.push(paint.r,paint.g,paint.b);
      const end=Math.abs(nz)>Math.max(Math.abs(nx),Math.abs(ny)),top=Math.abs(ny)>Math.abs(nx);
      const u=end?(x-b.min.x)/sx:(b.max.z-z)/sz;
      const v=top&&!end?(x-b.min.x)/sx:(y-b.min.y)/sy;
      uv.push((tile%2+.025+.95*u)/2,1-(Math.floor(tile/2)+.025+.95*(1-v))/2);
    }
    const count=g.index?.count??pos.count;
    for(let i=0;i<count;i++)indices.push(off+(g.index?g.index.getX(i):i));
    g.dispose();
  }
  // Carve a side profile through the thickness. Holes are true through-slots,
  // and their interior bevels catch a moving light from either side.
  function side(points,width,tint,tile,bevel=0,holes=[],x=0){
    const outline=pts=>pts.map(([z,y])=>new T.Vector2(-z,y));
    const shape=new T.Shape(outline(points));shape.holes=holes.map(points=>new T.Path(outline(points)));
    const g=new T.ExtrudeGeometry(shape,{depth:Math.max(.001,width-2*bevel),bevelEnabled:bevel>0,
      bevelThickness:bevel,bevelSize:bevel,bevelSegments:1,steps:1,curveSegments:1});
    g.rotateY(Math.PI/2);g.translate(x-width/2+bevel,0,0);add(g,tint,tile);
  }
  function box(x,y,z,w,h,l,tint,tile){
    add(new T.BoxGeometry(w,h,l).translate(x,y,z),tint,tile);
  }
  // Octagonal contour rings form the broad forged planes and broken shoulders.
  function rail(rings,tint,tile,shoulder){
    const line=[],faces=[],no=[];
    const poly=rings.map(([z,y,w,h,b])=>{
      const a=w*.5,d=h*.5,c=Math.min(b,a,d);return [[-a+c,-d],[a-c,-d],[a,-d+c],[a,d-c],[a-c,d],[-a+c,d],[-a,d-c],[-a,-d+c]].map(([x,v])=>[x,y+v,z]);
    });
    function face(a,b,c,d){
      ax.fromArray(a);ay.fromArray(b).sub(ax);az.fromArray(c).sub(ax);normal.crossVectors(ay,az).normalize();
      const start=line.length/3;
      for(const p of (d?[a,b,c,d]:[a,b,c])){line.push(...p);no.push(normal.x,normal.y,normal.z);}
      faces.push(start,start+1,start+2);if(d)faces.push(start,start+2,start+3);
    }
    for(let i=0;i<8;i++){
      const k=(i+1)%8;
      for(let j=0;j<poly.length-1;j++)face(poly[j][i],poly[j][k],poly[j+1][k],poly[j+1][i]);
      face([0,rings[0][1],rings[0][0]],poly[0][k],poly[0][i]);
      face([0,rings.at(-1)[1],rings.at(-1)[0]],poly.at(-1)[i],poly.at(-1)[k]);
    }
    const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(line,3)).setAttribute('normal',new T.Float32BufferAttribute(no,3)).setIndex(faces);
    add(g,tint,tile,shoulder);
  }
  // Convex stamps lie just above the owner-facing plane. One flat coat
  // sample avoids a second texture, extra material or a shimmering decal.
  function stamp(x,tint,points){
    paint.set(tint);
    const start=xyz.length/3;
    for(const [z,y] of points){
      xyz.push(x,y,z);normals.push(-1,0,0);rgb.push(paint.r,paint.g,paint.b);uv.push(.25,.75);
    }
    const [a,b,c]=points;
    const forward=(b[0]-a[0])*(c[1]-a[1])>(b[1]-a[1])*(c[0]-a[0]);
    for(let i=1;i+1<points.length;i++)indices.push(start,start+i+(forward?0:1),start+i+(forward?1:0));
  }
  function axle(x,y,z,r1,r2,length,tint,tile,n=12,alongX=false){
    const geom=new T.CylinderGeometry(r1,r2,length,n,1,false);
    if(alongX)geom.rotateZ(Math.PI/2);else geom.rotateX(Math.PI/2);
    add(geom.translate(x,y,z),tint,tile);
  }
  function ring(x,y,z,outer,inner,tint,tile,n){
    const g=new T.RingGeometry(inner,outer,n);
    // Reversing the front ring leaves its dark recessed end visible on both sides of the rifle.
    g.rotateY(Math.PI);add(g.translate(x,y,z),tint,tile);
  }
  function finish(){
    const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(xyz,3))
      .setAttribute('normal',new T.Float32BufferAttribute(normals,3)).setAttribute('color',new T.Float32BufferAttribute(rgb,3))
      .setAttribute('uv',new T.Float32BufferAttribute(uv,2)).setIndex(indices);
    g.computeBoundingSphere();g.computeBoundingBox();return g;
  }
  return {add,side,stamp,box,rail,axle,ring,finish};
}
function sculptMagazine(p,b,detail){
  b.side([[-.189,-.039],[-.134,-.039],[-.121,-.066],[-.117,-.132],[-.128,-.174],[-.151,-.204],
    [-.205,-.21],[-.214,-.192],[-.194,-.128]],.061,p.enamel?navy:p.side,POLYMER,.002);
  if(detail)for(const sign of [-1,1]){
    const cx=sign*.031;
    for(const z of [-.177,-.154,-.133]){
      b.side([[z-.003,-.076],[z+.003,-.077],[z+.005,-.129],[z-.005,-.165],[z-.02,-.192],
        [z-.024,-.189],[z-.011,-.163],[z,-.128]],.0028,p.enamel?alloy:p.cheek,POLYMER,0,[],cx);
    }
    if(!p.enamel)b.box(cx*1.045,-.118,-.141,.002,.007,.015,p.stripe,POLYMER);
  }
  if(p.enamel){
    b.stamp(-.0327,p.enamel,[[-.183,-.080],[-.124,-.080],[-.125,-.073],[-.182,-.073]]);
    for(const z of [-.169,-.15,-.133])b.stamp(-.0331,gold,[[z-.003,-.080],[z+.003,-.080],[z+.003,-.073],[z-.003,-.073]]);
    b.stamp(-.0344,p.enamel,[[-.208,-.211],[-.152,-.208],[-.148,-.201],[-.206,-.204]]);
  }
  b.side([[-.211,-.194],[-.146,-.185],[-.13,-.199],[-.145,-.216],[-.213,-.218],[-.219,-.206]],.068,rubber,RUBBER,.002);
  b.rail([[-.19,-.039,.05,.013,.004],[-.13,-.039,.05,.013,.004]],deep,COATING);
}
function sculptBody(p,b,level){
  const full=level==='full',n=full?16:10;
  const fore=-.425;
  // Separate the upper's dark fluted extrusion from the sloped alloy lower.
  b.rail([[-.219,.026,.072,.066,.012],[-.198,.028,.092,.075,.014],[-.161,.029,.094,.078,.014],
    [-.015,.029,.089,.076,.014],[.036,.026,.081,.067,.012],[.047,.024,.065,.055,.01]],p.enamel?'#8296a1':gunmetal,COATING,p.enamel&&'#b9cdcf');
  b.side([[-.204,-.002],[-.178,-.012],[-.169,-.051],[-.152,-.058],[-.124,-.055],[-.111,-.036],
    [-.068,-.031],[-.035,-.043],[.026,-.038],[.041,-.024],[.038,.007],[-.123,.014],[-.197,.012]],.075,p.body,POLYMER,full?.003:0);
  b.side([[.026,-.025],[-.025,-.029],[-.031,-.055],[.005,-.152],[.04,-.147],[.049,-.134],[.019,-.065]],.052,p.cheek,POLYMER,full?.003:0);
  b.side([[-.126,-.035],[-.124,-.060],[-.105,-.075],[-.047,-.075],[-.020,-.056],[-.026,-.049],[-.052,-.065],[-.104,-.064],[-.112,-.051],[-.112,-.035]],.014,deep,COATING,.001);
  b.side([[-.059,-.029],[-.051,-.037],[-.056,-.049],[-.065,-.052],[-.059,-.043]],.009,steel,METAL,.001);
  // A telescoped cheek comb and tapered heel leave open negative space underneath.
  b.axle(0,.024,.104,.021,.023,.116,deep,COATING,n);
  b.side([[.094,.033],[.112,.049],[.183,.051],[.219,.033],[.225,.015],[.221,-.070],[.207,-.084],
    [.186,-.079],[.176,-.053],[.118,-.032],[.088,-.023]],.068,p.side,POLYMER,full?.004:0,
    [[[.128,-.006],[.172,-.002],[.193,-.013],[.193,-.038],[.172,-.035],[.136,-.020]]]);
  b.rail([[.09,.045,.058,.021,.007],[.109,.05,.067,.024,.008],[.177,.053,.068,.023,.009],[.209,.045,.055,.017,.006]],rubber,RUBBER);
  // The dense pad catches a different light from the bevelled molded shell.
  // Its transverse grooves are wide enough to survive the held view's mip.
  for(const z of [.116,.137,.158,.179]){
    const y=.0618+(z-.109)*.035;
    b.rail([[z,y,.046,.0028,.001],[z+.002,y+.001,.044,.0038,.0015],[z+.005,y+.001,.043,.0038,.0015],[z+.007,y,.041,.0028,.001]],deep,RUBBER);
  }
  b.side([[.214,.038],[.230,.032],[.237,.014],[.234,-.066],[.223,-.088],[.208,-.085],[.216,-.061]],.077,rubber,RUBBER,full?.003:0);
  if(full)for(const sign of [-1,1])for(const z of [.120,.143,.166]){
    b.side([[z,.033],[z+.012,.034],[z+.014,.030],[z-.001,.028]],.0018,p.inset,POLYMER,0,[],sign*(p.enamel?.0342:.033));
  }
  // Open-sided moulding exposes the recessed liner through large diagonal windows.
  b.axle(0,.025,-.322,.022,.026,.229,deep,COATING,n);
  const panel=[[-.416,.052],[-.403,.059],[-.223,.059],[-.206,.049],[-.207,-.010],[-.220,-.024],[-.394,-.024],[-.419,-.010]];
  const vents=[];
  for(const z of (full?[-.388,-.348,-.308,-.268]:[-.39,-.333,-.276])){
    const w=full?.022:.030;
    vents.push([[z,.032],[z+w,.032],[z+w+.007,.024],[z+w+.010,.002],[z+.006,.002],[z,.008]]);
  }
  for(const sign of [-1,1])b.side(panel,.011,p.side,POLYMER,full?.0022:0,vents,sign*.037);
  b.rail([[fore,.014,.067,.059,.014],[-.408,.017,.077,.062,.014],[-.398,.017,.075,.056,.012]],p.cheek,POLYMER);
  b.rail([[-.411,-.020,.061,.015,.005],[-.225,-.023,.068,.018,.006],[-.205,-.017,.06,.017,.005]],p.cheek,POLYMER);
  b.rail([[-.405,.059,.049,.014,.004],[-.221,.060,.052,.015,.004],[-.182,.068,.055,.016,.004],[.019,.069,.051,.015,.003]],deep,COATING);
  for(const [lo,hi,spacing] of [[-.4,-.23,.026],[-.17,.015,.024]]){
    const teeth=[[lo,.065]];
    for(let z=lo;z<hi;z+=full?spacing:spacing*1.6)teeth.push([z,.069],[z+.003,.078],[z+.011,.078],[z+.016,.069]);
    const end=teeth.at(-1)[0];teeth.push([end,.065]);b.side(teeth,.05,gunmetal,COATING);
  }
  // Fixed sight references and barrel axis match the held firearm's existing pose.
  b.axle(0,.025,-.548,.012,.016,.256,gunmetal,COATING,n);
  b.axle(0,.025,-.447,.020,.023,.043,p.enamel?navy:black,COATING,n);
  b.axle(0,.025,-.664,.017,.015,.022,steel,METAL,n);
  b.axle(0,.025,-.688,.024,.020,.044,deep,COATING,n);
  b.ring(0,.025,-.7104,.0236,.0136,steel,METAL,n);
  b.ring(0,.025,-.7105,.0135,.003,black,RUBBER,n);
  b.side([[-.429,.050],[-.408,.05],[-.410,.083],[-.416,.11],[-.426,.105]],.018,deep,COATING,.001);
  b.box(0,.1115,-.417,.009,.017,.009,steel,METAL);
  b.box(0,.1175,-.415,.009,.007,.014,p.enamel?'#b4fff5':'#d0c9ae',POLYMER);
  b.rail([[-.015,.085,.055,.018,.004],[.014,.085,.060,.020,.005]],gunmetal,COATING);
  const g=new T.TorusGeometry(.019,.0038,full?6:4,full?18:10);
  b.add(g.translate(0,.109,.012),deep,COATING);
  for(const sign of [-1,1])b.side([[.022,.086],[.023,.101],[.012,.109],[.004,.101],[-.012,.086]],.006,steel,METAL,.001,[],sign*.023);
  // A recessed side cover, swept release and raised inset make the receiver
  // readable across the actual right-handed view and the reverse side plate.
  for(const sign of [-1,1]){
    const skinX=sign*.045;
    b.side([[-.168,.034],[-.149,.049],[-.035,.049],[-.018,.038],[-.029,.026],[-.144,.025]],.0033,deep,COATING,0,[],skinX);
    b.side([[-.148,.043],[-.044,.043],[-.032,.035],[-.047,.032],[-.147,.034]],.0025,p.enamel?alloy:sign>0?steel:p.cheek,sign>0?METAL:POLYMER,0,[],skinX+sign*.0025);
    b.side([[-.164,.020],[-.055,.020],[-.044,.013],[-.145,.010]],.0018,p.inset,POLYMER,0,[],sign*.047);
    b.side([[-.038,.025],[-.035,.043],[-.015,.048],[-.004,.043],[-.011,.035],[-.023,.033]],.010,steel,METAL,.0015,[],sign*.047);
    // The held model's inset replaces the forward pin on the magazine well.
    for(const z of p.enamel?[-.036]:[-.173,-.036])b.axle(sign*.038,-.012,z,.006,.006,.005,deep,COATING,8,true);
    b.side([[-.097,-.010],[-.047,-.010],[-.052,-.015],[-.094,-.015]],.0016,p.stripe,POLYMER,0,[],sign*.038);
    if(full){
      for(const z of [-.102,-.091,-.080])b.box(sign*.047,.017,z,.0017,.003,.005,edge,METAL);
      for(const y of [-.082,-.099,-.116])b.side([[.006,y-.005],[.026,y-.006],[.027,y-.002],[.008,y]],.003,p.inset,POLYMER,0,[],sign*.026);
    }
  }
  if(p.enamel){
    // A slim insert follows the edge above the actual through-vents.
    b.stamp(-.04285,navy,[[-.407,.043],[-.399,.035],[-.226,.035],[-.216,.045],[-.224,.055],[-.399,.055]]);
    b.stamp(-.04315,p.enamel,[[-.396,.045],[-.389,.039],[-.234,.039],[-.228,.045],[-.234,.051],[-.390,.051]]);
    b.stamp(-.04345,'#a9e4dc',[[-.393,.048],[-.233,.048],[-.235,.050],[-.391,.050]]);
    if(full)for(const z of [-.399,-.224]){
      b.stamp(-.0435,'#abc2c8',[[z-.004,.044],[z-.002,.040],[z+.002,.040],[z+.004,.044],[z+.002,.048],[z-.002,.048]]);
      b.stamp(-.0438,navy,[[z-.0018,.042],[z+.0018,.042],[z+.0018,.046],[z-.0018,.046]]);
    }
    // The release is a separate brass detail set in the blued bolt carrier.
    b.stamp(-.0491,gold,[[-.067,.034],[-.051,.031],[-.047,.043],[-.062,.046]]);
    if(full)for(const z of [-.125,-.116,-.107])b.stamp(-.0491,navy,[[z,.034],[z+.003,.034],[z+.006,.043],[z+.003,.043]]);
    b.stamp(-.03785,navy,[[-.176,.003],[-.112,.003],[-.121,-.039],[-.157,-.045],[-.169,-.036]]);
    rampartStamp((tint,points)=>b.stamp(-.0382,tint,points.map(([u,v])=>[-.143+.034*u,-.022+.029*v])));
  }
}
// At actor distance the material boundaries and single stepped silhouette cover
// more pixels than the small vents, sights and grain on the near sculpture.
function sculptFar(p,b){
  b.side([[-.21,.067],[.040,.062],[.049,.018],[.017,-.029],[.047,-.136],[.012,-.152],[-.030,-.051],[-.116,-.043],
    [-.12,-.134],[-.15,-.209],[-.209,-.213],[-.187,-.13],[-.17,-.05],[-.206,-.018]],.080,gunmetal,COATING);
  b.side([[-.422,.053],[-.399,.067],[-.211,.065],[-.198,.037],[-.214,-.026],[-.402,-.023],[-.425,-.005]],.083,p.side,POLYMER);
  b.side([[.038,.038],[.106,.039],[.118,.054],[.185,.055],[.235,.029],[.232,-.068],[.211,-.084],[.173,-.046],[.093,-.022],[.089,.008],[.039,.006]],.065,p.cheek,POLYMER);
  b.axle(0,.025,-.562,.014,.019,.282,gunmetal,COATING,5);
  b.axle(0,.025,-.691,.022,.02,.039,deep,COATING,5);
}
function surface(team,level,what,low,owner=false){
  team=team===1?1:0;const id=team+'/'+level+'/'+what+(owner?'/held':'');
  if(!geometryCache.has(id)){
    const build=collector(),p=(owner?issued:palettes)[team];
    if(level==='far')sculptFar(p,build);
    else {
      if(what!=='magazine')sculptBody(p,build,level);
      if(what!=='body')sculptMagazine(p,build,level==='full');
    }
    const g=build.finish();g.name='Service rifle '+id;geometryCache.set(id,g);
  }
  return new T.Mesh(geometryCache.get(id),material(low));
}
export function makeServiceRifle(team,animated,low,owner=false){
  const level=low?'low':'full',group=new T.Group();
  const body=surface(team,level,animated?'body':'complete',low,owner);body.name='Service rifle chassis';group.add(body);
  if(animated){const mag=surface(team,level,'magazine',low,owner);mag.name='Service rifle magazine';group.add(mag);group.userData.magazine=mag;}
  group.userData.tip=-.71;return group;
}
export function distantServiceRifle(team,low){
  const mesh=surface(team,'far','complete','far');mesh.name='Distant service rifle';mesh.userData.tip=-.71;return mesh;
}
