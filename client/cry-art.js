// Each pass submits a single depth-tested sheet of colored triangles. Marks
// are rebuilt from the current body, never from a stored path or a target.
import * as T from 'three'
import {cryRules} from '../game/battle-cry.js'

const color=hex=>new T.Color(hex)
const teal=color('#55ffce'),ember=color('#ff6848'),ink=color('#07151e')
const sun=color('#ffd05a'),amber=color('#e87519'),cream=color('#fff5c5')
const ice=color('#d8fbff'),sky=color('#5dd4ff'),blue=color('#2861c1'),glass=color('#173568')
const clamp=n=>Math.max(0,Math.min(1,n)),tau=Math.PI*2
const shards=.34

// The same small drawing vocabulary works on a billboard, a tilted wake
// and the edges of the owner's camera. Only uploaded ranges change.
function sheet(scene,limit,held){
  const geo=new T.BufferGeometry()
  const points=new T.BufferAttribute(new Float32Array(limit*3),3).setUsage(T.DynamicDrawUsage)
  const colors=new T.BufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position',points);geo.setAttribute('color',colors)
  const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    depthTest:!held,side:T.DoubleSide,toneMapped:false,fog:!held})
  mat.forceSinglePass=true
  const mesh=new T.Mesh(geo,mat)
  mesh.name=held?'Battle cry · peripheral':'Battle cry · visible units'
  mesh.frustumCulled=false;mesh.renderOrder=held?90:5;mesh.visible=false
  mesh.raycast=()=>{}
  scene.add(mesh)
  let n=0,x,y,z,xx,xy,xz,yx,yy,yz
  function plane(a,b,c,r,s,t,u,v,w){
    x=a;y=b;z=c;xx=r;xy=s;xz=t;yx=u;yy=v;yz=w
  }
  function point([a,b],c,alpha){
    points.setXYZ(n,x+a*xx+b*yx,y+a*xy+b*yy,z+a*xz+b*yz)
    colors.setXYZW(n++,c.r,c.g,c.b,alpha)
  }
  function tri(a,b,c,tone,alpha,end=alpha){
    if(n+3>limit)return
    point(a,tone,alpha);point(b,tone,alpha);point(c,tone,end)
  }
  function quad(a,b,c,d,tone,alpha,end=alpha){
    tri(a,b,c,tone,alpha,end)
    tri(c,d,a,tone,end,alpha)
  }
  function start(){n=0;mesh.visible=false}
  function finish(){
    mesh.visible=n>0
    geo.setDrawRange(0,n)
    if(n)for(const attr of [points,colors]){
      attr.clearUpdateRanges();attr.addUpdateRange(0,n*attr.itemSize);attr.needsUpdate=true
    }
  }
  return {mesh,plane,tri,quad,start,finish,dispose(){scene.remove(mesh);geo.dispose();mat.dispose()}}
}

function kite(g,x,y,w,h,c,a){
  g.quad([x-w,y],[x,y+h],[x+w,y],[x,y-h],c,a)
}

function crest(g,tint,power){
  const edge=[[-.46,.34],[0,.54],[.46,.34],[.37,-.16],[0,-.57],[-.37,-.16]]
  // The dark cut line keeps the beveled shield legible on sunlit stone.
  for(let i=0;i<6;i++){
    const a=edge[i],b=edge[(i+1)%6]
    g.tri(a.map(n=>n*1.16),b.map(n=>n*1.16),[0,0],ink,.94)
    g.tri(a,b,[0,0],i<2?ice:sky,1)
    g.tri(a.map(n=>n*.8),b.map(n=>n*.8),[0,0],[sky,blue,glass,blue,glass,blue][i],.98)
  }
  kite(g,0,.03,.15,.31,ice,1)
  kite(g,0,.03,.055,.14,sky,1)
  g.quad([-.38,.61],[.38,.61],[.25,.7],[-.25,.7],tint,.96)
  if(power>0)kite(g,0,.04,.67*power,.85*power,ice,power*.42)
}

