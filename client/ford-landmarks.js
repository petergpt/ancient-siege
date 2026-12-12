// Mid's two banks share one sightline down the causeway. Coordinates are
// metres along the registered lane and along the river, in that order.
export const fordAxes=[.775,-.632];
export function fordPoint(run,side,y){
  return [run*fordAxes[0]-side*fordAxes[1],y,run*fordAxes[1]+side*fordAxes[0]];
}

// The shafts sit entirely on rejected navigation cells. They are thin
// enough to read as standards. The large, open crest is above either eye.
export const fordStandards=[
  {run:-8.50,side:-4.94,base:1.29,ring:4.36},
  {run:-7.65,side:5.19,base:1.45,ring:4.54},
  {run:.30,side:-7.50,base:.64,ring:4.29},
  {run:1.55,side:4.25,base:.54,ring:4.05}
];

// Retire just the four generic Mid flags. Several were planted in playable
// water and presented the thin edge of the cloth to both approaching waves.
export const oldFordFlag=site=>site.kind>=2 && Math.hypot(site.x,site.z)<16;

export function dressStandard(tri,site){
  const {run,side,base,ring}=site,dire=run>0,hand=Math.sign(side),bank=dire?1:-1;
  const stone=dire?'#51404c':'#acc7ae',shadow=dire?'#302331':'#546e68';
  const trim=dire?'#b6774d':'#d8a353',rim=dire?'#ed9761':'#ffdf91';
  const sheen=dire?'#ff7028':'#46ffe4',fire=dire?'#ffca68':'#cefff6';
  // Cant the crown towards the sky so the opening reads from above.
  const at=(x,y,z=0)=>fordPoint(run-bank*(z-.26*Math.max(0,y-ring+.68)),side+hand*x,y);
  const cap=(lo,hi,lower,upper,tone,glow=0,n=8)=>{
    const point=(i,r,y)=>at(Math.sin(i*Math.PI*2/n+.39)*r,y,Math.cos(i*Math.PI*2/n+.39)*r);
    for(let i=0;i<n;i++){
      const a=point(i,lower,lo),b=point(i+1,lower,lo);
      const c=point(i+1,upper,hi),d=point(i,upper,hi),k=.82+.15*Math.cos(i*2.1);
      if(lower)tri(a,b,d,tone,k,glow);
      if(upper)tri(d,b,c,tone,k,glow);
    }
  };
  // Chiselled sides, a raised central arris and an outer bevel give narrow
  // ornaments thickness even at grazing angles. The backs face the high road.
  function rib(path,tone,light,glow=0){
    let prev;
    for(let i=0;i<path.length;i++){
      const [x,y,width,z=0]=path[i],a=path[Math.max(i-1,0)],b=path[Math.min(i+1,path.length-1)];
      const dx=b[0]-a[0],dy=b[1]-a[1],k=width/Math.hypot(dx,dy);
      const loop=[at(x-dy*k,ring+y+dx*k,z),at(x,ring+y,z+width*.82),
        at(x+dy*k,ring+y-dx*k,z),at(x,ring+y,z-width*.85)];
      if(prev)for(let j=0;j<4;j++){
        const m=(j+1)%4,col=j%2?tone:light,shade=j<2?1:.88;
        tri(prev[j],prev[m],loop[j],col,shade,glow);
        tri(loop[j],prev[m],loop[m],col,shade,glow);
      }
      prev=loop;
    }
  }
  const foot=base+.34;
  cap(-.21,base,.44,.40,shadow);
  cap(base,base+.06,.40,.45,trim);
  cap(base+.06,base+.21,.45,.35,stone);
  cap(base+.21,foot,.35,.17,shadow);
  cap(foot,foot+.05,.17,.092,trim);
  cap(foot+.05,ring-1.00,.085,.066,shadow);
  cap(ring-1.00,ring-.91,.076,.15,trim);
  cap(ring-.91,ring-.80,.15,.13,sheen,1.1);
  cap(ring-.80,ring-.69,.15,.23,trim);
  cap(ring-.69,ring-.56,.23,.095,stone);
  for(const sign of [-1,1]){
    if(dire){
      // Split iron talons and a broken inner barb frame a suspended ember.
      const claw=[[0,-.75,.11],[.43,-.45,.16],[.64,.12,.175],[.55,.66,.098],[.79,1.18,.005]];
      rib(claw.map(([x,y,w])=>[sign*x,y,w]),shadow,'#985140');
      rib([[.12*sign,-.68,.033,.125],[.42*sign,-.39,.047,.155],[.55*sign,.12,.019,.151],[.58*sign,.42,.002,.117]],'#e03d1d',sheen,1.3);
      rib([[.53*sign,-.28,.07],[.90*sign,.07,.12],[1.13*sign,.57,.004]],shadow,trim);
      rib([[.50*sign,.15,.07],[.34*sign,.39,.005]],stone,rim);
    }else{
      // A hollow sun wheel, three swooping pinions and enamel inserts.
      const arc=[];
      for(let i=0;i<=10;i++){
        const a=i*Math.PI/10;
        arc.push([sign*Math.sin(a)*.60,-Math.cos(a)*.60,.055+.036*Math.sin(a)]);
      }
      rib(arc,trim,rim);
      for(let j=0;j<3;j++){
        const x=sign*(1.23-j*.10),y=.61-j*.39;
        rib([[.38*sign,-.49,.04],[.65*sign,-.24-j*.12,.125],[x*.79,y-.25,.096],[x,y,.003]],j===0?trim:stone,j===0?rim:'#e8ecc0');
      }
      rib([[.15*sign,-.48,.045,.055],[.35*sign,-.17,.065,.055],[.40*sign,.20,.004,.055]],'#248e88',sheen,.67);
    }
  }
  // Independently lit facets retain their silhouette when the sun changes.
  cap(ring-.48,ring-.05,0,.245,sheen,1.7,6);
  cap(ring-.05,ring+.11,.245,.16,fire,2.8,6);
  cap(ring+.11,ring+(dire?.63:.45),.16,0,sheen,1.8,6);
  if(!dire)rib([[0,.53,.058],[0,.74,.128],[0,1.03,.003]],trim,rim,.23);

  // A folded pennant hangs on the outside of the opening.
  const border=dire?'#de7f48':'#e4b75a',cloth=dire?'#ab3027':'#12776e';
  const fold=(u,v)=>at(.11+u*.61+v*v*.14,ring-.36-.19*u-v*(1.41+.54*u-.25*Math.sin(u*Math.PI*2)),
    -.06+.065*Math.sin(9*u+v*3.6)+.15*v);
  const cuts=[0,.075,.39,.55,.93,1];
  for(let i=0;i<cuts.length-1;i++)for(let j=0;j<3;j++){
    const a=cuts[i],b=cuts[i+1],v=j/3,w=(j+1)/3,k=[.99,.79,1.24,.97,1.06][i];
    const color=i===0||i===4?border:cloth;
    tri(fold(a,v),fold(b,v),fold(a,w),color,k,.12);
    tri(fold(b,v),fold(b,w),fold(a,w),color,k*.97,.12);
  }
}

