// Original models from the registered Radiant and Dire barracks plans.
// Local +Z faces the incoming wave. Both renderers consume the same triangles.
const tau=2*Math.PI;
const ellipse=n=>Array.from({length:n},(_,i)=>[Math.cos(i*tau/n),Math.sin(i*tau/n)]);
const squared=[[-.72,-1],[.72,-1],[1,-.72],[1,.72],[.72,1],[-.72,1],[-1,.72],[-1,-.72]];
const round=ellipse(40), crystal=ellipse(8), shard=ellipse(5);

export function innerBarracks(team,kind){
  const dire=team===1, ranged=kind==='ranged',faces=[];
  function face(a,b,c,color){faces.push([a,b,c,color]);}
  function quad(a,b,c,d,color){face(a,b,c,color);face(a,c,d,color);}
  // Clockwise plan sections in the local XZ plane. Changing their center and
  // breadth at each course sweeps a slab or horn without flattening its sides.
  function loft(stations,profile,colors,yaw=0){
    const cs=Math.cos(yaw),sn=Math.sin(yaw);
    const rings=stations.map(([x,y,z,rx,rz])=>profile.map(([u,v])=>[x+u*rx*cs+v*rz*sn,y,z-u*rx*sn+v*rz*cs]));
    for(let j=1;j<rings.length;j++){
      const low=rings[j-1],high=rings[j],color=colors[Math.min(j-1,colors.length-1)];
      for(let i=0;i<low.length;i++){
        const n=(i+1)%low.length;
        quad(low[i],high[i],high[n],low[n],color);
      }
    }
    const roof=rings.at(-1),center=stations.at(-1).slice(0,3);
    for(let i=0;i<roof.length;i++)face(roof[i],center,roof[(i+1)%roof.length],colors.at(-1));
  }
  function radial(a,y,r){return [Math.sin(a)*r,y,Math.cos(a)*r];}
  function strip(a,b,y0,y1,r,color,steps=4){
    for(let i=0;i<steps;i++){
      const l=a+(b-a)*i/steps,h=a+(b-a)*(i+1)/steps;
      quad(radial(l,y0,r),radial(h,y0,r),radial(h,y1,r),radial(l,y1,r),color);
    }
  }
  // Shallow relief on the lane-facing stone. The bevel has a separate material
  // value, so the leaf, lens and vents also read under flat night lighting.
  function plaque(x,y,z,outline,inset,depth,edge,fill){
    const rim=outline.map(([u,v])=>[x+u,y+v,z]),front=outline.map(([u,v])=>[x+u*inset,y+v*inset,z+depth]);
    for(let i=0;i<rim.length;i++){
      const n=(i+1)%rim.length;
      quad(rim[i],rim[n],front[n],front[i],edge);
      face(front[i],front[n],[x,y,z+depth],fill);
    }
  }
  const lens=(w,h)=>Array.from({length:10},(_,i)=>[w*Math.cos(i*tau/10),h*Math.sin(i*tau/10)]);
  const earth=dire?'#39373c':'#858774',deep=dire?'#272a32':'#515c57',light=dire?'#796e73':'#e4dbc2';
  const stones=dire?['#4f4b53','#595258','#484851','#60565b']:['#cbbfa6','#b4b49e','#d8cdb6','#c0bfaa'];
  // The opaque drum reaches the authority's 1.32 m cover radius for its full
  // 3.35 m height. Broad staggered blocks and dark mortar are visible beneath
  // the shoulders and around the sides of the gate.
  loft([[0,0,0,1.32,1.32],[0,3.35,0,1.32,1.32]],round,[earth]);
  loft([[0,.025,0,1.47,1.47],[0,.12,0,1.52,1.52],[0,.30,0,1.47,1.47],[0,.39,0,1.35,1.35]],ellipse(16),[deep,stones[0],earth]);
  for(let row=0;row<5;row++)for(let n=0;n<9;n++){
    const a=(n+(row%2)*.5)*tau/9+.011,b=a+tau/9-.022;
    strip(a,b,.40+row*.568,.946+row*.568,1.328,stones[(row*7+n*3+(n>>2))%4]);
  }
  // A narrow, deeply shaded opening faces the lane. Keystone and jambs follow
  // the cylinder's curvature; the shield still passes outside the whole gate.
  const width=ranged?.435:.58;
  for(const facing of [0,Math.PI]){
    strip(facing-width,facing+width,.52,1.90,1.345,deep,8);
    for(const sign of [-1,1]){
      const edge=facing+sign*width;
      strip(edge-.065,edge+.065,.48,1.94,1.40,light);
      const a=radial(edge,1.92,1.36),b=radial(facing,2.22,1.37),c=radial(facing,2.49,1.42),d=radial(edge+sign*.11,2.05,1.42);
      if(sign<0)quad(a,b,c,d,stones[2]);else quad(d,c,b,a,stones[2]);
    }
    strip(facing-.08,facing+.08,2.19,2.48,1.437,dire?'#aa7669':'#ad9164');
    if(ranged)for(const a of [-.25,0,.25])strip(facing+a-.019,facing+a+.019,.62,1.88,1.356,dire?'#8c6255':'#839f9b',1);
  }

  if(!ranged){
    // Two stone leaves meet at the threshold. Their lateral chevrons give the
    // dark doorway a set-back scale reference and distinguish it from a void.
    const leaf=dire?'#51444a':'#70817d',line=dire?'#826057':'#b1ac87';
    for(const sign of [-1,1]){
      strip(sign*.19-.153,sign*.19+.153,.58,1.77,1.351,leaf,4);
      const x=sign*.25,z=1.347;
      const shape=[[x-.13,.93,z],[x+.13,1.06,z],[x+.13,1.105,z],[x-.13,.975,z]];
      quad(...shape,line);
      plaque(x,1.31,1.352,lens(.052,.065),.60,.024,line,deep);
    }
  }
  if(!dire&&!ranged){
    // Four cream shoulders and a low square gilded seal dominate the plan.
    // Each shoulder leans inward at its seat and flares beneath its cap.
    for(const sign of [-1,1]){
      const x=sign*.98;
      loft([[x*.88,.32,0,.37,.88],[x,1.02,0,.40,1.02],[x*.93,2.06,-.04,.39,.95],[x*1.12,2.55,-.09,.46,1.05],[x*1.17,2.87,-.10,.45,1.11],[x,3.23,-.10,.41,.94],[x*.83,3.55,-.05,.27,.60]],squared,[earth,stones[0],stones[1],light,stones[2],light],sign*.12);
      for(const end of [-1,1])loft([[sign*.70,2.53,end*.62,.33,.33],[sign*.89,3.02,end*.82,.40,.34],[sign*.89,3.40,end*.85,.36,.30],[sign*.73,3.61,end*.75,.28,.25]],squared,[stones[1],stones[2],light],sign*end*.27);
    }
    loft([[0,3.20,0,.73,.88],[0,3.38,0,.91,1.00],[0,3.49,.02,.89,.96],[0,3.64,.04,.76,.85],[0,3.7,.04,.63,.71]],squared,['#716451','#a58d59','#d5b66b','#efd58c']);
    // Relief on the seal's lane-facing fascia and top: a split leaf in bronze.
    for(const s of [-1,1]){
      face([0,3.706,.53],[s*.48,3.706,-.04],[s*.12,3.706,.12],'#b69958');
      face([0,3.706,-.33],[s*.44,3.706,-.43],[s*.10,3.706,-.06],'#b69958');
    }
    // The crown's square seal continues onto a pitched front fascia. Its two
    // bronze branches remain visible below the eave from standing height.
    const plate=[[-.48,-.23],[0,-.34],[.48,-.23],[.54,.12],[.40,.26],[-.40,.26],[-.54,.12]];
    plaque(0,3.0,1.355,plate,.86,.11,'#9b8153','#dcc177');
    for(const sign of [-1,1]){
      const leaf=[[-.31,-.09],[-.04,.11],[-.14,-.05]];
      const mark=leaf.map(([u,v])=>[u*sign,3.0+v,1.471]);
      if(sign>0)face(mark[2],mark[1],mark[0],'#8e744c');else face(...mark,'#8e744c');
    }
    strip(-.41,.41,2.6,2.72,1.37,'#af9360',7);
  } else if(!dire){
    // The field-blue lantern sits between four opposing carved stone petals.
    loft([[0,2.79,0,1.34,1.34],[0,3.00,0,1.49,1.49],[0,3.16,0,1.46,1.46],[0,3.36,0,1.24,1.24]],ellipse(12),[earth,stones[2],light]);
    loft([[0,3.32,0,.79,.79],[0,3.48,0,.88,.88],[0,3.64,0,.68,.68]],crystal,['#857954','#beab72']);
    loft([[0,3.53,0,.63,.63],[0,3.74,0,.74,.74],[0,4.01,-.02,.66,.66],[0,4.25,-.035,.37,.37],[0,4.38,-.04,.10,.10]],crystal,['#4a98a9','#80d0d4','#b4ecdf','#dbf6e7'],.39);
    plaque(0,2.70,1.34,lens(.28,.25),.79,.055,'#8e8667','#425f63');
    plaque(0,2.70,1.399,lens(.177,.158),.68,.07,'#5292a0','#a0d2ce');
    for(let k=0;k<4;k++){
      const a=.73+k*Math.PI/2,s=Math.sin(a),c=Math.cos(a);
      loft([[s*.94,.38,c*.94,.25,.22],[s*1.20,1.19,c*1.20,.32,.20],[s*1.14,2.39,c*1.14,.30,.25],[s*1.21,2.91,c*1.21,.37,.31],[s*1.15,3.38,c*1.15,.31,.29],[s*.89,3.70,c*.89,.18,.16],[s*.72,3.81,c*.72,.045,.07]],squared,[earth,stones[1],stones[0],stones[2],light,'#b7ad91'],a);
    }
  } else if(!ranged){
    // A pair of long, swept, dark shale ridges over a red central rift.
    loft([[0,2.45,0,1.30,1.31],[0,3.20,0,1.31,1.41],[0,3.47,-.08,1.06,1.31],[0,3.56,-.12,.71,1.12]],ellipse(10),[stones[0],deep,'#554548']);
    loft([[0,3.47,.11,.14,1.02],[0,3.62,.11,.105,.84]],squared,['#983f34','#bb5c41']);
    // A cleft on the gate face continues the same red line that divides the
    // roof. Charred slate overlaps it at both flanks and ends in jagged points.
    const cleft=[[-.06,-.37],[.11,-.06],[.06,.04],[.23,.39],[-.02,.20],[-.03,.08],[-.17,-.14]];
    plaque(0,2.77,1.348,cleft,.7,.06,'#7d443b','#bb634b');
    for(const s of [-1,1]){
      loft([[s*.82,.22,0,.47,.78],[s*.95,1.06,-.04,.45,1.00],[s*.90,2.06,-.08,.43,1.10],[s*.91,2.72,-.10,.54,1.42],[s*1.00,3.17,-.16,.57,1.52],[s*1.0,3.61,-.16,.42,1.27],[s*1.02,4.04,-.33,.24,.82],[s*.99,4.41,-.59,.036,.25]],shard,[deep,stones[0],earth,stones[0],deep,stones[1],stones[0]],s*.15);
      loft([[s*.75,2.14,.66,.23,.35],[s*1.02,2.72,.78,.34,.40],[s*1.21,3.15,.83,.23,.36],[s*1.33,3.46,.69,.04,.10]],shard,[deep,stones[3],stones[0]],-.21*s);
    }
  } else {
    // An open, splayed furnace crown exposes three separate coals above its
    // muzzle. Broken black plates hide their bases and frame them from the lane.
    loft([[0,2.34,0,1.24,1.29],[0,2.75,0,1.52,1.42],[0,3.27,0,1.48,1.42],[0,3.44,0,1.20,1.23]],ellipse(9),[stones[0],deep,'#6d4541'],.17);
    for(const [x,z,w,h] of [[-.52,.49,.42,.62],[.52,.49,.38,.71],[.02,-.36,.47,.84]]){
      loft([[x,3.34,z,w,w*.89],[x,3.52,z,w*1.03,w*.94],[x+.045,3.52+h*.52,z-.035,w*.76,w*.74],[x+.11,3.52+h,z-.10,w*.16,w*.16]],crystal,['#752e2b','#c35134','#f3954f'],x*.7);
    }
    for(const s of [-1,1]){
      for(const end of [-1,1]){
        const x=s*.91,z=end*.70;
        loft([[x*.89,.37,z*.95,.35,.34],[x,1.17,z,.33,.32],[x*.94,2.20,z*1.03,.30,.36],[x*1.13,2.72,z*1.09,.38,.43],[x*1.31,3.20,z*1.13,.31,.42],[x*1.33,3.55,z,.20,.31],[x*1.22,3.85,z*.79,.045,.10]],shard,[deep,earth,stones[0],stones[0],stones[1],stones[0]],s*end*.43);
      }
    }
    // Vents appear in the lane-facing opening below the glowing branches.
    for(const a of [-.24,0,.24]){
      const x=Math.sin(a)*1.36,z=Math.cos(a)*1.36;
      plaque(x,1.42,z+.012,[[-.054,-.24],[.048,-.17],[.065,.11],[.015,.22],[-.055,.095]],.65,.013,'#a45138','#e6834d');
    }
  }
  return faces;
}
