// Public Watcher state is drawn at the fixed site. The signal itself lives on the team map.
export function watcherFinish(site, time) {
  if (site.darkUntil > time) return 'dark';
  if (site.owner === 0) return 'radiant';
  if (site.owner === 1) return 'dire';
  return 'neutral';
}

const glass = {neutral:'#9ab9bb', radiant:'#a0ebad', dire:'#ffb38a', dark:'#525d61'};

export function sculptWatcher(add, finish) {
  const owned = finish === 'radiant' || finish === 'dire';
  const dark = finish === 'dark';
  const rim = dark ? '#736e63' : '#c4a26e';
  const y = 2.12;
  add('rod','#454345',0,1.78,0,.64,.25,.64);
  add('rod','#ab8861',0,1.88,0,.73,.095,.73);
  add('petal','#384949',0,y,0,.47,.36,.41);
  // Two opposed pairs of inset lens faces keep the eye legible from either lane.
  for (let side=0; side<4; side++) {
    const angle = .73 + side*Math.PI/2;
    const s = Math.sin(angle), c = Math.cos(angle);
    const plate = (kind, color, x, h, depth, w, height, thick, tilt=0) => {
      add(kind,color,x*c+depth*s,h,depth*c-x*s,w,height,thick,0,angle,tilt);
    };
    plate('petal','#232f32',0,y,.295,.36,.254,.065);
    for (const sign of [-1,1]) {
      plate('block',rim,sign*.159,y+.112,.337,.361,.071,.065,-sign*.34);
      plate('block','#867661',sign*.159,y-.11,.34,.36,.057,.05,sign*.34);
      plate('jewel','#d6bd8a',sign*.324,y,.325,.049,.092,.049);
    }
    if (dark) {
      plate('block','#786f61',0,y+.018,.365,.54,.075,.05);
    } else {
      plate('petal','#485859',0,y,.34,.192,.178,.05);
      plate('jewel',glass[finish],0,y,.374,.144,owned?.186:.127,.07);
      plate('jewel','#193f43',0,y,.443,.038,owned?.127:.083,.013);
      plate('petal','#f6ebc9',-.047,y+.052,.421,.025,.023,.024);
    }
  }
  if (owned) {
    const count = finish === 'dire' ? 3 : 2;
    for (let i=0;i<count;i++) {
      const a = .64 + 2*Math.PI*i/count, radius=.28;
      add(finish==='dire'?'point':'jewel',glass[finish],radius*Math.sin(a),2.47,radius*Math.cos(a),.10,.18,.10);
    }
  }
}

export function drawWatcherIcon(c, x, y, large, finish) {
  const r=large?6.4:3.2, h=large?3.8:2.0;
  c.save();
  c.translate(x,y);
  c.lineWidth=large?1.6:1.1;
  c.lineJoin='round';
  c.strokeStyle=glass[finish];
  c.fillStyle='#172b2b';
  c.beginPath();
  c.moveTo(-r,0);
  c.quadraticCurveTo(0,-h*1.95,r,0);
  c.quadraticCurveTo(0,h*1.95,-r,0);
  c.fill();c.stroke();
  c.fillStyle=glass[finish];
  if (finish==='dark') {
    c.beginPath();c.moveTo(-r*.66,h*.84);c.lineTo(r*.65,-h*.87);c.stroke();
  } else if (finish==='dire') {
    c.beginPath();c.moveTo(0,-h*.85);c.lineTo(h*.73,h*.52);c.lineTo(-h*.73,h*.52);c.fill();
  } else if (finish==='radiant') {
    c.fillRect(-h*.51,-h*.55,h*1.02,h*1.1);
  } else {
    c.beginPath();c.arc(0,0,h*.35,0,Math.PI*2);c.fill();
  }
  c.restore();
}
