// Public structure health and the team's current wave reports are the only
// signals here. In particular, an open shield says nothing about hidden heroes.
import { laneLabel } from './lane-map.js'

export function laneDanger(state,me,rows) {
  if (state.phase!=='live'||state.paused||state.result||state.lesson||state.range||
      !['practice','private','unranked'].includes(state.mode)||me.hp<=0||
      me.connected===false||me.flashUntil>state.time||state.observerId!==me.id) return []
  const threats=[]
  for (const row of rows) {
    // Once the lane towers fall, the same control still calls defenders
    // to the barracks or an exposed inner tower.
    const exposed=state.structures?.filter(t=>t.team===me.team&&t.lane===row.lane&&t.hp>0&&t.shieldOpen)
      .sort((a,b)=>b.tier-a.tier||a.hp/a.maxHp-b.hp/b.maxHp)[0]
    const tower=exposed??row.standing[me.team]
    if (!tower || !Number.isFinite(tower.x) || !Number.isFinite(tower.z)) continue
    const front=row.fronts[1-me.team]
    const distance=front ? Math.hypot(front.x-tower.x,front.z-tower.z) : Infinity
    if (!tower.shieldOpen && distance>24) continue
    const hp = tower.maxHp>0 ? Math.max(1,Math.ceil(100*tower.hp/tower.maxHp)) : null
    threats.push({tower, hp, incoming:!tower.shieldOpen, distance})
  }
  if (!threats.length) {
    const loss=state.events?.findLast(e=>e.type==='structure_destroyed'&&e.defender===me.team&&
      e.building==='tower'&&e.t<=state.time&&e.t>state.time-5)
    const tower=loss&&state.structures?.find(t=>t.id===loss.entity&&t.team===me.team&&t.hp===0&&t.type==='tower')
    if (tower) threats.push({tower,lost:true})
  }
  return threats.sort((a,b)=>Number(a.incoming)-Number(b.incoming) ||
    (b.tower.tier||3.5)-(a.tower.tier||3.5) || (a.hp??100)-(b.hp??100) || a.distance-b.distance)
}

export function dangerText(threat,es,compact=false) {
  const {tower,hp,incoming}=threat
  const name=laneLabel(tower.lane,es),racks=tower.type==='barracks'
  const lane=compact&&es ? (racks?'Nuestro cuartel ':'Nuestra T'+tower.tier+' ')+name.toLowerCase() :
    (compact?'Our ':'')+name+(racks ? (es?' · Cuartel':' · Barracks') : ' T'+tower.tier)
  if (threat.lost) return lane+(es?' · Caída':' · Lost')
  if (incoming) return lane+(compact ? (es?' · Oleada':' · Wave') : (es?' · Se acerca una oleada':' · Wave incoming'))
  return (compact?'':es?'Defiende ':'Defend ')+lane+(hp?' · '+hp+'%':'')
}

export function drawMapDanger(c,at,threat,large,es,size,scale) {
  const x=at(threat.tower.x),y=at(threat.tower.z)
  const color=threat.incoming?'#ffce76':'#ff936e'
  const r=large?14:8
  c.save()
  c.strokeStyle=color
  c.lineWidth=large?3:2
  // Keep the warning distinct from the ordinary shield ring.
  c.beginPath()
  for (const sx of [-1,1]) for(const sy of [-1,1]) {
    c.moveTo(x+sx*r*.4,y+sy*r)
    c.lineTo(x+sx*r,y+sy*r)
    c.lineTo(x+sx*r,y+sy*r*.4)
  }
  c.stroke()
  const label=dangerText(threat,es,!large).toUpperCase()
  const font=large ? Math.round(17*scale) : es?15:17
  c.font='700 '+font+'px "Barlow Condensed",sans-serif'
  const width=Math.min(large ? size*.63 : size-6,c.measureText(label).width+20)
  const left=size-width-3
  c.fillStyle='#0a111dee'
  c.fillRect(left,3,width,font+9)
  c.fillStyle=color
  c.fillRect(left,3,4,font+9)
  c.textAlign='right'
  c.fillText(label,size-10,font+5,width-16)
  c.restore()
}
