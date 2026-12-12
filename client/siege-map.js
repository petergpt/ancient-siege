import {rivalColumn} from '../game/siege-plan.js'
import {laneLabel} from './lane-map.js'

// Draw the enemy allocation beside fixed lane labels. Keeping the badges
// off the route distinguishes a declared count from a sighted wave front.
const anchors={top:[-91,-106],mid:[-16,-25],bottom:[91,106]}
export function drawSiegeAllocation(c,at,state,team,scale,es){
  const row=rivalColumn(state.siegePlan,state.time,team)
  if(!row)return ''
  c.save()
  c.font='700 '+Math.round(15*scale)+'px "Barlow Condensed",sans-serif'
  c.textBaseline='middle'
  c.textAlign='left'
  for(const [lane,n] of [[row.lane,2],[row.from,0]]){
    const [x,z]=anchors[lane],text=(es?'Rival':'Enemy')+' ×'+n
    const width=c.measureText(text).width+32*scale
    c.save()
    c.translate(at(x)-width/2,at(z))
    c.strokeStyle=c.fillStyle=n?'#ffb28c':'#e0bfa8'
    c.fillRect(0,-11*scale,width,22*scale)
    c.fillStyle='#211c21'
    c.fillRect(1,1-11*scale,width-2,22*scale-2)
    c.fillStyle=c.strokeStyle
    c.fillText(text,24*scale,0)
    c.scale(scale,scale)
    c.fillRect(6,-3,13,5)
    for(const x of [6,11,16])c.fillRect(x,-6,3,3)
    for(const x of [9,16]){
      c.beginPath();c.arc(x,4,1.8,0,Math.PI*2);c.fill()
    }
    c.restore()
  }
  c.restore()
  return (es?'Asedio rival':'Enemy siege')+' · '+laneLabel(row.lane,es)+' ×2 · '+laneLabel(row.from,es)+' ×0'
}
