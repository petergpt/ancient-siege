import * as T from 'three';

// A local selection mark. The five samples ask only whether the submitted
// picture covers the controlled body. They never identify the occluder.
// Depth tests run on the four corners of one small display quad. A clear
// body clips that quad before rasterization.
const vertexShader=`
uniform sampler2D submitted;
uniform vec4 place;
uniform vec3 head;
uniform vec3 chest;
uniform vec3 waist;
uniform float shoulder;
varying vec2 p;
varying float coverage;
float behind(vec3 probe){
  return 1.-step(probe.z,texture2D(submitted,probe.xy).r);
}
void main(){
  vec3 side=vec3(shoulder,0.,0.);
  float blocked=behind(head)+behind(waist)+behind(chest)+behind(chest-side)+behind(chest+side);
  coverage=smoothstep(1.,2.6,blocked);
  p=position.xy*3.6;
  gl_Position=coverage>0.?vec4(place.xy+p*place.zw,0.,1.):vec4(2.,2.,0.,1.);
}`;

// Hand-cut helm, faction mantle and a rotating brass point. The crest stays
// upright and the point alone turns with the operator's heading. These are
// display colors, mixed after the scene's lighting and tone mapping.
const fragmentShader=`
uniform vec2 heading;
uniform vec3 mantle;
varying vec2 p;
varying float coverage;
float edge(float d,float a){return 1.-smoothstep(-a,a,d);}
void main(){
  float a=max(.004,.55*fwidth(p.x));
  vec2 q=vec2(abs(p.x),p.y);
  float r=length(p);
  vec3 ink=vec3(.035,.075,.09),gold=vec3(.96,.77,.41),ivory=vec3(1.,.944,.76);
  float forward=dot(p,heading),across=abs(p.x*heading.y-p.y*heading.x);
  float arrow=max(across*.89+forward*.63-1.036,1.015+.28*across-forward);
  float shape=min(r-1.,arrow);
  float alpha=edge(shape-.075,a);
  if(alpha<.005)discard;
  vec3 color=mix(ink,gold,edge(r-.985,a));
  color=mix(color,ink,edge(r-.865,a));
  color=mix(color,mix(gold,ivory,smoothstep(1.,1.62,forward)),edge(arrow,a));

  // Broad shoulders frame a faceted helmet. Dark separation keeps its
  // silhouette legible against both limestone and deep foliage.
  float shoulders=max(r-.77,max(p.y+.05-.27*q.x,p.y+1.6*q.x-1.0));
  color=mix(color,mantle*(p.x<0.?1.:.78),edge(shoulders,a));
  float collar=max(.65*q.x-.57-p.y,p.y+.02);
  color=mix(color,ink,edge(collar,a));
  float shell=max(max(q.x-.49,p.y+.56*q.x-.67),max(-p.y+.58*q.x-.45,q.x-.28*p.y-.425));
  color=mix(color,ink,edge(shell-.08,a));
  color=mix(color,p.x<0.?ivory:gold,edge(shell,a));
  float visor=max(max(p.y-.31*q.x-.04,-p.y+.31*q.x-.16),q.x-.395);
  color=mix(color,ink,edge(visor,a));
  float seam=max(shell,max(q.x-.088,p.y+.09));
  color=mix(color,ink,edge(seam,a));
  float nose=max(q.x-.048,max(p.y-.24,-p.y-.22));
  color=mix(color,ivory,edge(nose,a));
  gl_FragColor=vec4(color,alpha*coverage);
}`;

// Keep the sample centered on the body. Only its depth threshold moves
// toward the camera, in metres, so the hero's own head and pack stay clear.
function probe(camera,out,x,y,z,clearance){
  const projection=camera.projectionMatrix;
  out.set(x,y,z).applyMatrix4(camera.matrixWorldInverse);
  const distance=-out.z;
  out.applyMatrix4(projection).multiplyScalar(.5).addScalar(.5);
  const nearZ=clearance-distance,m=projection.elements;
  out.z=.5+.5*(nearZ*m[10]+m[14])/-nearZ;
  return distance;
}

export function createOverheadCrest(depth){
  const uniforms={submitted:{value:depth},place:{value:new T.Vector4()},heading:{value:new T.Vector2()},
    mantle:{value:new T.Vector3()},head:{value:new T.Vector3()},chest:{value:new T.Vector3()},
    waist:{value:new T.Vector3()},shoulder:{value:0}};
  const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,transparent:true,
    depthWrite:false,depthTest:false,toneMapped:false});
  const mesh=new T.Mesh(new T.PlaneGeometry(1,1),material);
  mesh.name='Local cover crest';mesh.frustumCulled=false;mesh.renderOrder=1;mesh.visible=false;
  const center=new T.Vector3(),tip=new T.Vector3();
  function update(camera,owner,pose,width,height){
    mesh.visible=false;
    if(!pose||!owner||pose.seatId!==owner.id||owner.connected===false||!(owner.hp>0)||
       !Number.isFinite(pose.x)||!Number.isFinite(pose.y)||!Number.isFinite(pose.z)||
       !Number.isFinite(pose.yaw)||!(width>0&&height>0))return;
    const {x,y,z,yaw}=pose,stance=owner.crouched?.73:1;
    const projection=camera.projectionMatrix;
    // Use the exact displayed pose, including prediction and elevation.
    const distance=probe(camera,uniforms.chest.value,x,y+1.16*stance,z,.79);
    if(distance<=1)return;
    probe(camera,uniforms.head.value,x,y+1.57*stance,z,.49);
    probe(camera,uniforms.waist.value,x,y+.77*stance,z,1.04);
    const pixelsPerMetre=height*.5*projection.elements[5]/distance;
    uniforms.shoulder.value=.215*pixelsPerMetre/width;
    center.set(x,y+.93*stance,z).project(camera);
    if(Math.abs(center.x)>1||Math.abs(center.y)>1||Math.abs(center.z)>1)return;
    const radius=T.MathUtils.clamp(.44*pixelsPerMetre,height*.026,height*.032);
    uniforms.place.value.set(center.x,center.y,2*radius/width,2*radius/height);
    tip.set(x+Math.sin(yaw),y+.93*stance,z-Math.cos(yaw)).project(camera);
    uniforms.heading.value.set((tip.x-center.x)*width,(tip.y-center.y)*height).normalize();
    if(owner.team===1)uniforms.mantle.value.set(.98,.42,.25);
    else uniforms.mantle.value.set(.31,.89,.75);
    mesh.visible=true;
  }
  function dispose(){mesh.geometry.dispose();material.dispose();}
  return {mesh,update,dispose};
}
