import * as T from 'three';
import {sightClear} from '../game/combat.js';

// Same drawing budget for the full six-a-side match as for one hero. The
// health strip is a depth-tested overlay, never a surface for overhead aiming.
const glyphs={scout:1,warden:2,quartermaster:3,medic:4,trickster:5};
const vertexShader=`
  attribute vec4 status;
  varying vec4 badge;
  varying vec2 point;
  void main(){
    point=uv;
    badge=status;
    gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
  }`;
const fragmentShader=`
  varying vec4 badge;
  varying vec2 point;
  float box(vec2 p,vec2 halfSize){
    vec2 d=abs(p)-halfSize;
    return max(d.x,d.y);
  }
  // Lens, shield, pack, cross and mask. No external image or font load.
  float glyph(vec2 q,float role){
    vec2 a=abs(q);
    if(role<1.5){
      float contour=length(vec2(q.x,q.y*1.51));
      return min(abs(contour-.69)-.103,length(q)-.215);
    }
    if(role<2.5){
      float edge=max(max(a.x-.55,q.y-.58),-q.y-.73+a.x*.83);
      return abs(edge+.095)-.105;
    }
    if(role<3.5){
      float crate=box(q,vec2(.58,.44));
      return min(abs(crate+.075)-.081,box(q,vec2(.085,.42)));
    }
    if(role<4.5)return min(box(q,vec2(.18,.62)),box(q,vec2(.62,.18)));
    float brow=max(a.x-.68,abs(q.y-.57*a.x+.12)-.155);
    return min(brow,abs(a.x+.78*abs(q.y+.15)-.39)-.09);
  }
  void main(){
    float hp=badge.x,kind=badge.y,role=badge.z;
    bool patient=kind>2.5;
    vec3 health=(kind<.5||patient) ? vec3(.083,.81,.51) : kind<1.5 ? vec3(1.,.147,.085) : vec3(1.,.73,.19);
    vec3 dark=vec3(.006,.01,.016);
    vec3 outColor=dark;
    float alpha=1.;
    if(role<-.5){
      // A brass shield cut with a single vertical stroke. The pointer and HP
      // strip remain centred on the escort. Near the top of the overhead
      // view the pointer faces up from below the troop, clear of the HUD.
      vec2 p=(point-.5)*vec2(3.4,1.);
      vec2 q=p+vec2(1.24,0.);
      float shield=max(max(abs(q.x)-.38,q.y-.42),-q.y-.46+abs(q.x)*.59);
      if(badge.w<0.)p.y=-p.y;
      float bar=box(p-vec2(0.,.05),vec2(.83,.21));
      float tip=max(p.y+.12,abs(p.x)-p.y-.42);
      float aa=fwidth(p.x);
      alpha=1.-smoothstep(-aa*.5,aa*.5,min(shield,min(bar,tip)));
      if(alpha<.01)discard;
      vec3 gold=vec3(1.,.65,.15);
      if(shield<-.065 && box(q-vec2(0.,.045),vec2(.055,.18))>0.)outColor=gold;
      if(tip<-.065)outColor=gold;
      if(bar<-.085)outColor=p.x<-.745+1.49*hp?health:vec3(.057,.036,.049);
    }else if(role<.5){
      vec2 p=point-.5;
      vec2 pixel=fwidth(point);
      // The notch stays directly above the unit, even on the second row.
      if(point.y<.286){
        float edge=abs(p.x)/pixel.x-point.y/pixel.y;
        if(edge>.5)discard;
        if(edge<-.45)outColor=health;
      }else if(abs(p.x)<.45&&abs(point.y-.643)<.18)
        // A living unit always has at least one raster pixel of health.
        outColor=point.x<.05+max(pixel.x,.90*hp)?health:vec3(.057,.036,.049);
    }else{
      // Leave the role, health length and centre notch anchored to the
      // same pixels. The extra room belongs solely to the treatment cross.
      vec2 p=(point-.5)*vec2(patient?5.55:3.75,1.);
      vec2 q=(p+vec2(1.305,0.))/.47;
      float coin=max(max(abs(q.x),abs(q.y)),(abs(q.x)+abs(q.y))*.729);
      float bar=box(p-vec2(.43,0.),vec2(1.4,.257));
      float aa=max(fwidth(coin),.02);
      // The crest overlaps the first .039 units of the 2.62-wide fill.
      // Leave a lit pixel beyond its edge until this living hero goes down.
      float fill=max(hp,(.039+1.25*fwidth(p.x))/2.62);
      float coverage=min(coin-1.,bar/.47);
      vec2 care=p-vec2(2.26,0.);
      if(patient)coverage=min(coverage,(length(care)-.46)/.47);
      float tip=abs(p.x)-p.y-.48;
      if(p.y<-.2)coverage=min(coverage,tip);
      alpha=1.-smoothstep(-aa*.6,aa*.4,coverage);
      if(alpha<.01)discard;
      if(p.y<-.21&&tip<-.08)outColor=health;
      float x=(p.x+.874)/2.62;
      if(x>0.&&x<1.&&abs(p.y)<.16){
        outColor=x<fill?health*(.84+.85*p.y):vec3(.09,.037,.041);
        if(x>=fill&&x<badge.w)outColor=vec3(1.,.82,.56);
        if(abs(fract(x*4.+.5)-.5)<.042&&x>.08&&x<.92)outColor*=.46;
        if(p.y>.083&&x<fill)outColor+=.13;
      }
      if(coin<1.){
        outColor=mix(dark,health,1.-smoothstep(.058,.058+aa*.5,abs(coin-.806)));
        float d=glyph(q,role);
        outColor=mix(outColor,vec3(1.,.938,.781),1.-smoothstep(-aa*.4,aa*.4,d));
      }
      if(patient&&p.x>1.84){
        float crossMark=glyph(care/.51,4.);
        outColor=mix(dark,vec3(.34,1.,.75),1.-smoothstep(-aa*.4,aa*.4,crossMark));
      }
    }
    gl_FragColor=vec4(outColor,alpha);
    #include <colorspace_fragment>
  }`;
