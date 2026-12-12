// The north power-rune fork on the registered river. The socket and current are
// permanent geography; the delivered field row alone supplies the active rune.
import { LANDMARKS } from '../game/map.js';

export const northRuneSite = LANDMARKS.find(point => point.id === 'rune-top');

// Only colour is changed. Neither renderer displaces the water plane or changes
// its original blending, depth or visibility behaviour at this fork.
export const northWaterPaint = /* glsl */ `
vec3 paintNorthWater(vec3 original, vec2 position, vec3 eye, float time) {
  vec2 p = position - vec2(${northRuneSite.x.toFixed(6)}, ${northRuneSite.z.toFixed(6)});
  float reach = dot(p, p);
  if (reach >= 225.0) return original;
  vec2 downstream = vec2(.65,.76);
  float along = dot(p, downstream), across = dot(p, vec2(-.76,.65));
  // Broad ribbons part at the mooring; in its lee two slower currents rejoin.
  float lee = smoothstep(-1.5,1.,along)*(1.-smoothstep(3.,9.,along));
  float channel = across + .61*sin(along*.48+.6) + .32*sin(along*1.08);
  float parted = channel + 1.05*lee*tanh(channel*1.4);
  // Narrow glancing reflections travel along unequal crests. Break up the
  // long outer bands with cross chop; close overhead views show darker water
  // between the reflections, while the bank sees the sky across the surface.
  float phase = parted*5.1 + along*.48 - time*.77
              + .71*sin(along*1.69 - across*.84 + time*.27);
  float shortWave = sin(parted*9.7 - along*1.91 - time*1.06
                       + 1.48*sin(parted*1.77 + along*1.16 - time*.29));
  float longWave = sin(phase + .48*shortWave);
  float broken = sin(parted*3.17 - along*2.15 + time*.41)
               + .47*sin(across*3.52 + along*4.29);
  float shallow = .5+.5*sin(channel*1.18 + .54*sin(along*.63));
  float slope = .57*longWave + .33*shortWave + .10*broken;
  float view = 1.-smoothstep(.08,.85,abs(eye.y));
  float sparkle = smoothstep(.47,.89,slope)*smoothstep(-.37,.57,broken)
                * (1.-smoothstep(.24,1.8,fwidth(phase)));
  vec3 bed = mix(vec3(.048,.111,.096),vec3(.068,.140,.129),shallow);
  vec3 reflected = mix(vec3(.098,.174,.207),vec3(.128,.194,.221),slope*.5+.5);
  vec3 wet = mix(bed,reflected,.27+.68*view);
  wet += vec3(.068,.084,.080)*sparkle*(.45+.55*view);
  return mix(original,wet,1.-smoothstep(87.,225.,reach));
}
`;

// The existing octagonal (Low hexagonal) top is split into worn slabs. All
// points stay in the original face planes and share the original rim.
export function northRuneStone(triangle, floor, low) {
  const count = low ? 6 : 8, radius = low ? .84 : .93;
  const top = low ? .21 : .195, bottom = low ? .02 : -.015;
  function corner(i) {
    const angle = i * Math.PI * 2 / count;
    return [Math.cos(angle), Math.sin(angle)];
  }
  function at(side, u, r, h = top) {
    const a = corner(side), b = corner(side+1);
    return [northRuneSite.x + radius*r*(a[0]+(b[0]-a[0])*u), floor+h,
            northRuneSite.z + radius*r*(a[1]+(b[1]-a[1])*u)];
  }
  const core = [northRuneSite.x,floor+top,northRuneSite.z];
  const stone = ['#72827e','#87918a','#727e80','#808f8d'];
  for (let s=0; s<count; s++) {
    const a=at(s,0,1), b=at(s,1,1), c=at(s,0,.80), d=at(s,1,.80);
    // The detailed cylinder has an underside below the registered bed; the
    // original packed Low taper is open below. Retain both depth surfaces.
    if (!low) triangle(at(s,0,1,bottom),[northRuneSite.x,floor+bottom,northRuneSite.z],at(s,1,1,bottom),'#455252');
    triangle(at(s,0,1,bottom),a,b,'#4a5554');
    triangle(at(s,0,1,bottom),b,at(s,1,1,bottom),'#455252');
    triangle(a,b,c,'#9ca79c'); triangle(b,d,c,'#87968e');
    const l=at(s,.021,.78), r=at(s,.977,.78);
    const v=at(s,.955,.34), u=at(s,.05,.34);
    triangle(c,d,l,'#465a57'); triangle(d,r,l,'#465a57');
    triangle(l,r,v,stone[s%4]); triangle(l,v,u,stone[s%4]);
    triangle(d,v,r,'#4b5f59'); triangle(d,at(s,1,.34),v,'#4b5f59');
    triangle(c,l,u,'#53635c'); triangle(c,u,at(s,0,.34),'#53635c');
    triangle(at(s,0,.34),at(s,1,.34),core,'#516664');
  }
}
