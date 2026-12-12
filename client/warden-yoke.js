// Two folded chime rails hug the Warden's shoulders and fold down with the
// torso in a crouch. The open centre leaves the helmet and neck separate.
import {BufferAttribute,BufferGeometry,Vector3,Triangle} from 'three';

// A folded brass brow above the optics and a leather-backed chin cup below.
// Both turn around the temples and leave a recessed horizontal sight opening.
function chimeVisor(s,team){
  const brow=team===1?'#c4aa84':'#acb7a5';
  const ferrule=team===1?'#dac49b':'#c9c2a4';
  const cheek=team===1?'#9e876a':'#839787';
  const leather=team===1?'#58483e':'#45534e';
  const lens=team===1?'#4b4a40':'#45524e';
  const inner=[0,1.644,0];
  function facet(tint,a,b,c,d){
    s.clothFace(tint,a,b,c,true,inner);
    s.clothFace(tint,a,c,d,true,inner);
  }
  for(const side of [-1,1]){
    // The crown rolls toward the head at each end; the lower edge projects
    // from the forehead like a formed visor instead of a horizontal band.
    function ring(frontY,templeY,frontRadius,sideRadius){
      return [0,26,55,80,106].map(degrees=>{
        const angle=degrees*Math.PI/180,turn=Math.sin(angle);
        return [side*sideRadius*turn,frontY+(templeY-frontY)*turn*turn,-frontRadius*Math.cos(angle)];
      });
    }
    const crown=ring(1.790,1.751,.101,.129);
    const ridge=ring(1.751,1.721,.153,.150);
    const lip=ring(1.691,1.662,.179,.169);
    const under=ring(1.679,1.649,.167,.157);
    const glassTop=ring(1.678,1.648,.159,.145);
    const glassBase=ring(1.605,1.625,.163,.149);
    const jawTop=ring(1.605,1.625,.179,.171);
    const jawFold=ring(1.565,1.590,.158,.165);
    const jawBase=ring(1.526,1.548,.132,.141);
    for(let i=0;i<crown.length-1;i++){
      const j=i+1;
      facet(i===3?cheek:brow,crown[i],crown[j],ridge[j],ridge[i]);
      facet(i<2?ferrule:brow,ridge[i],ridge[j],lip[j],lip[i]);
      facet(leather,lip[i],lip[j],under[j],under[i]);
      if(i<3)facet(lens,glassTop[i],glassTop[j],glassBase[j],glassBase[i]);
      facet(i===0?leather:cheek,jawTop[i],jawTop[j],jawFold[j],jawFold[i]);
      facet(i===3?leather:cheek,jawFold[i],jawFold[j],jawBase[j],jawBase[i]);
      if(i===3)facet(leather,under[i],under[j],jawTop[j],jawTop[i]);
    }
  }
}