function crack(g,age,still){
  const f=still?.42:clamp(age/shards),spread=.18+.7*(1-(1-f)**2),a=still?1:1-f*f
  for(let i=0;i<7;i++){
    const t=i*tau/7+.32,dx=Math.cos(t),dy=Math.sin(t)
    const r=spread*(i%2?.82:1.1),x=r*dx,y=r*dy-.28*f*f
    const left=[x-.14*dy,y+.14*dx],right=[x+.14*dy,y-.14*dx]
    g.tri(left,right,[x+.34*dx,y+.34*dy],ice,a)
    g.tri(left,right,[x-.24*dx,y-.24*dy],sky,a*.86)
    if(!still)kite(g,x*1.4,y*1.4,.038,.075,sky,a)
  }
  if(!still)kite(g,0,0,.44,.7,ice,.62*(1-f)**3)
}

function chevron(g,y,w,tint,alpha){
  for(const s of [-1,1]){
    g.quad([0,y+.07],[w*s,y-.21],[w*s,y-.41],[0,y-.13],ink,.72*alpha)
    g.quad([0,y+.045],[w*s,y-.24],[w*s,y-.34],[0,y-.09],tint,alpha,.92*alpha)
    g.tri([0,y+.047],[0,y-.005],[s*w,y-.24],cream,alpha,.1)
  }
}

function ring(g,r,tint,power){
  for(const s of [-1,1]){
    const pt=(t,d)=>[s*Math.cos(t)*d,Math.sin(t)*d]
    for(let i=0;i<10;i++){
      const a=(i-5)*.245,b=a+.245
      g.quad(pt(a,r),pt(a,r+.036),pt(b,r+.036),pt(b,r),sky,.8)
      g.quad(pt(a,r+.036),pt(a,r+.13),pt(b,r+.13),pt(b,r+.036),blue,.16)
      if(power)g.quad(pt(a,r+.36*(1-power)),pt(a,r+.43*(1-power)+.03),
        pt(b,r+.43*(1-power)+.03),pt(b,r+.36*(1-power)),ice,power*.65)
    }
    kite(g,s*r,0,.092,.145,tint,1)
  }
}

function shoulder(g,e,camera,r,power){
  const m=camera.matrixWorld.elements
  const hero=e.kind==='player',high=e.type==='siege'
  const y=e.y+(high?1.49:hero?(e.crouched?.9:1.26):.88)
  const size=(high?.62:hero?.49:.42)*(1+.10*power)
  // Keep the crest beside this silhouette and below its health strip.
  g.plane(e.x+m[0]*r*.8+m[8]*.18,y+m[1]*r*.8+m[9]*.18,e.z+m[2]*r*.8+m[10]*.18,
    m[0]*size,m[1]*size,m[2]*size,m[4]*size,m[5]*size,m[6]*size)
}

function guard(g,e,camera,tint,r,age,power,still){
  if(age===null){
    g.plane(e.x,e.y+.12,e.z,1,0,0,0,0,1)
    ring(g,r,tint,power)
  }
  shoulder(g,e,camera,r,power)
  if(age===null)crest(g,tint,power)
  else crack(g,age,still)
}

