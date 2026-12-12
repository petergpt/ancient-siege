import * as T from 'three'
import {heightAt,WATER_HEIGHT} from '../game/map.js'
import {bellRules} from '../game/river-bell.js'

const tau=Math.PI*2,clamp=T.MathUtils.clamp
const ink='#172729',shade='#473722',bronze='#ac7135',gold='#edb557',edge='#ffe6a5',enamel='#164747'
const sides=['#49efc7','#ff7951']
const tint=c=>new T.Color(c)
const phaseColors={preview:'#9eb8b4',open:'#ffcf72',contest:'#ffe9bd'}
const sidesValid=n=>n===0||n===1

export function bellPhase(state){
  const b=state?.riverBell
  if(!b||state.phase!=='live'||state.result||
     ![state.time,b.x,b.z,b.opens,b.closes,b.launch,b.progress].every(Number.isFinite)||
     state.time<b.opens-bellRules.preview||state.time>=b.launch)return null
  if(state.time<b.opens)return 'preview'
  if(sidesValid(b.winner))return 'won'
  if(state.time>=b.closes)return null
  return b.contested?'contest':'open'
}

// Join, reconnect, camera handoff and reopening a suspended picture are
// baselines. Only a newly observed public transition rings the bell.
export function createBellChimes(){
  let last=null,match,through=-Infinity
  function clear(){last=null}
  function sample(state,owner,epoch,now,received){
    const phase=bellPhase(state),b=state?.riverBell
    if(!phase||state.paused||!state.matchId||epoch==null||!Number.isFinite(received)||
       !(now>=received&&now-received<350)||owner?.id!==state.observerId||!(owner?.hp>0)||
       owner.connected===false||owner.flashUntil>state.time){clear();return null}
    if(match!==state.matchId){match=state.matchId;through=-Infinity}
    const p=last,floor=through
    through=Math.max(through,state.time)
    last={phase,at:now,time:state.time,opens:b.opens,id:owner.id,life:owner.deaths,match:state.matchId,epoch}
    if(!p||p.epoch!==epoch||p.match!==state.matchId||p.id!==owner.id||p.life!==owner.deaths||
       p.opens!==b.opens||!(now>=p.at&&now-p.at<350&&state.time>p.time&&state.time-p.time<.35))return null
    const fresh=t=>Number.isFinite(t)&&t>floor&&t<=state.time&&now-received+(state.time-t)*1000<350
    if(phase==='won'&&(p.phase==='open'||p.phase==='contest')&&fresh(b.wonAt))return 'won'
    return p.phase==='preview'&&(phase==='open'||phase==='contest')&&fresh(b.opens)?'open':null
  }
  return {clear,sample}
}

// A suspended public sign. Its raised yoke and pennants leave the rune and
// player path clear. The round bell has a dark throat, a cast lip, chased
// bands, vertical facets and a separate clapper inside the skirt.
function sculpture(){
  const xyz=[],rgb=[]
  function face(c,...points){
    const v=c.isColor?c:tint(c)
    for(const p of points){xyz.push(...p);rgb.push(v.r,v.g,v.b)}
  }
  function panel(c,a,b,d,e){face(c,a,b,d,a,d,e)}
  function diamond(c,x,y,z,w,h){
    panel(c,[x-w,y,z],[x,y+h,z],[x+w,y,z],[x,y-h,z])
  }
  function stroke(c,x,y,X,Y,z,w){
    const n=w/Math.hypot(X-x,Y-y),dx=(Y-y)*n,dy=(x-X)*n
    panel(c,[x+dx,y+dy,z],[X+dx,Y+dy,z],[X-dx,Y-dy,z],[x-dx,y-dy,z])
  }
  function build(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    return g
  }
  return {face,panel,diamond,stroke,build}
}

function yokeArt(){
  const s=sculpture()
  for(const sign of [-1,1]){
    // Bronze ribs fork into two carved horns around each hanging standard.
    for(const [a,b,x,y,w] of [[0,.91,.54,.72,.088],[.54,.72,.92,.26,.084],[.92,.26,1.17,.46,.058],[1.17,.46,1.31,.78,.033]]){
      s.stroke(ink,sign*a,b,sign*x,y,0,w+.036)
      s.stroke(bronze,sign*a,b,sign*x,y,.01,w)
      s.stroke(edge,sign*a,b+w*.5,sign*x,y+w*.5,.018,.012)
    }
    const x=sign*.97
    s.panel(ink,[x-.148,.3,0],[x+.148,.3,0],[x+.148,-.53,0],[x,-.8,0])
    s.face(ink,[x-.148,.3,0],[x,-.8,0],[x-.148,-.53,0])
    s.stroke(gold,x-.135,.19,x+.135,.19,.022,.018)
    s.diamond(gold,x,.31,.04,.135,.14);s.diamond(enamel,x,.31,.05,.076,.083)
    s.diamond(edge,x,-.76,.04,.035,.09)
  }
  s.stroke(shade,0,.91,0,.56,.01,.065)
  s.diamond(ink,0,.9,.05,.245,.27);s.diamond(gold,0,.9,.06,.19,.22)
  s.diamond(enamel,0,.9,.07,.143,.165);s.diamond(edge,0,.9,.08,.048,.094)
  return s.build()
}

