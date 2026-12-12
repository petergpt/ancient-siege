// Low plants are painted as individual, tapered, two-tone blades in a small
// atlas. A single batch roots them in the registered soil and river shallows.
// They don't contribute depth to targeting or introduce new collision.
import * as T from 'three';
import {heightAt,OBSTACLES,FOUNTAINS,LANDMARKS,rng,WATER_HEIGHT,riverDistance} from '../game/map.js';

function vergeAtlas(){
  const canvas=document.createElement('canvas'),width=160,height=104;
  canvas.width=width*8;canvas.height=height;
  const c=canvas.getContext('2d'),r=rng(74195);
  function blade(x,y,dx,dy,w,tone,curve){
    const length=Math.hypot(dx,dy),wx=-dy*w/length,wy=dx*w/length;
    const mx=x+dx*.48+curve,my=y+dy*.65;
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(mx+wx,my+wy,x+dx,y+dy);
    c.quadraticCurveTo(mx-wx,my-wy,x,y);c.fillStyle=tone;c.fill();
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(mx+wx,my+wy,x+dx,y+dy);
    c.quadraticCurveTo(mx,my,x,y);c.fillStyle='rgba(243,255,188,.19)';c.fill();
  }
  for(let i=0;i<8;i++){
    const river=i===6,fern=i===2||i===5,flowers=i===1||i===3||i===7;
    c.save();c.translate(i*width,0);c.beginPath();c.rect(1,1,width-2,height-2);c.clip();
    for(let j=0;j<34;j++){
      const x=70*(r()-.5),lean=x*.65+(r()-.5)*36;
      const high=(28+r()*56)*(1-.45*Math.abs(x)/35);
      const hue=['#405339','#506c41','#76904b','#9fa747','#afb857'];
      const tone=hue[Math.floor(j/8)];
      blade(80+x,104,lean,-high,river?1.3+r()*2:2+r()*6,tone,6*(r()-.5));
    }
    if(fern)for(let j=0;j<8;j++){
      const span=66*(1-j/9)*(j%2?1:-1),h=24+7*j;
      for(let k=0;k<9;k++){
        const t=k/9,x=80+span*t,y=103-h*t-45*t*(1-t);
        const w=11*(1-.73*t);
        for(const sign of [-1,1])blade(x,y,span*.19+sign*w,-h*.16+sign*w*span*.018,2.2,
          sign===1?'#7a9e5c':'#97b552',.6);
      }
    }
    if(flowers)for(let j=0;j<9;j++){
      const x=30+100*r(),y=12+r()*49+Math.abs(x-80)*.30;
      blade(80+(x-80)*.66,101,.34*(x-80),y-101,1.4,'#68854b',2);
      const color=i===1?'#fae5a1':i===3?'#f2b4cc':'#f58357';
      for(let k=0;k<5;k++){
        const a=6.283*k/5+j;
        blade(x,y,4.7*Math.cos(a),4*Math.sin(a),2.4,color,.45);
      }
      c.fillStyle='#ffbe54';c.fillRect(x-1.2,y-1.2,2.4,2.4);
    }
    if(river)for(let j=0;j<6;j++){
      const x=42+76*r(),y=2+25*r();
      blade(80+(x-80)*.47,104,.53*(x-80),y-99,1.8,'#8da04e',2);
      blade(x,y+14,0,-14,4.1,'#b28549',.15);
    }
    const shadow=c.createLinearGradient(0,20,0,104);
    shadow.addColorStop(0,'rgba(9,24,21,0)');shadow.addColorStop(1,'rgba(6,18,17,.78)');
    c.globalCompositeOperation='source-atop';c.fillStyle=shadow;c.fillRect(0,0,width,height);c.restore();
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  map.name='River rushes, fern leaves and flowers';
  return map;
}

export function* valleyGarden(root,light,due){
  const random=rng(46508),r=()=>random()-.5;
  const position=[],shape=[],pollen=[],seeds=[];
  const clock={value:0},uniforms={...light.uniforms,driftClock:clock};
  function plant(x,z,size,variant){
    const y=heightAt(x,z),shore=y<WATER_HEIGHT+.31;
    if(y<0 || Math.abs(heightAt(x+.25,z+.23)-heightAt(x-.25,z-.23))>.46)return;
    const dry=riverDistance(x,z)<0&&!shore;
    if(y<WATER_HEIGHT-.04 && variant!==6)return;
    position.push(x,y-.065,z);
    shape.push(size,variant,random()*6.28,dry?1:0);
  }
  function glitter(x,y,z,scale,hue){
    pollen.push(x,y,z);
    seeds.push(random()*6.28,scale,hue);
  }
  for(const o of OBSTACLES){
    if(due())yield 'forest';
    if(o.type!=='tree'&&o.type!=='fence'&&o.type!=='cliff')continue;
    const count=o.type==='tree'?3:1,angle=random()*6.28;
    for(let j=0;j<count;j++){
      const a=angle+1.7*r(),extent=o.r+.32+random()*.85;
      const x=o.x+Math.cos(a)*extent,z=o.z+Math.sin(a)*extent;
      const dry=riverDistance(x,z)<0,variant=random()<.13?(dry?7:random()<.5?1:3):random()<.32?2:4;
      plant(x,z,.38+random()*.62,variant);
    }
    if(random()<.35)glitter(o.x+2*r(),o.y+.35+random()*1.61,o.z+2*r(),.11+.18*random(),o.z>o.x?0:1);
  }
  // Small hummocks on both sides of each fountain and near the camps.
  for(const site of [...FOUNTAINS,...LANDMARKS]){
    const home=!site.kind;
    if(!home&&!['camp','lotus','shop'].includes(site.kind))continue;
    for(let j=0;j<(home?39:11);j++){
      const a=random()*6.28,extent=(home?6.4:3.6)+random()*3.3;
      const x=site.x+Math.cos(a)*extent,z=site.z+Math.sin(a)*extent;
      if(home&&Math.abs((x-site.x)+(z-site.z))<4.3)continue;
      for(let k=0;k<4;k++)plant(x+1.7*r(),z+1.7*r(),.44+random()*.53,k===0?(x<z?3:7):k%3===1?2:4);
      glitter(x,heightAt(x,z)+.3+random(),z,.21,x<z?0:1);
    }
  }
  // Follow the real waterline, avoiding the open walk down Mid.
  for(let i=0;i<4300;i++){
    if(i%64===0&&due())yield 'river';
    const x=203*r(),z=x*.73-1.5+26*r(),y=heightAt(x,z);
    if(y<.025||y>.69||Math.abs(.632*x+.775*z)<4.1)continue;
    for(let j=0;j<3;j++)plant(x+r(),z+r(),.39+random()*.46,6);
    if(random()<.4)glitter(x,y+.18+random()*.26,z,.16+random()*.13,2);
  }
  const atlas=vergeAtlas();
  const geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([-.5,0,0,.5,0,0,-.5,1,0,.5,1,0],3));
  geo.setIndex([0,1,2,2,1,3]);
  geo.setAttribute('plantOrigin',new T.InstancedBufferAttribute(new Float32Array(position),3));
  geo.setAttribute('plantForm',new T.InstancedBufferAttribute(new Float32Array(shape),4));
  geo.instanceCount=position.length/3;
  const mat=new T.ShaderMaterial({
    uniforms:{...uniforms,leaves:{value:atlas}},depthWrite:false,side:T.DoubleSide,transparent:true,forceSinglePass:true,
    vertexShader:`
      uniform float driftClock,valleyNight;
      uniform sampler2D valleyMap;
      attribute vec3 plantOrigin;attribute vec4 plantForm;
      varying vec2 tintUV; varying vec3 tint; varying float near;
      void main(){
        vec4 eye=modelViewMatrix*vec4(plantOrigin,1.);
        near=1.-smoothstep(27.,43.,-eye.z);
        if(near<.01 || eye.z>0.){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec2 light=texture2D(valleyMap,plantOrigin.xz/240.+.5).rg;
        vec2 p=position.xy;
        tintUV=vec2((plantForm.y+.5+p.x)*.125,p.y);
        float sway=sin(driftClock*1.42+dot(plantOrigin.xz,vec2(.61,.42))+plantForm.z*.12);
        p.x+=.065*p.y*p.y*sway;
        float size=plantForm.x;
        float tilt=1.-clamp(viewMatrix[1].y,0.,1.);
        eye.xy+=size*vec2(p.x*1.45,p.y*(.74+.26*viewMatrix[1].y)+.51*tilt*p.x*sin(plantForm.z));
        eye.z+=size*p.x*.43*sin(plantForm.z);
        vec3 day=mix(vec3(1.04,1.12,.94),vec3(1.12,.60,.55),plantForm.w);
        tint=day*mix(vec3(1.),vec3(.43,.61,.78),valleyNight)*(1.-.37*light.r-.24*light.g);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform sampler2D leaves;varying vec2 tintUV;varying vec3 tint;varying float near;
      void main(){
        vec4 s=texture2D(leaves,tintUV);
        if(s.a<.14)discard;
        gl_FragColor=vec4(s.rgb*tint,s.a*near*smoothstep(.04,.32,tintUV.y));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const plants=new T.Mesh(geo,mat);plants.name='Woodland understory';plants.frustumCulled=false;
  plants.renderOrder=1;root.add(plants);
  const points=new T.BufferGeometry();
  points.setAttribute('position',new T.Float32BufferAttribute(pollen,3));
  points.setAttribute('seed',new T.Float32BufferAttribute(seeds,3));
  const dust=new T.ShaderMaterial({
    uniforms,depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float driftClock,valleyNight;
      attribute vec3 seed;varying vec3 colorOut;
      void main(){
        vec3 p=position;
        float age=seed.x+driftClock*(.37+.36*seed.y);
        p+=vec3(.33*sin(age),.18*cos(.72*age),.37*sin(1.13*age));
        vec4 eye=modelViewMatrix*vec4(p,1.);
        float dim=smoothstep(1.,6.,-eye.z)*(1.-smoothstep(24.,43.,-eye.z));
        vec3 tint=seed.z<.5?vec3(1.,.86,.32):seed.z<1.5?vec3(1.,.29,.066):vec3(.32,.93,1.);
        colorOut=tint*(.24+.68*valleyNight)*(.58+.42*sin(3.*age))*dim;
        gl_PointSize=clamp(470.*seed.y/max(.5,-eye.z),2.,24.);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec3 colorOut;
      void main(){
        vec2 q=gl_PointCoord-.5;
        float d=dot(q,q);
        gl_FragColor=vec4(colorOut,exp(-d*110.)+.21*exp(-d*17.));
        #include <colorspace_fragment>
      }`
  });
  const motes=new T.Points(points,dust);motes.name='Pollen and river lights';motes.renderOrder=2;root.add(motes);
  return {plantMaterial:mat,dustMaterial:dust,update(time,reduced){clock.value=reduced?0:Math.max(0,time);motes.visible=!reduced;},
    dispose(){atlas.dispose();}};
}
