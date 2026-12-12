// The two ends of a company sash hang from a common belt. The longer, faced
// end crosses the thigh below the gun. The backing stays visible from behind.
// Use the same cut on the public-team illusion; its existing material supplies
// translucency and fog. The sash never faces the camera or changes at range.
const dyes = [
  {binding:'#11262e', cloth:'#167b88', facing:'#e5dba3'},
  {binding:'#291e27', cloth:'#b5482b', facing:'#ffd096'},
];

export function sewFieldLivery(team, triangle) {
  const dye=dyes[team===1?1:0];
  for(const sign of [-1,1]){
    const long=sign===(team===1?-1:1);
    // Each course travels from the front lap around the side to the back.
    // The first course fits above both the thigh and the equipment pouches.
    const seam=(y,spread,drop)=>[
      [sign*.066,y-.018,-.220],
      [sign*(.20+spread),y-.026-drop,-.231],
      [sign*(.277+spread),y-drop,-.062],
      [sign*(.267+spread),y-drop*.8,.105],
      [sign*.174,y-.032,.186],
    ];
    const courses=[seam(1.095,0,0),seam(.97,.026,.012),
      seam(long?.777:.874,.052,.025),seam(long?.64:.779,.083,.031)];
    for(let i=0;i<3;i++){
      for(let j=0;j<4;j++){
        const a=courses[i][j],b=courses[i][j+1],c=courses[i+1][j+1],d=courses[i+1][j];
        // One large light corner against dark wool; neither straps nor
        // individual stitches would survive the field model's pixel budget.
        const field=i===0?dye.binding:i===1?dye.cloth:dye.binding;
        const corner=i===2&&long&&(j===0||j===1)?dye.facing:field;
        if(sign===1){triangle(field,a,b,c);triangle(corner,a,c,d);}
        else {triangle(field,a,c,b);triangle(corner,a,d,c);}
      }
    }
  }
}

export function sculptFieldLivery(s,team) {
  sewFieldLivery(team,(color,a,b,c)=>s.clothFace(color,a,b,c,true,[0,.85,0]));
}