// Keep the single wooden barricade as one continuous
// visual cover face, all the way to the surveyed top and side boundaries.
// The board seams, corner irons and grain are shallow surface finishes.
export function dressTimber(tri,o){
  const {x,y,z,halfX:w,halfZ:d,h}=o;
  const corner=(a,b,c)=>[x+a,y+b,z+c];
  function face(a,b,c,q,tint,grain=false){
    tri(a,b,c,tint,1,grain?-2:0);tri(c,q,a,tint,1,grain?-2:0);
  }
  const timber=['#8c6949','#866548','#987c54','#a67b55','#966f4c','#87674c','#98724d'];
  const metal='#474743',edge='#ae8853';
  for(const sign of [-1,1]){
    const p=(a,b,f=0)=>corner(a,b,sign*(d-.027+f));
    const rect=(a,b,right,top,c,f=0,grain=false)=>face(p(a,b,f),p(right,b,f),p(right,top,f),p(a,top,f),c,grain);
    rect(-w,0,w,h,'#41362b',-.006);
    for(let i=0;i<7;i++){
      const a=(i/7*2-1)*w,b=a+w*2/7;
      rect(a+.006,.005,b-.006,h,timber[i],0,true);
      rect(a+.006,.005,a+.017,h,'#b79262',.002,true);
    }
    // Smithed brackets are inset from the reported collision envelope.
    for(const lift of [.26,h-.43]){
      rect(-w,lift,w,lift+.17,metal,.011);
      rect(-w,lift+.14,w,lift+.166,edge,.013);
      for(let i=0;i<7;i++){
        const a=((i+.5)/7*2-1)*w,b=lift+.079;
        face(p(a-.035,b,.021),p(a,b+.04,.021),p(a+.035,b,.021),p(a,b-.04,.021),'#daba81');
      }
    }
    rect(-w,.01,-w+.09,h,metal,.018);rect(w-.09,.01,w,h,metal,.018);
    for(const dir of [-1,1]){
      const m=a=>a*dir;
      face(p(m(.15),.50,.011),p(m(.31),.50,.011),p(m(1.30),1.47,.011),p(m(1.30),1.65,.011),'#5c4836',true);
      face(p(m(.12),.53,.013),p(m(.14),.52,.013),p(m(1.30),1.64,.013),p(m(1.28),1.65,.013),'#c4a16b');
    }
    face(corner(sign*w,0,-d),corner(sign*w,h,-d),corner(sign*w,h,d),corner(sign*w,0,d),'#695443',true);
  }
  face(corner(-w,h,-d),corner(w,h,-d),corner(w,h,d),corner(-w,h,d),'#9b784f',true);
}
