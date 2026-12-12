// The registered mid wave crosses the water between its two outer towers.
// All surface marks are shaded on the existing terrain, including its ramp lip.
export function looseDireLandingFlag(run, side) {
  return run >= 18 && run <= 26 && Math.abs(side) <= 3;
}

export const midCrossingPaint = /* glsl */ `
uniform sampler2D fordSurvey;
float courseHash(vec2 id) {
  return fract(sin(dot(id, vec2(37.9, 91.3))) * 1756.72);
}

// Broken lengths of the old Dire road sit level with the ash. Their broad
// cleavage planes survive the smaller framebuffer, and dirt shows through
// missing stones. Reuse the mineral grain already sampled for this pixel.
vec3 paintDireLanding(vec3 ground, float run, float side, float grain) {
  if (run < 17.55 || run > 26.55 || abs(side) > 3.45) return ground;
  float strip = smoothstep(17.55, 18.55, run) * (1.0 - smoothstep(25.35, 26.55, run));
  float s = side + .09*sin(run*1.32);
  float course = (run-17.63)*1.08 + .09*s;
  float row = floor(course);
  float transverse = s*.80 + mod(row,2.0)*.49 + .13*sin(row*2.45);
  vec2 id = vec2(floor(transverse),row);
  float age = courseHash(id+vec2(13.0,44.0));
  vec2 uv = fract(vec2(transverse,course));

  // A broken nose and angled corners interrupt the transverse seams.
  float nick = max(.0,.21-abs(uv.x-(.19+.52*age))*1.65);
  float edge = min(min(uv.x,1.0-uv.x)*1.25,min(uv.y,1.0-uv.y-nick*age)*.93);
  edge = min(edge,(min(uv.x,1.0-uv.x) + min(uv.y,1.0-uv.y) - .07-.08*age)*.73);
  edge += .020*(grain-.95);
  float aa = clamp(fwidth(transverse)+fwidth(course),.014,.13)*.5;
  float width = .030+.019*age;
  float inside = smoothstep(width-aa,width+aa,edge);
  float bevel = 1.0-smoothstep(width+.007,width+.065,edge);

  // Some stones have only an edge fissure. Turn the cleavage plane from
  // stone to stone and let a longer split kink as it leaves the grain.
  float fault = fract(age*11.41);
  vec2 face = mix(uv,uv.yx,step(.5,fract(age*5.63)));
  face.x = mix(face.x,1.0-face.x,step(.5,fract(age*13.91)));
  float hinge = .29+.33*fault;
  float cleft = face.x-(.12+.35*fract(age*7.47))-(.15+.43*fault)*face.y
              - (fault-.45)*.48*max(.0,face.y-hinge);
  float opened = step(.56,age)*smoothstep(.22+.46*fault,.58+.36*fault,face.y);
  float split = (1.0-smoothstep(.004,.010+aa,abs(cleft)))*opened;
  float facet = smoothstep(-.06,.03,cleft)*opened;
  vec3 stone = mix(ground*.50,vec3(.157,.184,.198),.66);
  stone *= (.86+.38*age) * clamp(.50+.53*grain,.73,1.32);
  stone *= 1.0+.105*facet + bevel*mix(-.19,.16,step(uv.y,.5))-.34*split;
  float ash = smoothstep(.15,.35,age+.19*(1.0-abs(s)*.32));
  float shoulder = 1.0-smoothstep(1.58,2.92,abs(s)+age*.35);
  float stoneBed = strip*ash*shoulder;
  vec3 joint = mix(ground,ground*vec3(.74,.75,.76),1.0-smoothstep(.02,.11,edge));
  return mix(ground,mix(joint,stone,inside),stoneBed);
}

vec3 paintMidCrossing(vec3 soil, vec3 position, float grain) {
  if (abs(position.x) > 25.0 || abs(position.z) > 23.0) return soil;

  vec2 forward = vec2(.775, -.632);
  float run = dot(position.xz, forward);
  float side = dot(position.xz, vec2(.632, .775)) + .23 + .22 * sin(run * .13);
  float verge = abs(side);
  if (run < -30.0 || verge > 12.0) return soil;
  if (run > 24.0) return paintDireLanding(soil,run,side,grain);
  float district = smoothstep(-30.0, -24.0, run) * (1.0 - smoothstep(18.0, 24.0, run));
  float dire = smoothstep(-4.9, -2.8, run);
  float wet = 1.0 - smoothstep(.19, .86, position.y);
  float bed = 1.0 - smoothstep(.0, .22, position.y);
  float bedGap = 1.0 - smoothstep(.7, 2.1, abs(run + 3.7));
  float width = mix(3.20, 3.68, wet);
  float boundary = width + .21*sin(run*.91) + .15*sin(run*2.35+side*.62);
  float shoulder = smoothstep(boundary-.45, boundary+.65, verge);

  // Approaching Dire, long broken treads emerge from an ash road. Radiant
  // keeps broad warm flags, with staggered joints through the steeper courses.
  float dirtRoad = dire * smoothstep(3.0, 7.8, run);
  float relief = .012*sin(side*12.7+run*3.9) + .006*sin(side*25.0-run*8.0);
  float distanceInCourses = run * mix(1.44,1.84,dire);
  float row = floor(distanceInCourses + relief);
  float courseWidth = mix(.89, .68, dire) * (.88 + .24*courseHash(vec2(row,9.0)));
  vec2 course = vec2(side * courseWidth, distanceInCourses) + relief;
  course.x += (mod(row, 2.0)*.46 + .18*sin(row*3.94));
  vec2 block = floor(course);
  vec2 uv = fract(course);
  float seed = courseHash(block);
  // Cut the corners of each slab, chip the nose and shade the inset joint.
  float lip = min(uv.y, 1.0-uv.y);
  float seam = min(uv.x, 1.0-uv.x);
  float cut = min(lip, min(seam, (lip + seam - .025 - .083*seed) * .71));
  float joint = smoothstep(.005, .030, cut);
  float bevel = (1.0-smoothstep(.027,.073,cut)) * joint;
  float lightEdge = mix(-.20,.21, step(uv.y,.5));

  vec3 stone = mix(vec3(.38,.33,.237), vec3(.176,.217,.241), dire);
  stone *= (.78 + .34*seed) * clamp(.35 + .67*grain,.64,1.39);
  stone *= 1.0 + bevel*lightEdge;
  // A narrow branching fracture ends within individual weathered flags.
  float crackLine = .26 + .6*uv.y + .043*abs(fract(uv.y*2.5+seed)*2.0-1.0);
  float crack = (1.0-smoothstep(.002,.012,abs(uv.x-crackLine)))
              * smoothstep(.32,.54,uv.y) * step(.63,seed);
  stone *= 1.0-crack*.36;
  vec3 jointTone = mix(vec3(.155,.157,.096),vec3(.074,.081,.085),dire) * (.78+.31*grain);
  vec3 flags = mix(jointTone, stone, joint);
  float rut = 1.0 - smoothstep(.025,.19,abs(abs(side+.09*sin(run*.86)) - 1.08));
  vec3 ash = vec3(.170,.158,.156) * (.55+.67*grain) * (1.0-.21*rut);
  float protrudes = smoothstep(.72,.86,seed) * (.24+.59*shoulder);
  vec3 road = mix(flags, ash, dirtRoad*(1.0-protrudes));

  // Follow the actual bank height out towards the banners. Shale and ochre
  // strata terminate against the laid course rather than crossing the ramp.
  road *= (1.0-.26*wet);
  vec3 vergeTone = soil;
  if (position.y < 1.53) {
    float contour = position.y*4.1 + .30*sin(side*1.45+run*.45) + relief;
    float shaleBreak = abs(fract(side*.78+run*.31+.29*floor(contour))-.5)*2.0;
    float strata = smoothstep(.0,.12,fract(contour)) * (1.0-smoothstep(.74,.99,fract(contour))) * smoothstep(.05,.44,shaleBreak);
    vec3 bank = mix(vec3(.29,.246,.159),vec3(.153,.156,.171),dire) * (.73+.36*grain);
    bank *= .76+.24*strata;
    float bankFace = (1.0-smoothstep(1.34,1.53,position.y)) * (1.0-smoothstep(8.4,12.0,verge));
    vergeTone = mix(soil, bank, bankFace * .91);
    float wetEdge = (1.0-smoothstep(.24,.43,position.y)) * smoothstep(.02,.22,position.y);
    vergeTone *= (1.0-.15*wetEdge);
  }
  float lostCorner = smoothstep(.84,.95,seed)*smoothstep(.9,2.6,verge) * .57;
  road = mix(road, mix(soil,jointTone,.32), lostCorner);
  float worn = smoothstep(boundary-.53, boundary+.23, verge + .38*seed);
  vec3 paved = mix(road, vergeTone, worn);
  float extent=max(abs(position.x),abs(position.z));
  // The pinned crossing exposes a pebbled riverbed between the two short
  // flights. The flat gravel texture stays below the registered water surface.
  if (position.y < .22 && extent > 11.6) {
    vec2 gravelCell = position.xz * vec2(2.67,3.8);
    gravelCell.x += .48*mod(floor(gravelCell.y),2.0);
    float chip = courseHash(floor(gravelCell));
    vec2 pebble = fract(gravelCell) - .5 + .12*vec2(chip-.5,.5-fract(chip*17.0));
    float radius = dot(pebble,pebble) + .07*pebble.x*pebble.y;
    float embedded = 1.0-smoothstep(.045, .093+.040*chip, radius);
    vec3 riverSilt = mix(soil,vec3(.087,.111,.102),.57)*(.84+.16*grain);
    vec3 riverStone = vec3(.145,.162,.16)*(.73+.38*chip)*(.96-pebble.x*.47-pebble.y*.27);
    vec3 gravel = mix(riverSilt,riverStone,embedded*smoothstep(.19,.87,chip));
    paved = mix(paved, gravel, bed*max(bedGap,shoulder));
  }
  if (extent<15.5) {
    float area=1.0-smoothstep(11.6,15.5,extent);
    vec3 site=texture2D(fordSurvey,position.xz/32.0+.5).rgb;
    float height=site.r*2.0;
    // The drowned tread ends carry a narrow dark soak and cream mineral
    // bloom on the dry side. Retain each broad nose right across the opening.
    if(height<1.02){
      float tideline=1.0-smoothstep(.04,.36,abs(height-.32));
      float wetFlags=(1.0-smoothstep(.25,1.02,height))*(1.0-site.b);
      vec3 soaked=paved*vec3(.62,.73,.79);
      float tread=smoothstep(.58,.82,fract(distanceInCourses));
      float nosing=tread*(1.0-smoothstep(.895,.99,fract(distanceInCourses)));
      soaked+=vec3(.096,.085,.041)*tideline*(.35+.65*tread);
      soaked+=vec3(.100,.081,.044)*nosing*smoothstep(.13,.65,grain);
      paved=mix(paved,soaked,area*wetFlags);
    }
    // Fixed impassable shoulders expose laminae at the wet face. The rough
    // finish stops at the registered walkable corner, including near the lip.
    if(site.b>.35 && height>.10 && height<1.90){
      float blocked=smoothstep(.35,.85,site.b)*smoothstep(.10,.38,height)
                   *(1.0-smoothstep(1.43,1.90,height));
      float layers=height*2.68+.10*side+.12*sin(side*1.46)+.07*sin(run*2.27);
      float bedding=fract(layers),cutVein=smoothstep(.67,.84,bedding);
      float jointShade=smoothstep(.07,.29,bedding);
      vec3 ledge=mix(vec3(.132,.131,.107),vec3(.133,.148,.159),dire);
      ledge*=clamp(.78+.27*grain,.76,1.14)*(.69+.37*jointShade);
      ledge+=mix(vec3(.108,.086,.041),vec3(.076,.075,.070),dire)*cutVein;
      ledge*=mix(.70,1.0,smoothstep(.16,.78,height));
      // The walk rejects the shelf even where the last open and first blocked
      // foot positions have the same height. Expose the fault at that edge:
      // a broken cap over dark seams, visually distinct from the open flags.
      float cap=fract(side*.61+run*.34+.17*sin(side*.79)+.23*floor(layers));
      float fracture=smoothstep(.035,.13,cap)*(1.0-smoothstep(.84,.98,cap));
      float seam=1.0-smoothstep(.035,.15,bedding);
      vec3 dryFace=mix(vec3(.211,.197,.151),vec3(.202,.211,.227),dire);
      ledge=mix(ledge,dryFace*(.78+.29*grain),.52+.22*fracture);
      ledge=mix(ledge,ledge*vec3(.43,.54,.64),.73*seam+.25*(1.0-fracture));
      ledge+=vec3(.117,.106,.072)*fracture*smoothstep(.73,.93,bedding);
      paved=mix(paved,ledge,area*blocked*.93);
    }
    // Shingle collects in streaks between the two submerged stair ends.
    // Stones vary in width and are swept across staggered, skewed courses;
    // some disappear into silt. The larger faces survive the overhead view.
    if (position.y<.24) {
      vec2 flow=vec2(dot(position.xz,vec2(.73,.684)),dot(position.xz,vec2(-.684,.73)));
      float bar=sin(flow.y*1.03+.62*sin(flow.x*.54)-flow.x*.19);
      float row=flow.y*2.36+.21*sin(flow.x*.91)+.10*sin(flow.x*2.13);
      float shift=courseHash(vec2(floor(row),29.4));
      float column=flow.x*1.33+.22*row+shift*.87;
      vec2 id=floor(vec2(column,row)), uv=fract(vec2(column,row))-.5;
      float seed=courseHash(id);
      uv.y+=uv.x*(seed-.5)*.64;
      float chip=abs(uv.x+.5*uv.y)+.40*abs(uv.y-.30*uv.x);
      float edge=max(chip,abs(uv.y)*(.95+.55*seed));
      float aa=clamp(fwidth(column)+fwidth(row),.025,.27)*.44;
      float rim=.27+.16*seed;
      float slab=1.0-smoothstep(rim-aa,rim+aa,edge);
      float population=smoothstep(.17,.72,seed+.22*bar)*(1.0-.20*site.g);
      float facet=dot(uv,vec2(-.38,-.73))+.14*bar;
      vec3 silt=mix(vec3(.077,.093,.073),vec3(.129,.137,.107),bar*.5+.5);
      silt*=clamp(.73+.31*grain,.72,1.27);
      vec3 shale=mix(vec3(.117,.151,.147),vec3(.246,.229,.163),seed*.80);
      shale*=.9+facet*.62+grain*.13;
      vec3 bedStone=mix(silt,shale,slab*population);
      float submerged=(1.0-smoothstep(.04,.24,position.y))*max(bedGap,shoulder);
      paved=mix(paved,bedStone,area*submerged);
    }
  }
  // The last two courses are cut into the actual crest. Their stone and
  // bevel shading continue the shallow physical steps, leaving the sightline
  // over the top exactly on the original terrain triangles.
  float climb=mix(-5.54-run,run+.36,dire);
  float transverse=dot(position.xz,vec2(.632,.775))+mix(.1,.86,dire);
  float flightWidth=mix(3.41,3.28,dire);
  if(climb>1.3 && climb<3.44 && abs(transverse)<flightWidth+.03){
    float course=climb/.55;
    vec2 uv=vec2(transverse*.86+.53*mod(floor(course),2.),course);
    float age=courseHash(floor(uv));
    vec2 edge=.5-abs(fract(uv)-.5);
    float split=min(min(edge.x,edge.y),.62*(edge.x+edge.y-.04));
    float aa=clamp(fwidth(uv.y),.008,.10);
    float joint=smoothstep(.018-aa,.039+aa,split);
    float nose=1.-smoothstep(.04,.15+aa,fract(course));
    vec3 slab=mix(vec3(.47,.44,.30),vec3(.222,.197,.233),dire);
    slab*=(.84+.22*age)*clamp(.30+.68*grain,.7,1.4);
    slab*=mix(.41,1.,joint)*(1.-.42*nose);
    slab+=.046*smoothstep(.8,.99,fract(course));
    float fade=smoothstep(1.3,1.99,climb)*(1.-smoothstep(3.25,3.44,climb));
    paved=mix(paved,slab,fade*(1.-smoothstep(flightWidth-.04,flightWidth+.03,abs(transverse))));
  }
  // At each dry landing a weathered inlay echoes the silhouette overhead.
  // Keep the middle of the flight quiet for moving units, damage and orders.
  vec2 threshold=vec2(side,run-(dire>.5?4.46:-10.73));
  float span=abs(threshold.y);
  if(span<2.35){
    float bevel=abs(abs(side)-2.66);
    float trim=(1.-smoothstep(.038,.061,bevel))*(1.-smoothstep(1.48,2.3,span));
    vec3 brass=mix(vec3(.56,.37,.135),vec3(.42,.16,.075),dire);
    paved=mix(paved,brass*grain,trim*joint*.72);
    vec2 q=vec2(abs(threshold.x),threshold.y*(1.-2.*dire))*.79;
    float edge=mix(length(q),q.x+abs(q.y),dire);
    if(edge<1.08){
      float aa=clamp(fwidth(edge),.008,.065);
      float rim=1.-smoothstep(.021,.032+aa,abs(edge-.89));
      float groove=1.-smoothstep(.016,.024+aa,abs(edge-.98));
      float feather=abs(q.x*.86-q.y*.49-.22);
      float wing=(1.-smoothstep(.060,.081+aa,feather))*(1.-smoothstep(.40,.49,q.y))*
        smoothstep(-.46,-.38,q.y);
      float star=mix(length(q-vec2(0.,.23)),q.x+abs(q.y-.16)*.46,dire);
      float plume=abs(q.y-q.x*mix(.46,1.66,dire)+mix(.35,.80,dire));
      float barb=(1.-smoothstep(.037,.058+aa,plume))*smoothstep(.21,.31,q.x)*
        (1.-smoothstep(.55,.68,q.x));
      float crest=max(max(wing,barb),1.-smoothstep(.103,.126+aa,star));
      vec3 enamel=mix(vec3(.056,.167,.129),vec3(.113,.063,.061),dire);
      float age=clamp(.37+.57*grain+.12*seed,.45,1.);
      vec3 carving=mix(enamel,brass,max(rim,crest))*age;
      paved=mix(paved,carving,(1.-smoothstep(.92,.97,edge))*joint*.79);
      paved*=1.-.44*groove;
    }
  }
  return paintDireLanding(mix(soil, paved, district),run,side,grain);
}
`;
