import {BufferGeometry,Float32BufferAttribute} from 'three';

// The named roadside spruces around the bottom-lane bend. The lowest branches
// remain continuous where the road climbs through the tree line.
const bendPines=new Set([183,188,252,271,291,298,318]);
export function bottomFirCrown(tree,baseAboveRoots){
  return baseAboveRoots>=3.20 && bendPines.has(tree.seed);
}

// Two whorls of irregular, downward-folded needle sprays around a crooked
// leader. Each point lies inside the former seven-sided cone at that height.
export function bottomFirBoughs(){
  const positions=[],uv=[],indices=[];
  const sector=Math.PI*2/7;
  function point(angle,y,reach){
    const turn=((angle%sector)+sector)%sector-sector/2;
    const radius=(.5-y)*.5*Math.cos(sector/2)/Math.cos(turn)*reach;
    return [Math.sin(angle)*radius,y,Math.cos(angle)*radius];
  }
  function vertex(p){
    positions.push(...p);uv.push(p[0]+.5,p[1]+.5);
    return positions.length/3-1;
  }
  function fan(outline,centre,up){
    const start=vertex(centre),edge=outline.map(vertex);
    for(let i=0;i<edge.length;i++){
      const j=(i+1)%edge.length;
      const a=outline[i],b=outline[j];
      const faceY=(a[2]-centre[2])*(b[0]-centre[0])-(a[0]-centre[0])*(b[2]-centre[2]);
      if((faceY>0)===up)indices.push(start,edge[i],edge[j]);
      else indices.push(start,edge[j],edge[i]);
    }
  }
  const whorls=[
    // Angle, angular width, low tip height, reach, root height.
    [-.05,.77,-.48,.96,-.08],[1.11,.60,-.31,.92,-.04],
    [2.14,.83,-.455,.98,-.06],[3.31,.66,-.34,.91,-.02],
    [4.54,.73,-.49,.91,-.09],[5.63,.52,-.35,.84,-.01],
    [.60,.78,-.10,.97,.21],[2.28,.97,-.045,.86,.24],
    [3.79,.94,-.16,.95,.19],[5.35,.79,-.015,.93,.23]
  ];
  for(const [angle,width,tip,reach,root] of whorls){
    const outline=[
      point(angle+.09,root,.07),
      point(angle+width,tip+.16,reach*.72),
      point(angle+width*.50,tip+.012,reach*.93),
      point(angle+.04,tip+.050,reach),
      point(angle-width*.56,tip,reach*.89),
      point(angle-width,tip+.115,reach*.73)
    ];
    fan(outline,point(angle+.12,tip+.155,reach*.67),true);
    fan(outline,point(angle+.04,tip+.063,reach*.50),false);
  }
  // A short upright shoot finishes the crown above the uneven second whorl.
  const tip=vertex([.001,.492,-.001]);
  const upper=[],lower=[];
  for(let i=0;i<5;i++){
    const a=i*Math.PI*2/5;
    upper.push(vertex(point(a+.39,.268,.47)));
    lower.push(vertex(point(a,-.285,.16)));
  }
  for(let i=0;i<5;i++){
    const j=(i+1)%5;
    indices.push(lower[i],lower[j],upper[j],lower[i],upper[j],upper[i],upper[i],upper[j],tip);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();geometry.computeBoundingSphere();
  return geometry;
}
