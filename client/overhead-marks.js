import * as T from 'three'

// Only ground-visible bodies enter this pass. Test whether the HIGH camera
// lost them behind foreground geometry. Five nearby depth samples ignore
// thin branches and a clearance in metres excludes the body's own surface.
// The clear case clips the entire quad. No pixel ever returns to the CPU.
const vertexShader=`
uniform sampler2D submitted;
uniform vec2 pixel;
attribute vec4 anchor;
attribute vec2 mark;
varying vec2 p;
varying float kind;
varying float coverage;
void main(){
  vec2 uv=anchor.xy*.5+.5;
  vec2 d=pixel*anchor.w;
  vec2 dx=vec2(d.x,0.),dy=vec2(0.,d.y);
  float z=anchor.z;
  // At the screen edge count only real samples. Repeating the clamped
  // edge texel can otherwise turn a sliver of cover into a majority.
  vec4 valid=step(d.xyxy,vec4(1.-uv,uv));
  vec4 depths=vec4(texture2D(submitted,uv+dx).r,texture2D(submitted,uv+dy).r,
                   texture2D(submitted,uv-dx).r,texture2D(submitted,uv-dy).r);
  float n=step(texture2D(submitted,uv).r,z)+dot(valid,step(depths,vec4(z)));
  float fraction=n/(1.+dot(valid,vec4(1.)));
  coverage=smoothstep(.4,.8,fraction);
  kind=mark.x;
  p=position.xy*2.;
  gl_Position=fraction>.5?vec4(anchor.xy+2.*pixel*mark.y*p,0.,1.):vec4(2.,2.,0.,1.);
}`

// An upright mint pennant for an ally, a descending coral pennant for a
// rival and a brass parcel for ground items. Shape survives monochrome.
const fragmentShader=`
varying vec2 p;
varying float kind;
varying float coverage;
float edge(float d,float a){return 1.-smoothstep(-a,a,d);}
void main(){
  float a=.55*fwidth(p.x);
  vec3 ink=vec3(.03,.068,.083);
  vec3 tint;
  float shape,detail;
  if(kind==0.){
    tint=vec3(1.,.79,.4);
    shape=(abs(p.x)+abs(p.y)-.88)*.7071;
    detail=max(abs(p.y)-.09,abs(p.x)-.39);
  }else{
    tint=kind>0.?vec3(.39,.97,.81):vec3(1.,.46,.32);
    float y=p.y*kind;
    shape=max(abs(p.x)-.66,max(y+abs(p.x)*.73-.69,-y-abs(p.x)*.45-.38));
    detail=max(abs(y+abs(p.x)*.67-.15)-.09,abs(p.x)-.4);
  }
  float alpha=edge(shape-.09,a);
  if(alpha<.005)discard;
  vec3 color=mix(ink,tint,edge(shape+.055,a));
  color=mix(color,ink,edge(detail,a));
  gl_FragColor=vec4(color,coverage*alpha);
}`

export function createOverheadMarks(depth){
  const g=new T.InstancedBufferGeometry()
  g.setIndex([0,1,2,2,3,0])
  g.setAttribute('position',new T.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],3))
  // Bounded display budget. Marks are optional and never alter the world.
  const capacity=128
  const anchor=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage)
  const mark=new T.InstancedBufferAttribute(new Float32Array(capacity*2),2).setUsage(T.DynamicDrawUsage)
  g.setAttribute('anchor',anchor);g.setAttribute('mark',mark);g.instanceCount=0
  const pixel=new T.Vector2()
  const material=new T.ShaderMaterial({vertexShader,fragmentShader,transparent:true,
    depthTest:false,depthWrite:false,toneMapped:false,uniforms:{submitted:{value:depth},pixel:{value:pixel}}})
  const mesh=new T.Mesh(g,material),point=new T.Vector3()
  mesh.name='Covered ground marks';mesh.visible=false;mesh.frustumCulled=false
  // Transparent pass after color copy, below the controlled player's crest.
  mesh.renderOrder=0
  function update(camera,field,team,width,height){
    g.instanceCount=0;mesh.visible=false
    if(!field||!(width>0&&height>0))return
    pixel.set(1/width,1/height)
    const m=camera.projectionMatrix.elements
    for(const rows of [field.field,field.effects,field.creeps])for(const e of rows){
      const troop=e.kind==='creep',engine=troop&&e.type==='siege'
      if(g.instanceCount===capacity||(!troop&&e.kind!=='pickup'&&e.kind!=='drop'))continue
      if(troop&&(!(e.hp>0)||(e.team!==0&&e.team!==1)))continue
      const raised=e.type==='crest'||e.type==='aegis'||e.type==='reform'
      const lift=troop ? (e.vanguard ? 1.03 : .78) : raised ? .85 : .24
      point.set(e.x,e.y+lift,e.z).applyMatrix4(camera.matrixWorldInverse)
      const distance=-point.z
      const threshold=distance-(engine?1.65:e.vanguard?1.38:troop?1.06:.89)
      if(!(threshold>camera.near&&distance<camera.far))continue
      point.applyMatrix4(camera.projectionMatrix)
      if(!(Math.abs(point.x)<1&&Math.abs(point.y)<1))continue
      const pixels=height*.5*m[5]/distance
      const z=.5+.5*(m[14]/threshold-m[10])
      const i=g.instanceCount++
      anchor.setXYZW(i,point.x,point.y,z,(engine ? .36 : e.vanguard ? .3 : .21)*pixels)
      mark.setXY(i,troop?(e.team===team?1:-1):0,T.MathUtils.clamp(.29*pixels,height*.013,height*.024))
    }
    if(!g.instanceCount)return
    for(const a of [anchor,mark]){
      a.clearUpdateRanges();a.addUpdateRange(0,g.instanceCount*a.itemSize);a.needsUpdate=true
    }
    mesh.visible=true
  }
  return {mesh,update,dispose(){g.dispose();material.dispose()}}
}
