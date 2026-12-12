// Side-lane canopy silhouettes are confined to the registered small-camp woods.
import * as T from 'three';

export function campWood(x,z) {
  return (x>-84 && x<-32 && z>-89 && z<-44) || (x>28 && x<77 && z>44 && z<94);
}

// A short tier, two subordinate forks and a crest, each folded along the light.
const crowns = [
  [[-.07,-.12,.01,.32,.14,.29],[.13,.025,.04,.27,.14,.23],[-.11,.16,-.06,.23,.15,.19]],
  [[-.13,-.05,-.02,.26,.20,.21],[.15,.09,.01,.23,.23,.18],[.04,-.16,.10,.23,.10,.19]],
  [[-.13,.09,.00,.24,.11,.25],[.09,.15,-.03,.25,.11,.20],[.07,-.08,.03,.27,.14,.24]],
];

export function canopyCluster(style) {
  const positions=[],colors=[];
  const emit=(a,b,c,tone)=>{
    positions.push(...a,...b,...c);
    for(const p of [a,b,c]){
      const value=tone*(.92+.22*p[1]);
      colors.push(value*.98,value,value*.93);
    }
  };
  for(const [rank,[x,y,z,w,h,d]] of crowns[style].entries()){
    const count=8,low=[],high=[];
    for(let i=0;i<count;i++){
      const a=2*Math.PI*i/count+.41*rank,scallop=i%2?.84:1;
      low.push([x+w*Math.cos(a)*scallop,y-.27*h+Math.sin(i*1.4)*h*.18,z+d*Math.sin(a)*scallop]);
      high.push([x+w*.73*Math.cos(a+.11),y+h*(.58+.17*Math.sin(i*1.61)),z+d*.72*Math.sin(a+.11)]);
    }
    const top=[x-.12*w,y+h,z+.08*d],bottom=[x+.18*w,y-h,z];
    for(let i=0;i<count;i++){
      const j=(i+1)%count,t=.99+.08*Math.cos(i*.9);
      emit(top,high[j],high[i],1.13);
      emit(high[i],high[j],low[j],t);
      emit(low[j],low[i],high[i],.93*t);
      emit(low[i],low[j],bottom,.75);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();g.computeBoundingSphere();
  return g;
}

// Forks taper from the original branch axis. Individual silhouettes vary
// above the understorey while low, collision-bearing trunks retain their bark.
export function brokenBoughs(start,end,seed,index,radius,bark,shaft,tip,spur){
  const profile=(seed+index)%4;
  let elbow=end.clone().lerp(tip,.43+profile*.04);
  elbow.x+=(tip.x-end.x)*.14;
  elbow.z+=(tip.z-end.z)*.09;
  const split=start.clone().lerp(end,.66);
  const direction=end.clone().sub(start);
  const length=Math.hypot(direction.x,direction.z)||1;
  const offX=direction.z/length,offZ=-direction.x/length;
  const lean=(profile-1.5)*radius*.69;
  elbow.x+=offX*lean;elbow.z+=offZ*lean;
  tip.lerp(end,.06+profile*.10);
  tip.x+=offX*lean*.8;tip.z+=offZ*lean*.8;
  shaft('trunk',end,elbow,radius*.61,bark);
  shaft('spire',elbow,tip,radius*.44,bark);
  if(profile===0 || profile===3){
    const fork=elbow.clone().lerp(tip,.64);
    fork.x-=offX*radius*(.85+.22*profile);
    fork.z-=offZ*radius*(.85+.22*profile);
    shaft('spire',elbow,fork,radius*.35,bark);
  }
  const spurEnd=split.clone().lerp(spur,.75+.06*profile);
  shaft('spire',split,spurEnd,radius*.49,bark);
}
