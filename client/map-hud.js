import {drawBell} from './river-bell.js'
import {CAMP_BANNER_WAVES} from '../game/camp-banner.js'
import {drawSiegeAllocation} from './siege-map.js'
import {activeTeamPing} from './siege-signal.js'
import { laneDanger, dangerText, drawMapDanger } from './map-danger.js'
import { drawTeamVision } from './map-vision.js'
import { laneReport, activeOrder, orderText, drawTerritory, drawLanes, drawWaveTips, drawOrder, teamInk, projectLane } from './lane-map.js'
import { drawWatcherMarks } from './watcher-guidance.js'
import { COURTYARD_RADIUS } from './armory-navigation.js'
import { FOUNTAIN_BUY_RADIUS } from './armory-savings.js'
import {DEFENDER_GATES} from '../game/map.js';
import {
  LANES,
  BUILDINGS,
  laneAt,
  LANE_PATHS,
  LIMIT,
  FOUNTAINS,
  SOCKETS,
  PATHS,
  OBSTACLES,
  LANDMARKS,
  riverDistance,
  locationName,
  heightAt,
} from '../game/map.js'
import { armedMapSites, drawArmedMapSites, syncMapFuseTimers } from './armed-map.js'
import { defenseAssignment, homeDefense } from './home-defense.js'
import { rotationOptions } from './lesson-guide.js'
import { tourLeg } from './lesson-marker.js'
import { roshanRouteText } from './roshan-route.js'
import { primingChasm, chasmReadout } from './chasm-warning.js'

const caches = new Map()
const sideColors = teamInk
const world = f => (f - .5) * LIMIT * 2 / .93
function projection(size) {
  const pad = size * 0.035,
    scale = (size - 2 * pad) / (LIMIT * 2)
  return (n) => pad + (n + LIMIT) * scale
}
export function drawPendingHornWaves(c, at, large, waves) {
  for (const [team, lanes] of waves.entries()) {
    for (const lane of lanes) {
      // The common lane paths converge at the Ancient. Each wave starts on its own registered route.
      const origin = LANE_PATHS[team][lane][0]
      const x = at(origin.x), z = at(origin.z), r = large ? 9 : 4.5
      c.strokeStyle = sideColors[team]
      c.fillStyle = '#e5bf6a'
      c.lineWidth = 1.6
      c.beginPath()
      c.moveTo(x, z)
      c.lineTo(x, z - r)
      c.stroke()
      c.beginPath()
      c.moveTo(x, z - r)
      c.lineTo(x + r, z - r * 0.75)
      c.lineTo(x, z - r * 0.4)
      c.fill()
    }
  }
}

const laneSpanish = {top:'Carril superior', mid:'Carril central', bottom:'Carril inferior'}
const runeSpanish = {water:'Agua', haste:'Prisa', regeneration:'Regeneración', illusion:'Ilusión'}
const siteSpanish = {gate:'Puerta', pit:'Foso', chasm:'Sima del Tormentor', shop:'Tienda'}

function mapLandmarkLabel(site, es) {
  if (!es) return site.name.replace(' river', '').toUpperCase()
  const side = site.side === 'top' ? 'norte' : 'sur'
  const ordinal = site.name.match(/ \d+$/)?.[0] ?? ''
  return (siteSpanish[site.kind] + ' ' + side + ordinal).toUpperCase()
}

// Survey geometry is static. Only an explicitly destroyed tower in this
// recipient's current public structure rows enables its route mark.
const towerRoads = new Map()
for (const tower of BUILDINGS) {
  if (tower.type !== 'tower' || tower.tier > 3 || !LANES[tower.lane]) continue
  const path = LANES[tower.lane]
  const {distance:center} = projectLane(tower.lane, tower.x, tower.z)
  const road = []
  for (let d = -20; d <= 20; d += 2) road.push(laneAt(path, center + d))
  towerRoads.set(tower.id, {mini: road, big: road.slice(6, -6)})
}

function drawFallenTowers(c, at, towers, large, scale, es, size) {
  if (!towers.length) return
  c.save()
  c.lineCap = 'round'
  for (const tower of towers) {
    const roads = towerRoads.get(tower.id)
    const road = large ? roads.big : roads.mini
    c.beginPath()
    road.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](at(p.x), at(p.z)))
    c.setLineDash([])
    c.strokeStyle = '#191d20'
    c.lineWidth = large ? 6 : 7
    c.stroke()
    c.setLineDash(large ? [6, 4] : [7, 4])
    c.strokeStyle = sideColors[tower.team]
    c.lineWidth = large ? 3 : 4
    c.stroke()
  }
  c.setLineDash([])
  for (const tower of towers) {
    const x = at(tower.x), z = at(tower.z), arm = large ? 4.5 : 4.7
    if (!large) {
      // At the compact HUD scale each backing pixel occupies only half a CSS pixel.
      c.beginPath()
      c.arc(x, z, 8.7, 0, 2 * Math.PI)
      c.fillStyle = '#181d20'; c.fill()
      c.strokeStyle = sideColors[tower.team]; c.lineWidth = 2; c.stroke()
    }
    c.beginPath()
    c.moveTo(x - arm, z - arm); c.lineTo(x + arm, z + arm)
    c.moveTo(x + arm, z - arm); c.lineTo(x - arm, z + arm)
    c.strokeStyle = '#191d20'; c.lineWidth = large ? 5 : 4.5; c.stroke()
    c.strokeStyle = large ? sideColors[tower.team] : '#fff2cc'; c.lineWidth = large ? 2.6 : 3; c.stroke()
  }
  if (large) {
    const label = es ? '×  Torre caída' : '×  Fallen tower'
    const font = 15 * scale
    c.font = '600 ' + font + 'px sans-serif'
    const w = c.measureText(label).width
    c.textAlign = 'left'
    c.fillStyle = '#171e20'
    // The upper left holds the public Top siege allocation. Keep its count
    // readable when the first tower falls during a response window.
    const top=size-font-12
    c.fillRect(5, top, w + 12, font + 7)
    c.fillStyle = '#efe6d4'
    c.fillText(label, 11, top + font + 2)
  }
  c.restore()
}

