// A cleared camp supplies its nearest road. The road is fixed by the
// published clearing, independent of who pulled the pack or where it died.
import {LANES,LANDMARKS} from './map.js'
import {projectLane} from './bot-routes.js'
import {assaultMatch} from './encounters.js'

export const CAMP_BANNER_HP=48
export const CAMP_BANNER_WAVES=Object.freeze({small:1,medium:2,hard:3,ancient:4})

const lanes=new Map(LANDMARKS.filter(s=>s.kind==='camp').map(site=>{
  const byDistance=Object.keys(LANES).map(lane=>[lane,projectLane(LANES[lane],site).distance])
  return [site.id,byDistance.sort((a,b)=>a[1]-b[1])[0][0]]
}))
export const campLane=site=>lanes.get(site.id?.replace(/^site-/,''))

export function grantCampBanner(s,site,team) {
  if(!assaultMatch(s.options)||s.phase!=='live'||s.result)return
  const lane=campLane(site),waves=CAMP_BANNER_WAVES[site.tier]
  if(!lane||!waves)return
  s._campBanners??=[]
  const side=s._campBanners[team]??={}
  side[lane]=(side[lane]??0)+waves
  return {lane,waves}
}

// No infantry slot means the team keeps its banner for the next horn.
// The separate team-wide Horn multiplies base HP before this flat bonus.
export function cashCampBanner(s,team,lane,infantry) {
  const side=s._campBanners?.[team]
  if(!side?.[lane]||!infantry)return 0
  if(--side[lane]===0)delete side[lane]
  return CAMP_BANNER_HP
}
