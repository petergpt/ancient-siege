// Once the falling stones clear, stepped masonry and a few cracked brass
// courses remain. The entire relief fits on the old, walkable octagonal pad.
// All fallen towers use one instanced mesh, updated only on a life change.
import * as T from 'three'
import {buildingMesh} from './mid-tower.js'

function brokenStone(){
  const faces=[]
  const at=(r,a,y)=>[r*Math.cos(a),y,-r*Math.sin(a)]
  const quad=(a,b,c,d,tone)=>{faces.push([a,b,c,tone],[a,c,d,tone])}
  const shade='#5c5657',char='#534e4e',trim='#ab9376'
  const stone=['#978f89','#898483','#a29a8f','#756e6c','#b4afa0']
  const step=Math.PI/4
  // Chipped keystones on the original eight-sided footing. Recess one
  // course and break the inlay on either side of its widest fracture.
  for(let i=0;i<8;i++){
    const a=i*step,b=a+step,m=(a+b)*.5
    const low=at(1.692,a,.137),high=at(1.692,b,.137)
    faces.push([[0,.137,0],low,high,char])
    const start=a+.017,end=b-.017
    const lowEnd=.19+.026*Math.cos(i*3.66),highEnd=.19+.03*Math.sin(i*1.64)
    const far=at(1.627,start,lowEnd),farEnd=at(1.627,end,highEnd)
    const near=at(1.02,start+.013,lowEnd+.025),nearEnd=at(1.02,end-.015,highEnd+.025)
    quad(low,high,farEnd,far,shade)
    if(i!==5)quad(near,far,farEnd,nearEnd,stone[(i+2)%5])
    quad(nearEnd,at(1.02,end,.138),at(1.02,start,.138),near,'#655f58')
    if(i!==2&&i!==5&&i!==6){
      // A straight bronze strip follows each slab's tilt.
      const inset=(v,u)=>v.map((x,j)=>x+(u[j]-x)*.22+(j===1?.012:0))
      quad(inset(far,near),far.map((v,j)=>v+(j===1?.012:0)),farEnd.map((v,j)=>v+(j===1?.012:0)),inset(farEnd,nearEnd),trim)
    }
    const r=.95+.04*Math.sin(i*4.1),h=.185+.04*Math.sin(i*1.3)
    const o=at(r,start+.072,h),p=at(r,end-.021,h+.043),q=at(.26+.21*Math.sin(i*5.14),m+.15,h+.013)
    const kink=at(.64,m-.09,h+.071)
    faces.push([o,p,kink,stone[i%5]],[p,q,kink,stone[(i+1)%5]],[q,o,kink,stone[(i+3)%5]])
    for(const [u,v] of [[o,p],[p,q],[q,o]])
      quad(u,[u[0],.138,u[2]],[v[0],.138,v[2]],v,shade)
  }
  // Off-centre pile of chipped, sunken blocks. No face is high enough to
  // read as standing cover, and the original pad remains walkable.
  const chips=[
    [-.29,-.25,.48,.31,.7,.37],[.38,.02,.41,.23,-.5,.29],
    [.15,.52,.29,.17,1.04,.28],[-.82,.26,.4,.24,1.9,.31],
    [-.77,.91,.33,.14,.28,.26],[.24,-.92,.34,.19,.91,.31],
    [-.37,-.88,.21,.13,-1,.32],[1.16,-.51,.24,.14,.4,.27],
    [.92,.57,.16,.21,-.87,.23],[-1.24,-.59,.17,.22,-.35,.29]
  ]
  for(const [i,[x,z,w,d,angle,h]] of chips.entries()){
    const point=(u,v,y)=>[x+u*w*Math.cos(angle)+v*d*Math.sin(angle),y,z-u*w*Math.sin(angle)+v*d*Math.cos(angle)]
    const outline=[[-.94,-.63],[-1,.82],[.32,1],[1,.17],[.75,-1]]
    const rim=outline.map(([u,v])=>point(u,v,h+u*.033+v*.016))
    const base=outline.map(([u,v])=>point(u*1.15,v*1.12,.14))
    for(let j=0;j<5;j++){
      const next=(j+1)%5
      if(j>0&&j<4)faces.push([rim[0],rim[j],rim[next],stone[(i+2)%5]])
      quad(rim[j],base[j],base[next],rim[next],j%2?shade:stone[i%4])
    }
  }
  return buildingMesh(faces)
}

export function towerFoundations(root,towers){
  const material=new T.MeshLambertMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide})
  const mesh=new T.InstancedMesh(brokenStone(),material,towers.length)
  const matrix=new T.Matrix4(),warm=new T.Color('#fff9eb'),dark=new T.Color('#bdb6c0')
  mesh.name='Fallen tower masonry'
  // Let the lobby compile the same instance-colour variant the match uses.
  if(towers.length)mesh.setColorAt(0,warm)
  mesh.count=0
  mesh.visible=false
  root.add(mesh)
  return {
    update(){
      mesh.count=0
      for(const tower of towers){
        if(tower.alive)continue
        // Eighth-turn increments keep the broken courses inside the base.
        matrix.makeRotationY((tower.tier+3*tower.team)*Math.PI/4)
        matrix.setPosition(tower.x,tower.floor,tower.z)
        mesh.setMatrixAt(mesh.count,matrix)
        mesh.setColorAt(mesh.count++,tower.team?dark:warm)
      }
      mesh.visible=mesh.count>0
      if(!mesh.visible)return
      mesh.instanceMatrix.needsUpdate=true
      mesh.instanceColor.needsUpdate=true
      mesh.computeBoundingSphere()
    },
    dispose(){mesh.removeFromParent();mesh.dispose();mesh.geometry.dispose();material.dispose()}
  }
}
