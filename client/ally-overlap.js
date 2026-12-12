// Only the color of a teammate crowding this camera is softened. The posed
// body still writes its normal depth before any rival, creep, projectile or drop.
const shellLayer=28, actionLayer=29;
export function allyShellOpacity(eye, feet, crouched){
  const top=feet.y+(crouched?1.24:1.78);
  const vertical=Math.max(0,feet.y+.22-eye.y,eye.y-top);
  const distance=Math.hypot(eye.x-feet.x,eye.z-feet.z,vertical);
  const t=Math.min(1,Math.max(0,(distance-.23)/.32));
  return .045+.955*t*t*(3-2*t);
}

// During a group departure a backpack can fill the reticle well before the
// camera enters the player's capsule. Fade along the actual aiming ray, never
// just by proximity. A teammate beside us or below our sight stays solid.
export function allyAimOpacity(eye,forward,feet,crouched){
  const shell=allyShellOpacity(eye,feet,crouched);
  const x=feet.x-eye.x,z=feet.z-eye.z;
  const horizontal=forward.x*forward.x+forward.z*forward.z;
  if(horizontal<.01||x*x+z*z>5.76)return shell;
  const depth=(x*forward.x+z*forward.z)/horizontal;
  if(depth<=0||depth>=2.4)return shell;
  const y=eye.y+depth*forward.y-feet.y;
  const vertical=Math.max(0,.20-y,y-(crouched?1.22:1.80));
  const edge=Math.hypot(x-depth*forward.x,z-depth*forward.z,2*vertical);
  // At arm's length the pack and shoulder extend well beyond the feet.
  // Keep them out of the sight, including the staggered fountain seats.
  const shoulder=Math.max(0,Math.min(1,(1.25-Math.hypot(x,z))/.4,(depth-.08)/.28,(.25-vertical)/.25));
  const t=Math.max(0,Math.min(1,Math.max((depth-.86)/1.54,(edge-.18-.35*shoulder)/.5)));
  return Math.min(shell,.10+.90*t*t*(3-2*t));
}

export function createAllyOverlap(scene){
  // The world builder attaches the terrain, structures, sky and lights before
  // match actors are created. These surfaces are the safe background.
  const terrain=new Set(scene.children), lights=[];
  const forward=scene.position.clone();
  scene.traverse(node=>{if(node.isLight)lights.push(node);});
  const materials=new Map(), drawn=new Map(), safe=new Set();

  function blend(source,seat,opacity){
    let modelMaterials=materials.get(seat);
    if(!modelMaterials){modelMaterials=new Map();materials.set(seat,modelMaterials);}
    let m=modelMaterials.get(source);
    if(!m){
      m=source.clone();m.onBeforeCompile=source.onBeforeCompile;
      m.customProgramCacheKey=source.customProgramCacheKey;
      m.transparent=true;modelMaterials.set(source,m);
    }
    m.opacity=source.opacity*opacity;
    return m;
  }

  function render(renderer,camera,me,state,actors){
    drawn.clear();safe.clear();
    if(me?.hp>0){
      camera.getWorldDirection(forward);
      for(const p of state.players){
        if(p.id===me.id||p.team!==me.team||!(p.hp>0))continue;
        const body=actors.get(p.id)?.mesh;
        if(!body?.visible)continue;
        const opacity=allyAimOpacity(camera.position,forward,body.position,p.crouched);
        if(opacity<1)drawn.set(body,{seat:p.id,opacity,marker:actors.get(p.id).marker});
        else safe.add(body);
      }
    }
    if(!drawn.size){renderer.render(scene,camera);return;}
    // Smoke remains in the safe background. Withheld gameplay objects can
    // never leak through the blended silhouette, even when it fills the view.
    for(const item of state.effects||[]){
      if(item.kind==='smoke' && item.burst)safe.add(actors.get(item.id)?.mesh);
    }
    const previousLayers=[], previousMaterials=[];
    const mask=camera.layers.mask, background=scene.background;
    function assign(root,layer,close){
      root.traverseVisible(node=>{
        if(!node.material||!(node.layers.mask&mask))return;
        previousLayers.push([node,node.layers.mask]);node.layers.set(layer);
        if(close){
          previousMaterials.push([node,node.material]);
          node.material=Array.isArray(node.material)?
            node.material.map(m=>blend(m,close.seat,close.opacity)):
            blend(node.material,close.seat,close.opacity);
        }
      });
    }
    try{
      for(const root of scene.children){
        if(!root.visible||terrain.has(root)||safe.has(root))continue;
        const close=drawn.get(root);
        assign(root,close?shellLayer:actionLayer,close);
        // Existing friendly identity geometry retains its usual opaque material.
        if(close?.marker?.visible)close.marker.traverseVisible(node=>{
          if(!node.material)return;
          const original=previousMaterials.findLast(pair=>pair[0]===node);
          if(original)node.material=original[1];
        });
      }
      for(const lamp of lights){
        previousLayers.push([lamp,lamp.layers.mask]);
        lamp.layers.enable(shellLayer);lamp.layers.enable(actionLayer);
      }
      renderer.render(scene,camera);
      scene.background=null;
      camera.layers.set(shellLayer);renderer.render(scene,camera);
      camera.layers.set(actionLayer);renderer.render(scene,camera);
    }finally{
      scene.background=background;camera.layers.mask=mask;
      for(const [node,layers] of previousLayers)node.layers.mask=layers;
      for(const [node,material] of previousMaterials)node.material=material;
    }
  }
  function dispose(){
    for(const modelMaterials of materials.values())for(const m of modelMaterials.values())m.dispose();
    materials.clear();
  }
  // Keep one owner per original material. The actual seats reuse the linked
  // programs with independent opacity, including after a context restore.
  return {render,dispose,warmMaterial:source=>blend(source,null,.5)};
}
