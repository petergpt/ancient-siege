import {Vector3} from 'three';

// Each face is baked into the carriage. Its single outward winding matters
// on the far mesh, where the shoulders, cheeks and gloves are only a few pixels.
function surface(s, colour, a, b, c, inside){
  s.clothFace(colour,a.toArray(),b.toArray(),c.toArray(),true,inside.toArray());
}

function joinRings(s,lower,upper,colour,inside){
  for(let i=0;i<lower.length;i++){
    const j=(i+1)%lower.length;
    surface(s,colour,lower[i],lower[j],upper[i],inside);
    surface(s,colour,upper[i],lower[j],upper[j],inside);
  }
}

function section(x,y,z,rx,rz,tilt,n){
  return Array.from({length:n},(_,i)=>{
    const a=(i+.5)*Math.PI*2/n;
    return new Vector3(x+rx*Math.cos(a),y+tilt*Math.cos(a),z+rz*Math.sin(a));
  });
}

// Successive cross sections share their elbow/wrist seam, keeping the glove
// attached through the one-piece loading gesture on both detail tiers.
function arm(s,sections,colours,n){
  const centers=sections.map(([x,y,z])=>new Vector3(x,y,z));
  const rings=sections.map((row,i)=>{
    const axis=centers[Math.min(i+1,centers.length-1)].clone().sub(centers[Math.max(0,i-1)]).normalize();
    const side=new Vector3(1,0,0).cross(axis).normalize(),up=axis.clone().cross(side);
    return Array.from({length:n},(_,j)=>{
      const a=(j+.25)*2*Math.PI/n;
      return centers[i].clone().addScaledVector(side,row[3]*Math.cos(a)).addScaledVector(up,row[4]*Math.sin(a));
    });
  });
  for(let i=1;i<rings.length;i++)joinRings(s,rings[i-1],rings[i],colours[i-1],centers[i-1].clone().lerp(centers[i],.5));
  const end=rings.at(-1),inside=centers.at(-2).clone().lerp(centers.at(-1),.8);
  for(let j=1;j+1<n;j++)surface(s,colours.at(-1),end[0],end[j],end[j+1],inside);
}

export function siegeCrewSculpt(s,tag,dire,far){
  const vest=dire?'#883f36':'#307167',collar=dire?'#5e323a':'#284e50';
  const wrap=dire?'#b57453':'#649487',fold=dire?'#874a40':'#406b66';
  const skin=dire?'#d79b77':'#b0b788',jaw=dire?'#a5715a':'#858d67';
  const glove=dire?'#c28e65':'#c4a16a';
  const n=far?4:6;

  // The original seat, hip volume and boots stay in the chassis. The new
  // bindings are surface dressing, outside the fixed witness geometry.
  if(!far){
    for(const x of [-.476,-.148])s.rod(glove,[x-.038,.917,.198],[x+.039,.891,.194],.029,3);
    tag(4);
  }

  const shoulder=section(-.334,1.177,.366,.235,.144,-.038,n);
  const chest=new Vector3(-.329,1.125,.366);
  if(!far){
    const hem=section(-.324,1.067,.370,.184,.158,-.010,n);
    joinRings(s,hem,shoulder,vest,chest);
  }
  const neck=new Vector3(-.315,1.237,.356);
  for(let i=0;i<n;i++)surface(s,collar,shoulder[i],shoulder[(i+1)%n],neck,chest);

  const chin=section(-.302,1.194,.336,.094,.088,-.018,n);
  const cheek=section(-.308,1.300,.353,.146,.133,-.018,n);
  const brow=section(-.331,1.363,.370,.161,.143,-.027,n);
  const skull=new Vector3(-.320,1.286,.364);
  joinRings(s,chin,cheek,skin,skull);joinRings(s,cheek,brow,fold,skull);
  const crown=new Vector3(-.397,1.437,.439);
  for(let i=0;i<n;i++)surface(s,wrap,brow[i],brow[(i+1)%n],crown,skull);
  // A tied corner breaks the crown toward the outside rail and reads from behind.
  const knot=new Vector3(-.439,1.374,.409),tail=new Vector3(-.480,1.440,.485);
  const tieFace=new Vector3(-.415,1.356,.462);
  surface(s,fold,knot,crown,tail,skull);surface(s,wrap,tail,crown,tieFace,skull);
  if(!far)surface(s,fold,tieFace,knot,tail,skull);
  if(!far){
    s.wedge(jaw,-.261,1.271,.253,.106,.087,.112,-.16,.67,-.14,4);
    s.rod(fold,[-.393,1.307,.246],[-.250,1.293,.245],.046,4);
    s.rod(glove,[-.461,1.181,.287],[-.298,.990,.254],.049,4);
    s.rod(glove,[-.441,1.198,.438],[-.320,1.012,.486],.052,4);
  }
  // The outboard hand stays on the rail as the loader shifts their weight.
  const brace=[[-.458,1.177,.349,.085,.081],[-.516,1.068,.246,.066,.062]];
  if(!far)brace.push([-.487,1.014,.221,.052,.046]);
  brace.push([-.451,.976,.216,.060,.058]);
  arm(s,brace,far?[vest,glove]:[vest,skin,glove],far?3:5);
  tag(8);

  // The inboard hand and its gauntlet transfer the load from the rear tray.
  arm(s,[[-.220,1.165,.379,.081,.082],[-.110,1.096,.430,.079,.067],
    [-.139,1.024,.487,.052,.052],[-.181,.997,.531,.073,.062]],
    [vest,skin,glove],far?3:5);
  tag(11);
}
