import {sewFieldLivery} from './field-livery.js';
import * as T from 'three';
import {CANVAS,LEATHER,HARD,SKIN,Tailor,operatorSurface} from './quartermaster-surface.js';

// Dark wool sleeves frame the gun. Only the rolled canvas and cap pick up the
// pale field dye, keeping the carrier's shoulders distinct against the coat.
const uniforms=[
  {jacket:'#233847',trouser:'#4a5756',pocket:'#586860',pad:'#555a50',carrier:'#3b5051',panel:'#2a3a3a',binding:'#a2a488',boot:'#504a40',ink:'#292e2f',bolt:'#a8a794',skin:'#b48168',shawl:'#add4c9',stripe:'#69b5b8',cap:'#87bfb6'},
  {jacket:'#432f30',trouser:'#575451',pocket:'#6c675a',pad:'#644b42',carrier:'#97583b',panel:'#673d32',binding:'#ba966e',boot:'#60483d',ink:'#312e30',bolt:'#b49a78',skin:'#ac7b61',shawl:'#e8bb7e',stripe:'#ce8051',cap:'#bd7545'}
];
const cache=new Map();
function cached(key,make) {
  if(!cache.has(key))cache.set(key,make());
  return cache.get(key);
}


// The expedition harness and panniers are common to both carriers.
function tailorFieldLivery(s,team){
  sewFieldLivery(team,(color,a,b,c)=>{
    const face=[a,b,c].map(([x,y,z])=>s.vertex(x,y,z,color,CANVAS,(x+.5),y*2.7));
    s.indices.push(...face);
  });
}

