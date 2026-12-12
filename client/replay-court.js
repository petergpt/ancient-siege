// A fixed close map is available when a crowd blocks the recorded player's
// eyes. Everything is anchored to the archived courtyard and sampled poses.
// The ring identifies a camera seat, never a claimed line of sight.
const colors=['#72d8be','#ff9873']
const ink='#081419',gold='#f1ca7f',tau=2*Math.PI
const width=960,height=480,scale=10
const circle=(c,x,y,r)=>{c.beginPath();c.arc(x,y,r,0,tau)}

export function courtCenter(geometry,team){
  if(![0,1].includes(team))return null
  const core=geometry.obstacles?.find(o=>o.id==='core-'+team)
  return core&&Number.isFinite(core.x)&&Number.isFinite(core.z)?core:null
}

function terrain(g,center,x,z){
  const base=document.createElement('canvas')
  base.width=width;base.height=height
  const c=base.getContext('2d'),cell=2*g.limit/g.size
  c.fillStyle=ink;c.fillRect(0,0,width,height)
  for(let j=0;j<g.size;j++)for(let i=0;i<g.size;i++){
    const left=x(i*cell-g.limit),top=z(j*cell-g.limit)
    if(left>width||top>height||left+cell*scale<0||top+cell*scale<0)continue
    const n=j*(g.size+1)+i,h=Math.round(g.heights[n]*2)
    c.fillStyle=g.river[n]?'#23434d':'rgb('+[20+h,38+h,41+h]+')'
    c.fillRect(left,top,cell*scale+1,cell*scale+1)
  }
  c.lineCap='round';c.lineJoin='round'
  for(const road of g.roads){
    c.beginPath()
    for(const [i,p] of road.points.entries())c[i?'lineTo':'moveTo'](x(p[0]),z(p[1]))
    c.strokeStyle='#0b141994';c.lineWidth=(road.kind==='lane'?5.4:2.6)*scale+3;c.stroke()
    c.strokeStyle='#b5a37f32';c.lineWidth-=3;c.stroke()
    if(road.kind==='lane'){
      c.strokeStyle='#bda77573';c.lineWidth=1.5;c.setLineDash([6,12]);c.stroke();c.setLineDash([])
    }
  }
  for(const o of g.obstacles){
    if(o===center||o.buildingId)continue
    const a=x(o.x),b=z(o.z)
    if(a< -70||a>width+70||b< -70||b>height+70)continue
    c.save();c.translate(a,b);c.rotate(o.yaw||0)
    if(o.halfX&&o.halfZ){
      c.beginPath();c.rect(-o.halfX*scale,-o.halfZ*scale,2*o.halfX*scale,2*o.halfZ*scale)
    }else circle(c,0,0,Math.max(2,(o.r||1)*scale))
    c.fillStyle=o.type==='tree'?'#102822':'#334044';c.fill()
    c.strokeStyle=o.type==='tree'?'#325243':'#596062';c.lineWidth=1;c.stroke();c.restore()
  }
  const shade=c.createRadialGradient(width/2,height/2,96,width/2,height/2,505)
  shade.addColorStop(0,'#0000');shade.addColorStop(1,'#02090de3')
  c.fillStyle=shade;c.fillRect(0,0,width,height)
  // Both localizations use north at the top. Show the scale on the same
  // projection as the lanes so it stays accurate as the canvas resizes.
  c.translate(width-40,40)
  c.fillStyle=gold;c.strokeStyle=gold;c.lineWidth=2
  c.beginPath();c.moveTo(0,-18);c.lineTo(8,6);c.lineTo(0,0);c.lineTo(-8,6);c.closePath();c.fill()
  c.font='600 20px sans-serif';c.textAlign='center'
  c.fillText('N',0,28);c.fillText('10 m',-38-5*scale,3)
  c.beginPath();c.moveTo(-38,11);c.lineTo(-38,17);c.lineTo(-38-10*scale,17);c.lineTo(-38-10*scale,11);c.stroke()
  return base
}

