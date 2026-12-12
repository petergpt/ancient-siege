// Face relief and pigment share coordinates so lids, cheek folds and paint
// stay on the face at either jaw width. The model faces local negative Z.
import {Color} from 'three';

const stops=[
  // Height above jaw origin, radius across jaw, front-to-back radius, centre of skull
  [-.128,.052,.060,-.030],[-.116,.092,.100,-.021],[-.094,.129,.140,-.016],
  [-.070,.155,.156,-.010],[-.045,.171,.162,-.005],[-.012,.178,.159,.006],
  [.018,.182,.157,.009],[.051,.184,.166,.010],[.080,.180,.173,.012],
  [.110,.164,.155,.025],[.137,.120,.125,.032],[.145,.076,.082,.036]
];
const sq=x=>x*x;
const bump=(x,y,cx,cy,sx,sy)=>Math.exp(-sq((x-cx)/sx)-sq((y-cy)/sy));
const saturate=x=>Math.min(1,Math.max(0,x));
// The hood encloses the back of the staff bearer's head. Keep the original
// angular stations across the exposed face and four broad panels at the nape.
const hoodedAngles=[0,1,2,3,4,5,6,7,8,12,16,20,24,25,26,27,28,29,30,31,32];
const hoodedHeights=[-.128,-.114,-.097,-.080,-.070,-.054,-.032,-.012,.012,.030,.055,.080,.113,.145];

function skull(y){
  let i=1;
  while(i<stops.length-1&&stops[i][0]<y)i++;
  const a=stops[i-1],b=stops[i],t=saturate((y-a[0])/(b[0]-a[0]));
  return [1,2,3].map(k=>a[k]+(b[k]-a[k])*t);
}