function pennantArt(){
  const s=sculpture()
  for(const x of [-.97,.97]){
    for(const side of [-1,1]){
      const X=x+side*.104
      s.panel('#fff',[x,.13,.06],[X,.13,.04],[X,-.35,.04],[x,-.63,.06])
    }
    // Each completed second lights one enamel stud on both standards.
    for(let i=0;i<4;i++)s.diamond(ink,x,-.36+i*.14,.07,.047,.059)
    s.diamond(edge,x,-.66,.05,.03,.055)
  }
  const geometry=s.build(),colors=geometry.attributes.color
  let stamp
  function update(phase,team,seconds){
    const next=[phase,team,seconds].join('/')
    if(next===stamp)return
    stamp=next
    let n=0
    for(const side of [0,1]){
      const cloth=tint(phase==='contest'?sides[side]:sides[team]??phaseColors[phase]??gold)
      const swatches=[cloth,cloth.clone().multiplyScalar(.56)]
      for(let i=0;i<4;i++)swatches.push(tint(i<seconds?edge:ink))
      swatches.push(tint(edge))
      for(const c of swatches)for(let i=0;i<6;i++)colors.setXYZ(n++,c.r,c.g,c.b)
    }
    colors.needsUpdate=true
  }
  return {geometry,update}
}

function bellArt(){
  const s=sculpture()
  // Local origin is the suspension point.
  s.stroke(ink,0,-.94,0,-1.36,0,.046)
  s.diamond(shade,0,-1.36,0,.13,.13);s.diamond(edge,0,-1.34,.01,.082,.085)
  const courses=[
    [-1.24,.63,shade],[-1.20,.67,edge],[-1.13,.65,bronze],[-1.09,.59,gold],
    [-1.04,.55,enamel],[-.97,.51,edge],[-.94,.49,bronze],[-.79,.45,bronze],
    [-.42,.385,gold],[-.38,.40,shade],[-.34,.394,edge],[-.30,.36,bronze],
    [-.17,.31,gold],[-.10,.19,shade],[-.07,.105,edge],[0,.085,gold]
  ]
  for(let i=0;i<24;i++){
    const a=-Math.PI/2+i*Math.PI/24,b=a+Math.PI/24
    const p=(angle,[y,r])=>[Math.sin(angle)*r,y,Math.cos(angle)*r]
    const t=(a+b)/2
    const light=.30+.34*Math.cos(t)+.78*Math.exp(-((t+.61)**2)/.036)+.42*Math.exp(-((t-1.01)**2)/.016)
    for(let j=0;j<courses.length-1;j++){
      const lo=courses[j],hi=courses[j+1],c=tint(lo[2]).multiplyScalar(light*(j===7?1.18:1))
      s.panel(c,p(a,lo),p(b,lo),p(b,hi),p(a,hi))
    }
  }
  for(const x of [-.27,0,.27]){
    const big=x===0,z=.47-Math.abs(x)*.27
    s.diamond(shade,x,-.66,z,big?.16:.067,big?.22:.11)
    s.diamond(big?enamel:edge,x,-.66,z+.01,big?.127:.041,big?.177:.065)
  }
  s.diamond(edge,0,-.66,.50,.048,.10)
  return s.build()
}

function signalMaterial(){
  const m=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthTest:true,depthWrite:false,toneMapped:false})
  m.forceSinglePass=true
  return m
}