function rush(g,e,camera,yaw,tint,r,t,power,still,overhead){
  const dx=Math.sin(yaw),dz=-Math.cos(yaw)
  // Forward marks point along the visible model. They never point at the
  // commander's route, attack target or the unit's next destination.
  g.plane(e.x,e.y+.14,e.z,-dz*r,0,dx*r,dx*r,0,dz*r)
  const pulse=still?0:.11*Math.sin(t*10)
  if(overhead){
    // Put them on the camera side of the body, still facing forward.
    const near=dz>0?1.47:-.95
    chevron(g,near+pulse+power*.19,.68,sun,1)
    chevron(g,near-.40+pulse+power*.08,.57,tint,.95)
  }
  // Each swept flank climbs past the shoulder then tapers into a broken
  // golden wake. Build from the current facing even on sudden turns.
  for(const s of [-1,1]){
    for(let j=0;j<2;j++){
      const phase=still?.38:(t*1.6+j*.48)%1
      const high=(e.kind==='player'&&!e.crouched||e.type==='siege')?1:.72
      const off=s*r*(.76+j*.18+power*.22)
      const base=e.y+high*(.43+j*.36)
      g.plane(e.x-dz*off,base,e.z+dx*off,dx*r,0,dz*r,-dz*s*.48,high,dx*s*.48)
      const front=.55-phase*.64,length=2.48+power*.62
      // A twisting ribbon opens at the shoulder and tapers into the wake.
      // The two edges diverge laterally so the strip reads from above too.
      const left=front-.30,mid=front-1.04,tail=front-length
      g.tri([left,.02],[left,.15],[front,-.13],cream,1,.13)
      g.quad([left,.02],[left,.15],[mid,.26],[mid,.17],j?tint:sun,.97,.79)
      g.quad([left,0],[left,.07],[mid,.21],[mid,.11],amber,.71,.39)
      g.tri([mid,.11],[mid,.26],[tail,.51],j?tint:sun,.83,0)
      g.tri([left,.15],[left,.125],[mid,.26],cream,.94,.49)
      if(!still)kite(g,tail+.32,.42,.075,.035,cream,.82)
    }
  }
  // At eye level, use a single shoulder mark instead of the ground pair.
  if(!overhead){
    shoulder(g,e,camera,r,power)
    chevron(g,.46+pulse+power*.12,.48,sun,1)
    chevron(g,.035+pulse,.45,tint,1)
  }
}

function edge(g,aspect,kind,age,t,power,still){
  // Infer the held projection directly. The same margin fits a narrow
  // portrait and a wide display, independently of the world lens.
  const r=Math.min(1,aspect),u=r*.145
  for(const s of [-1,1]){
    const x=s*(aspect-.17*r)
    g.plane(x,-.23,-1,-s*u,0,0,0,u,0)
    if(age!==null){crack(g,age,still);continue}
    if(kind==='guard'){
      for(const sign of [-1,1]){
        g.tri([-.14,0],[.06,0],[-.91,3.42*sign],blue,.42,0)
        g.tri([-.06,0],[.045,0],[-.8,2.7*sign],ice,.92,.06)
        g.tri([.08,0],[.16,0],[-.47,1.64*sign],sky,.63,0)
      }
      kite(g,.09,0,.24,.46,glass,.86)
      kite(g,.09,0,.18,.36,ice,.98)
      kite(g,.09,0,.10,.25,sky,1)
      if(power)kite(g,.09,0,.42,.85,ice,power*.45)
    }else{
      const d=still?0:Math.sin(t*8)*.12
      chevron(g,.28+d+power*.45,.46,sun,.94)
      chevron(g,-.12+d,.37,amber,.92)
      for(let i=0;i<3;i++){
        const n=still?.4:(t*1.7+i*.32)%1
        const a=-.53+i*.43,b=-.64-n
        g.tri([a,b],[a+.075,b+.26],[a-.34,b-2.1],i%2?cream:sun,.88,.02)
      }
    }
  }
}

// Expiry, a missed projection and a change of observer all end the ward
// silently. A living, continuously visible body losing it early is a block.
// Save only identity and timing, never a position to render after sight ends.
export function wardBreak(previous,e,time,now){
  if(!previous||previous.life!==e.deaths||previous.team!==e.team||previous.kind!==e.kind||
    !(e.hp>0)||time<previous.time||time-previous.time>.21||now<previous.now||now-previous.now>210||
    e.guardUntil>time||e.rushUntil>time)return null
  if(previous.until>time&&e.guardUntil==null)return time
  return previous.broken!=null&&time-previous.broken<shards?previous.broken:null
}