function burden(s,team){
  const cover=team?'#773d30':'#67a6ad';
  const band=team?'#ffc982':'#cde1c7';
  const binding=team?'#422d33':'#263f50';
  const dye=team?'#bd5735':'#327e86';
  if(team){
    // Mule carries boxed ammunition high on the left and a short box on
    // the right. Their leather bases and folded lids follow the packboard.
    for(const [x,top,width] of [[-.247,1.82,.173],[.227,1.535,.149]]){
      s.shell([[1.09,width*.78,.116,x,.145],[1.16,width,.151,x,.151],
        [top-.095,width,.158,x,.163],[top-.056,width*.96,.153,x,.163]],
      '#d28245',CANVAS,16,.42,.008,{side:1,dye:'#a94b31'});
      s.shell([[1.094,width*.80,.121,x,.145],[1.13,width,.150,x,.151],
        [1.20,width*1.015,.155,x,.151]],binding,LEATHER,16,.48);
      s.shell([[top-.164,width*1.012,.158,x,.163],[top-.111,width*1.022,.166,x,.163]],
        binding,LEATHER,16,.46);
      s.shell([[top-.112,width*1.018,.168,x,.163],[top-.057,width*1.04,.170,x,.163],
        [top,width*.87,.141,x,.156]],band,CANVAS,16,.5);
    }
  }else{
    // Pack's cool crosswise blanket breaks the horizon of both shoulders.
    const first=s.vertices.length/3;
    s.roll(0,1.561,.111,.954,.143,cover,CANVAS,20);
    for(const side of [-1,1]){
      s.roll(side*.245,1.561,.111,.126,.148,binding,LEATHER,16);
      s.roll(side*.424,1.561,.111,.082,.140,band,CANVAS,16);
      s.roll(side*.479,1.561,.111,.016,.108,cover,CANVAS,16);
      s.roll(side*.488,1.561,.111,.012,.054,binding,LEATHER,16);
    }
    s.transform(first,(x,y,z)=>[x,y+.077*x-.125*x*x,z-.33*x*x]);
  }
  for(const side of [-1,1]){
    // Quilted, load-bearing shoulder pads wrap forward under the girths.
    s.shell([[1.291,.070,.100,side*.238,-.024],
      [1.36,.098,.148,side*.238,-.032],
      [1.456,.088,.119,side*.21,-.058],
      [1.503,.054,.099,side*.183,-.027]],cover,CANVAS,12,.66,.028);
    const web=[[side*.245,1.576,.095],[side*.213,1.536,-.052],
      [side*.172,1.444,-.156],[side*.118,1.276,-.206],[side*.078,1.117,-.218]];
    s.band(web,.117,-.018,side<0?band:dye,CANVAS);
    if(s.detail)s.band([[side*.138,1.338,-.189],[side*.122,1.302,-.201]],.120,-.020,binding,HARD);
    const x=side*.241;
    s.shell([[.78,.076,.070,x,.074],[.824,.103,.110,x,.085],
      [1.032,.119,.116,x,.088],[1.123,.087,.102,x,.082]],dye,CANVAS,14,.59,.025);
    s.shell([[.987,.115,.118,x,.083],[1.009,.120,.123,x,.084],
      [1.085,.112,.117,x,.086]],binding,LEATHER,14,.60);
    if(s.detail)s.band([[x-.003,1.118,-.016],[x-.003,1.058,-.049],[x-.003,.999,-.047]],.037,-.012,band,CANVAS);
  }
}
function fieldBody(p,team) {
  const s=new Tailor(false);
  s.shell([[.80,.145,.101,0,.018],[.90,.185,.124,0,.020],[1.05,.180,.129],[1.33,.224,.145],[1.43,.185,.116],[1.48,.093,.088]],
    p.jacket,CANVAS,18,.79);
  s.shell([[.95,.179,.127],[.965,.184,.131],[.99,.184,.130]],p.ink,LEATHER,12,.77);
  s.shell([[1.03,.148,.044,0,-.108],[1.08,.177,.056,0,-.112],[1.27,.180,.058,0,-.108],[1.375,.119,.038,0,-.093]],
    p.carrier,CANVAS,16,.58,0,{side:-1,dye:p.panel});
  for(const side of [-1,1]){
    s.band([[side*.133,1.426,-.083],[side*.123,1.354,-.145],[side*.110,1.246,-.161]],.046,-.009,p.binding,CANVAS);
    s.shell([[1.041,.065,.028,side*.075,-.152],[1.070,.074,.041,side*.075,-.154],[1.146,.069,.039,side*.075,-.155]],
      p.carrier,CANVAS,10,.56,0,{side:-1,dye:p.panel});
  }
  s.shell([[1.038,.124,.059,0,.139],[1.09,.168,.078,0,.147],[1.3,.169,.08,0,.150],[1.351,.132,.064,0,.14]],p.carrier,CANVAS,14,.60,0,{side:1,dye:p.panel});
  burden(s,team);
  tailorFieldLivery(s,team);
  s.shell([[1.37,.14,.103,-.017,.003],[1.411,.161,.130],[1.503,.092,.097],[1.525,.077,.082]],p.shawl,CANVAS,14,.9,.04);
  s.bone=1;
  s.shell([[1.50,.061,.071,0,-.008],[1.548,.095,.100,0,-.022],[1.622,.116,.108,0,-.014],[1.69,.099,.101,0,.002]],
    p.skin,SKIN,16,.84);
  s.shell([[1.634,.107,.119,0,-.038],[1.653,.124,.134,0,-.045],[1.670,.119,.117]],p.ink,LEATHER,14,.86);
  s.shell([[1.653,.122,.118],[1.69,.14,.132,-.006,.002],[1.741,.111,.108,-.012,.009],[1.775,.049,.057,-.014,.014]],
    p.cap,CANVAS,16,.88);
  return s.geometry(true);
}
function body(team,detail) {
  if(!detail)return fieldBody(uniforms[team],team);
  const s=new Tailor(detail),p=uniforms[team];
  // A dropped field jacket: fitted waistband, articulated shoulder and neck.
  s.shell([[.875,.169,.116,0,.030],[.905,.191,.126,0,.023],[.937,.185,.125,0,.020],
    [1.012,.196,.128,0,.020],[1.053,.178,.122,0,.012],[1.13,.196,.149],
    [1.25,.213,.157],[1.35,.225,.142],[1.409,.204,.123],[1.467,.134,.103,0,.004],[1.488,.081,.084]],
    p.jacket,CANVAS,18,.87,.04);
  s.shell([[.954,.179,.125,0,.017],[.960,.183,.129,0,.017],[.996,.185,.128,0,.017],[1.001,.180,.124,0,.017]],p.ink,LEATHER,16,.77);
  // Chest carrier clears the shoulder and curves close to the body, with
  // radiused sewn corners and raised chamfers instead of a square chest box.
  s.shell([[1.027,.147,.034,0,-.108],[1.052,.174,.047,0,-.109],[1.18,.183,.061,0,-.113],
    [1.291,.177,.060,0,-.111],[1.356,.136,.041,0,-.096],[1.386,.110,.029,0,-.096]],
    p.carrier,CANVAS,14,.52,0,{side:-1,dye:p.panel});
  for(const side of [-1,1]){
    s.band([[side*.137,1.435,-.082],[side*.126,1.366,-.141],[side*.115,1.289,-.162],
      [side*.110,1.227,-.170]],.047,-.010,p.binding,CANVAS);
    s.band([[side*.12,1.351,-.149],[side*.118,1.327,-.158]],.055,-.010,p.ink,HARD);
  }
  for(let i=0;i<3;i++){
    const x=(i-1)*.096,z=-.157+Math.abs(i-1)*.013,lean=(i-1)*.006;
    s.shell([[1.035,.030,.025,x-lean,z],[1.050,.045,.037,x-lean,z-.001],
      [1.126,.045,.042,x,z-.009],[1.16,.042,.036,x,z-.005],[1.175,.035,.025,x,z]],
      i===1?p.binding:p.carrier,CANVAS,10,.57,0,i===1?null:{side:-1,dye:p.panel});
    s.shell([[1.128,.044,.037,x,z-.010],[1.141,.047,.043,x,z-.009],[1.155,.044,.039,x,z-.007]],
      p.binding,CANVAS,10,.58);
  }
  // The quartermaster's bedroll and expedition satchel stay identifiable at LOD.
  s.shell([[1.035,.106,.064,0,.143],[1.055,.154,.073,0,.153],[1.15,.176,.078,0,.149],
    [1.302,.172,.086,0,.149],[1.349,.147,.065,0,.141],[1.365,.124,.056,0,.138]],
    p.carrier,CANVAS,14,.57,.018,{side:1,dye:p.panel});
  s.shell([[1.178,.162,.064,0,.154],[1.202,.178,.079,0,.154],[1.244,.178,.083,0,.154],[1.281,.166,.072,0,.151]],
    p.binding,LEATHER,14,.55);
  for(const side of [-1,1]){
    s.band([[side*.118,1.392,.135],[side*.117,1.332,.202],[side*.108,1.24,.232],[side*.100,1.102,.216]],
      .032,.007,p.ink,LEATHER);
    if(detail)s.band([[side*.109,1.272,.234],[side*.108,1.252,.234]],.038,.010,p.bolt,HARD);
  }
  burden(s,team);
  tailorFieldLivery(s,team);
  // The stitched hip wraps into the leg opening; fabric inside each crease
  // is dyed darker. A pocket and its curved flap hang from the off side.
  s.shell([[.798,.143,.096,0,.023],[.840,.175,.116,0,.024],[.875,.180,.122,0,.024],[.905,.165,.109,0,.024]],
    p.carrier,CANVAS,16,.87,.045);
  s.shell([[.901,.029,.047,.158,.040],[.922,.046,.064,.165,.046],[1.009,.048,.062,.167,.051],
    [1.057,.045,.057,.168,.052]],p.carrier,CANVAS,12,.62);
  s.shell([[1.006,.047,.060,.168,.052],[1.029,.050,.065,.167,.052],[1.051,.047,.062,.167,.052]],p.binding,LEATHER,12,.65);
  // Wind scarf rotates toward one shoulder, one loose patterned end.
  s.shell([[1.368,.138,.102,-.021,.003],[1.41,.161,.132,-.006,.006],[1.458,.127,.116,.005,-.001],
    [1.505,.092,.092,.005,-.002],[1.527,.076,.080,.004,-.006]],p.shawl,CANVAS,16,.97,.067);
  s.band([[-.076,1.464,-.085],[-.112,1.398,-.116],[-.161,1.352,-.103],[-.164,1.259,-.118],[-.147,1.223,-.110]],
    .060,-.009,p.shawl,CANVAS);
  s.band([[-.162,1.293,-.127],[-.164,1.270,-.128]],.061,-.004,p.stripe,CANVAS);
  s.bone=1;
  // Salt-weathered cheeks, brow and nose form a readable face under the peak.
  s.shell([[1.488,.054,.065,0,-.002],[1.514,.073,.084,0,-.019],[1.541,.089,.097,0,-.021],
    [1.579,.104,.102,0,-.023],[1.622,.114,.106,0,-.015],[1.65,.110,.104,0,-.011],
    [1.688,.096,.097,0,.004],[1.713,.062,.071,0,.003]],p.skin,SKIN,16,.86);
  s.shell([[1.507,.054,.072,0,-.005],[1.523,.075,.094,0,-.017],[1.55,.089,.096,0,-.019],
    [1.563,.087,.088,0,-.017]],team?'#604739':'#775746',SKIN,14,.82);
  s.shell([[1.563,.025,.012,0,-.113],[1.574,.032,.026,0,-.121],[1.588,.019,.021,0,-.119],
    [1.628,.012,.013,0,-.105]],p.skin,SKIN,10,.8);
  for(const side of [-1,1]){
    if(detail)s.shell([[1.565,.010,.025,side*.101,.001],[1.581,.024,.032,side*.103,.002],[1.613,.023,.034,side*.103,.006],
      [1.632,.010,.025,side*.101,.009]],p.skin,SKIN,10);
    // Brow narrows toward the nose. The eyelids sit proud of the cheek and
    // conceal the upper edge of the iris from this standing-height sightline.
    s.shell([[1.600,.017,.007,side*.047,-.116],[1.606,.025,.012,side*.048,-.116],
      [1.611,.021,.010,side*.047,-.117]],'#b6a68d',SKIN,10,.84);
    if(detail)s.shell([[1.601,.006,.007,side*.045,-.125],[1.606,.008,.008,side*.044,-.125],
      [1.611,.006,.007,side*.045,-.125]],p.ink,SKIN,8);
    s.band([[side*.047,1.623,-.117],[side*.048,1.615,-.124]],.047,-.004,'#5d463a',SKIN);
    if(detail)s.band([[side*.063,1.593,-.117],[side*.067,1.587,-.116]],.027,-.002,p.skin,SKIN);
  }
  if(detail){
    s.welt([[-.051,1.590,-.113],[-.038,1.580,-.126],[-.032,1.569,-.124]],.0035,team?'#8b604b':'#936c55',SKIN,5);
    s.welt([[-.041,1.549,-.120],[-.015,1.545,-.126],[.014,1.545,-.125],[.037,1.551,-.118]],.0035,'#5b4239',SKIN);
    s.welt([[-.023,1.539,-.124],[.005,1.538,-.126],[.027,1.540,-.123]],.003,'#9f705c',SKIN);
    for(const side of [-1,1])
      s.welt([[side*.117,1.620,.008],[side*.122,1.614,.014],[side*.125,1.590,.014],[side*.119,1.581,.009]],.004,'#8e614c',SKIN);
  }
  // Asymmetric soft driver's cap. The brim shades the face; the bright visible
  // crown panel and the rolled blanket distinguish the carrier behind the wave.
  s.shell([[1.641,.114,.107,0,-.003],[1.648,.124,.120,-.002,-.002],[1.668,.127,.127,-.003,-.006],
    [1.694,.137,.131,-.009,.002],[1.731,.130,.123,-.012,.008],[1.760,.097,.101,-.016,.012],
    [1.775,.054,.059,-.016,.014]],p.cap,CANVAS,18,.89,.025);
  s.shell([[1.643,.112,.113,-.001,-.054],[1.651,.124,.127,-.001,-.048],[1.661,.114,.126,-.002,-.026]],
    p.ink,LEATHER,16,.93);
  s.shell([[1.651,.124,.117,-.001,-.006],[1.658,.127,.125,-.002,-.005],[1.673,.130,.126,-.004,-.005]],
    p.binding,LEATHER,16,.95);
  if(detail){
    s.band([[-.038,1.721,-.119],[-.036,1.704,-.129],[-.037,1.682,-.132]],.027,-.003,p.shawl,CANVAS);
    for(const side of [-1,1]){
      s.band([[side*.162,1.220,-.141],[side*.161,1.200,-.151]],.024,-.007,p.bolt,HARD);
      s.band([[side*.091,1.138,-.200],[side*.092,1.126,-.202]],.016,-.004,p.ink,HARD);
    }
  }
  return s.geometry(true);
}

