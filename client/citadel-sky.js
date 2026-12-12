// The two houses share a valley. The western gate catches the light of a
// low sun, with an aqueduct crossing below. Coordinates are stage pixels.
// Paint once per house, including the distant lights and atmospheric haze.
export function citadelSky(dire, scale=1) {
  const canvas=document.createElement('canvas')
  canvas.width=1920*scale;canvas.height=1080*scale
  const c=canvas.getContext('2d')
  if(scale!==1)c.scale(scale,scale)
  let seed=11873
  const random=()=> (seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296
  const tone=(sea,fire)=>dire?fire:sea
  const gold='#ffdc91',ivory='#fff1bd',stone=tone('#183845','#46202c'),face=tone('#38626a','#834133')
  const shadow=tone('#0c2330','#271725'),flag=tone('#149489','#cb4728')
  function shape(color,...points) {
    c.beginPath();c.moveTo(points[0],points[1])
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1])
    c.closePath();c.fillStyle=color;c.fill()
  }
  function path(color,d){c.fillStyle=color;c.fill(new Path2D(d))}
  function rect(color,x,y,w,h){c.fillStyle=color;c.fillRect(x,y,w,h)}
  function circle(color,x,y,r){c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=color;c.fill()}
  function at(x,y,s,t,fn){c.save();c.translate(x,y);c.scale(s,t);fn();c.restore()}
  function glow(x,y,rx,ry,color) {
    at(x,y,rx,ry,()=>{
      const g=c.createRadialGradient(0,0,0,0,0,1)
      g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');rect(g,-1,-1,2,2)
    })
  }
  function jewel(x,y,w,h) {
    shape(ivory,x,y-h,x+w,y,x,y+h,x-w,y)
    shape('#d99844',x,y-h,x+w,y,x,y+h)
  }
  const sky=c.createRadialGradient(1014,310,22,1140,385,1050)
  const colors=dire?['#fff0ac','#f19651','#953e37','#462030','#101522']:['#ffefbd','#a5d7c7','#4e9192','#224454','#0e1b28']
  colors.forEach((v,i)=>sky.addColorStop([0,.2,.48,.78,1][i],v))
  rect(sky,0,0,1920,1080)
  // Long, flat cloud shelves behind the smaller fragments of sunlit vapour.
  for(let i=0;i<105;i++){
    const x=random()*1900,y=50+random()*540,w=40+random()*480,h=8+random()*48
    at(x,y,w,h,()=>{
      c.rotate(-.014)
      path(y<210?'#0d23371c':'#fff6d822','M-1 .6 -.61 .24 -.52 .27 -.33 -.32 -.05 -.47 .18 -.91 .25 -.35 .62 -.24 .48 -.03 1 .11 .06 .35Z')
      shape('#fff3ce38',-1,.61,-.05,.32,.52,.19,.08,.39)
    })
  }
  glow(1014,310,362,285,'#ffda8988')
  circle('#ffefb4',1014,310,77);circle('#fffad6',1014,310,74)
  for(const radius of [92,97,148]){
    c.beginPath();c.arc(1014,310,radius,0,Math.PI*2);c.strokeStyle='#ffecaf91';c.lineWidth=1.1;c.stroke()
  }
  jewel(1014,162,4,12)
  for(let i=0;i<25;i++){
    const x=830+random()*345,y=195+random()*100,s=.24+random()*.73
    at(x,y+Math.sin(x/49)*19,s,s,()=>path('#284049bc','M-12 -4Q-5 -4 0 0 4 -5 12 -6 4 -2 0 3 -5 -2 -12 -4'))
  }
  function peak(x,y,w,h,lit,dark) {
    shape(dark,x-w,y+h,x-w*.6,y+h*.49,x-w*.53,y+h*.51,x,y,x+w*.19,y+h*.24,x+w*.23,y+h*.21,x+w,y+h)
    shape(lit,x,y,x+w*.19,y+h*.24,x+w*.23,y+h*.21,x+w*.74,y+h*.8,x+w*.22,y+h*.59,x+w*.1,y+h*.65)
    shape('#fff3cb55',x-w*.27,y+h*.27,x,y,x+w*.095,y+h*.13,x+w*.036,y+h*.115,x+w*.04,y+h*.25,x-w*.032,y+h*.134)
  }
  for(let i=0;i<26;i++){
    const x=random()*2100,y=480-Math.abs(x-1040)*.31-random()*82
    peak(x,y,130+random()*220,410,tone('#93b9b2','#db8a60'),tone('#527f8c','#9b4d45'))
  }
  glow(1010,493,720,235,tone('#d4eee0eb','#ffd38ddd'))
  function standard(x,y,s) {
    at(x,y,s,s,()=>{
      rect(gold,-1,-7,2,104);jewel(0,-9,2,6)
      path(flag,'M0 0C-27 1-28 -12-58 -3L-80 12 -51 8 -69 22C-33 8-26 34 0 21Z')
      path('#1328365c','M-34 -4Q-29 8 -34 20L-21 23 -24 -2Z')
      path(gold,'M-1 2C-27 2-29 -10-57 -2 -28 -6-28 4-1 4Z')
      jewel(-13,12,2.7,6)
    })
  }
  function spire(x,y,s) {
    at(x,y,s,s,()=>{
      path(stone,'M-26 0 -22 -90 -31 -101 -19 -107 -18 -151 -24 -157 -13 -166 0 -240 13 -166 24 -157 18 -151 19 -107 31 -101 22 -90 26 0Z')
      path(face,'M0 -240 13 -166 24 -157 18 -151 19 -107 31 -101 22 -90 26 0 0 0Z')
      path(gold,'M0 -240 3 -208 0 -197 -2 -208ZM-24 -157 0 -152 24 -157 0 -149ZM-31 -101 0 -96 31 -101 0 -92Z')
      for(const u of [-11,0,11]){
        shape(shadow,u-2,-116,u-2,-135,u,-141,u+2,-135,u+2,-116)
        rect(gold,u-.7,-133,1.4,15)
        rect('#e9c589',u,-78,1.7,14)
      }
      jewel(0,-43,3,12)
    })
  }
  function keep(x,y,s) {
    at(x,y,s,s,()=>{
      path(shadow,'M-145 36 -125 -7 -90 -26 -81 -63 -42 -81 -35 -139 36 -139 49 -84 70 -72 91 -27 130 -7 152 38Z')
      spire(-68,-24,.61);spire(76,-20,.54);spire(3,-61,1)
      standard(-21,-235,.83);standard(66,-146,.52)
      spire(-32,-44,.77);spire(37,-42,.82)
      path(stone,'M-98 16 -92 -36 -54 -52 -46 -86 0 -119 47 -86 56 -52 93 -36 101 16Z')
      path(face,'M0 -119 47 -86 56 -52 93 -36 101 16 0 16Z')
      path(gold,'M-53 -78 0 -122 55 -78 0 -115ZM-29 14V-34Q-28 -57 0 -81 28 -57 29 -34V14Z')
      path(shadow,'M-25 14V-34Q-24 -56 0 -76 24 -56 25 -34V14Z')
      path(gold,'M-13 12V-27Q-12 -43 0 -55 12 -43 13 -27V12Z')
      glow(0,-22,48,80,'#ffc55eed');jewel(0,-91,4,9)
      for(const k of [-1,1]){
        spire(k*97,-1,.35)
        for(let i=0;i<5;i++)rect(gold,k*(38+i*10),-35+i*3,2,11)
      }
    })
  }
  // Glaciated shelves and a high stone crossing. The arch openings are
  // negative space, so distant mist is visible all the way through.
  for(let i=0;i<15;i++){
    const x=460+i*106
    at(x,607,1,1,()=>{
      path(stone,'M0 -10H106V190H97V99Q97 40 53 19 9 40 9 99V190H0Z')
      path(face,'M0 0H106V8H0ZM9 99Q9 40 53 19 5 33 5 99V190H9Z')
      rect(gold,0,-11,106,1.6)
      for(let j=0;j<8;j++)rect(stone,j*14,-16,7,6)
    })
  }
  path(stone,'M518 918 735 742 841 699 884 605 926 580 948 539 1030 527 1056 563 1121 584 1160 692 1298 755 1410 972Z')
  path(face,'M1011 532 1054 561 1121 584 1091 675 1044 635 1015 711Z')
  keep(992,545,.91)
  // Western haze pushes the gate behind the playable figure. A separate
  // cliff watch on the opposite bank breaks the symmetry of the two shores.
  glow(1005,492,236,196,tone('#b2d5c464','#efa77564'))
  path(stone,'M1610 675 1730 482 1795 464 1828 399 1920 375 1920 830Z')
  path(face,'M1730 482 1795 464 1741 587 1680 622ZM1828 399 1880 386 1804 512Z')
  spire(1841,422,1.18);spire(1776,495,.53);standard(1825,249,1.4)
  glow(1785,436,260,340,tone('#b5d5c762','#d5885a61'))
  for(const x of [969,974,979,983,1068,1072]){
    const y=x<1000?554:590
    shape(tone('#aae6db95','#ffad5a95'),x,y,x+2.8,y,x+8,790,x-6,790)
  }
  glow(1016,620,406,122,tone('#a9e7d77a','#ffba6d70'))
  function pine(x,y,h,color) {
    shape(color,x-1,y,x,y-h,x+1,y)
    for(let j=0;j<8;j++){
      const v=y-h+j*h*.10,w=h*(j+1)*.019
      shape(color,x,v,x-w,v+h*.24,x,v+h*.20,x+w*.9,v+h*.23)
    }
  }
  for(let j=0;j<4;j++){
    const col=(dire?['#582736','#351a2a','#201423','#10121a']:['#234d57','#14333f','#0d232e','#06151f'])[j]
    for(let x=0;x<1920;x+=5){
      const y=738+100*j-Math.abs(x-1150)*.36+29*Math.sin(x/84+j)+random()*14
      rect(col,x,y,5,1080-y)
      if(random()<.33)pine(x,y+6,(24+random()*61)*(1+j*.44),col)
    }
    if(j<3)glow(1040,748+98*j,820,110,tone('#b2efdf42','#ffad5b42'))
  }
  for(let i=0;i<122;i++){
    const x=random()*1920,y=340+random()*640,r=.4+random()*1.75
    glow(x,y,r*6,r*6,'#ffbd5166');jewel(x,y,r,r*1.65)
  }
  return canvas
}
