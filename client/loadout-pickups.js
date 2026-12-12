// Both field cameras use these same grounded, depth-tested meshes.
export function sculptHealthPack(s) {
  s.box('#344a43',0,.13,0,.52,.25,.34);
  s.box('#65866e',0,.258,0,.54,.054,.36);
  for(const x of [-.195,.195])s.box('#252f2e',x,.155,0,.053,.286,.368);
  s.box('#eee1bd',0,.289,0,.16,.012,.051);
  s.box('#eee1bd',0,.290,0,.053,.012,.16);
  s.box('#eee1bd',0,.147,.173,.14,.043,.009);
  s.box('#eee1bd',0,.147,.174,.044,.14,.009);
}

export function sculptArmorPickup(s) {
  s.box('#393b37',0,.06,0,.52,.118,.43);
  for(const x of [-.16,.16])s.box('#9a896d',x,.11,-.205,.080,.103,.19);
  for(const [i,width] of [.37,.49,.54,.43].entries()){
    const z=-.155+i*.105;
    s.box('#8d9d9a',0,.137,z,width,.06,.105,-.105);
    s.box('#4f666c',0,.173,z,width-.024,.018,.088,-.105);
  }
  for(const x of [-.176,.176])s.cyl('#d9bd7f',x,.181,.056,.04,.023,.04,0,0,0,8);
}