// Two permanent bands and a moving fraction of a third. Heights are sampled
// on both sides of each strip so the edge stays on the bank and above water.
function boundary(){
  const segments=160,r=bellRules.radius,capacity=segments*24+24
  const g=new T.BufferGeometry(),material=signalMaterial()
  const xyz=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage)
  const rgb=new T.BufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage)
  g.setAttribute('position',xyz);g.setAttribute('color',rgb)
  const mesh=new T.Mesh(g,material);mesh.name='River Bell boundary';mesh.renderOrder=1
  let stamp,bank
  function update(b,phase,team){
    const progress=Math.round(clamp(b.progress/bellRules.hold,0,1)*segments)
    const next=[b.opens,b.x,b.z,phase,team,progress].join('/')
    if(next===stamp)return
    stamp=next
    if(!bank||bank.x!==b.x||bank.z!==b.z){
      bank={x:b.x,z:b.z,rows:Array.from({length:segments},()=>new Map())}
      g.boundingSphere=new T.Sphere(new T.Vector3(b.x,WATER_HEIGHT,b.z),r+2)
    }
    let n=0
    const dark=tint(ink),rim=tint(phaseColors[phase]),fill=tint(sides[team]??gold),alternate=sides.map(tint)
    function vertex(i,d,c){
      const row=bank.rows[(i+segments)%segments]
      let p=row.get(d)
      if(!p){
        const a=i*tau/segments,x=b.x+Math.sin(a)*d,z=b.z-Math.cos(a)*d
        p=[x,Math.max(WATER_HEIGHT,heightAt(x,z))+.073,z];row.set(d,p)
      }
      xyz.setXYZ(n,p[0],p[1],p[2])
      rgb.setXYZW(n++,c.r,c.g,c.b,c===dark?.67:1)
    }
    function band(i,a,b,c){
      vertex(i,a,c);vertex(i,b,c);vertex(i+1,b,c)
      vertex(i,a,c);vertex(i+1,b,c);vertex(i+1,a,c)
    }
    for(let i=0;i<segments;i++){
      if(phase==='preview'&&i%8>=4)continue
      band(i,r-.18,r+.095,dark)
      band(i,r-.038,r+.038,rim)
      if(i<progress)band(i,r-.16,r-.06,fill)
      if(phase==='contest')band(i,r+.045,r+.085,alternate[(i>>2)&1])
      if(i%20===0){
        vertex(i-1,r-.18,rim);vertex(i+1,r-.18,rim);vertex(i,r-.43,rim)
      }
    }
    material.opacity=phase==='preview'?.64:.94
    for(const a of [xyz,rgb]){a.clearUpdateRanges();a.addUpdateRange(0,n*a.itemSize);a.needsUpdate=true}
    g.setDrawRange(0,n)
  }
  return {mesh,update}
}

export function createRiverBell(scene,ring){
  const root=new T.Group(),chimes=createBellChimes(),edge=boundary()
  root.name='River Bell'
  const yoke=new T.Mesh(yokeArt(),signalMaterial()),bell=new T.Mesh(bellArt(),signalMaterial())
  const pennants=pennantArt(),flags=new T.Mesh(pennants.geometry,signalMaterial())
  yoke.renderOrder=2;bell.renderOrder=3;flags.renderOrder=4
  bell.name='Suspended bronze bell';bell.position.y=.61
  root.add(yoke,bell,flags);scene.add(edge.mesh,root)
  let struck=-Infinity
  function clear(){root.visible=edge.mesh.visible=false;chimes.clear();struck=-Infinity}
  clear()
  function update(state,owner,epoch,now,received,camera,reduced){
    const phase=bellPhase(state),b=state?.riverBell
    if(!phase){clear();return}
    const sound=chimes.sample(state,owner,epoch,now,received)
    if(sound){struck=now;ring?.(sound)}
    const team=phase==='won'?b.winner:b.team
    const skin=n=>({CT:0,T:1})[state.factions?.[n]]??n
    edge.mesh.visible=phase!=='won'
    if(edge.mesh.visible)edge.update(b,phase,skin(team))
    root.visible=true
    // Shrink on approach to preserve a clear eye-level crossing. Leave
    // the actual capture radius fixed while the player passes underneath.
    const range=Math.hypot(camera.position.x-b.x,camera.position.z-b.z)
    const scale=clamp(Math.max(range,Math.abs(camera.position.y-WATER_HEIGHT))/7,.33,1)
    root.scale.setScalar(scale)
    root.position.set(b.x,Math.max(WATER_HEIGHT,heightAt(b.x,b.z))+2.55+scale,b.z)
    const dx=camera.position.x-b.x,dy=camera.position.y-root.position.y,dz=camera.position.z-b.z
    root.rotation.set(-clamp(Math.atan2(dy,Math.hypot(dx,dz)),-.55,.98)*.86,Math.atan2(dx,dz),0,'YXZ')
    const dt=(now-struck)/1000
    bell.rotation.z=!reduced&&dt>=0&&dt<1.1?.36*Math.sin(14*dt)*Math.exp(-3*dt):0
    const preview=phase==='preview'
    yoke.material.color.set(preview?'#aabcc0':'#ffffff')
    bell.material.color.set(preview?'#b1c4cb':'#ffffff')
    pennants.update(phase,skin(team),Math.floor(b.progress))
  }
  function dispose(){
    clear();scene.remove(root,edge.mesh)
    for(const m of [yoke,bell,flags,edge.mesh]){m.geometry.dispose();m.material.dispose()}
  }
  return {update,clear,dispose}
}