export function laneFace(s,team,ranged,hx,hy,hz){
  const dire=team===1;
  const hide=new Color(dire?'#ac725d':'#92a783'),warm=new Color(dire?'#cb896e':'#a5b483');
  const hollow=new Color(dire?'#67464b':'#4b695e'),lip=new Color(dire?'#673e43':'#53635a');
  const mark=new Color(dire?'#753f3b':'#608779'),stain=new Color(dire?'#d3a783':'#c3ca9b');
  const gum=new Color(dire?'#875651':'#787761');
  const narrow=ranged?.90:1,eyeX=ranged?.071:.081;
  const eyeY=.020,eyeTilt=dire?.14:.065;
  function relief(x,y) {
    const u=Math.abs(x);
    return .054*bump(u,y,0,.035,.030,.078)          // bridge
      +.063*bump(u,y,0,-.018,.052,.029)           // nose tip
      +.035*bump(u,y,.040,-.027,.020,.016)        // nasal wings
      +.033*bump(u,y,.084,.054+eyeTilt*(u-eyeX),.061,.020)
      -.025*bump(u,y,eyeX,eyeY,.051,.016)         // orbit
      +.030*bump(u,y,.122,-.012,.043,.030)        // cheek
      +.060*bump(u,y,.032,-.057,.079,.021)
      +.058*bump(u,y,0,-.097,.108,.023);          // lower lip and chin
  }
  function surface(x,y){
    const [w,d,centre]=skull(y),cos=Math.sqrt(Math.max(0,1-sq(x/w)));
    return centre-d*cos-cos*cos*relief(x,y);
  }
  function vertex(x,y,z,color,nx,ny,nz){
    const k=s.vertices.length/11;
    s.vertices.push(hx+x*narrow,hy+y,hz+z,nx,ny,nz,color.r,color.g,color.b,x*4.2,y*4.2);
    return k;
  }
  function patchVertex(x,y,offset,color){
    const e=.0008,dx=(surface(x+e,y)-surface(x-e,y))/(2*e*narrow);
    const dy=(surface(x,y+e)-surface(x,y-e))/(2*e);
    const n=Math.hypot(dx,dy,1);
    return vertex(x,y,surface(x,y)-offset,color,dx/n,dy/n,-1/n);
  }
  const layers=ranged?hoodedHeights.length-1:22,sectors=ranged?hoodedAngles.length-1:32,first=s.vertices.length/11;
  for(let j=0;j<=layers;j++){
    const y=ranged?hoodedHeights[j]:-.128+.273*j/layers,[w,d,centre]=skull(y);
    for(let i=0;i<=sectors;i++){
      const a=2*Math.PI*(ranged?hoodedAngles[i]:i)/32,sin=Math.sin(a),cos=Math.cos(a),x=sin*w;
      const front=Math.max(0,cos),u=Math.abs(x);
      const z=centre-d*cos-front*front*relief(x,y);
      const cheeks=bump(u,y,.120,-.017,.048,.039);
      const socket=bump(u,y,eyeX,.020,.05,.026);
      const chin=bump(u,y,0,-.116,.12,.019);
      const mouthY=-.073+.015*sq(u/.115);
      const mouth=bump(u,y,0,mouthY,.105,.006);
      const fold=bump(u,y,.061+.36*(-.03-y),-.047,.008,.032);
      const nostril=bump(u,y,.032,-.032,.014,.008);
      // Two broken strokes follow the bone instead of wrapping a flat band.
      const paint=bump(u,y,.122,-.019-(u-.095)*.84,.047,.007)+
        .76*bump(u,y,.143,-.024-(u-.112)*.84,.040,.006);
      const color=hide.clone().lerp(warm,front*(.35*cheeks+.46*bump(u,y,0,-.022,.056,.026)))
        .lerp(hollow,saturate(.78*socket+.48*nostril+.45*fold+.25*chin)*front)
        .lerp(lip,mouth*.86*front).lerp(mark,saturate(paint)*.84*front)
        .lerp(stain,.47*front*bump(u,y,.030,.070,.011,.031));
      const nx=sin/w,nz=-cos/d,n=Math.hypot(nx,nz);
      if(front>.08)patchVertex(x,y,0,color);
      else vertex(x,y,z,color,nx/n,0,nz/n);
      if(j>0&&i>0){
        const hi=first+j*(sectors+1)+i,lo=hi-(sectors+1);
        s.indices.push(lo-1,hi-1,hi,lo-1,hi,lo);
      }
    }
  }

  // Closed almond rims project the eyes onto their own cheek surface. A
  // darker iris/pupil interrupts the pale eye even in the frontal close view.
  const rim=new Color(dire?'#573934':'#485748'),white=new Color(dire?'#c8af7f':'#c4ccb1');
  const iris=new Color(dire?'#e6ac51':'#8abfa8'),ink=new Color('#32382f'),glint=new Color('#ead8ac');
  function disc(x,y,rx,ry,offset,color,side,almond=false){
    const ct=patchVertex(x,y,offset+.0016,color);
    const n=ranged?(rx>=.03?10:6):14;
    for(let i=0;i<n;i++){
      const t=i*Math.PI*2/n,dx=Math.cos(t)*rx;
      const dy=Math.sin(t)*ry*(almond?(.42+.58*Math.abs(Math.sin(t))):1);
      patchVertex(x+dx,y+dy+side*eyeTilt*dx,offset,color);
    }
    for(let i=0;i<n;i++)s.indices.push(ct,ct+1+(i+1)%n,ct+1+i);
  }
  for(const side of [-1,1]){
    const x=side*eyeX;
    disc(x,eyeY,.043,.0165,.004,rim,side,true);
    disc(x,eyeY+.001,.036,.0105,.0065,white,side,true);
    disc(x-side*.003,eyeY+.001,.011,.009,.010,iris,side);
    disc(x-side*.003,eyeY+.001,.0045,.008,.013,ink,side);
    disc(x-side*.006,eyeY+.004,.0023,.0021,.015,glint,side);
    disc(side*.030,-.031,.010,.0046,.003,rim,side,true);
    // Each tusk grows out of a gum collar and curves back into the cheek.
    const ty=ranged?-.083:-.081,span=ranged?.86:1;
    const rings=[[0,.013,.011],[.014,.015,.012],[.035,.011,.009],[.052,.006,.005],[.062,.0012,.0012]];
    const base=s.vertices.length/11,sides=ranged?6:9;
    for(let row=0;row<rings.length;row++){
      const [h,rx,rz]=rings[row],t=h/.062;
      const cy=ty+h*span,cx=side*(.097+.018*t-.009*t*t),cz=surface(side*.097,ty)-.003-.020*Math.sin(Math.PI*t*.75);
      const bone=gum.clone().lerp(new Color(dire?'#e6c798':'#dcd4a6'),Math.min(1,.22+t*1.45));
      for(let i=0;i<sides;i++){
        const theta=i*2*Math.PI/sides;
        vertex(cx+rx*Math.sin(theta),cy,cz-rz*Math.cos(theta),bone,Math.sin(theta),.12,-Math.cos(theta));
        if(row){const hi=base+row*sides+i,lo=hi-sides,next=base+row*sides+(i+1)%sides;s.indices.push(lo,hi,next,lo,next,next-sides);}
      }
    }
  }
}