function arms(team,detail) {
  const p=uniforms[team],s=new Tailor(detail);
  // Rigid weights per cut of the garment, posed through existing grip joints.
  for(const side of [-1,1]){
    s.bone=side<0?0:3;
    s.shell([[-.11,.043,.043],[-.035,.072,.073],[.10,.089,.086,side*.003,.003],[.245,.087,.085,side*.004,.006],
      [.41,.084,.077,side*.001,.007,.035,-.026],[.49,.074,.070,side*.004,.002,.046,-.025],[.60,.079,.076,side*.008,.007,-.06,.02],
      [.72,.065,.061,side*.002,.005,-.04,.02],[.80,.075,.071,side*.002,-.001,.033,-.034],[1.04,.055,.055]],
      p.jacket,CANVAS,14,.94,.053);
    s.shell([[.14,.089,.086,0,.003,side*.055,-.030],[.18,.095,.091,0,.004,side*.054,-.034],
      [.27,.093,.089,0,.005,side*.058,-.036],[.31,.089,.087,0,.006,side*.051,-.034]],p.stripe,CANVAS,14,.86,.033);
    if(detail){
      s.band([[side*.004,.62,.071],[side*.013,.52,.075],[side*.017,.41,.086]],.030,.006,p.binding,CANVAS);
    }
    if(detail)s.shell([[.84,.051,.057,0,-.004,.033,-.016],[.90,.067,.071,0,-.009,.04,-.01],
      [1.015,.061,.065,0,-.008,.026,-.018],[1.055,.054,.054,0,-.005]],p.pad,LEATHER,12,.82);
    s.bone++;
    s.shell([[-.052,.052,.056],[.03,.071,.071],[.16,.070,.065],[.32,.056,.060],[.38,.066,.061],
      [.51,.060,.058],[.59,.055,.055],[.68,.060,.059],[.77,.050,.051],[.85,.048,.049],[.94,.043,.044]],
      p.jacket,CANVAS,12,.93,.045);
    s.shell([[.71,.052,.053],[.77,.055,.056],[.88,.050,.050],[.98,.042,.046]],p.binding,LEATHER,12,.87);
    s.bone++;
    s.shell([[-.042,.032,.040,0,.002],[-.025,.042,.055,0,.005],[.012,.045,.056,0,.005],
      [.035,.036,.051,.002,.007],[.046,.023,.037,.004,.008]],p.boot,LEATHER,12,.75);
    // Four bent fingers taper into the grip rather than a single squared fist.
    const count=detail?4:0;
    for(let j=0;j<count;j++){
      const z=detail?-.030+j*.068/(count-1):.002;
      s.shell([[-.031,.009,.008,-side*.037,z],[-.011,.015,.010,-side*.045,z],[.012,.013,.011,-side*.043,z],
        [.030,.012,.012,-side*.032,z],[.035,.010,.011,-side*.024,z]],p.ink,LEATHER,8);
    }
    s.shell([[-.009,.016,.022,side*.023,-.030],[.011,.019,.025,side*.032,-.029],
      [.029,.015,.025,side*.031,-.016],[.038,.011,.019,side*.024,-.007]],p.boot,LEATHER,10);
  }
  return s.geometry(true);
}
function legs(team,detail) {
  const p=uniforms[team],s=new Tailor(detail);
  for(const side of [-1,1]){
    s.bone=side<0?0:3;
    s.shell([[0,.091,.089],[.09,.109,.112],[.25,.112,.115],[.44,.105,.108],[.60,.092,.095],
      [.69,.095,.097,side*.003,.004,side*.028,.030],[.74,.083,.084,0,0,side*.048,.032],
      [.81,.088,.088,-side*.011,-.006,-side*.046,-.026],[.89,.079,.080,-side*.008,0,-side*.04,-.029],
      [.94,.086,.081,0,.004,side*.034,.018],[1.045,.074,.071]],p.trouser,CANVAS,14,.82,.074);
    s.shell([[.30,.022,.057,side*.085,0],[.34,.031,.065,side*.086,0],[.65,.023,.060,side*.075,.003],
      [.70,.018,.049,side*.073,.003]],p.pocket,CANVAS,10,.63);
    if(detail)s.shell([[.31,.030,.064,side*.085,0],[.34,.035,.068,side*.086,-.002],[.39,.032,.068,side*.083,0],
      [.42,.026,.062,side*.083,0]],p.carrier,CANVAS,10,.61);
    if(detail){
      s.band([[0,.81,.084],[-side*.014,.75,.090],[side*.019,.72,.094]],.096,.006,p.carrier,CANVAS);
      s.band([[side*.002,.51,.103],[side*.027,.46,.106]],.097,.004,p.binding,CANVAS);
    }
    s.bone++;
    s.shell([[-.06,.072,.074],[0,.074,.075],[.08,.081,.079],[.18,.076,.077],[.33,.082,.086],[.47,.073,.078],
      [.59,.061,.059,0,0,.025,.015],[.70,.072,.064,side*.004,-.006,.046,0],[.77,.060,.060,0,0,.051,-.018],
      [.87,.065,.055,0,.003,-.033,.032],[1.02,.057,.052]],p.trouser,CANVAS,14,.85,.055);
    s.shell([[.046,.041,.017,0,.067],[.09,.061,.024,0,.069],[.185,.064,.028,0,.074],[.29,.051,.024,0,.076],[.36,.034,.014,0,.070]],
      p.pad,LEATHER,12,.70);
    s.shell([[.51,.068,.072],[.54,.078,.081],[.595,.074,.075],[.613,.071,.070]],p.boot,LEATHER,12);
    if(detail)s.shell([[.80,.059,.055],[.83,.066,.061],[.88,.065,.060]],p.binding,LEATHER,12);
    s.bone++;
    s.shell([[-.080,.065,.123,0,-.039],[-.074,.076,.140,0,-.039],[-.057,.078,.140,0,-.040],[-.049,.073,.134,0,-.036]],
      p.ink,HARD,16,.65);
    s.shell([[-.056,.073,.136,0,-.038],[-.040,.077,.133,0,-.037],[-.011,.074,.108,0,-.025],
      [.025,.064,.085,0,-.014],[.055,.061,.063,0,-.006],[.091,.066,.061,0,-.004],[.119,.059,.055,0,-.003]],
      p.boot,LEATHER,14,.78);
    if(detail)s.shell([[.02,.061,.075,0,-.005],[.030,.068,.075,0,-.007],[.050,.067,.070,0,-.007],[.056,.062,.065,0,-.004]],p.ink,LEATHER,12,.73);
    if(detail){
      s.band([[0,.076,-.063],[0,.045,-.088],[0,.001,-.133]],.072,-.006,p.pad,LEATHER);
      for(const [y,z] of [[.070,-.071],[.046,-.093],[.025,-.108]]){
        s.welt([[-.030,y+.008,z],[0,y-.001,z-.007],[.032,y-.008,z-.015]],.0036,p.ink,CANVAS);
        s.welt([[.030,y+.008,z],[-.002,y-.003,z-.009],[-.032,y-.008,z-.015]],.003,p.carrier,CANVAS);
      }
      s.welt([[-.061,-.024,-.098],[-.043,-.022,-.130],[0,-.022,-.148],[.047,-.023,-.127],[.061,-.026,-.098]],
        .0032,p.carrier,LEATHER);
    }
  }
  return s.geometry(true);
}
function skinned(geometry,material,name,count=6) {
  const mesh=new T.SkinnedMesh(geometry,material);
  const bones=Array.from({length:count},()=>new T.Bone());
  mesh.name=name;
  mesh.add(...bones);mesh.bind(new T.Skeleton(bones));
  mesh.boundingSphere=new T.Sphere(new T.Vector3(0,.91,0),1.05);
  return mesh;
}

