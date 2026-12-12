import {Vector2} from 'three';

// Torso twist and knee deflection are sewn into the cached standing mesh.
// The waist, neck, wrists and soles stay on their original animation anchors.
const profiles = {
  // Scout leads with the optic side, weight forward over the lead knee.
  scout:         {twist:-.43, forward:.034, hip:.016, knees:[[.006,-.105],[-.022,.028]], elbows:[[-.022,.038,-.038],[.014,-.057,-.035]]},
  // The Warden keeps both shoulders square and the knees apart behind the plates.
  warden:        {twist:.06, forward:.039, hip:0, knees:[[-.080,-.063],[.077,-.071]], elbows:[[-.037,-.048,-.038],[.042,-.022,-.032]]},
  // The Medic rises over the back leg, with the free elbow in against the sling.
  medic:         {twist:-.18, forward:-.023, hip:-.024, knees:[[.035,-.029],[-.005,.052]], elbows:[[.043,-.047,.008],[-.054,-.054,.026]]},
  // The Trickster slips one shoulder back; the lead knee crosses under the cloak.
  trickster:     {twist:.52, forward:.012, hip:.032, knees:[[.051,-.083],[-.047,.039]], elbows:[[.036,-.048,-.040],[.040,.052,.060]]},
  // The pack carrier already has an articulated load-bearing stride.
  quartermaster: {elbows:[[.035,.079,-.060],[.019,-.090,.042]]}
};

function smooth(t){
  t=Math.max(0,Math.min(1,t));
  return t*t*(3-2*t);
}

function chestWeight(y){
  return smooth((y-.88)/.38)*smooth((1.54-y)/.10);
}

function turn(out,x,z,p,weight){
  const a=p.twist*weight,c=Math.cos(a),s=Math.sin(a);
  return out.set(c*x+s*z+p.hip*weight,c*z-s*x-p.forward*weight);
}

const turned = new Vector2();
export function stanceShoulder(point,role){
  const p=profiles[role];
  if(!p?.knees)return;
  turn(turned,point.x,point.z,p,chestWeight(point.y));
  point.x=turned.x;point.z=turned.y;
}

export function stanceElbow(point,role,side){
  const d=profiles[role]?.elbows?.[side<0?0:1];
  if(d){point.x+=d[0];point.y+=d[1];point.z+=d[2];}
}

// Reface the original local normal with the inverse transpose of the local
// bend. Runs only while constructing shared geometry, never on a field draw.
function sew(vertices,pose){
  const eps=.0001;
  const a=new Vector2(),b=new Vector2(),c=new Vector2(),d=new Vector2();
  for(let i=0;i<vertices.length;i+=11){
    const x=vertices[i],y=vertices[i+1],z=vertices[i+2];
    const nx=vertices[i+3],ny=vertices[i+4],nz=vertices[i+5];
    pose(a,x,y,z,i/11);
    if(a.x===x&&a.y===z)continue;
    pose(b,x+eps,y,z,i/11);pose(c,x,y+eps,z,i/11);pose(d,x,y,z+eps,i/11);
    b.sub(a);c.sub(a);d.sub(a);
    const det=b.x*d.y-b.y*d.x;
    const u=(d.y*nx-b.y*nz)*eps/det,v=(b.x*nz-d.x*nx)*eps/det;
    const w=ny-(c.x*u+c.y*v)/eps,n=1/Math.hypot(u,w,v);
    vertices[i]=a.x;vertices[i+2]=a.y;
    vertices[i+3]=u*n;vertices[i+4]=w*n;vertices[i+5]=v*n;
  }
}

export function sewFieldStance(s,role){
  const p=profiles[role];if(!p?.knees)return;
  const [first,last]=s.restingArms;
  const arms=new Set(s.indices.slice(first,last));
  sew(s.vertices,(out,x,y,z,i)=>{
    let weight=chestWeight(y);
    if(arms.has(i)){
      // Resting arms on the field mesh are rigid. Keep the distal gauntlet
      // seated; shape the sleeve around the same forward and trigger elbows.
      const carry=smooth((z+.17)/.12);
      weight*=carry;
      turn(out,x,z,p,weight);
      const bend=carry*smooth((1.33-y)/.15),d=p.elbows[x<0?0:1];
      out.x+=bend*d[0];out.y+=bend*d[2];
      return;
    }
    turn(out,x,z,p,weight);
  });
}

export function sewFieldTrouser(s,role,side){
  const p=profiles[role];if(!p?.knees)return;
  const [dx,dz]=p.knees[side<0?0:1];
  sew(s.vertices,(out,x,y,z)=>{
    const bend=smooth((y+.704)/.299)*smooth((-.07-y)/.335);
    out.set(x+bend*dx,z+bend*dz);
  });
}

export function stanceKnee(role,side,out){
  const offset=profiles[role]?.knees?.[side<0?0:1];
  return out.set(side*.014+(offset?.[0]??0),-.398,
    (side<0?-.047:-.007)+(offset?.[1]??0));
}
