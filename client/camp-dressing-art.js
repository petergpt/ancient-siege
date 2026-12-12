// The folded linen and its binding share one opaque mesh. The flat base sits
// on the registered pickup pad, with the folded ends exposed on either side.
const profile=[
  [0,-.093],[0,.092],[.033,.137],[.106,.151],
  [.166,.117],[.187,.061],[.181,-.081],[.144,-.137],[.072,-.151],[.025,-.129]
];
const linen=['#a49984','#b4a88f','#c5b89d','#d7cbb1','#e1d5bc',
  '#e6dcc4','#d7cbb1','#c5b89e','#b9ae95','#b0a38d'];

export function sculptCampDressing(s){
  const section=(x,scale,lift=0)=>profile.map(([y,z])=>[x,.087+(y-.087)*scale+lift,z*scale]);
  const wrap=(a,b,colors)=>{
    for(let i=0;i<profile.length;i++){
      const j=(i+1)%profile.length,color=colors[i];
      const inside=[(a[i][0]+b[i][0])/2,.087,0];
      s.clothFace(color,a[i],a[j],b[j],true,inside);
      s.clothFace(color,a[i],b[j],b[i],true,inside);
    }
  };
  const left=section(-.258,.80),right=section(.258,.82);
  const bodyLeft=section(-.208,1),bodyRight=section(.209,.96);
  wrap(left,bodyLeft,linen);
  wrap(bodyLeft,bodyRight,linen);
  wrap(bodyRight,right,linen);
  for(const [end,inner] of [[left,bodyLeft],[right,bodyRight]]){
    const x=end[0][0],center=[x,.087,0],inside=[inner[0][0],.087,0];
    for(let i=0;i<end.length;i++){
      s.clothFace('#c5b99e',end[i],end[(i+1)%end.length],center,true,inside);
    }
    // The end of the folded strip is tucked under the next layer.
    s.box('#a99c84',x,.082,-.007,.009,.012,.193,.10);
    s.box('#dcd0b7',x,.102,-.004,.012,.022,.181,.10);
    s.box('#d6c8ad',x,.121,.002,.008,.012,.145,.10);
  }

  // The top fold catches light along its finished edge.
  const seamColors=['#c1b397','#d9ccb0','#c4b79a'];
  const foldStart=section(-.164,.996,.002),foldEnd=section(-.151,.995,.002);
  const inside=[-.158,.087,0];
  for(let i=4;i<=6;i++){
    s.clothFace(seamColors[i-4],foldStart[i],foldStart[i+1],foldEnd[i+1],true,inside);
    s.clothFace(seamColors[i-4],foldStart[i],foldEnd[i+1],foldEnd[i],true,inside);
  }

  // A single webbing tie cinches the roll. The offset knot and uneven tails
  // are visible from the approach as well as from directly above.
  const tape=['#42473b','#555b48','#62654f','#666b53','#75785d',
    '#7c8063','#74775c','#646951','#5c614d','#515643'];
  wrap(section(-.035,1.035,.003),section(.035,1.035,.003),tape);
  s.round('#777b60',.009,.194,.026,.091,.053,.083,0,.35,.12);
  s.box('#747a5d',.072,.188,.061,.115,.015,.047,0,-.54,-.08);
  s.box('#85866a',-.044,.193,.062,.104,.015,.038,0,.68,.05);
}
