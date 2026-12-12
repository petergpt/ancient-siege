// Render-only snapshots. Reuse visible interpolation rows for the display frames between two network updates.
export function createFrameInterpolator(){
  let source=null,prior=null,frame=null;
  const moving=[];
  function rows(current,previous,boltsOnly=false){
    if(!current||!previous)return current;
    const old=new Map();
    for(const row of previous)old.set(row.id,row);
    return current.map(row=>{
      if(boltsOnly&&(row.kind!=='bolt'||Number.isFinite(row.toX)))return row;
      const a=old.get(row.id);
      if(!Number.isFinite(row.x)||!Number.isFinite(a?.x))return row;
      const dx=row.x-a.x,dz=row.z-a.z;
      if(Math.abs(dx)+Math.abs(dz)>5)return row;
      const y=a.y??0,dy=(row.y??0)-y;
      if(dx===0&&dz===0&&dy===0&&row.y!==undefined&&row.y!==null)return row;
      const pose={...row};
      moving.push({pose,x:a.x,y,z:a.z,dx,dy,dz});
      return pose;
    });
  }
  function sample(current,previous,t){
    if(!previous||t>=1)return current;
    if(source!==current||prior!==previous){
      source=current;prior=previous;moving.length=0;
      frame={...current,players:rows(current.players,previous.players),creeps:rows(current.creeps,previous.creeps),
        ...(current.effects?{effects:rows(current.effects,previous.effects,true)}:{})};
    }
    for(const m of moving){
      m.pose.x=m.x+m.dx*t;
      m.pose.y=m.y+m.dy*t;
      m.pose.z=m.z+m.dz*t;
    }
    return frame;
  }
  function clear(){source=prior=frame=null;moving.length=0;}
  return {sample,clear};
}
