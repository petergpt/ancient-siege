import {direApproachPaint} from './dire-middle-road.js';
import {campGroundPaint} from './camp-ground.js';
import {radiantApproachPaint} from './radiant-approach.js';
// Lane centres come from the registered mid walk. The transverse stair and two
// inlaid seals on each approach were projected from the pinned 7.42 overhead.
const routes=[
  [[-71.33,64.48],[-58.6,52.4],[-54.9,51.3],[-37.9,32.5],[-29,24.8]],
  [[66.6,-60.24],[53.9,-47.5],[53.3,-44.4],[31.6,-23.8],[24.4,-18.2]]
];
const temples=[{step:[-50.84,46.13],seal:[-47.75,41.65],court:[-67.14,60.98]},{step:[46.82,-41.13],seal:[41.50,-35.72],court:[61.34,-55.38]}];
export function onSiegeRoad(x,z){
  for(const pts of routes){
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i],dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
      if((x-a[0]-dx*t)**2+(z-a[1]-dz*t)**2<25)return true;
    }
  }
  return false;
}
const coord=p=>'vec2('+p.map(n=>n.toFixed(3)).join(',')+')';
const routeCode=routes.map(pts=>pts.slice(1).map((p,i)=>`siegeSegment(p,${coord(pts[i])},${coord(p)},lane);`).join('\n'));
export const siegeRoadPaint=campGroundPaint+radiantApproachPaint+direApproachPaint+/* glsl */`
void siegeSegment(vec2 p,vec2 a,vec2 b,inout vec2 lane){
  vec2 v=b-a,q=p-a;float len=length(v);v/=len;
  float along=dot(q,v),d=length(q-v*clamp(along,0.,len));
  if(d<lane.x)lane=vec2(d,dot(q,vec2(-v.y,v.x)));
}
float siegeStroke(vec2 p,vec2 a,vec2 b,float width){
  vec2 v=b-a;return 1.-smoothstep(width,width+.024,length(p-a-v*clamp(dot(p-a,v)/dot(v,v),0.,1.)));
}
vec3 siegeSeal(vec3 base,vec2 q,bool dire,float size){
  q/=size; q=vec2(q.x+q.y,q.y-q.x)*.7071;
  float r=dire?max(abs(q.x),abs(q.y)):length(q);
  if(r>1.025)return base;
  float grit=.92+.09*courseHash(floor(q*56.));
  vec3 rim=dire?vec3(.125,.123,.132):vec3(.37,.36,.245);
  vec3 plate=dire?vec3(.098,.107,.125):vec3(.084,.214,.185);
  float line=smoothstep(.81,.85,r)*(1.-smoothstep(.96,.99,r));
  vec3 c=mix(plate,rim,line);
  c*=1.-.48*(1.-smoothstep(.008,.026,abs(r-.875)));
  vec2 a=vec2(abs(q.x),q.y);float signet;
  if(dire){
    signet=max(siegeStroke(a,vec2(.02,-.57),vec2(.23,.10),.095),siegeStroke(a,vec2(.23,.10),vec2(.44,.46),.073));
    signet=max(signet,siegeStroke(a,vec2(.08,-.22),vec2(.59,-.03),.065));
  }else{
    signet=max(siegeStroke(a,vec2(.04,-.43),vec2(.39,.09),.102),siegeStroke(a,vec2(.39,.09),vec2(.51,.41),.072));
    signet=max(signet,siegeStroke(a,vec2(.11,-.32),vec2(.50,-.02),.058));
    signet=max(signet,1.-smoothstep(.125,.15,length(q-vec2(0.,.16))));
  }
  vec3 inlay=dire?vec3(.30,.255,.238):vec3(.61,.53,.32);
  c=mix(c,inlay,signet*.88);c*=grit;
  return mix(base,c,(1.-smoothstep(.975,1.025,r))*.95);
}
vec3 paintSiegeCourses(vec3 soil,vec3 point,float grain){
  vec2 p=point.xz;bool dire=p.x>0.;
  if(p.x < -14. && p.x > -46. && p.y > 47. && p.y < 79.)soil=paintWolfHollow(soil,p,grain);
  if(p.x*p.y>0.)return paintCampGround(soil,p,grain);
  if(abs(p.x)<23.||abs(p.x)>77.||abs(p.y)<17.||abs(p.y)>70.)return soil;
  vec2 lane=vec2(100.,0.);if(dire){${routeCode[1]}}else{${routeCode[0]}}
  if(lane.x>7.55)return dire?paintDireApproach(soil,p,grain):soil;
  vec2 aim=vec2(.721,-.693),uy=vec2(-aim.y,aim.x);
  vec2 q=vec2(dot(p,aim),dot(p,uy));float rel=1.-smoothstep(3.35,5.65,lane.x+.17*sin(q.x*1.7)+.10*cos(q.y*3.3));
  float height=grain*.17+.82;
  float row=floor(q.x*1.03);vec2 tile=vec2(q.y*(.75+.10*courseHash(vec2(row,9.)))+.49*mod(row,2.),q.x*1.03);
  tile+=.012*vec2(sin(q.y*5.2+q.x),cos(q.x*7.1-q.y*.9));
  vec2 uv=fract(tile),id=floor(tile),bevel=min(uv,1.-uv);float shape=min(bevel.x,bevel.y);
  float h=courseHash(id),corner=abs(uv.x-.5)+abs(uv.y-.5);
  float stone=smoothstep(.027,.065,shape)*(1.-smoothstep(.88+h*.05,.98,corner));
  vec3 grout=mix(vec3(.105,.14,.069),soil,.35);
  vec3 block=mix(vec3(.31,.292,.204),vec3(.47,.43,.31),h)*height;
  block*=1.-.12*(1.-smoothstep(.04,.10,bevel.y))*(.2+.8*step(.5,uv.y));
  block+=.048*(1.-smoothstep(.059,.105,uv.y));
  vec3 road=mix(grout,block,stone);
  float cinder=0.;
  if(dire){
    float crack=abs(fract(q.y*.204+floor(q.x*.238)*.31+.03*sin(q.x+q.y))-.5);
    vec3 ash=mix(soil,vec3(.116,.118,.126),.66)*height;
    road=ash*(1.-.25*(1.-smoothstep(.007,.019,crack))*(.41+.52*h));
    // Traces of warm cinder cross the approach at the open barracks junction.
    vec2 scar=(p-vec2(54.38,-48.1));scar=vec2(dot(scar,aim),dot(scar,uy));
    float slash=abs(scar.x+.32*scar.y+.18*sin(scar.y*2.5)-floor(scar.x/.47+.5)*.47);
    float burn=(1.-smoothstep(.014,.078,slash))*(1.-smoothstep(.42,1.38,abs(scar.x)))*(1.-smoothstep(1.18,2.35,abs(scar.y)));
    cinder=burn*.86;
  }
  vec3 finish=mix(soil,road,rel);
  if(dire)finish=mix(paintDireApproach(finish,p,grain),vec3(.34,.092,.04)*height,cinder*rel);
  vec2 s=p-(dire?${coord(temples[1].step)}:${coord(temples[0].step)});
  float run=dot(s,aim)*(dire?1.:-1.),crossing=dot(s,uy),width=dire?4.75:5.18;
  float stair=(1.-smoothstep(1.67,1.97,abs(run)))*(1.-smoothstep(width-.21,width+.10,abs(crossing)));
  if(stair>.001){
    bool rail=abs(crossing)>width-.54;
    // The registered rise is 128 Source units. Bands at constant elevation
    // keep the tread noses level across either renderer's diagonal tessellation.
    float slopeZone=smoothstep(-1.96,-1.29,run)*(1.-smoothstep(1.34,1.97,run));
    float elevation=clamp((point.y-128./83.)/(128./83.),0.,1.);
    float phase=mix((run+1.77)/3.54,elevation,.91*slopeZone);
    float t=phase*(rail?4.:7.6),i=floor(t),nose=fract(t);
    float stones=crossing/(rail?.76:2.47)+i*.37,sep=min(fract(stones),1.-fract(stones));
    vec3 bed=dire?vec3(.065,.060,.073):vec3(.132,.139,.103),stone=dire?vec3(.215,.217,.246):vec3(.365,.369,.285);
    float facing=.48+.48*smoothstep(.18,.26,nose)+.21*(1.-smoothstep(.29,.43,nose))*smoothstep(.20,.28,nose);
    float fit=smoothstep(.007,.030,sep)*smoothstep(.012,.065,nose)*(1.-smoothstep(.975,1.,nose));
    stone*=facing*(.87+.19*courseHash(vec2(i,floor(stones))))*(.76+.28*grain);
    finish=mix(finish,mix(bed,stone,fit),stair);
  }
  vec2 seal=p-(dire?${coord(temples[1].seal)}:${coord(temples[0].seal)});
  finish=siegeSeal(finish,seal,dire,dire?1.40:1.66);
  vec2 court=p-(dire?${coord(temples[1].court)}:${coord(temples[0].court)});
  return siegeSeal(finish,court,dire,dire?.95:1.15);
}
vec3 paintSiegeRoad(vec3 soil,vec3 point,float grain){
  return paintRadiantApproach(paintSiegeCourses(soil,point,grain),point,grain);
}`;
