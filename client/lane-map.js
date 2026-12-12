import {pushText,showRenewal} from './push-window.js'
import { LANES, BUILDINGS, laneAt } from '../game/map.js'

export const laneNames = ['top', 'mid', 'bottom']
// Roads stay walkable on the full map. Only the lanes in the current match
// can host waves, orders and automatic runs. Keep normal tie-break orders.
const midOnly = ['mid']
export const orderLanes = (state, defaults = laneNames) => state?.singleLane === true ? midOnly : defaults
const labels = {en:['Top','Mid','Bottom'], es:['Superior','Central','Inferior']}
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
export const laneLabel = (lane, es) => labels[es ? 'es' : 'en'][laneNames.indexOf(lane)]
export const teamInk = ['#69ecc5','#ff826d']

// All paths start at Radiant. Project the two asymmetric wave routes and both
// teams' towers onto the same path so the scale stays fixed as units advance.
const roads = Object.fromEntries(laneNames.map(lane => {
  let length = 0
  const path = LANES[lane], segments = []
  for (let i = 1; i < path.length; i++) {
    const a = path[i-1], b = path[i], dx = b.x-a.x, dz = b.z-a.z, d = Math.hypot(dx, dz)
    if (!d) continue
    segments.push({x:a.x, z:a.z, dx:dx/d, dz:dz/d, distance:length, length:d})
    length += d
  }
  return [lane,{segments, path, length}]
}))

export function projectLane(lane, x, z) {
  let best = Infinity, distance = 0
  for (const s of roads[lane].segments) {
    const dx = x-s.x, dz = z-s.z
    const along = clamp(dx*s.dx + dz*s.dz, 0, s.length)
    const offset2 = (dx-along*s.dx)**2 + (dz-along*s.dz)**2
    if (offset2 < best) { best = offset2; distance = s.distance+along }
  }
  return {distance, offset2:best}
}

const towers = new Map(BUILDINGS.filter(s => s.type==='tower' && s.tier<=3).map(s =>
  [s.id,projectLane(s.lane,s.x,s.z).distance]))

// Control is a visual estimate based only on the public tower line. It never
// substitutes a predicted location for a wave hidden from this recipient.
export function laneReport(state, team, observer = false) {
  const names = orderLanes(state)
  const rows = names.map(lane => {
    const road = roads[lane]
    const standing = [null,null], edges = [0,road.length]
    let defend = false
    for (const s of state.structures ?? []) {
      if (s.lane !== lane || !(s.hp > 0)) continue
      if (s.team === team && s.shieldOpen) defend = true
      if (!towers.has(s.id) || s.type !== 'tower' || s.tier>3) continue
      if (!standing[s.team] || standing[s.team].tier > s.tier) {
        standing[s.team] = s
        edges[s.team] = towers.get(s.id)
      }
    }
    const split = (edges[0]+edges[1])*.5
    return {lane,road,standing,edges,split,defend,fronts:[null,null]}
  })
  function wave(row) {
    if (!(row.team===0 || row.team===1) || !Number.isFinite(row.x) || !Number.isFinite(row.z)) return
    const lane = rows[names.indexOf(row.lane)]
    if (!lane) return
    const {distance} = projectLane(lane.lane,row.x,row.z)
    const prior = lane.fronts[row.team]
    if (!prior || (row.team===0 ? distance>prior.distance : distance<prior.distance))
      lane.fronts[row.team] = {x:row.x,z:row.z,distance,team:row.team}
  }
  for (const unit of state.creeps ?? []) if (unit.hp>0 && (observer || unit.team===team)) wave(unit)
  if (!observer) for (const row of state.waveFronts ?? [])
    if (row.team!==team && row.ends>state.time && !(row.at>state.time)) wave(row)
  return rows
}

export function activeOrder(state, team) {
  const call=state.squadCall
  const order = state.squadOrder
  if (call && state.phase==='live' && !state.paused && !state.result && call.until>state.time &&
      Number.isFinite(call.x) && Number.isFinite(call.z) && orderLanes(state).includes(call.lane) &&
      ['push','defend'].includes(call.kind) && state.players?.some(p=>p.team===team && p.id===call.actor)) {
    // A bot task can be replaced or end sooner. Only combine replies and
    // bot commitments that still refer to exactly the same live call.
    const same=order?.actor===call.actor && order.kind===call.kind && order.lane===call.lane && order.until===call.until
    return showRenewal({...call,members:same?order.members:[],...(same&&order.push?{push:order.push}:{})},state,team)
  }
  if (!order || !Array.isArray(order.members) || !order.members.length || state.phase!=='live' || state.result || !(order.until>state.time) ||
      !Number.isFinite(order.x) || !Number.isFinite(order.z) ||
      (state.singleLane && order.lane && order.lane!=='mid') ||
      !['push','defend','group','contact'].includes(order.kind) ||
      (order.team !== undefined && order.team !== team)) return null
  if (order.actor && !state.players?.some(p=>p.team===team && p.id===order.actor)) return null
  return showRenewal(order,state,team)
}

// Guard slots stand five metres from the occupied centre. Retire the
// travel hints inside the arrival margin while keeping the call and roster.
export function atHomePost(order,owner){
  return !!order?.home&&Math.hypot(order.x-owner.x,order.z-owner.z)<7
}

export function homeText(order,es){
  if(order.kind!=='defend'||!order.home)return null
  const label=(es?{barracks:'Defiende cuartel',inner:'Defiende torre interior',ancient:'Defiende el Ancestro'}:
    {barracks:'Guard barracks',inner:'Guard inner tower',ancient:'Guard Ancient'})[order.home.target]
  return label?label+' · '+laneLabel(order.lane,es):null
}