export function courtMap(canvas,geometry,center,team,seat,es){
  canvas.width=width;canvas.height=height
  const x=n=>width/2+(n-center.x)*scale,z=n=>height/2+(n-center.z)*scale
  const base=terrain(geometry,center,x,z),c=canvas.getContext('2d')
  const label=(text,a,b,color)=>{
    c.save();c.font='600 '+(canvas.clientWidth<500?32:22)+'px "Instrument Sans",sans-serif'
    c.textAlign='center';c.textBaseline='middle';c.lineJoin='round'
    const pad=Math.min(156,c.measureText(text).width/2)+4
    const left=Math.max(pad,Math.min(width-pad,a))
    c.strokeStyle=ink;c.lineWidth=7;c.strokeText(text,left,b,312)
    c.fillStyle=color;c.fillText(text,left,b,312);c.restore()
  }
  return state=>{
    c.drawImage(base,0,0)
    for(const b of state.structures){
      const left=x(b.x)-9,top=z(b.z)-9
      c.fillStyle=b.hp>0?colors[b.team]:'#283036';c.fillRect(left,top,18,18)
      c.strokeStyle=b.hp>0?ink:'#657273';c.lineWidth=2;c.strokeRect(left,top,18,18)
    }
    for(const unit of state.creeps)if(unit.hp>0){
      circle(c,x(unit.x),z(unit.z),unit.vanguard?9:unit.type==='siege'?7:5)
      c.fillStyle=colors[unit.team];c.fill();c.strokeStyle=unit.vanguard?'#ffda79':ink;c.lineWidth=2;c.stroke()
    }
    const target=state.sockets.find(s=>s.team===team)
    const hp=target?.ancientHp,ratio=Math.max(0,Math.min(1,hp/target?.ancientMaxHp||0))
    const a=width/2,b=height/2
    circle(c,a,b,24);c.fillStyle=ink;c.fill();c.strokeStyle='#9ab1b0';c.lineWidth=2;c.stroke()
    if(ratio){
      c.beginPath();c.arc(a,b,24,-Math.PI/2,tau*ratio-Math.PI/2)
      c.strokeStyle=colors[team];c.lineWidth=5;c.stroke()
    }
    c.save();c.translate(a,b);c.rotate(Math.PI/4)
    if(hp>0){c.fillStyle=colors[team];c.fillRect(-9,-9,18,18)}
    else {c.fillStyle='#a9b4b3';c.fillRect(-14,-2,28,4);c.fillRect(-2,-14,4,28)}
    c.restore()
    const active=state.players.filter(p=>p.hp>0)
    const focus=active.find(p=>p.id===seat)
    for(const p of [...active.filter(p=>p!==focus),...(focus?[focus]:[])]){
      c.save();c.translate(x(p.x),z(p.z));c.rotate(p.yaw)
      if(p===focus){circle(c,0,0,18);c.strokeStyle=ink;c.lineWidth=7;c.stroke();c.strokeStyle=gold;c.lineWidth=3;c.stroke()}
      c.beginPath();c.moveTo(0,-13);c.lineTo(9,9);c.lineTo(0,5);c.lineTo(-9,9);c.closePath()
      c.strokeStyle=ink;c.lineWidth=3;c.stroke();c.fillStyle=colors[p.team];c.fill();c.restore()
    }
    const above=focus&&z(focus.z)<b
    const name=team?'Dire':'Radiant'
    label(es?'Ancestro de '+name:name+' Ancient',a,b+(above?47:-47),colors[team])
    if(focus&&Math.abs(x(focus.x)-a)<a&&Math.abs(z(focus.z)-b)<b){
      const y=z(focus.z)
      label(focus.name,x(focus.x),y+(above?(y<70?39:-37):(y>354?-37:39)),gold)
    }
  }
}