export function quartermasterArms(team,detail,reduced) {
  return skinned(cached('arms'+team+detail,()=>arms(team,detail)),operatorSurface(reduced),'Operator equipment grip');
}
export function quartermasterModel(team,detail,software,gun) {
  const m=new T.Group(),material=operatorSurface(software||!detail);
  const torso=skinned(cached('body'+team+detail,()=>body(team,detail)),material,'Quartermaster field jacket and carrier',2);
  const boots=skinned(cached('legs'+team+detail,()=>legs(team,detail)),material,'Quartermaster planted stride');
  m.add(torso,boots,gun);
  m.userData.gun=gun;
  m.userData.gripPose=true;
  m.userData.carrierDetail=detail;
  m.userData.stride={torso,boots,phase:0,blend:0,dirX:0,dirZ:-1};
  gun.position.set(.12,1.28,-.22);
  m.addEventListener('removed',()=>{torso.skeleton.dispose();boots.skeleton.dispose();});
  poseQuartermasterStride(m,0,0,0);
  return m;
}

const hip=new T.Vector3(),knee=new T.Vector3(),ankle=new T.Vector3(),axis=new T.Vector3(),bend=new T.Vector3();
const right=new T.Vector3(),forward=new T.Vector3(),basis=new T.Matrix4();
const clamp=T.MathUtils.clamp;
function segment(bone,a,b) {
  axis.subVectors(b,a);const length=axis.length();
  axis.multiplyScalar(1/length);
  right.set(-axis.y,axis.x,0).normalize();
  forward.crossVectors(right,axis);
  basis.makeBasis(right,axis,forward);
  bone.position.copy(a);bone.quaternion.setFromRotationMatrix(basis);bone.scale.y=length;
}
export function poseQuartermasterStride(m,dx,dz,dt,ground,grounded,speed=0,reduced=false) {
  const s=m.userData.stride,dist=Math.hypot(dx,dz),yaw=m.rotation.y,cs=Math.cos(yaw),sn=Math.sin(yaw);
  // Advance the tread in travelled metres. A stationary pose cannot march in
  // place. Large position corrections start a fresh planted stance.
  // A detached boot follows the actual lifted body through a jump. In older
  // poses the vertical separation from the registered floor supplies the fallback.
  s.airborne=grounded===false || (grounded==null && ground && m.position.y-ground(m.position.x,m.position.z)>.045);
  const moving=!reduced&&!s.airborne && dist>.00015 && dist<.65;
  const feet=s.feet??=[{point:{}},{point:{}}];
  if(moving){
    s.dirX=dx/dist*cs-dz/dist*sn;s.dirZ=dx/dist*sn+dz/dist*cs;
    const rate=clamp(speed>.1?speed:dist/Math.max(.008,dt),.5,5.5);
    s.rate=s.rate?s.rate+(rate-s.rate)*(1-Math.exp(-dt*14)):rate;
    const run=T.MathUtils.smoothstep(s.rate,1.8,4.8);
    s.strideLength=(1.32+1.02*run)*(.8+.2*Math.abs(s.dirZ));
    s.stance=.55-.22*run;
    s.phase=(s.phase+dist/s.strideLength)%1;
  }
  s.still=moving?0:(s.still??0)+dt;
  const target=moving||s.rate&&s.still<.06?1:0;
  if(reduced||dist>=.65||s.airborne){s.blend=0;s.rate=0;}
  else s.blend+=(target-s.blend)*(1-Math.exp(-dt*(moving?34:15)));
  const stance=s.stance??.55,strideLength=s.strideLength??1.32;
  const bones=s.boots.skeleton.bones,ys=m.scale.y;
  const swing=Math.sin(2*Math.PI*s.phase),load=Math.cos(2*Math.PI*s.phase);
  const jacket=s.torso.skeleton.bones[0];
  jacket.rotation.y=-.054*swing*s.blend;
  jacket.rotation.z=.009*load*s.blend;
  jacket.position.set(.006*load*s.blend,-.009*Math.abs(swing)*s.blend,0);
  for(let i=0;i<2;i++){
    const side=i?1:-1,phase=(s.phase+i*.5)%1,gait=s.blend;
    const swing=Math.max(0,(phase-stance)/(1-stance));
    const ease=swing*swing*(3-2*swing);
    const tread=(stance*.5-phase+ease)*strideLength;
    const lift=Math.sin(Math.PI*swing)**2*(.087+.071*T.MathUtils.smoothstep(s.rate??0,1.8,4.8))*gait;
    const across=Math.abs(s.dirX)*gait;
    const x=side*(.107+.079*across)+s.dirX*tread*gait,z=side*(.045+.133*across)+s.dirZ*tread*gait;
    // Sample the same terrain already revealed under this actor. Never carry
    // a planted ankle across a culled actor or an interpolator reset.
    const worldX=m.position.x+cs*x+sn*z,worldZ=m.position.z-sn*x+cs*z;
    const foot=feet[i],plant=phase<stance&&gait>.93;
    foot.touch=plant&&!foot.planted;foot.planted=plant;
    foot.point.x=worldX;foot.point.z=worldZ;
    const floor=ground?ground(worldX,worldZ):m.position.y;
    const height=s.airborne?.065:clamp(floor-m.position.y,-.22,.22)/ys;
    // Pitch/roll the sole onto the local terrain at the planted toe and instep.
    const gradeForward=ground&&!s.airborne?(ground(worldX-.12*sn,worldZ-.12*cs)-floor)/(.12*ys):0;
    const gradeAcross=ground&&!s.airborne?(ground(worldX+.075*cs,worldZ-.075*sn)-floor)/(.075*ys):0;
    const heel=.070*Math.sin(Math.PI*swing*2)*gait;
    ankle.set(x,height+.081+lift+Math.abs(heel)*.14,z);
    hip.set(side*.109-.011*Math.sin(2*Math.PI*s.phase)*gait,.887-.024*gait*Math.abs(Math.sin(2*Math.PI*s.phase)),.012);
    // Equal-length analytic two-link solve. Knees flex toward the toes,
    // including during strafing and crouching, while soles preserve the floor.
    axis.subVectors(ankle,hip);
    const length=axis.length();
    axis.multiplyScalar(1/length);
    bend.set(side*.09,0,-1).addScaledVector(axis,-(side*.09*axis.x-axis.z)).normalize();
    knee.copy(hip).addScaledVector(axis,length*.51).addScaledVector(bend,Math.sqrt(Math.max(.002,.436**2-(length*.50)**2)));
    segment(bones[3*i],hip,knee);segment(bones[3*i+1],knee,ankle);
    bones[3*i+2].position.copy(ankle);
    bones[3*i+2].rotation.set(heel+clamp(Math.atan(gradeForward),-.45,.45),side*.062,clamp(Math.atan(gradeAcross),-.45,.45));
  }
}

