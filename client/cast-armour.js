// Pressed shoulder lames, a riveted helmet and a leather-faced shield. The
// upper and lower borders use the faction sculpt's original metre-scale cage.
import {Color, Vector3} from 'three';

const tau=2*Math.PI;
const clamp=x=>Math.min(1,Math.max(0,x));
const shade=new Map();
function dye(name){
  if(!shade.has(name))shade.set(name,new Color(name));
  return shade.get(name);
}

// One indexed island per surface, with normals from its actual curvature.
export function sculptSurface(s,columns,rows,sample){
  const first=s.vertices.length/11,points=[],colors=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){
    const [x,y,z,c,v=1]=sample(i/columns,j/rows);
    points.push(new Vector3(x,y,z));colors.push([dye(c),v]);
  }
  for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){
    const k=j*(columns+1)+i,p=points[k],[c,v]=colors[k];
    const dx=points[k+(i<columns?1:0)].clone().sub(points[k-(i>0?1:0)]);
    const dy=points[k+(j<rows?columns+1:0)].clone().sub(points[k-(j>0?columns+1:0)]);
    const n=dy.cross(dx).normalize();
    s.vertices.push(p.x,p.y,p.z,n.x,n.y,n.z,c.r*v,c.g*v,c.b*v,p.x*4.2+p.z*2.9,p.y*4.2);
    if(j&&i){const hi=first+k,lo=hi-columns-1;s.indices.push(lo-1,hi-1,hi,lo-1,hi,lo);}
  }
}

export function embossedHelm(s,dire,face){
  const shell=dire?'#716773':'#80968f',deep=dire?'#453d48':'#506963';
  const rim=dire?'#a78269':'#b4a47a',polish=dire?'#aa9b90':'#b5c3b8';
  const rings=[
    [1.155,.188,.166,.023,deep],[1.159,.195,.174,.023,rim],
    [1.168,.197,.176,.023,deep],[1.177,.197,.176,.023,rim],
    [1.183,.196,.175,.025,deep],[1.205,.207,.178,.026,shell],
    [1.228,.208,.179,.028,shell],[1.257,.198,.173,.035,shell],
    [1.282,.178,.153,.046,shell],[1.306,.143,.121,.055,shell],
    [1.324,.112,.093,.065,shell],[1.330,.082,.074,.077,deep]
  ];
  sculptSurface(s,32,rings.length-1,(u,v)=>{
    const row=Math.round(v*(rings.length-1)),[y,rx,rz,depth,ink]=rings[row],a=tau*u;
    const flute=1+.023*Math.cos(8*a)*Math.sin(Math.PI*v);
    const brow=.012*Math.max(0,Math.cos(a))*Math.pow(1-v,3)*Math.cos(2*a);
    const wear=.94+.043*Math.cos(16*a+.4)+.023*Math.sin(11*a+v*12);
    return [rx*Math.sin(a)*flute,y+brow,face+depth-rz*Math.cos(a)*flute,ink,wear];
  });
  // Shallow articulated seams close over the cap and stop at the raised band.
  for(let k=0;k<8;k++){
    const a=tau*k/8;
    sculptSurface(s,2,7,(u,v)=>{
      const r=4+Math.round(v*7),[y,rx,rz,depth]=rings[r];
      const angle=a+(u-.5)*(.045+.02*v),crown=Math.sin(u*Math.PI);
      const fl=1+.023*Math.cos(8*angle)*Math.sin(Math.PI*r/11);
      return [(rx*fl+.0018*crown)*Math.sin(angle),y+.001*crown,face+depth-(rz*fl+.0018*crown)*Math.cos(angle),u===.5?polish:deep,.76+.13*crown];
    });
  }
  for(let i=0;i<12;i++){
    const a=(i+.5)*tau/12;
    s.ball(rim,.197*Math.sin(a),1.171+.010*Math.max(0,Math.cos(a))*Math.cos(2*a),face+.023-.178*Math.cos(a),.011,.012,.011);
  }
  sculptSurface(s,16,3,(u,v)=>{
    const a=tau*u,f=(1-v)*.999+.001;
    return [.082*f*Math.sin(a),1.330+.010*(1-f*f),face+.077-.074*f*Math.cos(a),v>.70?rim:shell,.89+.07*v];
  });
}

