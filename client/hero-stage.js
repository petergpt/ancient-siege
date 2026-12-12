import {poseHeroMantle} from "./hero-mantles.js"
// The draft uses the very same mesh, gun, skeleton and palette as a field seat.
// Keep its camera and lights out of the world, including the observer and replay.
import * as T from 'three'
import {operator, poseOperatorGrip} from './models.js'

import {portraitLight} from './portrait-light.js'
import {citadelSky} from './citadel-sky.js'

function backdrop(team) {
  const texture=new T.CanvasTexture(citadelSky(team))
  texture.colorSpace=T.SRGBColorSpace
  return texture
}

export function createHeroStage() {
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(26,1,.05,18)
  const light=(color,p,x,y,z)=>{
    const l=new T.DirectionalLight(color,p);l.position.set(x,y,z);scene.add(l);return l
  }
  scene.add(new T.HemisphereLight(0xfff4e4,0x7293b2,1.24))
  light(0xffdfad,3.4,-3,4,2)
  light(0xa8c8ea,.81,2,1,3)
  const rim=light(0x7bffed,5.6,3,2,-2)
  light(0xffd78b,2,-2,1,-3)
  const sky=[], pivot=new T.Group(), finish=portraitLight()
  scene.add(pivot)
  let model,key,changed=0
  function clear(){
    if(!model)return
    pivot.remove(model)
    // All body parts use the field mesh cache. Only bones belong to this rig.
    model.traverse(o=>o.skeleton?.dispose())
    model=null
  }
  return {
    draw(renderer,team,role,weapon,width,height,now,still){
      const next=[team,role,weapon].join('-')
      if(next!==key){
        clear()
        scene.background=sky[team]??=backdrop(team)
        rim.color.setHex(team?0xff633e:0x7bffed)
        model=operator({team,role,weapon})
        if(model.userData.gripPose)poseOperatorGrip(model,team,model.userData.gun,weapon,false,role)
        finish.dress(model,team)
        pivot.add(model)
        changed=now;key=next
      }
      const t=still?0:now*.001,fade=still?0:Math.max(0,1-(now-changed)/520)**3
      const aspect=width/Math.max(1,height),portrait=(width<=900&&width<=height)||width<=535
      const tablet=portrait&&width>535&&height>=960
      const horizontal=portrait?.50:width<=1040||height<=620?.75:.73
      // Preserve the sun disc and the citadel silhouette on tall,
      // wide and short screens. The opaque menu covers the clamped far edges.
      const scale=portrait?Math.min(height*.57/1080,width/925):Math.max(height/1080,width*(1-horizontal)/555)
      const u=width/(1920*scale),v=height/(1080*scale),cy=tablet?.27:portrait?.22:.415
      scene.background.repeat.set(u,v)
      scene.background.offset.set(1365/1920-horizontal*u,1-435/1080-(1-cy)*v)
      camera.aspect=aspect
      camera.position.set(0,1.16,tablet?6.35:portrait?Math.max(7.2,3.28/aspect):Math.max(3.55,4.78/aspect))
      camera.lookAt(0,1.30,0)
      camera.setViewOffset(width,height,(.5-horizontal)*width,(tablet?.17:portrait?Math.min(.224,.297-54/height):(height<=620?-.032:-.005))*height,width,height)
      camera.updateProjectionMatrix()
      poseHeroMantle(model,t,0,still)
      pivot.rotation.y=Math.PI-.42+Math.sin(t*.53)*.075-fade*.47
      pivot.position.y=.008*Math.sin(t*1.92)-fade*.055
      renderer.clear()
      renderer.render(scene,camera)
    },
    dispose(){clear();finish.dispose();for(const tex of sky)tex?.dispose()}
  }
}
