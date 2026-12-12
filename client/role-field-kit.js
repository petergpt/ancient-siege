// Sewn cloth and forged shells joined to the ordinary torso draw. Front is -Z.
// Broad faces carry the house dye; stitching and fastenings only add close detail.
const house = [
  {cloth:'#40878f',shade:'#254754',facing:'#b0dbd8',plate:'#466877',metal:'#d2d9c4',wood:'#947746'},
  {cloth:'#bc6043',shade:'#55313c',facing:'#f2bc81',plate:'#81514a',metal:'#ebc98f',wood:'#957050'},
];

// A closed contour with chamfered corners. The widths, depths and centres
// change at each seam, allowing pauldrons to flare and taper around the arm.
const contour=[[-.67,-1],[.67,-1],[1,-.58],[1,.60],[.65,1],[-.65,1],[-1,.60],[-1,-.58]];
function sewn(s,rings,sides,lid) {
  const course=rings.map(([y,x,z,rx,rz,lean=0])=>contour.map(([u,v])=>[x+rx*u,y+lean*u,z+rz*v]));
  const [y,x,z]=rings[Math.floor(rings.length/2)];
  const mid=[x,y,z];
  for(let row=1;row<course.length;row++){
    const low=course[row-1],high=course[row];
    for(let i=0;i<low.length;i++){
      const j=(i+1)%low.length;
      const tint=sides[i];
      s.clothFace(tint,low[i],low[j],high[j],true,mid);
      s.clothFace(tint,low[i],high[j],high[i],true,mid);
    }
  }
  for(const cap of [course[0],course.at(-1)]){
    for(let i=1;i<cap.length-1;i++)s.clothFace(lid,cap[0],cap[i],cap[i+1],true,mid);
  }
}

function swatch(front,side,back=front){
  return [front,front,side,side,back,back,side,side];
}