export function shieldFace(s,frame,dire,outline){
  const leather=dire?'#783f3e':'#476f64',crease=dire?'#533336':'#304f4b';
  const metal=dire?'#a98971':'#b6ac86',edge=dire?'#c0a58a':'#c9c6a2';
  const under=dire?'#51464c':'#485c58';
  const colour=dire?'#ae7157':'#7fa394';
  const ridge=(u,y)=>.047+.074*clamp(1-Math.pow(u/.21,2)-Math.pow((y-.805)/.335,2));
  const yMid=.806;
  for(let i=0;i<outline.length;i++){
    const a=outline[i],b=outline[(i+1)%outline.length];
    sculptSurface(s,3,6,(t,v)=>{
      v=[0,.25,.48,.68,7/9,8/9,1][Math.round(v*6)];
      const f=.045+.955*v,u=f*(a[0]+(b[0]-a[0])*t),y=yMid+f*(a[1]+(b[1]-a[1])*t-yMid);
      const row=Math.round(v*9),band=row>=8,depth=ridge(u,y)+(band?.012:0)-(row===7?.006:0);
      const c=band?(row===8?metal:edge):(row===7?crease:leather);
      const grain=.96+.024*Math.cos(29*u+9*y)+.025*Math.sin(40*y-2*i);
      return [...frame(u,y,depth),c,grain];
    });
    const u=(a[0]+b[0])*.46,y=yMid+((a[1]+b[1])*.5-yMid)*.92;
    s.ball(under,...frame(u,y,ridge(u,y)+.012),.022,.022,.022);
    s.ball(edge,...frame(u+.001,y+.001,ridge(u,y)+.017),.014,.014,.014);
  }
  // Raised tooling is subdivided along the convex hide. A straight decal
  // chord would pass under the leather about halfway between two rivets.
  function tooling(path,width,ink){
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
      const steps=Math.max(2,Math.ceil(length/.027));
      const edgeAt=(t,side)=>{
        const x=a[0]+t*dx+side*width*dy/length, y=a[1]+t*dy-side*width*dx/length;
        return frame(x,y,ridge(x,y)+.009);
      };
      for(let j=0;j<steps;j++){
        const p=edgeAt(j/steps,-1),q=edgeAt(j/steps,1),r=edgeAt((j+1)/steps,1),t=edgeAt((j+1)/steps,-1);
        const inside=frame(0,yMid,-.08);
        s.clothFace(ink,p,q,r,true,inside);s.clothFace(ink,p,r,t,true,inside);
      }
    }
  }
  for(const sign of [-1,1]){
    const side=pts=>pts.map(([u,y])=>[sign*u,y]);
    if(dire){
      tooling(side([[.138,.967],[.121,.903],[.047,.858],[.023,.818]]),.010,colour);
      tooling(side([[.119,.865],[.090,.824],[.043,.812]]),.007,metal);
      tooling(side([[.073,.743],[.048,.681],[.012,.637]]),.009,colour);
    }else{
      tooling(side([[.14,.966],[.094,.949],[.045,.888],[.019,.824]]),.011,colour);
      tooling(side([[.120,.898],[.077,.880],[.038,.837]]),.007,metal);
      tooling(side([[.087,.728],[.049,.753],[.011,.807]]),.009,colour);
    }
  }
  const rings=[[0,.161,edge],[.018,.156,metal],[.033,.147,metal],[.039,.136,under],
    [.046,.136,edge],[.049,.132,metal],[.054,.128,under]];
  for(let i=1;i<rings.length;i++){
    const a=rings[i-1],b=rings[i];
    for(let j=0;j<16;j++){
      const pt=(r,n)=>frame(r[0]*Math.cos(n*tau/16),yMid+r[0]*Math.sin(n*tau/16),r[1]);
      if(a[0])s.clothFace(b[2],pt(a,j),pt(a,j+1),pt(b,j+1),true,frame(0,yMid,-.08));
      s.clothFace(b[2],pt(a,j),pt(b,j+1),pt(b,j),true,frame(0,yMid,-.08));
    }
  }
}

