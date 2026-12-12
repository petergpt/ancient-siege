// The two river enclosures share the terrain mesh and all its gameplay heights.
// Their bearing and the 9.4 m dry cutout are the same as the registered pit art.
import {LANDMARKS} from '../game/map.js';

const pits = LANDMARKS.filter(site => site.kind === 'pit');
function origin(side) {
  const p = pits.find(site => site.side === side);
  return `vec2(${p.x.toFixed(6)},${p.z.toFixed(6)})`;
}

export const pitFloorPaint = /* glsl */ `
vec3 paintPitFloor(vec3 soil, vec3 p, float grain) {
  bool north = p.z < 0.0;
  vec2 local = p.xz - (north ? ${origin('top')} : ${origin('bottom')});
  float radius2 = dot(local,local);
  if (radius2 >= 88.36 || p.y >= 1.15) return soil;

  // Frame the elongated bed on the actual walkable entrance. The stream of
  // damp sediment thins between the uprights before it meets the open river.
  vec2 facing = north ? vec2(.642788,.766044) : vec2(-.819152,-.573576);
  vec2 q = vec2(dot(local,vec2(-facing.y,facing.x)),dot(local,facing));
  float basin = length(vec2(q.x*1.12,q.y-.35));
  float margin = .37*sin(q.x*1.34+q.y*.55) + .18*sin(q.y*2.1-q.x*.91);
  float body = 1.-smoothstep(4.15,7.25,basin+margin);
  float runnel = (1.-smoothstep(.8,3.,abs(q.x+.46*sin(q.y*.7))))*smoothstep(1.3,4.7,q.y);
  float edge = max(body,runnel*.71) * (1.-smoothstep(7.1,9.38,length(local))) *
    (1.-smoothstep(.36,1.13,p.y));
  if (edge <= 0.) return soil;

  // The standing view breaks up the turf grain with broad alluvial shelves.
  // A little reflected sky at low incidence gives the still bed a damp sheen.
  float drift = sin(q.y*1.07+q.x*.61) + .41*sin(q.x*2.19-q.y*1.43);
  float silt = sin(q.x*1.24 + drift*.96 + q.y*.36);
  float lamina = sin(q.x*4.1 + q.y*.68 + silt*1.72 + drift*2.7);
  float fine = clamp(grain-.86,-.38,.45);
  float grazing = pow(clamp(1.-normalize(cameraPosition-p).y,0.,1.),3.);
  vec3 bed;
  if (north) {
    bed = mix(vec3(.021,.033,.049),vec3(.057,.085,.095),silt*.33+.50);
    // Iron-colored runnels break across the rear seam and the right mouth lip.
    float rear = (1.-smoothstep(.045,.27,abs(q.y+1.9+q.x*.28+.29*silt))) *
                 smoothstep(-3.7,-2.1,q.x)*(1.-smoothstep(.4,2.2,q.x));
    float lip = (1.-smoothstep(.08,.36,abs(q.x-2.25+.29*sin(q.y*1.9)))) *
                smoothstep(.65,2.8,q.y)*(1.-smoothstep(4.7,6.2,q.y));
    bed = mix(bed,vec3(.154,.057,.028),max(rear,lip)*smoothstep(-.3,.42,lamina+fine)*.78);
  } else {
    bed = mix(vec3(.068,.102,.084),vec3(.125,.156,.100),silt*.27+.50);
    float deposit = smoothstep(.58,.92,lamina)*smoothstep(.12,.68,silt+drift*.48)*smoothstep(.12,.32,fine);
    bed = mix(bed,vec3(.202,.213,.143),deposit*.31);
  }
  // Small flattened stones catch pale light on one edge. A jittered lattice
  // keeps them sparse in the center and denser in sheltered sediment pockets.
  vec2 shelf = vec2(local.x + .31*local.y,local.y-.18*local.x)*2.45;
  vec2 id = floor(shelf);
  vec3 seed = fract(vec3(id.xyx)*vec3(.1031,.11369,.13787));
  seed += dot(seed,seed.yzx+19.19);
  seed = fract((seed.xxy+seed.yzz)*seed.zyx);
  vec2 pebble = fract(shelf)-.5-(seed.yz-.5)*.54;
  pebble.x += (seed.x-.5)*pebble.y;
  float smallRock = length(pebble*vec2(1.0,1.6));
  float radius = .12+.16*seed.z;
  float feather = max(.028,fwidth(smallRock));
  float chip = (1.-smoothstep(radius-feather,radius+feather,smallRock))*
               smoothstep(.73,.80,seed.x + silt*.07);
  vec3 grainstone = north ? vec3(.085,.111,.120) : vec3(.141,.169,.131);
  float ridge = clamp(pebble.y*4.-pebble.x*2.,-.46,.45);
  bed = mix(bed,grainstone*(1.+ridge+seed.z*.24),chip*.73);
  bed *= 1.+fine*.31+lamina*.024;
  bed += vec3(.012,.021,.027)*grazing*(.67+.33*silt);
  return mix(soil,bed,edge*.97);
}
`;