function drawDefensePair(c, at, pair, large, scale, es) {
  // Draw matching shields outside the two marks. Short stems end underneath
  // the original wedge and square, even beside the other inner tower.
  const allySide = pair.ally.x < pair.tower.x ? -1 : 1
  const arm = large ? 11 : 7.5
  const r = large ? 6 : 5
  c.save()
  c.lineJoin = 'round'
  for (const [row, side, vertical] of [[pair.tower, -allySide, 1], [pair.ally, allySide, -1]]) {
    const x = at(row.x), z = at(row.z), cx = x + side * arm, cz = z + vertical * (arm + r)
    c.beginPath()
    c.moveTo(x, z)
    c.lineTo(cx, cz - vertical * r)
    c.strokeStyle = '#102629'; c.lineWidth = 4; c.stroke()
    c.strokeStyle = '#82f6df'; c.lineWidth = 2; c.stroke()
    c.beginPath()
    c.moveTo(cx - r, cz - r)
    c.lineTo(cx + r, cz - r)
    c.lineTo(cx + r, cz)
    c.lineTo(cx, cz + r)
    c.lineTo(cx - r, cz)
    c.closePath()
    c.fillStyle = '#82f6df'; c.fill()
    c.strokeStyle = '#102629'; c.lineWidth = 1.8; c.stroke()
    if (large && row === pair.ally) {
      const text = pair.name + (es ? ' · Defiende T' : ' · Defending T') + pair.tower.tier
      c.font = '600 ' + Math.round(13 * scale) + 'px sans-serif'
      const width = c.measureText(text).width
      const fits = side < 0 ? cx - r - 4 - width >= 2 : cx + r + 4 + width <= c.canvas.width - 2
      const labelSide = fits ? side : -side
      const tx = cx + labelSide * (r + 4)
      c.textAlign = labelSide < 0 ? 'right' : 'left'
      c.strokeStyle = '#102629'; c.lineWidth = 3
      c.strokeText(text, tx, cz - r - 3)
      c.fillStyle = '#c1fff3'; c.fillText(text, tx, cz - r - 3)
    }
  }
  c.restore()
}

const outerTowers = BUILDINGS.filter(s => s.type === 'tower' && s.tier === 1)

function pressureTower(state, me, observer, pressure) {
  if (!pressure || typeof pressure.text !== 'string' || !pressure.text.trim() || observer ||
      !me?.id || me.bot || !(me.hp > 0) || me.connected === false || state.observerId !== me.id ||
      !['regular','ancient-assault'].includes(state.variant) || !['practice','private','unranked'].includes(state.mode) ||
      state.phase !== 'live' || state.paused || state.result || state.lesson || state.range) return null
  const site = outerTowers.find(s => s.id === pressure.tower && s.lane === pressure.lane && s.team === me.team)
  if (!site || !state.players?.some(p => p.id === me.id && p.team === me.team && p.hp > 0 && !p.bot && p.connected !== false)) return null
  return state.structures?.find(s => s.id === site.id && s.type === 'tower' && s.tier === 1 &&
    s.team === site.team && s.lane === site.lane && s.hp > 0 && Number.isFinite(s.x) && Number.isFinite(s.z))
}

function drawOuterPressure(c, at, tower, large, scale, es, size) {
  const x = at(tower.x), z = at(tower.z), r = large ? 10 * scale : 9
  const y = z + (tower.team === 0 ? -1 : 1) * (r + 7)
  c.save()
  c.lineJoin = 'round'
  c.beginPath(); c.moveTo(x, z); c.lineTo(x, y)
  c.strokeStyle = '#211a14'; c.lineWidth = 4.5; c.stroke()
  c.strokeStyle = '#ffd170'; c.lineWidth = 2; c.stroke()
  c.beginPath()
  c.moveTo(x, y - r); c.lineTo(x + r, y + r * .72); c.lineTo(x - r, y + r * .72); c.closePath()
  c.fillStyle = '#ffd170'; c.fill()
  c.strokeStyle = '#211a14'; c.lineWidth = 2.3; c.stroke()
  c.fillStyle = '#211a14'
  c.fillRect(x - r * .15, y - r * .37, r * .3, r * .53)
  c.fillRect(x - r * .15, y + r * .31, r * .3, r * .24)

  // The strip stays above the tower grid, with the fallen-tower key at the opposite edge.
  const lane = es ? laneSpanish[tower.lane].split(' ')[1] : tower.lane
  const label = lane.toUpperCase() + ' T1', font = large ? Math.round(15 * scale) : 17
  c.font = 'bold ' + font + 'px sans-serif'
  const width = c.measureText(label).width
  c.textAlign = 'right'
  c.fillStyle = '#211a14'; c.fillRect(size - 12 - width, 3, width + 9, font + 5)
  c.fillStyle = '#ffd170'; c.fillText(label, size - 7, font + 3)
  c.restore()
}

function drawCampFlag(c,x,z,tier){
  // The static flag marks a public clearing, never whether it is occupied.
  const scale=.75+CAMP_BANNER_WAVES[tier]*.11
  c.save()
  c.translate(x,z)
  c.scale(scale,scale)
  c.beginPath()
  c.moveTo(-4,7);c.lineTo(-4,-7);c.lineTo(7,-7);c.lineTo(4,-3);c.lineTo(7,1);c.lineTo(-4,1)
  c.lineJoin='round'
  c.lineWidth=3.5;c.strokeStyle='#161317';c.stroke()
  c.fillStyle='#f6c36e';c.fill()
  c.fillStyle='#ffe3a3';c.fillRect(-5,-7,2,14)
  c.restore()
}