// Cut and fold a cloth panel from its left/right edge and raised centre seam.
// The front/back winding is provided by Sculpt for cloth visible from either side.
function cloth(s,rows,light,dark){
  for(let i=1;i<rows.length;i++){
    const [a,b,c]=rows[i-1],[d,e,f]=rows[i];
    s.clothFace(light,a,d,e); s.clothFace(light,a,e,b);
    s.clothFace(dark,b,e,f); s.clothFace(dark,b,f,c);
  }
}
function scout(s,p,near) {
  // Weather cape ends at the left hip; the right shoulder stays free to sight.
  const clothFace=swatch(p.facing,p.cloth,p.cloth);
  sewn(s,[[1.20,-.227,.035,.204,.143,.089],[1.438,-.185,.018,.205,.186,.073],[1.522,-.061,.005,.126,.123,.018]],clothFace,p.facing);
  cloth(s,[
    [[-.34,1.38,.084],[-.26,1.46,.149],[-.042,1.51,.123]],
    [[-.423,1.11,.157],[-.288,1.18,.244],[.057,1.32,.286]],
    [[-.389,.795,.205],[-.248,.91,.278],[.098,1.03,.275]],
  ],p.cloth,p.shade);
  // A cased, tapering brass spotting glass rides diagonally on the right sling.
  const butt=[.109,1.02,.215],mouth=[.331,1.74,.182];
  s.rod('#554537',butt,mouth,.115,8);
  s.rod('#b9955e',[.237,1.43,.197],[.333,1.754,.182],.137,8);
  s.rod('#253537',[.293,1.615,.189],[.343,1.782,.179],.171,8);
  s.rod('#e3ce96',[.337,1.760,.181],[.349,1.799,.178],.166,8);
  // A bias-bound lower hem curls over the scout's free shoulder.
  cloth(s,[[[-.346,1.379,-.046],[-.31,1.39,-.142],[-.229,1.354,-.162]],
    [[-.359,1.30,-.042],[-.323,1.307,-.138],[-.24,1.272,-.165]]],p.facing,'#d6d4ac');
  if(near)s.rod(p.wood,[.22,1.374,.200],[.229,1.40,.199],.132,8);
}
function warden(s,p,near){
  // Overlapping flared lames, wider at the bottom; lifted inner rim protects
  // the ear but leaves the visor and gun lane open.
  for(const sign of [-1,1]){
    const shell=swatch(p.cloth,p.plate,p.cloth);
    sewn(s,[[1.26,sign*.307,.01,.147,.145,-sign*.08],
      [1.414,sign*.304,.013,.154,.196,-sign*.073],
      [1.591,sign*.239,.025,.133,.147,-sign*.091],
      [1.649,sign*.171,.022,.069,.101,-sign*.022]],shell,p.metal);
    sewn(s,[[1.304,sign*.318,.014,.148,.173,-sign*.069],
      [1.405,sign*.309,.014,.156,.200,-sign*.074]],swatch(p.metal,p.cloth),p.plate);
    if(near)s.rod(p.wood,[sign*.222,1.305,.174],[sign*.228,1.48,.171],.058,6);
  }
  sewn(s,[[1.073,0,-.167,.088,.036],[1.26,0,-.158,.196,.066],
    [1.397,0,-.129,.205,.073],[1.452,0,-.090,.151,.056]],swatch(p.plate,p.shade),p.metal);
}
function medic(s,p,near) {
  // The off-white oilcloth yoke descends into two separate apron leaves. The
  // coloured facing is visible from in front even while the hands are working.
  sewn(s,[[1.292,0,-.013,.286,.175],[1.401,0,-.017,.307,.180],
    [1.488,-.018,.005,.171,.129]],swatch('#e2daba','#b7b493'), '#f0e4c4');
  cloth(s,[[[-.238,1.371,-.162],[-.164,1.424,-.193],[-.100,1.474,-.151]],
    [[-.167,1.137,-.177],[-.100,1.160,-.211],[-.064,1.209,-.199]]],p.cloth,p.facing);
  for(const side of [-1,1]){
    const hip=side*.107;
    cloth(s,[
      [[hip-.092,1.16,-.184],[hip,1.18,-.211],[hip+.092,1.16,-.176]],
      [[hip-.103,.985,-.158],[hip,.96,-.193],[hip+.104,.99,-.158]],
      [[hip-.119,.662+side*.026,-.146],[hip,.639,-.196],[hip+.109,.703,-.151]],
    ],side===1?'#e3d9b8':'#c3c1a4',side===1?'#b8b69d':'#d6ceb0');
  }
  // A rolled evacuation litter, lashed to two ash poles over the left shoulder.
  s.rod('#eee1bd',[-.175,.92,.207],[-.264,1.735,.211],.224,8);
  // Weather boots cap the folded ends of the carrying litter.
  s.rod('#2e363a',[-.256,1.68,.211],[-.27,1.78,.214],.227,8);
  for(const side of [-1,1]){
    const cap=-.274+side*.071;
    s.rod('#7b634a',[-.168+side*.067,.88,.205],[cap,1.855,.215],.043,7);
    s.rod(p.cloth,[cap+.002,1.80,.215],[cap-.005,1.87,.216],.054,7);
  }
  s.rod(p.cloth,[-.224,1.37,.212],[-.236,1.489,.212],.231,8);
  if(near)s.rod('#735c47',[-.191,1.055,.208],[-.196,1.089,.21],.217,8);
}
function trickster(s,p,near) {
  // A deep hood rises and hooks away from the face; the pale underside of
  // its brim breaks above the dark eye slot even in the field mesh.
  const violet='#a68bc9',shade='#392c4e';
  sewn(s,[[1.489,.004,.016,.144,.147],[1.654,-.012,.026,.165,.172],
    [1.752,-.019,.049,.147,.157],[1.859,-.059,.087,.091,.107],
    [1.946,-.184,.173,.031,.049]],[p.facing,shade,violet,'#d1badb',violet,shade,shade,p.cloth],p.facing);
  for(const side of [-1,1]){
    // The split streamer cape wraps each hip and hangs in two angular tails.
    const hip=side*.175;
    cloth(s,[
      [[hip-.093,1.46,.046],[hip,1.493,.171],[hip+.091,1.441,.059]],
      [[hip-.128,1.258,.186],[hip,1.259,.284],[hip+.115,1.278,.187]],
      [[hip-.091,.904,.176],[hip,.841,.289],[hip+.092,.979,.168]],
      [[side*.359,.715,.248],[side*.329,.60,.286],[side*.278,.743,.231]],
    ],side<0?shade:violet,side<0?violet:shade);
    // Angled emitter dishes on a harness, black recess against a tarnished rim.
    s.cyl(p.metal,side*.253,1.317,.127,.227,.062,.229,0,0,side*Math.PI*.35,8);
    s.cyl(shade,side*.28,1.303,.127,.183,.037,.189,0,0,side*Math.PI*.35,8);
  }
  cloth(s,[[[-.117,1.518,-.119],[-.02,1.488,-.168],[.139,1.507,-.101]],
    [[-.204,1.273,-.160],[-.141,1.252,-.218],[.081,1.349,-.207]],
    [[-.184,1.05,-.177],[-.147,1.04,-.202],[-.061,1.152,-.204]]],p.cloth,p.shade);
  if(near)s.rod(p.facing,[-.20,1.27,-.160],[-.184,1.05,-.177],.018,5);
}

const patterns={scout,warden,medic,trickster};
export function fieldRoleKit(s,team,role,near){
  patterns[role]?.(s,house[team],near);
}