// Growth bands follow a bent keratin sheath, including its socket. The
// centreline and tip stay inside the earlier faction silhouette.
export function hornSheath(s,side,dire){
  const base=dire?[.132,1.205,.006]:[.106,1.222,.008];
  const tip=dire?[.366,1.407,.116]:[.196,1.446,.162];
  const c1=dire?[.173,1.329,.044]:[.089,1.327,.049];
  const c2=dire?[.299,1.297,.073]:[.174,1.391,.116];
  const shades=dire?['#64534e','#8b7062','#ae9279','#c4af91']:['#5b6053','#868977','#a7ad91','#d0cdb1'];
  sculptSurface(s,12,12,(u,v)=>{
    const t=v,m=1-t,a=tau*u;
    const ctr=base.map((p,k)=>m*m*m*p+3*m*m*t*c1[k]+3*m*t*t*c2[k]+t*t*t*tip[k]);
    const ring=1+.028*Math.sin(t*tau*6)*m;
    const rad=(.004+.079*Math.pow(1-t,.82))*ring;
    const ink=shades[Math.min(3,Math.floor(t*4))];
    return [side*ctr[0]+rad*Math.sin(a),ctr[1],ctr[2]-.99*rad*Math.cos(a),ink,.95+.035*Math.sin(a*3+t*8)+.029*Math.cos(t*39)];
  });
}

export function shoulderLames(s,side,dire) {
  const shell=dire?'#736974':'#7e948f',rolled=dire?'#b18d74':'#b4aa82';
  const shadow=dire?'#4e434c':'#485f5e';
  const levels=[
    [.865,.247,.114,.107,shadow],[.878,.249,.138,.131,rolled],
    [.894,.250,.144,.139,shell],[.918,.251,.150,.144,shell],
    [.924,.252,.142,.138,shadow],[.930,.252,.158,.147,rolled],
    [.947,.251,.162,.152,shell],[.976,.247,.157,.146,shell],
    [.998,.241,.140,.137,shell],[1.018,.234,.126,.121,shell],
    [1.040,.228,.104,.100,shell],[1.054,.224,.081,.082,rolled],
    [1.059,.222,.037,.038,shell],[1.058,.221,.002,.002,shell]
  ];
  sculptSurface(s,14,levels.length-1,(u,v)=>{
    const k=Math.round(v*(levels.length-1)),[y,x,w,d,col]=levels[k],a=tau*u;
    const fl=.987+.013*Math.cos(5*a);
    return [side*x+w*Math.sin(a)*fl,y+.009*Math.cos(a)*(1-v),.024-d*Math.cos(a)*fl,col,.93+.065*Math.cos(a-v*2)];
  });
  for(const t of [-.95,.05,.98]){
    const a=side*t;
    s.ball(rolled,side*.250+.149*Math.sin(a),.941,.024-.148*Math.cos(a),.014,.015,.012);
  }
}

export function cleaverFaces(s,outline,x,dire,panel) {
  // Keep the blade's original perimeter. A narrow bevel and the peened
  // spine catch light separately across a swing at either viewing angle.
  const plate=dire?'#74717c':'#8b9b93',cool=dire?'#636173':'#71857f';
  const bevel=dire?'#c4b9a5':'#d1d0af',spine=dire?'#8e837d':'#a3b4a5';
  const mid=[-.54,.77],toPoint=(p,w)=>[x+w,p[1],p[0]];
  const inner=outline.map(([z,y])=>[z+(mid[0]-z)*.12,y+(mid[1]-y)*.24]);
  for(const sign of [-1,1]){
    const plane=sign<0?-.037:.019;
    panel(inner.map(q=>toPoint(q,plane)),toPoint(mid,plane+sign*.006),toPoint(mid,0),plate,plate);
    for(let i=0;i<outline.length;i++){
      const j=(i+1)%outline.length;
      const a=toPoint(outline[i],0),b=toPoint(outline[j],0),c=toPoint(inner[j],plane),d=toPoint(inner[i],plane);
      const ink=(outline[i][1]+outline[j][1])*.5<mid[1]?bevel:spine;
      s.clothFace(ink,a,b,c,true);s.clothFace(ink,a,c,d,true);
    }
    const groove=(z,y)=>[x+plane+sign*.007,y,z];
    s.clothFace(cool,groove(-.43,.752),groove(-.512,.783),groove(-.671,dire?.809:.852),true);
    s.clothFace(spine,groove(-.44,.751),groove(-.634,dire?.795:.827),groove(-.507,.780),true);
  }
}