const contactPoint=new T.Vector3(),contactMatrix=new T.Matrix4();
// Write soft foot contact only after the ordinary living-POV draw admitted
// the hero. Each grounded ankle must independently pass its own sight ray.
export function writeHeroContacts(pool,m,ground,visible) {
  if(m.userData.stride?.airborne||m.userData.treatmentStance?.amount>0)return;
  const cs=Math.cos(m.rotation.y),sn=Math.sin(m.rotation.y);
  for(let i=0;i<2;i++){
    const leg=m.userData.legs?.[i];
    const foot=leg?leg.skeleton.bones[2]:m.userData.stride.boots.skeleton.bones[2+i*3];
    const u=foot.position.x+(leg?.position.x??0),v=foot.position.z-.034;
    const x=m.position.x+cs*u+sn*v,z=m.position.z-sn*u+cs*v;
    const sole=leg?leg.position.y*m.scale.y+foot.position.y-.107:(foot.position.y-.081)*m.scale.y;
    const y=ground(x,z),lift=m.position.y+sole-y;
    if(lift>.078 || !visible(contactPoint.set(x,y+.081*m.scale.y,z)))continue;
    for(const [initialW,initialD] of [[.36,.48],[.219,.355]]){
      if(pool.count>=pool.instanceMatrix.count)return;
      const fade=1-.47*clamp(lift/.08,0,1),w=initialW*fade,d=initialD*fade;
      const xu=cs*w,zu=-sn*w,xv=sn*d,zv=cs*d;
      const yu=ground(x+xu*.5,z+zu*.5)-ground(x-xu*.5,z-zu*.5);
      const yv=ground(x+xv*.5,z+zv*.5)-ground(x-xv*.5,z-zv*.5);
      contactMatrix.set(xu,0,xv,x,yu,1,yv,y+.029,zu,0,zv,z,0,0,0,1);
      pool.setMatrixAt(pool.count++,contactMatrix);
    }
  }
}
