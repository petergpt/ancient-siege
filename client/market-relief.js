// A trade token stamped into both faces of the existing counter.
export function counterStamp(triangle) {
  for (const side of [-1,1]) {
    const polygon=(points,depth,tone)=>{
      const vertex=([u,v])=>[side*u,v,side*depth];
      for(let i=1;i<points.length-1;i++) {
        triangle(vertex(points[0]),vertex(points[i+1]),vertex(points[i]),tone);
      }
    };
    const badge=(w,h)=>[[-w*.68,-h],[-w,-h*.30],[-w,h*.53],[-w*.72,h],[w*.72,h],[w,h*.53],[w,-h*.30],[w*.68,-h]];
    polygon(badge(.67,.328),.607,'#5c493b');
    polygon(badge(.638,.304),.611,'#c1a071');
    polygon(badge(.596,.268),.615,'#294d4d');
    for(let i=-1;i<=1;i++) {
      const u=i*.17;
      polygon([[u-.081,.061],[u+.081,.061],[u+.096,-.014],[u+.057,-.055],[u-.065,-.055],[u-.096,-.014]],.623,i===0?'#f4d29a':'#c6a476');
    }
    polygon([[-.28,.088],[.28,.088],[.214,.177],[-.214,.177]],.623,'#e7bf80');
    for(const x of [-.17,.17])polygon([[x-.02,-.06],[x+.02,-.06],[x+.02,-.18],[x-.02,-.18]],.623,'#efd5a1');
    polygon([[-.19,-.15],[.19,-.15],[.19,-.19],[-.19,-.19]],.623,'#efd5a1');
  }
}
export function marketRelief(root,T,x,y,z){
  const position=[],colors=[],tint=new T.Color();
  counterStamp((a,b,c,tone)=>{
    position.push(...a,...b,...c);
    tint.set(tone);
    for(let i=0;i<3;i++)colors.push(tint.r,tint.g,tint.b);
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(position,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const m=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  m.name='Market counter stamp';
  m.position.set(x,y,z);
  root.add(m);
}
