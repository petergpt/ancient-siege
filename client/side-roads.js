// Local coordinates on the surveyed top and bottom lane splines and the two
// fountain-to-Ancient approaches. The curb paint follows the gameplay ground.
import {LANES, FOUNTAIN_EMITTERS, FOUNTAINS, SOCKETS} from '../game/map.js';

const bins=new Map(), bin=12;
function indexPath(points, lane){
  let metres=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
    if(len<.01)continue;
    const seg={x:a.x,z:a.z,px:dx/len,pz:dz/len,len,metres,lane};
    const reach=11;
    for(let u=Math.floor((Math.min(a.x,b.x)-reach)/bin);u<=Math.floor((Math.max(a.x,b.x)+reach)/bin);u++){
      for(let v=Math.floor((Math.min(a.z,b.z)-reach)/bin);v<=Math.floor((Math.max(a.z,b.z)+reach)/bin);v++){
        const key=u*100+v;let rows=bins.get(key);if(!rows)bins.set(key,rows=[]);rows.push(seg);
      }
    }
    metres+=len;
  }
}
indexPath(LANES.top,'top');indexPath(LANES.bottom,'bottom');
for(let team=0;team<2;team++)indexPath([FOUNTAIN_EMITTERS[team],FOUNTAINS[team],SOCKETS[team]],'home');

