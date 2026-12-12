// The helmet, glass, and enamel are one-sided cuts in the cached torso draw.
// Landmarks are in millimetres relative to the standing operator, facing -Z.
// Both LODs use the same shapes so eyes and badges survive an LOD change.
const ink='#071523',white='#fff8db',purple='#602f95',darkPurple='#26143e',silver='#edcdff';

export function fieldVisor(s,role,p){
  const point=([x,y,z],side)=>[side*x*.001,y*.001,z*.001];
  function panel(side,colors,outline,ridge){
    const v=outline.map(a=>point(a,side));
    const peak=ridge?point(ridge,side):v[0];
    // A point just behind the face fixes winding after mirroring. All panels
    // have a solid backing, so they need no duplicate interior triangles.
    const inside=[peak[0],peak[1],peak[2]+.02];
    for(let i=ridge?0:1;i<(ridge?v.length:v.length-1);i++){
      const tint=Array.isArray(colors)?colors[i%colors.length]:colors;
      s.clothFace(tint,v[i],v[(i+1)%v.length],peak,true,inside);
    }
  }
  function jewel(side,x,y,z,w,h,colors,edge=p.edge){
    const cut=(k,d)=>[[x,y+k*h,z-d],[x+k*w,y,z-d],[x,y-k*h,z-d],[x-k*w,y,z-d]];
    panel(side,[edge,p.brass,p.brass,edge],cut(1,0),[x,y,z-7]);
    panel(side,colors,cut(.70,5),[x,y+3,z-17]);
  }
  function glass(x,y,z,r,colors){
    const circle=Array.from({length:8},(_,j)=>{
      const a=j*Math.PI/4;
      return [x+r*Math.cos(a),y+r*Math.sin(a),z];
    });
    panel(1,colors,circle,[x-2,y+2,z-4]);
  }
  const crystal=[p.shine,p.main,p.deep,p.high];
  if(role==='quartermaster'){
    // The lamp and smoked goggles nest directly in the brass cylinders.
    glass(0,1717,-205,54,ink);
    glass(0,1717,-211,45,[p.high,p.shine,p.shine,p.high,p.main,p.main,p.high,p.high]);
    glass(0,1717,-217,24,white);
    for(const side of [-1,1]){
      const x=side*65;
      glass(x,1633,-206,45,[p.main,p.high,p.high,p.main,p.deep,p.deep,p.deep,p.main]);
      glass(x,1633,-211,35,ink);
      panel(1,white,[[x-23,1646,-217],[x-10,1659,-217],[x+3,1649,-217],[x-12,1638,-217]]);
      panel(1,p.high,[[x+11,1616,-216],[x+22,1622,-216],[x+18,1610,-216]]);
      panel(side,'#c38747',[[2,1576,-191],[44,1578,-191],[87,1557,-161],[134,1566,-138],[79,1543,-165]],
        [48,1565,-206]);
    }
    return;
  }
  // A shallow diamond setting replaces two intersecting boxes on the belt.
  const amethyst=[silver,'#b662ef',purple,'#d992ff'];
  jewel(1,0,986,-220,47,48,role==='trickster'?amethyst:crystal,role==='trickster'?silver:p.edge);
  if(role==='scout'){
    // A split mask, a raked observation slit and a single oversized pupil.
    for(const side of [-1,1]){
      panel(side,[p.main,p.deep,p.ink,p.ink,p.deep,p.main],
        [[0,1591,-238],[99,1608,-203],[162,1626,-103],[170,1530,-104],[94,1496,-208],[0,1471,-218]],
        [96,1565,-225]);
      panel(side,p.ink,[[0,1591,-239],[96,1565,-226],[94,1496,-209],[0,1471,-219]],[13,1544,-255]);
      panel(side,p.edge,[[11,1559,-254],[77,1567,-234],[72,1555,-233],[12,1546,-254]]);
      panel(side,p.main,[[10,1530,-253],[70,1537,-233],[61,1527,-230],[11,1519,-251]]);
      panel(side,p.edge,[[0,1684,-194],[39,1746,-188],[86,1764,-164],[37,1716,-194]]);
    }
    panel(-1,ink,[[0,1686,-192],[119,1680,-158],[157,1650,-98],[147,1597,-107],[49,1587,-193],[0,1600,-196]],
      [66,1651,-200]);
    panel(-1,p.edge,[[0,1694,-195],[116,1690,-162],[151,1666,-120],[110,1677,-166],[0,1680,-196]]);
    panel(-1,p.shine,[[29,1653,-205],[121,1660,-181],[103,1641,-192],[41,1636,-205]],[67,1648,-206]);
    glass(58,1648,-250,48,[p.high,p.shine,p.high,p.main,p.deep,p.main,p.high,p.main]);
    glass(58,1648,-256,21,ink);
    panel(1,white,[[57,1676,-262],[74,1686,-262],[86,1668,-262],[71,1656,-262]]);
    jewel(1,0,1753,-196,18,45,crystal);
    return;
  }
  if(role==='warden'){
    for(const side of [-1,1]){
      panel(side,[p.edge,p.edge,p.brass,p.brass,p.brass,p.edge],
        [[7,1690,-253],[61,1737,-229],[192,1768,-115],[151,1681,-178],[78,1668,-231],[20,1650,-249]],
        [91,1702,-234]);
      panel(side,ink,[[7,1665,-251],[85,1690,-242],[164,1691,-191],[146,1630,-181],[72,1616,-222],[13,1612,-249]],
        [74,1651,-251]);
      panel(side,[p.shine,p.high,p.high,p.shine],[[24,1646,-258],[138,1678,-222],[114,1650,-232],[49,1634,-254]],
        [76,1654,-254]);
      panel(side,[p.main,p.main,p.deep,p.ink,p.deep,p.deep],
        [[0,1628,-250],[80,1637,-238],[163,1651,-165],[160,1534,-128],[99,1483,-153],[0,1451,-188]],
        [82,1558,-239]);
      panel(side,p.edge,[[72,1638,-242],[86,1638,-240],[90,1557,-241],[74,1558,-246]]);
      panel(side,p.edge,[[74,1558,-246],[90,1557,-241],[99,1484,-160]]);
      panel(side,[p.deep,p.main,p.deep,p.ink],[[0,1841,-137],[101,1785,-130],[74,1733,-223],[0,1703,-249]],
        [38,1771,-228]);
      jewel(side,340,1403,-261,60,91,crystal);
    }
    panel(1,[p.edge,p.brass,p.brass,p.edge,p.brass,p.edge],
      [[0,1741,-257],[31,1686,-253],[23,1586,-242],[0,1528,-226],[-23,1586,-242],[-31,1686,-253]],
      [0,1633,-276]);
    jewel(1,0,1759,-263,53,82,crystal);
    return;
  }
  if(role==='medic'){
    for(const side of [-1,1]){
      panel(side,ink,[[0,1650,-191],[117,1656,-162],[157,1633,-120],[132,1595,-152],[44,1587,-190],[0,1609,-191]],
        [68,1627,-197]);
      panel(side,[p.main,p.deep,p.deep,p.main],[[14,1642,-197],[129,1646,-173],[110,1608,-181],[42,1604,-199]],
        [59,1629,-202]);
      panel(side,p.shine,[[24,1636,-206],[118,1640,-185],[100,1622,-193],[42,1619,-206]],[61,1630,-207]);
      panel(side,[white,'#dbd3b8','#ab9471','#b2aa90',white],
        [[0,1606,-219],[100,1588,-186],[135,1557,-157],[73,1503,-205],[0,1499,-227]],
        [80,1555,-226]);
      glass(side*89,1554,-224,35,p.brass);
      glass(side*89,1554,-229,25,ink);
      panel(side,p.edge,[[69,1558,-235],[108,1558,-235],[103,1550,-235],[74,1550,-235]]);
      glass(side*266,1417,-170,70,p.brass);
      glass(side*266,1417,-175,59,white);
      panel(side,'#bc2e28',[[219,1431,-181],[313,1431,-181],[313,1403,-181],[219,1403,-181]]);
      panel(side,'#bc2e28',[[252,1464,-182],[280,1464,-182],[280,1370,-182],[252,1370,-182]]);
    }
    panel(1,[p.deep,p.ink,p.deep,p.main,p.main,p.deep],
      [[0,1590,-228],[35,1575,-231],[24,1529,-232],[0,1514,-226],[-24,1529,-232],[-35,1575,-231]],[0,1551,-240]);
    return;
  }
  if(role==='trickster'){
    for(const side of [-1,1]){
      panel(side,['#9659cf',purple,darkPurple,darkPurple,purple],
        [[0,1790,-160],[90,1751,-182],[171,1691,-163],[118,1610,-203],[0,1592,-249]],[65,1703,-238]);
      panel(side,[purple,'#a368e9',silver,purple],
        [[7,1611,-260],[68,1669,-240],[166,1697,-169],[116,1648,-224]],[66,1643,-254]);
      panel(side,ink,[[8,1606,-258],[59,1643,-254],[147,1675,-209],[89,1603,-237],[34,1588,-249]],[71,1625,-255]);
      panel(side,['#fff2ff',silver,'#cf90ff',silver],
        [[19,1603,-265],[66,1636,-258],[140,1668,-218],[86,1619,-254]],[65,1619,-263]);
      panel(side,[purple,'#9958c6',darkPurple,purple,darkPurple,darkPurple],
        [[0,1604,-261],[85,1610,-245],[156,1656,-188],[129,1556,-168],[45,1487,-184],[0,1450,-181]],
        [56,1537,-238]);
      panel(side,p.deep,[[91,1408,-172],[196,1503,-169],[291,1401,-146],[226,1264,-182],[126,1328,-178]],
        [196,1393,-219]);
      jewel(side,196,1412,-221,48,71,[silver,'#b768ec',purple,p.high]);
    }
    panel(1,[silver,purple,darkPurple,'#ca9efa'],
      [[0,1635,-260],[27,1590,-261],[0,1462,-195],[-27,1590,-261]],[0,1573,-275]);
    jewel(1,0,1699,-242,40,77,amethyst,silver);
  }
}