const limit=96;
// Keep the controlled hero fixed. A wave's narrow strips sit next to the
// heads, then larger crests clear those strips. In first person, filling
// each row left to right leaves room for the next hero on a narrow screen.
function priority(a,b){
  return a.rank-b.rank || (!a.overhead&&a.rank===2?a.x-b.x:0) || (a.id<b.id?-1:a.id>b.id?1:0);
}
export function createHeroBadges(){
  const geometry=new T.PlaneGeometry(1,1);
  const status=new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('status',status);
  const material=new T.ShaderMaterial({vertexShader,fragmentShader,depthTest:true,depthWrite:false,transparent:true,toneMapped:false});
  const mesh=new T.InstancedMesh(geometry,material,limit);
  mesh.name='Visible hero crests and health';
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;
  mesh.count=0;mesh.renderOrder=3;
  const anchor=new T.Vector3(),view=new T.Vector3(),scale=new T.Vector3(),up=new T.Vector3();
  const transform=new T.Matrix4(),trails=new WeakMap();
  const slots=Array.from({length:limit},()=>({})),order=[];
  let camera,viewport,floor,patient,escort;
  function begin(activeCamera,height,rasterHeight,patientId=null,escortId=null){
    patient=patientId;
    escort=escortId;
    camera=activeCamera;viewport=Math.max(1,height);
    floor=Math.min(1.55,Math.max(1,.78*viewport/Math.max(1,rasterHeight)));
    up.setFromMatrixColumn(camera.matrixWorld,1);mesh.count=0;order.length=0;
  }
  function add(model,row,viewer,range,overhead,state){
    const small=row.kind==='creep'||row.kind==='neutral';
    const last=row.kind==='creep'&&row.id===escort&&row.team===viewer.team;
    const role=last?-1:small?0:glyphs[row.role];
    const max=row.maxHp??(small?null:100);
    if(mesh.count>=limit||!(max>0)||!(row.hp>0)||!(viewer.hp>0)||(!small&&!role)||
        (small&&!last&&(row.vanguard?range>38:row.hp>=max||range>28))||range>68||(!overhead&&viewer.id===row.id)||
        (viewer.flashUntil>state.time))return false;
    const own=row.id===viewer.id;
    const ally=row.team===viewer.team;
    const y=small?(row.kind==='neutral'?.97:row.vanguard?2.38:row.type==='siege'?2.05:1.55):1.99*model.scale.y;
    anchor.copy(model.position);anchor.y+=y;
    view.copy(anchor).applyMatrix4(camera.matrixWorldInverse);
    const projection=camera.projectionMatrix.elements,depth=camera.isOrthographicCamera?1:-view.z;
    if(depth<=camera.near||Math.abs(view.x*projection[0])>depth*1.12||Math.abs(view.y*projection[5])>depth*1.1)return false;
    const px=2*depth/(projection[5]*viewport);
    const x=view.x/px,yScreen=view.y/px;
    // Overhead has already filtered the visible actors against the player's
    // field of view. This second check prevents a bar floating over a wall.
    if(!own){
      view.copy(model.position);view.y+=small?.76:1.29*model.scale.y;
      if(!sightClear(state,camera.position,view))return false;
    }
    const marked=!small&&!own&&ally&&row.id===patient&&row.hp<max;
    const baseWidth=(small?T.MathUtils.clamp(.72/px,14,26):overhead?58:T.MathUtils.clamp(72-range*.58,43,70))*floor;
    const h=last?20*floor:row.vanguard?9*floor:small?7*floor:baseWidth/3.75;
    const w=last?h*3.4:marked?h*5.55:row.vanguard?baseWidth*1.7:baseWidth;
    const below=last&&overhead&&yScreen>viewport*.19;
    const gap=below?-h-2.05/px:overhead?Math.max(4,.23/px):small?1:3;
    const slot=slots[mesh.count];
    slot.index=mesh.count;slot.id=row.id;slot.rank=own?0:small?1:2;
    slot.x=x;slot.bottom=yScreen+gap;slot.width=w;slot.height=h;slot.px=px;
    slot.overhead=overhead;slot.range=range;slot.marked=marked;slot.crowd=0;
    order.push(slot);
    anchor.addScaledVector(up,(h*.5+gap)*px);
    transform.compose(anchor,camera.quaternion,scale.set(w*px,h*px,1));
    mesh.setMatrixAt(mesh.count,transform);
    const hp=Math.min(1,row.hp/max);
    let trail=trails.get(model);
    if(!trail||state.time<trail.time||state.time-trail.time>.15||trail.eye!==viewer.id){
      trail={fill:hp,time:state.time,eye:viewer.id};trails.set(model,trail);
    }
    trail.fill=Math.max(hp,trail.fill-(state.time-trail.time)*1.25);
    trail.time=state.time;
    status.setXYZW(mesh.count++,hp,marked?3:own?2:ally?0:1,role,below?-1:trail.fill);
    return true;
  }
  function finish(){
    if(order.length>1)order.sort(priority);
    // Measure only hero pairs, before packing moves them apart. Ease the
    // reduction in as their edges meet so passing close does not pop.
    for(let i=order.length-1;i>0;i--){
      const a=order[i];
      if(a.overhead||a.rank!==2)break;
      for(let j=i-1;j>=0&&order[j].rank===2;j--){
        const b=order[j],overlap=(a.width+b.width)*.5-(a.x-b.x);
        if(overlap<=0)continue;
        const gap=Math.max(a.bottom-b.bottom-b.height,b.bottom-a.bottom-a.height);
        if(gap>=8)continue;
        const crowd=T.MathUtils.smoothstep(overlap,0,10)*T.MathUtils.smoothstep(8-gap,0,8);
        a.crowd=Math.max(a.crowd,crowd);b.crowd=Math.max(b.crowd,crowd);
      }
    }
    for(let i=0;i<order.length;i++){
      const a=order[i],start=a.bottom,h=a.height;
      const k=a.crowd&&!a.marked?Math.max(43*floor/a.width,1-.14*a.crowd*T.MathUtils.smoothstep(a.range,12,24)):1;
      a.width*=k;a.height*=k;
      if(!a.overhead&&start<16&&start>-22){
        // The hit confirmation reaches 14 CSS pixels above the sight. Fade
        // the lift at the sides and let a high aim pass over a low marker.
        // The extra treatment cross must not move its wearer's crest.
        const edge=Math.abs(a.x)-(a.marked?h*3.75:a.width)*.5;
        a.bottom+=Math.min(24,16-start)*T.MathUtils.smoothstep(72-edge,0,28)*T.MathUtils.smoothstep(start,-22,-11);
      }
      // Two compact rows fit inside 30 px. A minimum row spacing keeps a
      // taller neighbour from touching the crest above a shorter hero.
      const base=a.bottom,cap=(k<.99&&Math.abs(a.x)<a.width?30:21)*floor;
      a.step=k<.99?Math.max(15*floor,a.height+1):a.height+1;
      for(let pass=0;i&&pass<3;pass++){
        let next=a.bottom;
        for(let j=0;j<i;j++){
          const b=order[j];
          if(Math.abs(a.x-b.x)>(a.width+b.width)*.5+1)continue;
          if(a.bottom+a.height+1>b.bottom)next=Math.max(next,b.bottom+b.step);
        }
        if(next===a.bottom||next-base>cap)break;
        a.bottom=next;
      }
      if(a.bottom>start||k<1){
        // Scale in the billboard plane and translate only along camera up.
        // The notch stays at the actor's screen X and original depth.
        const m=mesh.instanceMatrix.array,n=a.index*16,shift=(a.bottom-start+(a.height-h)*.5)*a.px;
        if(k<1)for(let j=0;j<3;j++){m[n+j]*=k;m[n+4+j]*=k;}
        m[n+12]+=up.x*shift;m[n+13]+=up.y*shift;m[n+14]+=up.z*shift;
      }
    }
    if(mesh.count)status.needsUpdate=mesh.instanceMatrix.needsUpdate=true;
  }
  function dispose(){mesh.removeFromParent();mesh.dispose();geometry.dispose();material.dispose();}
  return {mesh,begin,add,finish,dispose};
}
