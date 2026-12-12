// Local-space triangles for the two shoreline models. Both renderers use the
// same origin and heading so pads retain their cuts and cattails their seed heads.
const cattails=[],lilies=[];
for(let i=0;i<5;i++){
  const a=i*2.4,x=Math.cos(a)*.16,z=Math.sin(a)*.16,h=.63+(i%3)*.16;
  const dx=Math.cos(a)*.18,dz=Math.sin(a)*.18,green=i%2?'#889b64':'#748855';
  const root=[x,0,z],top=[x+dx*.34,h,z+dz*.34],tip=[top[0],h+.13,top[2]];
  const right=Math.cos(a)*.014,front=Math.sin(a)*.014;
  cattails.push([root,[top[0]-right,h,top[2]-front],[top[0]+right,h,top[2]+front],green]);
  cattails.push([[top[0]-right*2,h-.026,top[2]-front*2],[top[0]+right*2,h-.026,top[2]+front*2],tip,'#775d45']);
  for(const sign of [-1,1]){
    const bend=[x+dx*.8+sign*.045,h*.36,z+dz*.8],leaf=[x+dx*2+sign*.1,h*.67,z+dz*2];
    cattails.push([root,[bend[0]+dz*.23,bend[1],bend[2]-dx*.23],leaf,green],
      [root,leaf,[bend[0]-dz*.23,bend[1],bend[2]+dx*.23],'#93a571']);
  }
}
for(let i=0;i<4;i++){
  const a=i*2.4,r=.17+.055*(i%3),x=Math.cos(a)*(.18+i*.06),z=Math.sin(a)*(.18+i*.06);
  for(let j=0;j<9;j++){
    const point=k=>{const ang=a+.25+k/9*(Math.PI*2-.52);return [x+.97*r*Math.cos(ang),.012+j*.00016,z+.87*r*Math.sin(ang)];};
    lilies.push([[x,.005,z],point(j+1),point(j),j%4===0?'#83945b':i%2?'#6f8855':'#83945e']);
  }
}
export const riverPlants=[cattails,lilies];