export function createCryArt(scene,heldScene){
  const world=sheet(scene,24576,false),hands=sheet(heldScene,384,true)
  const wards=new Map()
  let frame=0,identity,last=-Infinity,wall=-Infinity,display=0
  function clear(){
    wards.clear();identity=null;last=wall=-Infinity
    world.start();hands.start()
  }
  function draw({state,owner,scope,now,overhead,projection,still,camera,heldCamera,actors,seen,events,replay=false}){
    world.start();hands.start()
    const age=replay?0:now-scope?.receivedAt
    if(state?.phase!=='live'||state.paused||state.result||!Number.isFinite(state.time)||
      !(owner?.hp>0)||owner.connected===false||owner.flashUntil>state.time||!(age>=0&&age<500)||
      (!replay&&(scope?.ownerId!==owner.id||scope.povId!==owner.id||state.observerId!==owner.id))||
      overhead&&!projection){clear();return}
    const key=[state.matchId,owner.id,owner.deaths,owner.team,scope?.epoch,overhead].join('/')
    const cut=key!==identity||state.time<last||state.time-last>.21||now<wall||now-wall>210
    if(cut)wards.clear()
    // A slightly late packet followed by a fast one must not wind the
    // fragments back or make the same expired shield briefly reappear.
    const time=state.time+age/1000
    display=cut?time:Math.max(display,time)
    identity=key;wall=now;frame++
    // A cast and the first block can fall inside the same network interval.
    // Only the owner may confirm this from a receipt. No bearing is used.
    const blocked=!cut&&state.time>last&&events?.some(e=>e.type==='guard_block'&&e.actor===owner.id&&
      e.target===owner.id&&e.t>last&&e.t<=state.time&&time-e.t<shards)
    last=state.time
    function unit(e,self){
      if(!(e?.hp>0)||!Number.isFinite(e.x)||!Number.isFinite(e.y)||!Number.isFinite(e.z))return
      const active=e.guardUntil>display?'guard':e.rushUntil>display?'rush':null
      const previous=wards.get(e.id)
      if(!active&&!previous&&!(self&&blocked))return
      if(!self&&!seen(e))return
      // A rival creep can remain in the short draw cache after the server
      // hides its buff. Losing that field is ambiguous, even on screen.
      const uncertain=!replay&&e.kind==='creep'&&e.team!==owner.team
      const broken=uncertain?null:self&&blocked?display:wardBreak(previous,e,display,now)
      if(!active&&broken===null)return
      if(active==='guard'||broken!==null){
        const record=previous??{}
        Object.assign(record,{frame,time:display,now,until:e.guardUntil,life:e.deaths,team:e.team,kind:e.kind,broken})
        if(!previous)wards.set(e.id,record)
      }
      const age=broken===null?null:display-broken
      const duration=active==='guard'?cryRules.guardSeconds:e.kind==='player'?cryRules.heroSeconds:cryRules.waveSeconds
      const start=(active==='guard'?e.guardUntil:e.rushUntil)-duration
      const power=still||!Number.isFinite(start)?0:clamp(1-(display-start)/.32)**2
      if(self&&!overhead){
        hands.mesh.position.z=1-heldCamera.projectionMatrix.elements[5]
        edge(hands,heldCamera.aspect,active,age,display,power,still)
        return
      }
      const r=e.type==='siege'?.92:e.kind==='player'?.64:.54
      const tint=e.team===1?ember:teal
      if(active==='rush'){
        const rotation=actors.get(e.id)?.mesh.rotation.y
        rush(world,e,camera,Number.isFinite(rotation)?-rotation:e.yaw??0,tint,r,display,power,still,overhead)
      }else guard(world,e,camera,tint,r,age,power,still)
    }
    unit(overhead?state.players[0]:owner,true)
    for(const e of state.players)if(e.id!==owner.id)unit(e,false)
    for(const e of state.creeps)unit(e,false)
    for(const [id,w] of wards)if(w.frame!==frame)wards.delete(id)
    world.finish();hands.finish()
  }
  return {draw,clear,dispose(){clear();world.dispose();hands.dispose()}}
}
