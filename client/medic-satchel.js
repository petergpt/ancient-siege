// Curved canvas panniers with a bandage roll lashed into the open saddle.
// Coordinates are in the posed torso's local space.
export function sculptMedicSatchel(s, team, detailed) {
  const cover = team === 1 ? '#987054' : '#697972';
  const gusset = team === 1 ? '#62483e' : '#454e49';
  const welt = team === 1 ? '#b49172' : '#8e9989';
  const linen = team === 1 ? '#d7bfa2' : '#c6c6ae';
  const fold = team === 1 ? '#a89577' : '#969f8d';
  const tape = '#4a4941';
  const inside = [0, 1.13, .13];
  function quad(color, a, b, c, d, interior = inside) {
    s.clothFace(color, a, b, c, true, interior);
    s.clothFace(color, a, c, d, true, interior);
  }

  // The centre bows away from the spine. Recessed ends turn forward at the hips.
  const sections = [[-.196,.078],[-.157,.168],[-.080,.221],[.020,.236],[.126,.192],[.184,.103]];
  function section([x,z]) {
    const tilt = x * .16;
    return [
      [x * .87, .974 + tilt, z * .82],
      [x, 1.048 + tilt, z],
      [x, 1.169 + tilt, z],
      [x * .94, 1.210 + tilt, z - .016],
      [x * .82, 1.229 + tilt, .103],
      [x * .75, 1.005 + tilt, .079],
    ];
  }
  const rings = sections.map(section);
  const cloth = [gusset, cover, welt, cover, gusset, gusset];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < cloth.length; j++) {
      const k = (j + 1) % cloth.length;
      quad(cloth[j], rings[i][j], rings[i + 1][j], rings[i + 1][k], rings[i][k]);
    }
  }
  for (const ring of [rings[0], rings[rings.length - 1]]) {
    for (let j = 1; j < ring.length - 1; j++) s.clothFace(gusset, ring[0], ring[j], ring[j+1], true, inside);
  }

  // Wound linen, with two compressed tie bands and open darker cores at the ends.
  const rollPoint = (t, angle, radius) => [
    -.161 + .309 * t,
    1.269 - .031 * t + Math.cos(angle) * radius,
    .159 + .012 * t + Math.sin(angle) * radius
  ];
  const spans = [0,.045,.21,.29,.73,.81,.955,1];
  const radii = [.032,.040,.041,.037,.041,.037,.040,.032];
  const faces = detailed ? 10 : 6;
  const rollCentre = [0,1.254,.165];
  for (let j=0; j<spans.length-1; j++) {
    for (let i=0; i<faces; i++) {
      const angle = 2 * Math.PI * i / faces, next = 2 * Math.PI * (i+1) / faces;
      const shade = j === 2 || j === 4 ? tape : i === 2 ? fold : linen;
      quad(shade, rollPoint(spans[j],angle,radii[j]),rollPoint(spans[j+1],angle,radii[j+1]),
        rollPoint(spans[j+1],next,radii[j+1]),rollPoint(spans[j],next,radii[j]),rollCentre);
    }
  }
  for (const t of [0,1]) {
    for (let i=0; i<faces; i++) {
      const a=2*Math.PI*i/faces,b=2*Math.PI*(i+1)/faces;
      quad(fold,rollPoint(t,a,.032),rollPoint(t,b,.032),rollPoint(t,b,.012),rollPoint(t,a,.012),rollCentre);
      s.clothFace(gusset,rollPoint(t,a,.012),rollPoint(t,b,.012),rollPoint(t,0,0),true,rollCentre);
    }
  }

  // Broad diagonal linen sling over the plates. The return side wraps
  // around the canvas, making the medical kit visible in profile as well.
  const front = [[-.132,1.308,-.176],[-.068,1.223,-.190],[.036,1.104,-.204],[.128,1.003,-.155]];
  const chest = [0,1.16,0];
  function band(points, width, shiftY, interior) {
    for (let i=0; i<points.length-1; i++) {
      const [x,y,z]=points[i], [nx,ny,nz]=points[i+1];
      quad(linen,[x-width,y-shiftY,z],[x+width,y+shiftY,z],
        [nx+width,ny+shiftY,nz],[nx-width,ny-shiftY,nz],interior);
    }
  }
  band(front, .019, .007, chest);

  // The quick dressing sits below the rifle and wraps across the wearer's
  // right ribs. The opened flap exposes a single folded linen packet.
  // Fold and end faces are part of the same torso mesh at either detail level.
  const packetAngles = [-.38, .04, .43, .84, 1.24, 1.62];
  function wrap(angle, y, radius) {
    return [Math.sin(angle) * radius, y, -Math.cos(angle) * radius];
  }
  function dressingSection(angle) {
    const along = (angle + .38) / 2;
    const sag = .035 * Math.sin(along * Math.PI) + .030 * along;
    return [
      wrap(angle, .973 - sag, .185),
      wrap(angle, .998 - sag, .223),
      wrap(angle, 1.063 - sag, .240),
      wrap(angle, 1.089 - sag, .239),
      wrap(angle, 1.210 - sag, .229),
      wrap(angle, 1.230 - sag, .216),
      wrap(angle, 1.211 - sag, .189),
    ];
  }
  const packet = packetAngles.map(dressingSection);
  const facesOfPacket = [gusset, cover, fold, linen, fold, linen];
  for (let i = 1; i < packet.length; i++) {
    const left = packet[i - 1], right = packet[i];
    for (let j = 0; j < facesOfPacket.length; j++) {
      quad(facesOfPacket[j], left[j], right[j], right[j+1], left[j+1], chest);
    }
  }
  for (const end of [packet[0], packet[packet.length-1]]) {
    for (let j=1; j<end.length-1; j++) {
      s.clothFace(j>=3?fold:gusset, end[0], end[j], end[j+1], true, chest);
    }
  }
  const leftTab = dressingSection(.68), rightTab = dressingSection(.83);
  const proud = ([x,y,z])=>[x*1.012,y,z*1.012];
  for (let j=1; j<facesOfPacket.length; j++) {
    quad(tape, proud(leftTab[j]), proud(rightTab[j]), proud(rightTab[j+1]), proud(leftTab[j+1]), chest);
  }
  // Applique lies on each actual gusset face so it stays continuous at the seams.
  const applique = (left,right,bottom,top,tint) => {
    for(let i=0;i<sections.length-1;i++){
      const [x,z]=sections[i], [nx,nz]=sections[i+1];
      const lo=Math.max(left,x), hi=Math.min(right,nx);
      if(hi<=lo)continue;
      const point=(u,height)=>[u,height+.16*u,z+(nz-z)*(u-x)/(nx-x)+.003];
      quad(tint,point(lo,bottom),point(hi,bottom),point(hi,top),point(lo,top));
    }
  };
  applique(-.074,.068,1.091,1.124,linen);
  applique(-.020,.014,1.056,1.091,linen);
  applique(-.020,.014,1.124,1.164,linen);
  for(const side of [-1,1]){
    const x=side*.15;
    applique(x-.009,x+.009,1.052,1.164,tape);
    if(detailed)applique(x-.014,x+.014,1.084,1.094,welt);
  }
}