export function wardenYoke(s,team){
  const lead=team===1?'#d39d66':'#a8b9a0';
  const enamel=team===1?'#a77753':'#738d7d';
  const shell=team===1?'#725441':'#475e55';
  const shade=team===1?'#483833':'#33423f';
  // Each outer point is inside the torso cylinder. Heights step down across
  // the front of the collar, keeping the high shoulders clearly below the neck.
  const arc=[
    [.052,.263,1.458,1.035], [.114,.243,1.473,1.039],
    [.197,.181,1.473,1.113], [.258,.073,1.470,1.208],
    [.268,-.014,1.435,1.265], [.218,-.126,1.371,1.292]
  ];
  const first=s.vertices.length/11;
  function panel(tint,a,b,c,d){s.clothFace(tint,a,b,c,true);s.clothFace(tint,a,c,d,true);}
  for(const sign of [-1,1]){
    const point=(i,h,inset=1)=>{
      const fraction=Math.max(0,Math.min(1,(h-arc[i][3])/(arc[i][2]-arc[i][3])));
      const flare=.57+.43*fraction*fraction;
      return [arc[i][0]*sign*inset,h,arc[i][1]*inset*flare];
    };
    for(let i=0;i<arc.length-1;i++){
      const j=i+1,hi=arc[i][2],hj=arc[j][2],lo=arc[i][3],lj=arc[j][3];
      const rail=(u,v)=>point(u,arc[u][3]+(arc[u][2]-arc[u][3])*v);
      // A rolled upper lip, two enamel wings and a continuous dark recess
      // wrap around the corner so the same fitting reads from rear and side.
      panel(i===0?shade:shell,point(i,lo),point(j,lj),rail(j,.22),rail(i,.22));
      panel(i===2?shade:enamel,rail(i,.22),rail(j,.22),rail(j,.72),rail(i,.72));
      panel(shade,rail(i,.72),rail(j,.72),rail(j,.82),rail(i,.82));
      panel(lead,rail(i,.82),rail(j,.82),point(j,hj),point(i,hi));
      panel(enamel,point(i,hi),point(j,hj),point(j,hj-.016,.78),point(i,hi-.016,.78));
      panel(shade,point(i,hi-.016,.78),point(j,hj-.016,.78),point(j,lj,.78),point(i,lo,.78));
    }
    for(const i of [0,arc.length-1]){
      const hi=arc[i][2],lo=arc[i][3];
      panel(shade,point(i,lo),point(i,hi),point(i,hi-.016,.78),point(i,lo,.78));
    }
    // Each rail folds over the shoulder into a tapered keeper on the chest.
    // Its raised spine and brass ferrule repeat the two posts on the held chime.
    const rows=[
      [[.256,1.423,-.036],[.210,1.464,-.062],[.146,1.442,-.084]],
      [[.246,1.395,-.112],[.197,1.434,-.150],[.124,1.404,-.166]],
      [[.208,1.337,-.171],[.162,1.374,-.205],[.092,1.349,-.217]],
      [[.163,1.276,-.208],[.126,1.298,-.236],[.067,1.293,-.234]],
      [[.150,1.251,-.217],[.108,1.269,-.245],[.058,1.272,-.234]],
      [[.103,1.228,-.225],[.084,1.235,-.244],[.059,1.245,-.230]]
    ].map(row=>row.map(([x,y,z])=>[sign*x,y,z]));
    const brass=team===1?'#dfbb87':'#c3b68c';
    const colors=[[shell,enamel],[enamel,brass],[shell,brass],[lead,lead],[shade,enamel]];
    const inside=[0,1.20,0];
    const backing=rows.map(row=>row.map(([x,y,z])=>[x*.92,y-.014,z*.84]));
    function face(tint,a,b,c,d){
      s.clothFace(tint,a,b,c,true,inside);
      s.clothFace(tint,a,c,d,true,inside);
    }
    for(let i=0;i<colors.length;i++){
      const upper=rows[i],lower=rows[i+1];
      for(let f=0;f<2;f++)face(colors[i][f],upper[f],lower[f],lower[f+1],upper[f+1]);
      for(const edge of [0,2])face(shade,upper[edge],backing[i][edge],backing[i+1][edge],lower[edge]);
    }
  }
  const visorStart=s.vertices.length/11;
  chimeVisor(s,team);
  s.wardenYoke=[first,visorStart,s.vertices.length/11];
}

const foldedAttributes=new WeakMap(),crouchedMeshes=new WeakMap(),standingMeshes=new WeakMap();

function crouchedAttributes(standing,span){
  const {position,normal}=standing.attributes;
  let folded=foldedAttributes.get(position);
  if(folded)return folded;
  const xyz=new Float32Array(position.count*3),normals=new Float32Array(normal.count*3);
  for(let i=0;i<position.count;i++){
    let x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    if(i>=span[0]&&i<span[1])y=1.035+(y-1.035)*.63;
    else if(i>=span[1]&&i<span[2]){
      // The chin cup and recessed glass stay centred around the existing eyes.
      // The brim folds more sharply above its hinge and draws in at the temples.
      const eye=1.63,hinge=1.665;
      y=eye+(Math.min(y,hinge)-eye)*.84+Math.max(y-hinge,0)*.33;
      const headY=y*.73-1.08;
      const tuck=Math.min(.93,Math.sqrt(.187**2-headY**2)/.180);
      x*=tuck;z*=tuck;
    }
    xyz[i*3]=x;xyz[i*3+1]=y;xyz[i*3+2]=z;
    normals[i*3]=normal.getX(i);normals[i*3+1]=normal.getY(i);normals[i*3+2]=normal.getZ(i);
  }
  // The formed-plate facets each own all three vertices. Reface the hinged
  // metal and glass while keeping every stock body and shoulder normal intact.
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),face=new Vector3();
  for(let i=span[1];i<span[2];i+=3){
    a.fromArray(xyz,i*3);b.fromArray(xyz,(i+1)*3);c.fromArray(xyz,(i+2)*3);
    Triangle.getNormal(a,b,c,face);
    for(let j=i;j<i+3;j++)face.toArray(normals,j*3);
  }
  folded={position:new BufferAttribute(xyz,3),normal:new BufferAttribute(normals,3)};
  foldedAttributes.set(position,folded);
  return folded;
}

export function poseWardenYoke(body,crouched){
  const standing=standingMeshes.get(body.geometry)??body.geometry;
  if(!crouched){body.geometry=standing;return;}
  const rest=body.userData.restTorso??=standing;
  const span=rest.userData.wardenYoke;
  if(!span)return;
  let posed=crouchedMeshes.get(standing);
  if(!posed){
    const folded=crouchedAttributes(standing,span);
    posed=new BufferGeometry();
    for(const [key,attr] of Object.entries(standing.attributes))posed.setAttribute(key,folded[key]??attr);
    posed.setIndex(standing.index);posed.boundingSphere=standing.boundingSphere;
    crouchedMeshes.set(standing,posed);standingMeshes.set(posed,standing);
  }
  body.geometry=posed;
}
