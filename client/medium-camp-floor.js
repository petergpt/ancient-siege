// Exposed shale along the upper bank of the registered northern medium clearing.
// The lower approach and the ground where the actual supply drops stay open.
const shale = [
  [-2.24, -1.42, .92, .32, .056, -.39, '#675e59'],
  [-2.88, -1.62, .68, .22, .049, -.53, '#756c65'],
  [-2.41, -1.92, .54, .19, .038, -.33, '#978471'],
  [1.69, -2.27, .57, .24, .048, .63, '#766c61'],
  [2.16, -2.01, .40, .17, .034, .69, '#91816c']
];

export function mediumCampFloor(site, drawStone) {
  if (site.id !== 'camp-medium-3-top') return false;
  for (const [dx, dz, length, width, rise, yaw, color] of shale) {
    drawStone(site.x + dx, site.z + dz, length, width, rise, yaw, color);
  }
  return true;
}