function makeMap(size, large, textScale = 1, es = false, banners = false, singleLane = false) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  let c = canvas.getContext('2d')
  const at = projection(size)
  const pix = large ? 2 : 1
  // The static height/rivers layer has one colour per grid cell. Upload it as
  // one image so restoring the HUD doesn't issue thousands of canvas commands.
  const ground = document.createElement('canvas')
  ground.width = ground.height = Math.ceil(size / pix)
  const context = ground.getContext('2d'), raster = context.createImageData(ground.width, ground.height)
  let offset = 0
  for (let z = 0; z < size; z += pix) {
    for (let x = 0; x < size; x += pix) {
      const wx = world(x / size), wz = world(z / size)
      const bank = Math.abs(riverDistance(wx, wz))
      const h = heightAt(wx, wz)
      const slope = heightAt(wx+.55, wz+.55)-h
      const relief = Math.max(-9,Math.min(12,slope*9)) + Math.min(7,h)*1.7
      const grain = 2*Math.sin(wx*.63+wz*.2)+2*Math.cos(wz*.84-wx*.13)
      const fade = Math.min(1, Math.max(0, (Math.max(Math.abs(wx),Math.abs(wz))-95)/25))
      // Fine contour bands and a brighter bank separate walkable roads from
      // the darker woods on the large chart. This layer is cached once.
      const contour=large && h>.3 && h%1.5<.09 ? 9 : 0
      const light = relief + grain - fade*12 + contour
      const water = bank < 5.1, foam = Math.max(0,1-Math.abs(bank-4.9)/1.5)
      raster.data[offset++] = (water ? 23+grain : 29+light) + 35*foam
      raster.data[offset++] = (water ? 97+grain : 39+light) + 47*foam
      raster.data[offset++] = (water ? 129+grain : 49+light) + 43*foam
      raster.data[offset++] = 255
    }
  }
  context.putImageData(raster, 0, 0)
  c.imageSmoothingEnabled = true
  c.drawImage(ground, 0, 0, ground.width * pix, ground.height * pix)
  for (const o of OBSTACLES)
    if (o.type === 'tree' || o.type === 'rock') {
      c.beginPath()
      const r = size*(.005+((o.seed??3)%7)*.0006)
      const x = at(o.x), y = at(o.z)
      c.fillStyle = o.type === 'tree' ? '#060e19ab' : '#77919a61'
      c.arc(x, y, r, 0, 2*Math.PI)
      c.fill()
      if (large && o.type==='tree') {
        // Irregular crowns keep adjacent tree clusters distinguishable at
        // small sizes without adding symbols for any new game information.
        const angle=(x+y)*.17
        for(let j=0;j<4;j++){
          const a=angle+j*Math.PI/2
          c.beginPath()
          c.fillStyle=j<2?'#51736872':'#39544c8a'
          c.arc(x-r*.12+Math.cos(a)*r*.35,y-r*.21+Math.sin(a)*r*.35,r*.52,0,2*Math.PI)
          c.fill()
        }
        c.beginPath()
        c.arc(x-r*.28,y-r*.32,r*.5,Math.PI,Math.PI*1.7)
        c.lineWidth=.9;c.strokeStyle='#9cc4aa69';c.stroke()
      }
    }
  for (const route of PATHS) {
    c.beginPath()
    for (const [i, p] of route.points.entries()) c[i ? 'lineTo' : 'moveTo'](at(p.x), at(p.z))
    c.lineWidth = size * (route.kind === 'lane' ? 0.017 : 0.003)
    c.lineCap = 'round'
    c.strokeStyle = route.kind === 'lane' ? '#101620c4' : large?'#d4cbac64':'#d4cbac44'
    c.stroke()
    if (singleLane && large && route.kind === 'lane' && route.points !== LANES.mid) {
      c.lineWidth = 2.5
      c.strokeStyle = '#c6d5d080'
      c.stroke()
    }
  }
  c.strokeStyle = '#b4ccde0e'
  c.lineWidth = 1
  for (let i = 1; i < 8; i++) {
    c.beginPath()
    c.moveTo((i * size) / 8, 0)
    c.lineTo((i * size) / 8, size)
    c.moveTo(0, (i * size) / 8)
    c.lineTo(size, (i * size) / 8)
    c.stroke()
  }
  // Public landmarks remain readable over the changing exploration mask.
  const symbols = document.createElement('canvas')
  symbols.width = symbols.height = size
  c = symbols.getContext('2d')
  const labelBoxes = []
  function label(str, x, z, color, lane=false) {
    const height=Math.round((lane?18:15)*textScale)
    c.font = (lane?'700 ':'600 ') + height + 'px "Barlow Condensed",sans-serif'
    const half = c.measureText(str).width / 2 + 2
    const cx = Math.max(half + 2, Math.min(size - half - 2, at(x)))
    const cz = at(z)
    let baseline = cz
    for (const step of [0, -1, 1, -2, 2]) {
      const y = cz + step * (height+2)
      if (y < height || y > size-3) continue
      if (labelBoxes.every(box => cx + half < box.left || cx - half > box.right || y < box.top || y-height > box.bottom)) {
        baseline = y
        break
      }
    }
    labelBoxes.push({left:cx-half, right:cx+half, top:baseline-height, bottom:baseline})
    c.textAlign = 'center'
    c.strokeStyle = '#09131de8'
    c.lineJoin='round'
    c.lineWidth = lane ? 6 : 4
    c.strokeText(str, cx, baseline)
    c.fillStyle = color
    c.fillText(str, cx, baseline)
  }
  if (large) {
    // Reserve these before laying out the labels. A gate can appear earlier
    // than its neighbouring camp in the landmark list.
    if(banners)for(const lm of LANDMARKS){
      if(lm.kind!=='camp'&&lm.kind!=='bounty')continue
      const x=at(lm.x),z=at(lm.z)
      labelBoxes.push({left:x-8,right:x+10,top:z-10,bottom:z+10})
    }
    for (const g of DEFENDER_GATES){
      const x=at(g.middle.x),z=at(g.middle.z);
      c.save();c.translate(x,z);if(!g.alongX)c.rotate(Math.PI/2);
      c.strokeStyle=sideColors[g.team];c.lineWidth=2;c.strokeRect(-5,-2,10,4);c.restore();

    }
    for (const lm of LANDMARKS) {
      const x=at(lm.x),z=at(lm.z)
      if(lm.kind==='bounty'){
        // Two pale cartridges in a box mark a permanent supply plinth.
        c.fillStyle='#172a2e';c.fillRect(x-7,z-6,14,12)
        c.lineWidth=2;c.strokeStyle='#b0e7f2';c.strokeRect(x-7,z-6,14,12)
        c.fillStyle='#b0e7f2';c.fillRect(x-3.5,z-3,2,6);c.fillRect(x+1.5,z-3,2,6)
        label(es?(lm.side==='top'?'SUMINISTRO NORTE':'SUMINISTRO SUR'):(lm.side==='top'?'NORTH SUPPLY':'SOUTH SUPPLY'),lm.x,lm.z+12,'#c4f0f5')
      }else if(lm.kind==='shop'){
        c.beginPath();c.moveTo(x,z-6);c.lineTo(x+6,z+4);c.lineTo(x-6,z+4);c.closePath()
        c.fillStyle='#302d23';c.fill();c.lineWidth=2;c.strokeStyle='#d6c39b';c.stroke()

      }else if(lm.kind==='camp'){
        if(banners){drawCampFlag(c,x,z,lm.tier);continue}
        const r={small:2,medium:2.6,hard:3.2,ancient:3.8}[lm.tier]
        c.beginPath();c.arc(x,z,r,0,Math.PI*2)
        c.fillStyle='#ecd298';c.fill();c.strokeStyle='#211b18';c.lineWidth=1.25;c.stroke()
      }else{
        c.fillStyle='#d4caa4';c.fillRect(x-1,z-1,3,3)
        if(lm.kind==='gate')label(mapLandmarkLabel(lm, es),lm.x,lm.z+6,'#d6d9c8')
      }
    }
    for (const [l, [x, z]] of Object.entries({ top: [-72, -90], mid: [-10, -12], bottom: [68, 93] })) {
      if (singleLane && l !== 'mid') {
        const north = l === 'top'
        label(es ? (north?'FLANCO NORTE':'FLANCO SUR') : (north?'NORTH FLANK':'SOUTH FLANK'), x, z, '#bfcac9')
      } else label((es ? laneSpanish[l].toUpperCase() : l.toUpperCase() + ' LANE') +
        (l==='top'?(es?' · CAMPANAS':' · BELLS'):l==='bottom'?(es?' · GARZAS':' · HERONS'):''), x, z, '#ffdfa3',true)
    }
  }
  for (const [t, p] of SOCKETS.entries()) {
    c.save()
    c.translate(at(p.x), at(p.z))
    c.rotate(Math.PI / 4)
    c.strokeStyle = sideColors[t]
    c.lineWidth = 2
    c.strokeRect(-size * 0.016, -size * 0.016, size * 0.032, size * 0.032)
    c.restore()
  }
  return {terrain:canvas,symbols}
}
export function tacticalMap(canvas, state, me, large = false, observer = false, language = 'en', waypoint = null, showSchedule = true, pressure = null, lastLoss = null) {
  if (!canvas) return
  const es = language === 'es'
  if (canvas.lang !== language) canvas.lang = language
  const size = large ? 640 : 216,
    textScale = large && canvas.clientWidth > 0 && canvas.clientWidth < 500 ? 1.4 : 1,
    banners = large && !observer && state.variant==='ancient-assault',
    cacheKey = large ? 'big' + textScale + language + (banners?'flags':'') + (state.singleLane?'mid':'') : 'small'
  if (!caches.has(cacheKey)) caches.set(cacheKey, makeMap(size, large, textScale, es, banners, state.singleLane))
  if (canvas.width !== size) {
    canvas.width = canvas.height = size
  }
  const c = canvas.getContext('2d'),
    at = projection(size)
  const tiles=caches.get(cacheKey)
  c.drawImage(tiles.terrain, 0, 0)
  const lanes = laneReport(state, me.team, observer)
  const order = !observer && activeOrder(state,me.team)
  drawTerritory(c,size,world,lanes)
  drawLanes(c,at,lanes,large)
  drawTeamVision(c,size,state,me,observer)
  c.drawImage(tiles.symbols,0,0)
  // Keep live units, routes and objective icons above this personal
  // annotation. It has no hit region and does not change map commands.
  let personalLoss=''
  if(large&&!observer&&!state.delayed&&state.phase==='live'&&!state.result&&state.observerId===me.id&&me.hp>0&&
     Number.isFinite(lastLoss?.x)&&Number.isFinite(lastLoss.z)){
    const x=at(lastLoss.x),z=at(lastLoss.z),gold='#ffd378'
    c.save()
    c.beginPath();c.arc(x,z,10,0,Math.PI*2)
    c.lineWidth=6;c.strokeStyle='#071219';c.stroke()
    c.lineWidth=2.5;c.strokeStyle=gold;c.stroke()
    c.beginPath();c.arc(x,z,2.6,0,Math.PI*2);c.fillStyle=gold;c.fill()
    c.textAlign=x<size/2?'left':'right';c.textBaseline='middle'
    c.font='bold '+Math.round(15*textScale)+'px "Barlow Condensed",sans-serif'
    const tx=x+(x<size/2?15:-15),tz=z+(z<50?18:-17),label=es?'Tu última muerte':'Your last death'
    personalLoss=label+' · '+positionLabel({...lastLoss,team:me.team},language)
    c.lineWidth=4;c.strokeStyle='#071219';c.strokeText(label,tx,tz);c.fillText(label,tx,tz)
    c.restore()
  }
  drawWaveTips(c,at,lanes,large)
  const allocation=large&&!observer&&drawSiegeAllocation(c,at,state,me.team,textScale,es)
  const route=state.roshan
  const itinerary=showSchedule && roshanRouteText(route,language)
  const chasm=showSchedule && primingChasm(state),warning=chasmReadout(chasm,state.time,language)
  const armedSites = armedMapSites(state, language)
  const selected=waypoint&&!observer&&me.hp>0&&(!state.observerId||state.observerId===me.id)?waypoint:null
  const pressured = pressureTower(state, me, observer, pressure)
  if (pressured) drawOuterPressure(c, at, pressured, large, textScale, es, size)
  const danger = !observer && !pressured && !armedSites.length && !state.sockets?.some(s=>s.exposed) &&
    laneDanger(state,me,lanes)[0]
  const defending = defenseAssignment(state, me, observer)
  let defenseSummary = ''
  if (defending) {
    const {name, tower} = defending
    const side = ['Radiant', 'Dire'][tower.team]
    // Of each faction's two registered inner towers, inner-0 is farther west.
    const west = tower.id.endsWith('-0')
    const site = tower.tier === 4 ? (es ? (west ? 'torre interior oeste' : 'torre interior este') :
      (west ? 'west inner tower' : 'east inner tower')) : (es ? laneSpanish[tower.lane] : tower.lane)
    defenseSummary = es ? name + ' defiende ' + side + ' · ' + site + ' T' + tower.tier
      : name + ' defending ' + side + ' ' + site + ' T' + tower.tier
  }
  const atCamp = selected?.kind === 'camp' && selected.distance === 0
  const direction = atCamp ? (language === 'es' ? 'En el claro' : 'At the clearing') : selected && selected.distance + ' m ' + selected.bearing
  const title = large ? (es ? 'Mapa táctico' : 'Tactical map') : (es ? 'Minimapa' : 'Minimap')
  const legend = es
    ? 'Zona de compra en un radio de 7 m alrededor de tu fuente. Pedestales de suministros al norte y al sur. Las tiendas norte, sur, norte 2 y sur 2 son puntos de referencia.'
    : 'Own fountain buy zone within 7 m; North and South supply plinths; North shop, South shop, North shop 2 and South shop 2 are landmarks'
  const fallen = !observer && me?.id && state.observerId === me.id && state.phase === 'live' &&
      ['practice', 'private', 'unranked'].includes(state.mode)
    ? (state.structures || []).filter(s => s.type === 'tower' && (s.team === 0 || s.team === 1) &&
        s.hp === 0 && towerRoads.has(s.id))
    : []
  drawFallenTowers(c, at, fallen, large, textScale, es, size)
  let lossSummary = ''
  if (fallen.length) {
    const groups = new Map()
    for (const s of fallen) {
      const name = ['Radiant', 'Dire'][s.team] + ' ' + (es ? laneSpanish[s.lane] : s.lane)
      if (!groups.has(name)) groups.set(name, [])
      groups.get(name).push(s.tier)
    }
    lossSummary = (es ? 'Torres caídas: ' : 'Fallen towers: ') + [...groups].map(([name, tiers]) =>
      name + ' T' + tiers.sort((a, b) => a - b).join('/T')).join(', ')
  }
  const description=[title, allocation, danger && dangerText(danger,es), order && orderText(order,es), pressured && pressure.text, lossSummary, personalLoss, defenseSummary, selected&&((es?'Destino ':'Waypoint ')+selected.label+' · '+direction+(selected.stock?' · '+(selected.stockLabel??selected.stock):'')), large&&!observer&&legend, ...armedSites.map(site => site.readout), itinerary?.place,itinerary?.next,warning].filter(Boolean).join(' · ')
  const detailsId = canvas.getAttribute('aria-details')
  if (detailsId) syncMapFuseTimers(canvas.ownerDocument.getElementById(detailsId), armedSites)
  if(canvas.getAttribute('aria-label')!==description)canvas.setAttribute('aria-label',description)
  if(large&&!observer&&state.observerId===me.id){
    const home=FOUNTAINS[me.team],x=at(home.x),z=at(home.z),r=at(FOUNTAIN_BUY_RADIUS)-at(0)
    c.beginPath();c.arc(x,z,r,0,2*Math.PI);c.fillStyle='#eac56a25';c.fill()
    c.strokeStyle='#f3d78f';c.lineWidth=2.5;c.stroke()
    c.beginPath();c.arc(x,z,4,0,2*Math.PI);c.fillStyle='#ffe5a3';c.fill()
  }
  if (defending) drawDefensePair(c, at, defending, large, textScale, es)
  for (const s of state.structures || [])
    if (s.hp > 0) {
      const tower = s.type==='tower', x=at(s.x), y=at(s.z)
      // Shielded flank guards remain dangerous. Give them smaller symbols
      // than the scoring towers on both the field map and the minimap.
      const guard = state.singleLane && s.lane !== 'mid' && s.tier !== 4
      const r = tower && !guard ? (large ? 4.4 : 2.6) : (large ? 2.1 : 1.15)
      c.fillStyle = '#09101b'
      c.fillRect(x-r-1.5,y-r-1.5,2*r+3,2*r+3)
      c.fillStyle = sideColors[s.team]
      c.fillRect(x-r,y-r,r*2,r*2)
      if (s.shieldOpen) {
        c.lineWidth = large ? 2.5 : 1.6
        c.strokeStyle = '#ffdf88'
        c.strokeRect(x-r-2,y-r-2,2*r+4,2*r+4)
        if (tower) {
          const pulse=(state.time*1.06)%1
          c.globalAlpha=.85-.75*pulse
          c.beginPath(); c.arc(x,y,(large?11:6)*(1+pulse*.67),0,2*Math.PI); c.stroke()
          c.globalAlpha=1
        }
      }
      if (large && tower && s.maxHp>0 && s.hp<s.maxHp) {
        c.fillStyle='#06111c'; c.fillRect(x-12,y-14,24,6)
        c.fillStyle=sideColors[s.team]; c.fillRect(x-11,y-13,22*s.hp/s.maxHp,4)
      }
    }
  for (const unit of state.creeps || []) {
    if (unit.hp <= 0 || !Number.isFinite(unit.x) || (!observer && unit.team !== me.team)) continue
    c.fillStyle = sideColors[unit.team]
    c.globalAlpha = 0.65
    c.beginPath()
    c.arc(at(unit.x), at(unit.z), large ? 1.7 : 1, 0, 2 * Math.PI)
    c.fill()
    if(unit.bellEngine){
      c.save();c.globalAlpha=1;c.translate(at(unit.x),at(unit.z));c.rotate(Math.PI/4)
      const r=large?5:3
      c.lineWidth=2;c.strokeStyle='#2a1e12';c.fillStyle='#ffce69'
      c.fillRect(-r,-r,r*2,r*2);c.strokeRect(-r,-r,r*2,r*2);c.restore()
    }
  }
  c.globalAlpha = 1
  // Paint the friendly crown last so an overlapping rank cannot obscure it.
  for(const unit of state.creeps || []){
    if(!unit.vanguard || !(unit.hp>0) || !Number.isFinite(unit.x) || !Number.isFinite(unit.z) ||
       (!observer&&unit.team!==me.team))continue
    const r=large?7:4.5
    c.save();c.translate(at(unit.x),at(unit.z))
    c.beginPath();c.moveTo(-r,-r*.6);c.lineTo(-r*.4,-r*.2);c.lineTo(0,-r)
    c.lineTo(r*.4,-r*.2);c.lineTo(r,-r*.6);c.lineTo(r*.73,r*.6);c.lineTo(-r*.73,r*.6);c.closePath()
    c.lineJoin='round';c.strokeStyle='#211922';c.lineWidth=large?4:3;c.stroke()
    c.fillStyle=sideColors[unit.team];c.fill();c.strokeStyle='#ffda79';c.lineWidth=large?1.9:1.2;c.stroke();c.restore()
  }
  if (!observer) {
    const wisdom = state.wisdomSnapshot
    if (wisdom && wisdom.ends > state.time) {
      c.save()
      c.strokeStyle = '#f2c7ff'; c.fillStyle = '#f2c7ff'; c.lineWidth = large ? 2.25 : 1.5
      c.globalAlpha = Math.min(1, wisdom.ends-state.time)
      const stamp = Math.floor(wisdom.at/60)+':'+String(Math.floor(wisdom.at)%60).padStart(2,'0')
      for (const [lane,segment] of Object.entries(wisdom.lanes)) {
        const point = Number.isInteger(segment) && LANES[lane]?.[segment]
        if (!point) continue
        const x = at(point.x), z = at(point.z), r = large ? 8 : 4
        c.beginPath(); c.moveTo(x,z-r); c.lineTo(x+r,z); c.lineTo(x,z+r); c.lineTo(x-r,z); c.closePath(); c.stroke()
        if (large) { c.font='600 13px "Barlow Condensed",sans-serif'; c.fillText((es?'SABIDURÍA ':'WISDOM ')+stamp,x+r+3,z-2) }
      }
      c.restore()
    }
  }
  const defense=observer?null:homeDefense(state,me)
  if(defense){
    const x=at(defense.target.x),z=at(defense.target.z),r=large?10:5
    c.save()
    c.strokeStyle='#ffdd89'
    c.lineWidth=large?3:2
    c.beginPath()
    c.arc(x,z,r,0,Math.PI*2)
    c.stroke()
    if(large){
      c.font='bold '+Math.round(13*textScale)+'px sans-serif';c.fillStyle='#ffe6a1';
      const left=x>size*.7;c.textAlign=left?'right':'left';
      c.fillText(es?'DEFIENDE':'DEFEND',x+(left?-1:1)*(r+3),z-4);
    }
    c.restore()
  }
  for (const m of state.marks || []) {
    if (!Number.isFinite(m.x) || !Number.isFinite(m.z)) continue
    const until = m.ends ?? m.expires ?? m.until ?? state.time,
      age = Math.max(0, 1.5 - (until - state.time))
    if (age >= 1.5) continue
    c.globalAlpha = Math.max(0.15, 1 - age / 1.5)
    c.fillStyle = sideColors[1-me.team] ?? '#efab84'
    c.beginPath()
    c.arc(at(m.x), at(m.z), large ? 5 : 3, 0, 2 * Math.PI)
    c.strokeStyle='#0b1622'; c.lineWidth=3; c.stroke()
    c.fill()
    if (large) {
      c.font = '13px "Barlow Condensed"'
      c.fillText(age.toFixed(1) + 's', at(m.x) + 5, at(m.z) - 5)
    }
  }
  c.globalAlpha = 1
  const choices = rotationOptions(state, me)
  for (const choice of choices) {
    c.save()
    c.strokeStyle = c.fillStyle = choice.color
    c.lineWidth = large ? 3 : 1.7
    c.setLineDash(large ? [5, 3] : [2, 2])
    c.beginPath()
    for (const [i, p] of choice.route.entries()) c[i ? 'lineTo' : 'moveTo'](at(p.x), at(p.z))
    c.stroke()
    c.setLineDash([])
    const x = at(choice.point.x), z = at(choice.point.z), r = large ? 7 : 4
    c.save()
    c.translate(x, z)
    if (choice.symbol === '◇') c.rotate(Math.PI / 4)
    c.fillStyle = '#11211c'
    c.fillRect(-r, -r, 2*r, 2*r)
    c.strokeRect(-r, -r, 2*r, 2*r)
    c.restore()
    if (large) {
      c.textAlign = 'center'
      c.font = 'bold '+Math.round(14*textScale)+'px "Barlow Condensed",sans-serif'
      c.lineWidth = 4
      c.strokeStyle = '#10201a'
      const label=es?(choice.symbol==='◇'?'FOSO DE ROSHAN':'TORRE CENTRAL'):choice.name.toUpperCase()
      c.strokeText(label, x, z - r - 5)
      c.fillText(label, x, z - r - 5)
    }
    c.restore()
  }
  const goal = state.lesson?.goal
  if (goal) {
    c.save()
    if(state.mode==='tour'){
      const turns=tourLeg(state,me)
      c.beginPath()
      c.moveTo(at(me.x),at(me.z))
      for(const p of turns)c.lineTo(at(p.x),at(p.z))
      c.lineJoin='round'
      c.strokeStyle='#17202a'
      c.lineWidth=large?5:3
      c.stroke()
      c.setLineDash(large?[6,3]:[2,1])
      c.strokeStyle='#ffda82'
      c.lineWidth=large?3:1.6
      c.stroke()
      c.setLineDash([])
      const end=turns.at(-1)
      if(turns.length>1){
        c.save()
        c.translate(at(end.x),at(end.z))
        c.rotate(Math.PI/4)
        const r=large?6:3
        c.fillStyle='#ffe095';c.strokeStyle='#17202a';c.lineWidth=large?3:1.6
        c.fillRect(-r,-r,2*r,2*r);c.strokeRect(-r,-r,2*r,2*r)
        c.restore()
      }
    }
    c.strokeStyle = '#ffdd89'
    c.lineWidth = 2
    c.beginPath()
    c.arc(at(goal.x), at(goal.z), large ? 9 : 5, 0, Math.PI * 2)
    c.stroke()
    c.beginPath()
    c.arc(at(goal.x), at(goal.z), 1.6, 0, Math.PI * 2)
    c.fillStyle = '#ffdd89'
    c.fill()
    c.restore()
  }
  for (const f of state.field || [])
    if (f.kind === 'boss' && f.active !== false && f.state !== 'dead' && f.state !== 'dormant') {
      c.fillStyle = f.type === 'roshan' ? '#d5adf2' : '#f3ce70'
      const site = f.type==='roshan' && route && route.status!=='travel' && state.field.find(s=>s.type==='pit'&&s.side===route.pit)
      const x = at(site?site.x:f.x),
        z = at(site?site.z:f.z),
        r = f.type==='roshan'?(large?6:3.5):(large?4:2.2)
      c.beginPath()
      c.moveTo(x, z - r)
      c.lineTo(x + r, z)
      c.lineTo(x, z + r)
      c.lineTo(x - r, z)
      c.closePath()
      c.fill()
      const labeledPit = f.type==='roshan' && choices.some(choice=>choice.symbol==='◇'&&Math.hypot(f.x-choice.point.x,f.z-choice.point.z)<6)
      if (large && !labeledPit) {
        c.save()
        c.font = '600 '+Math.round(13*textScale)+'px "Barlow Condensed",sans-serif'
        const text = f.type.toUpperCase()
        const right = x + 7 + c.measureText(text).width > size - 3
        c.textAlign = right ? 'right' : 'left'
        const labelX = x + (right ? -7 : 7), labelY = z - 11 * textScale
        c.strokeStyle = '#152018'
        c.lineWidth = 3
        c.strokeText(text, labelX, labelY)
        c.fillText(text, labelX, labelY)
        c.restore()
      }
    }
  const nextPit=showSchedule && (route?.destination||route?.nextPit)
  const upcoming=nextPit && state.field.find(f=>f.type==='pit'&&f.side===nextPit)
  if(upcoming){
    const x=at(upcoming.x),z=at(upcoming.z),r=large?10:5
    c.save()
    c.strokeStyle='#e3bafa';c.lineWidth=large?2.6:1.7
    c.setLineDash(large?[5,3]:[3,2])
    c.beginPath();c.arc(x,z,r,0,Math.PI*2);c.stroke()
    c.setLineDash([])
    c.beginPath();c.moveTo(x-r*.35,z-r*.45);c.lineTo(x+r*.25,z);c.lineTo(x-r*.35,z+r*.45);c.stroke()
    c.restore()
  }
  for (const f of state.field || []) {
    const preview = f.type === 'rune' && f.previewAt > state.time
    const arrival = f.type === 'gate' && f.flareUntil > state.time
    const reform = f.type === 'reform' && f.expires > state.time
    if (!preview && !arrival && !reform) continue
    const x = at(f.x), z = at(f.z), r = large ? 7 : 3.5
    c.strokeStyle = preview ? '#9bdaee' : reform ? '#ffe093' : '#d6bdff'
    c.lineWidth = large ? 2 : 1.3
    c.beginPath()
    c.arc(x, z, r, 0, Math.PI * 2)
    c.stroke()
    if (large) {
      c.fillStyle = c.strokeStyle
      c.font = '600 13px "Barlow Condensed",sans-serif'
      const message = preview ? (es ? runeSpanish[f.preview] ?? f.preview : f.preview).toUpperCase() + ' ' + Math.ceil(f.previewAt-state.time) + 's'
        : reform ? (es ? 'REAPARECIENDO' : 'REFORMING') : (es ? 'LLEGADA POR LA PUERTA' : 'GATE ARRIVAL')
      c.fillText(message, x+r+3, z+2)
    }
  }
  if(chasm){
    const x=at(chasm.x),z=at(chasm.z),r=large?8:4
    c.save()
    c.lineWidth=large?3:1.5;c.strokeStyle='#ffd477';c.fillStyle='#382911'
    c.beginPath();c.arc(x,z,r,0,Math.PI*2);c.fill();c.stroke()
    c.beginPath();c.arc(x,z,r*.45,0,Math.PI*2);c.stroke()
    if(large){
      c.font='600 14px "Barlow Condensed",sans-serif'
      const left=x>size/2
      c.textAlign=left?'right':'left'
      const tx=x+(left?-1:1)*(r+4)
      c.lineWidth=3;c.strokeStyle='#172018';c.strokeText(warning,tx,z+4)
      c.fillStyle='#ffe5ae';c.fillText(warning,tx,z+4)
    }
    c.restore()
  }
  drawPendingHornWaves(c, at, large, state.waveAmplifiers || [])
  for (const lane of ['top','mid','bottom']) {
    const plans=(state.lanePlans??[]).filter(p=>p.lane===lane&&p.team===me.team)
    if(!plans.length)continue
    const {x,z}=plans[0], px=at(x),pz=at(z),r=large?8:4
    c.save();c.strokeStyle='#d4edff';c.fillStyle='#153247';c.lineWidth=large?2.5:1.5
    c.beginPath();c.moveTo(px,pz-r);c.lineTo(px+r,pz);c.lineTo(px,pz+r);c.lineTo(px-r,pz);c.closePath();c.fill();c.stroke()
    if(large){
      c.fillStyle='#e0f4ff';c.strokeStyle='#10231e';c.lineWidth=4;c.font='600 13px "Barlow Condensed",sans-serif'
      const label=(es?laneSpanish[lane]:lane).toUpperCase()+' · '+plans.length
      c.strokeText(label,px+r+3,pz-3);c.fillText(label,px+r+3,pz-3)
    }
    c.restore()
  }
  for (const e of state.events || [])
    if (
      activeTeamPing(state,me.team,e) &&
      Number.isFinite(e.x)
    ) {
      c.strokeStyle = '#ffe7a1'
      c.lineWidth = 2
      c.beginPath()
      c.arc(at(e.x), at(e.z), large ? 9 : 5, 0, 2 * Math.PI)
      c.stroke()
    }
  if(selected && !atCamp){
    c.save();c.lineJoin='round';c.lineCap='round'
    c.beginPath();c.moveTo(at(me.x),at(me.z))
    for(const p of selected.points)c.lineTo(at(p.x),at(p.z))
    c.strokeStyle='#142327';c.lineWidth=large?5:3.5;c.stroke()
    c.strokeStyle='#b0e7f2';c.lineWidth=large?2.25:1.6;c.setLineDash(large?[6,4]:[3,2]);c.stroke();c.setLineDash([])
    const x=at(selected.destination.x),z=at(selected.destination.z),r=large?7:4
    c.beginPath();c.moveTo(x,z-r);c.lineTo(x+r,z);c.lineTo(x,z+r);c.lineTo(x-r,z);c.closePath()
    c.fillStyle='#142327';c.fill();c.stroke()
    if(large){
      c.font='600 15px "Barlow Condensed",sans-serif';c.textAlign=x>size/2?'right':'left'
      const tx=x+(x>size/2?-1:1)*(r+3)
      c.lineWidth=4;c.strokeStyle='#142327';c.strokeText(selected.label,tx,z+4);c.fillStyle='#d3f2fb';c.fillText(selected.label,tx,z+4)
    }
    c.restore()
  }
  drawWatcherMarks(c,at,large,state,me,es?'es':'en',textScale)
  drawOrder(c,at,state,me,order,large)
  drawBell(c,at,state,large)
  // Keep the selected hero on top at spawn and when several heroes gather.
  for (const selectedHero of [false,true]) for (const p of state.players || []) {
    if ((p.id===me.id)!==selectedHero || !Number.isFinite(p.x) || !Number.isFinite(p.z) ||
        !(p.hp>0) || (!observer && p.team!==me.team)) continue
    const r = (large ? 7 : 3.6) * (selectedHero ? 1.36 : 1)
    c.save()
    c.translate(at(p.x),at(p.z)); c.rotate(p.yaw || 0)
    if (selectedHero) {
      c.fillStyle = '#ffec9d48'
      c.beginPath(); c.moveTo(0,0); c.arc(0,0,r*4,-2.18,-.96); c.closePath(); c.fill()
      c.strokeStyle='#fff1b0'; c.lineWidth=large?2:1.25
      c.beginPath(); c.arc(0,0,r*1.7,0,Math.PI*2); c.stroke()
    }
    c.beginPath()
    c.moveTo(0,-r*1.6);c.lineTo(r,r);c.lineTo(0,r*.65);c.lineTo(-r,r);c.closePath()
    c.strokeStyle='#08111d'; c.lineWidth=large?4:2.5; c.lineJoin='round'; c.stroke()
    c.fillStyle=selectedHero?'#fff3bf':sideColors[p.team]; c.fill()
    c.restore()
  }
  if (danger) drawMapDanger(c,at,danger,large,es,size,textScale)
  if (armedSites.length) drawArmedMapSites(c, at, armedSites, large, size, canvas.clientWidth)
}
const positionSpanish = {
  'North river rune':'Runa norte del río', 'South river rune':'Runa sur del río',
  'Top lane':'Carril superior', 'Mid lane':'Carril central', 'Bottom lane':'Carril inferior',
  'Radiant jungle':'Jungla Radiant', 'Dire jungle':'Jungla Dire', 'River crossing':'Cruce del río',
  'Radiant citadel':'Ciudadela Radiant', 'Dire citadel':'Ciudadela Dire',
  'Fountain':'Fuente', 'Fountain courtyard':'Patio de la fuente',
  'Enemy fountain':'Fuente enemiga', 'Enemy fountain courtyard':'Patio de la fuente enemiga',
  'Defender’s Gate · Allied passage':'Puerta del defensor · Paso aliado',
  'Defender’s Gate · Enemy barrier':'Puerta del defensor · Barrera enemiga',
}
export function positionLabel(me, language = 'en') {
  const name = positionName(me)
  return language === 'es' ? positionSpanish[name] ?? name : name
}
function positionName(me) {
  const gate = DEFENDER_GATES.find(g => Math.hypot(me.x-g.middle.x,me.z-g.middle.z)<5)
  if(gate)return gate.team===me.team?'Defender’s Gate · Allied passage':'Defender’s Gate · Enemy barrier'
  const fountainTeam = FOUNTAINS.findIndex(f => Math.hypot(f.x - me.x, f.z - me.z) <= COURTYARD_RADIUS)
  if (fountainTeam >= 0) {
    const near = Math.hypot(FOUNTAINS[fountainTeam].x - me.x, FOUNTAINS[fountainTeam].z - me.z) <= FOUNTAIN_BUY_RADIUS
    if (fountainTeam !== me.team) return near ? 'Enemy fountain' : 'Enemy fountain courtyard'
    return near ? 'Fountain' : 'Fountain courtyard'
  }
  const lm = LANDMARKS.find((p) => Math.hypot(p.x - me.x, p.z - me.z) < 7)
  if (lm) return lm.name
  if (Math.abs(riverDistance(me.x, me.z)) < 7) return 'River crossing'
  return locationName(me.x, me.z)
}