export function orderText(order, es) {
  if(order.rally)return (es?'Oleada ':'Wave ')+order.rally+' · '+laneLabel(order.lane,es)
  const push=homeText(order,es)||pushText(order,es)
  if(push)return push
  const verb = (es ? {defend:'Defender',push:'Avanzar',group:'Reagruparse',contact:'Contacto'} :
    {defend:'Defend',push:'Push',group:'Group up',contact:'Contact'})[order.kind]
  return verb + (laneNames.includes(order.lane) ? ' · '+laneLabel(order.lane,es) : '')
}

// Lane wash crosses the woods as towers fall. Cache the projection (geography)
// separately from ownership. Re-colour a single small tile only on tower loss.
let samples, territory
const cells = 100
export function drawTerritory(c, size, world, rows) {
  if (!samples) {
    samples = []
    for (let j=0; j<cells; j++) for (let i=0; i<cells; i++) {
      const x = world((i+.5)/cells), z = world((j+.5)/cells)
      const nearest = laneNames.map(lane=>projectLane(lane,x,z))
      const weight = nearest.map(p=>1/(180+p.offset2))
      const total = weight[0]+weight[1]+weight[2]
      samples.push(nearest.map(({distance},i)=>({distance,weight:weight[i]/total})))
    }
  }
  const key = rows.map(r=>r.split).join('/')
  if (territory?.key !== key) {
    // Samples are always in map order. A one-lane match keeps only Mid's
    // weight, fading the wash on the unclaimed flanks.
    const indices=rows.map(r=>laneNames.indexOf(r.lane))
    const canvas = document.createElement('canvas')
    canvas.width=canvas.height=cells
    const ctx = canvas.getContext('2d'), pixels = ctx.createImageData(cells,cells)
    let offset=0
    for (const sample of samples) {
      let strength=0
      for (let i=0; i<rows.length; i++) {
        const p=sample[indices[i]]
        strength += p.weight*clamp((rows[i].split-p.distance)/19,-1,1)
      }
      const radiant = strength>=0
      pixels.data[offset++]=radiant?20:215
      pixels.data[offset++]=radiant?158:67
      pixels.data[offset++]=radiant?117:52
      pixels.data[offset++]=Math.round(Math.abs(strength)*54)
    }
    ctx.putImageData(pixels,0,0)
    territory={key,canvas}
  }
  c.drawImage(territory.canvas,0,0,size,size)
}

export function drawLanes(c, at, rows, large) {
  c.save()
  c.lineJoin = c.lineCap = 'round'
  for (const {road,split} of rows) {
    for (const team of [0,1]) {
      const start = team===0 ? 0 : split+1, end = team===0 ? split-1 : road.length
      const first = laneAt(road.path,start), last = laneAt(road.path,end)
      c.beginPath()
      c.moveTo(at(first.x),at(first.z))
      for (const s of road.segments) if (s.distance>start && s.distance<end) c.lineTo(at(s.x),at(s.z))
      c.lineTo(at(last.x),at(last.z))
      c.strokeStyle = teamInk[team]
      c.globalAlpha = .17
      c.lineWidth = large ? 17 : 8
      c.stroke()
      c.globalAlpha = .78
      c.lineWidth = large ? 4.5 : 2.6
      c.stroke()
    }
  }
  c.restore()
}

export function drawWaveTips(c, at, rows, large) {
  c.save()
  c.lineJoin='round'
  for (const {road,fronts} of rows) {
    for (const front of fronts) {
      if (!front) continue
      const {team,distance} = front
      const before = laneAt(road.path,distance-3), after = laneAt(road.path,distance+3)
      const r = large ? 6 : 3.3
      c.save()
      c.translate(at(front.x),at(front.z))
      c.rotate(Math.atan2(after.z-before.z,after.x-before.x) + team*Math.PI)
      c.lineCap='square'
      c.beginPath()
      for (const offset of [-.86,.12]) {
        c.moveTo(r*offset, -r*.73)
        c.lineTo(r*(offset+.68),0)
        c.lineTo(r*offset, r*.73)
      }
      c.strokeStyle='#08161f'; c.lineWidth=large?6:3.8; c.stroke()
      c.strokeStyle=teamInk[team]; c.lineWidth=large?2.5:1.8; c.stroke()
      c.restore()
    }
  }
  c.restore()
}

export function drawOrder(c, at, state, me, order, large) {
  if (!order) return
  const x = at(order.x), y = at(order.z), radius = large ? 17 : 9
  const color = order.kind==='defend' ? '#ffd186' : '#9fe1ff'
  c.save()
  c.lineWidth = large ? 2.1 : 1.35
  c.strokeStyle = color
  c.setLineDash(large ? [5,5] : [3,3])
  c.lineDashOffset = -(state.time*9)%50
  c.globalAlpha = .82
  c.beginPath()
  // These dashes link confirmed responders, never imply a traversable route.
  for (const p of state.players ?? []) {
    if (p.team!==me.team || !(p.bot ? order.members?.includes(p.id) : order.joined?.includes(p.id)||order.rally&&order.actor===p.id) || !(p.hp>0) ||
        !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue
    c.moveTo(at(p.x),at(p.z)); c.lineTo(x,y)
  }
  c.stroke()
  c.setLineDash([])
  c.globalAlpha=1
  c.beginPath()
  for (let i=0;i<4;i++) {
    const a = Math.PI*i/2
    c.moveTo(x+Math.cos(a-.47)*radius,y+Math.sin(a-.47)*radius)
    c.arc(x,y,radius,a-.47,a+.47)
  }
  c.strokeStyle='#091422';c.lineWidth=large?6:4;c.stroke()
  c.strokeStyle=color;c.lineWidth=large?3.2:2;c.stroke()
  c.restore()
}