function closest(x,z,lane=null){
  const rows=bins.get(Math.floor(x/bin)*100+Math.floor(z/bin));
  let best=null,min=Infinity;
  for(const s of rows||[]){
    if(lane && s.lane!==lane)continue;
    const dx=x-s.x,dz=z-s.z,t=Math.max(0,Math.min(s.len,dx*s.px+dz*s.pz));
    const delta=(dx-t*s.px)**2+(dz-t*s.pz)**2;
    if(delta<min){min=delta;best={s,t,dist:Math.sqrt(delta),signed:Math.sign(dx*s.pz-dz*s.px)||1};}
  }
  return best;
}
export function roadCoordinates(x,z){
  const pick=closest(x,z);
  if(!pick)return [0,32];
  return [pick.s.metres+pick.t,pick.dist*pick.signed];
}
export function outerTurn(building){
  if(building.lane==='mid')return 0;
  const lane=closest(building.x,building.z,building.lane)?.s;
  if(!lane)return 0;
  const aimed=Math.atan2(lane.px,lane.pz)+(building.team?Math.PI:0);
  return aimed-(building.team?-.82:Math.PI-.82);
}
export const sideRoadPaint=/* glsl */`
// Cut the insignia into the paving itself. The old joints, grain, valley
// shadows and night lighting run through the design. There is no raised decal,
// pulsing circle or luminous outline that could suggest an active objective.
float bendStroke(vec2 p,vec2 a,vec2 b,float ra,float rb){
  vec2 v=b-a;float t=clamp(dot(p-a,v)/dot(v,v),0.,1.);
  return length(p-a-t*v)-mix(ra,rb,t);
}
vec3 bendPaving(vec3 base,vec2 p,float joint,float grain){
  bool north=p.x<0.;
  vec2 q=p-(north?vec2(-73.35,-65.17):vec2(70.89,69.28));
  if(max(abs(q.x),abs(q.y))>3.3)return base;
  q+=.018*(grain-.8);
  float x=abs(q.x),y=-q.y,r=length(q);
  float edge=max(x,abs(y))+.42*min(x,abs(y));
  float label;
  if(north){
    // Bell with a flared lip, clapper and the two ties under the curved eaves.
    float bowl=length(vec2(x,y-.24))-.60;
    bowl=min(bowl,max(x-.58+.13*y,max(y-.22,-.42-y)));
    label=min(bowl,max(x-.91+.41*(y+.5),abs(y+.52)-.14));
    label=min(label,length(vec2(x,y+.79))-.17);
    label=min(label,length(vec2(x,y-.91))-.15);
    label=max(label,.047-abs(y+.28));
    label=max(label,.17-abs(x)-abs(y-.18));
    float eave=.56+.64*abs(1.-x*.94);
    label=min(label,max(abs(y-eave)-.07,x-1.30));
    label=min(label,max(abs(x-1.15)-.031,abs(y-.40)-.38));
    label=min(label,abs(x-1.15)+.53*abs(y+.11)-.109);
  }else{
    // The same lifted wings and long bill as the carvings above the road.
    vec2 v=vec2(q.x,y);
    label=bendStroke(v,vec2(-.77,-.36),vec2(.32,-.18),.035,.22);
    label=min(label,bendStroke(v,vec2(.32,-.18),vec2(.62,.06),.22,.084));
    label=min(label,bendStroke(v,vec2(.62,.06),vec2(.48,.51),.084,.10));
    label=min(label,bendStroke(v,vec2(.48,.51),vec2(.72,.63),.10,.14));
    label=min(label,bendStroke(v,vec2(.72,.63),vec2(1.47,.57),.10,.004));
    label=min(label,bendStroke(v,vec2(.11,-.10),vec2(-.62,1.24),.22,.013));
    label=min(label,bendStroke(v,vec2(-.13,-.02),vec2(-1.22,.76),.16,.015));
    label=min(label,bendStroke(v,vec2(-.32,-.11),vec2(-1.44,.19),.12,.014));
    label=min(label,bendStroke(v,vec2(.26,-.64),vec2(-1.17,-.68),.056,.015));
    label=min(label,bendStroke(v,vec2(.93,-.86),vec2(-.62,-.89),.04,.014));
  }
  // A chipped octagonal border with four open joints and a worn bevel.
  float frame=max(abs(edge-2.09)-.12,.085-min(x,abs(y)));
  frame=min(frame,abs(edge-2.36)-.038);
  float mark=min(label,frame);
  float aa=clamp(.7*fwidth(r),.019,.13);
  vec3 bed=north?vec3(.16,.054,.044):vec3(.043,.147,.128);
  vec3 brass=north?vec3(.56,.31,.102):vec3(.66,.57,.33);
  vec3 ink=north?brass:vec3(.82,.785,.595);
  vec3 field=mix(bed,base,.23);
  field*=1.-.33*(1.-smoothstep(.0,.058,abs(mark)));
  float wear=.49+.51*joint;
  vec3 color=mix(field,label<frame?ink:brass,wear*(1.-smoothstep(-aa,aa,mark)));
  color*=clamp(.53+.56*grain,.53,1.31)*(.77+.23*joint);
  float patina=.64+.18*smoothstep(.33,.81,grain);
  return mix(base,color,patina*(1.-smoothstep(2.41,2.49,edge)));
}
vec3 paintSideRoad(vec3 soil, vec3 p, vec3 route, float grain){
  float away=max(abs(route.y),route.z);
  if(away>7.0 || (abs(p.x)<38.0 && abs(p.z)<38.0))return soil;
  float homeSide= (p.z-p.x*.73+1.5+1.4*sin(p.x*.073))*.81;
  float dire=1.0-smoothstep(-3.0,3.0,homeSide);
  float run=route.x,side=route.y;
  float edge=2.95+.29*sin(run*.91)+.23*sin(run*.39);
  float rough=.013*sin(run*14.+side*2.)+.014*sin(side*7.4-run*3.2);
  float row=floor(run*1.06+rough);
  vec2 q=vec2(side*(.78+.19*courseHash(vec2(row,4.)))+mod(row,2.)*.49,run*1.06)+rough;
  vec2 id=floor(q),uv=fract(q);
  float stoneID=courseHash(id);
  vec2 lip=.5-abs(uv-.5);
  float corner=lip.x+lip.y-.052-.08*stoneID;
  float margin=min(min(lip.x,lip.y),corner*.71);
  // Broken flags give way to moss on the Radiant turnout, charcoal scree and
  // parallel wheel ruts around the Dire towers. Both use the surveyed route.
  float seam=smoothstep(.014,.048,margin);
  float bevel=(1.0-smoothstep(.048,.087,margin))*seam;
  float brightness=clamp(.34+grain*.67,.67,1.34);
  vec3 joint=vec3(.162,.17,.087)*brightness;
  vec3 slab=vec3(.368,.338,.250)*(.83+.24*stoneID)*brightness;
  slab*=1.+bevel*(uv.y<.5?.12:-.17);
  float loss=smoothstep(.74,.92,stoneID)*smoothstep(.24,2.7,away);
  float nick=abs(uv.y-.8*uv.x-.13-.07*abs(fract(uv.x*2.+stoneID)*2.-1.));
  slab*=1.-(1.-smoothstep(.002,.013,nick))*smoothstep(.27,.52,uv.x)*step(.69,stoneID)*.30;
  vec3 radiant=mix(mix(joint,slab,seam),soil,.09+loss*.64);
  float ruts=abs(abs(side+.20*sin(run*.29)+.09*sin(side*2.+run*.68))-1.08);
  float rut=1.-smoothstep(.034,.17,ruts);
  vec3 charcoal=vec3(.128,.13,.129)*brightness*(1.-rut*.25);
  float shard=smoothstep(.69,.9,stoneID)*smoothstep(1.1,2.8,away);
  vec3 direRoad=mix(charcoal,vec3(.18,.181,.194)*brightness,shard*seam);
  vec3 paint=mix(radiant,direRoad,dire);
  float hem=1.-smoothstep(edge-.31,edge+.42,away+.32*stoneID);
  float vergeBand=(1.-smoothstep(edge+.25,edge+2.1,away))*(1.-hem);
  vec3 verge=mix(vec3(.335,.242,.133),vec3(.164,.157,.170),dire)*brightness;
  float dry=smoothstep(.25,.95,p.y);
  vec3 road=mix(mix(soil,verge,vergeBand*.55*dry),paint,hem*.95*dry);
  return bendPaving(road,p.xz,seam,grain);
}
`;
