// The bezel and inlaid cross face the active camera. A separate floor seal
// anchors the pickup at the same point in shoulder and tactical views.
export function mountHeroCrest(group,part,unlit){
  const medallion=part('hero-crest',s=>{
    s.box('#623d26',0,0,-.04,.51,.51,.14,0,0,Math.PI/4);
    s.box('#ffd074',0,0,.028,.49,.49,.08,0,0,Math.PI/4);
    s.box('#173542',0,0,.076,.405,.405,.035,0,0,Math.PI/4);
    s.box('#2fa998',0,0,.1,.335,.335,.025,0,0,Math.PI/4);
    s.box('#dcfff2',0,0,.13,.265,.088,.035);
    s.box('#dcfff2',0,0,.13,.088,.265,.035);
    for(const side of [-1,1])for(let i=0;i<3;i++){
      const x=side*(.39-i*.045),y=.115-i*.105;
      s.box(i===0?'#ffeaac':'#eba84e',x,y,0,.24-i*.032,.065,.065,0,0,side*.43);
    }
    s.ball('#fff0b1',0,.4,0,.11,.16,.1);
    s.ball('#83ffe2',0,-.43,0,.105,.18,.11);
  },unlit);
  const seal=part('hero-crest-seal',s=>{
    s.ring('#6ee6c4',0,.064,0,1.08,1.08,.25,Math.PI/2,0,0,24);
    for(const side of [-1,1]){
      s.box('#ffe0a0',side*.63,.07,0,.15,.03,.15,0,Math.PI/4);
      s.box('#ffe0a0',0,.07,side*.63,.15,.03,.15,0,Math.PI/4);
    }
  },unlit);
  medallion.position.y=.91;
  group.add(seal,medallion);
  group.userData.crest={medallion,seal};
}
