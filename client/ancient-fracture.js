// The upper carvings break at their existing masonry courses. The coloured
// break faces cap both pieces; the courtyard and buried foundation stay fixed.
import * as T from 'three';

export function holdAncientFallCamera(state,owner,pose,lastMatch){
  return Boolean(lastMatch&&lastMatch===state?.matchId&&state.phase==='ended'&&
    owner?.hp>0&&owner.id===pose?.seatId&&owner.id===state.observerId&&
    !pose.followCamera&&!pose.deathView&&state.sockets?.some(s=>s.ancientPhase==='destroyed'));
}

function cutGeometry(whole, pieces, team, fallen) {
  const count=whole.attributes.position.count;
  const added=pieces.reduce((n,p)=>n+6*p.rim.length,0);
  const position=new Float32Array((count+added)*3),color=new Float32Array(position.length);
  const light=new Float32Array(count+added);
  position.set(whole.attributes.position.array);color.set(whole.attributes.color.array);
  light.set(whole.attributes.brilliance.array);
  let vertex=count;
  for(const [i,piece] of pieces.entries()){
    const rim=piece.rim;
    const hub=rim.reduce((v,p)=>[v[0]+p[0]/rim.length,v[1]+p[1]/rim.length,v[2]+p[2]/rim.length],[0,0,0]);
    const crystal=i===pieces.length-1;
    // Break the standing arms inward. The closed stone remains aligned
    // with its live collision hull until the terminal collapse.
    const lean=fallen?1.19+(i%4)*.13:crystal?.40:i%3===0?-.62:i%3===1?-.13:-.34;
    const cs=Math.cos(lean),sn=Math.sin(lean),u=Math.cos(piece.angle),v=Math.sin(piece.angle);
    const shift=fallen?.18:crystal?.10:-.045;
    const drop=fallen?hub[1]-.56:crystal?.19:.02;
    function displaced(x,y,z){
      const radial=(x-hub[0])*u+(z-hub[2])*v,lateral=-(x-hub[0])*v+(z-hub[2])*u;
      const r=cs*radial+sn*(y-hub[1])+shift;
      return [hub[0]+u*r-v*lateral,Math.max(.15,hub[1]+cs*(y-hub[1])-sn*radial-drop),hub[2]+v*r+u*lateral];
    }
    for(const [start,end] of piece.spans)for(let k=start;k<end;k++){
      const j=k*3;position.set(displaced(position[j],position[j+1],position[j+2]),j);
      if(fallen){color[j]*=.49;color[j+1]*=.45;color[j+2]*=.48;if(light[k]>0)light[k]*=.12;}
    }
    for(let j=0;j<rim.length;j++){
      const a=rim[j],b=rim[(j+1)%rim.length],grey=.75+.22*(j%2);
      for(const upper of [false,true]){
        const palette=new T.Color(crystal?(team?'#ffad66':'#acf8da'):team?'#ae816a':'#e2c6a3').multiplyScalar(grey*(fallen?.49:1));
        const centre=[hub[0],hub[1]+(upper?-.16:.14),hub[2]];
        for(const point of upper?[b,a,centre]:[a,b,centre]){
          position.set(upper?displaced(...point):point,vertex*3);
          color.set([palette.r,palette.g,palette.b],vertex*3);
          light[vertex++]=crystal&&!fallen?.34:0;
        }
      }
    }
  }
  const result=new T.BufferGeometry();
  result.setAttribute('position',new T.BufferAttribute(position,3));
  result.setAttribute('color',new T.BufferAttribute(color,3));
  result.setAttribute('brilliance',new T.BufferAttribute(light,1));
  result.computeVertexNormals();result.computeBoundingSphere();
  return result;
}

export function ancientDamagePose(mesh,pieces,team){
  const whole=mesh.geometry;
  let phase='whole',fractured,destroyed,fallStarted=null;
  // The ground-eye occlusion grid reindexes before checking actors whenever
  // the public stone silhouette switches geometry.
  mesh.userData.overheadAlternate=true;
  function install(geometry){
    mesh.geometry=geometry;
    mesh.morphTargetInfluences=undefined;mesh.morphTargetDictionary=undefined;
    mesh.updateMorphTargets();
  }
  function update(socket,now,reducedMotion){
    const next=socket?.ancientPhase;
    const selected=next==='fractured'||next==='destroyed'?next:'whole';
    if(phase!==selected){
      const previous=phase;phase=selected;fallStarted=null;
      if(selected==='whole')install(whole);
      if(selected==='fractured'){
        fractured??=cutGeometry(whole,pieces,team,false);
        install(fractured);
        if(mesh.morphTargetInfluences?.length)mesh.morphTargetInfluences[0]=0;
      }
      if(selected==='destroyed'){
        destroyed??=cutGeometry(whole,pieces,team,true);
        if(previous==='fractured'&&!reducedMotion){
          fractured.morphAttributes.position=[destroyed.attributes.position];
          fractured.morphAttributes.normal=[destroyed.attributes.normal];
          fractured.morphAttributes.color=[destroyed.attributes.color];
          fractured.computeBoundingSphere();
          install(fractured);fallStarted=now;
        }else install(destroyed);
      }
    }
    if(fallStarted!==null){
      const t=reducedMotion?1:Math.min(1,Math.max(0,(now-fallStarted)/560));
      if(t>=1){install(destroyed);fallStarted=null;}
      else mesh.morphTargetInfluences[0]=.10+.90*t*t;
    }
  }
  function dispose(){
    for(const g of [whole,fractured,destroyed])if(g&&g!==mesh.geometry)g.dispose();
  }
  return {update,dispose};
}
