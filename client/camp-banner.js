import {CAMP_BANNER_HP,CAMP_BANNER_WAVES,campLane} from '../game/camp-banner.js'
import {laneLabel,laneNames} from './lane-map.js'

const infantry=es=>es?'Infantería +'+CAMP_BANNER_HP+' PS':'Melee creeps +'+CAMP_BANNER_HP+' HP'

export function bannerEffect(waves,es){
  const duration=es?(waves===1?'oleada':'oleadas'):(waves===1?'wave':'waves')
  return infantry(es)+' · '+waves+' '+duration
}

export function bannerText({lane,waves},es){
  return laneLabel(lane,es)+' · '+bannerEffect(waves,es)
}

export function campPreview(camp,es){
  return bannerText({lane:campLane(camp),waves:CAMP_BANNER_WAVES[camp.tier]},es)
}

export function queuedBanners(stock,es){
  const lanes=laneNames.filter(lane=>stock?.[lane]>0)
  if(!lanes.length)return ''
  if(lanes.length===1)return bannerText({lane:lanes[0],waves:stock[lanes[0]]},es)
  return infantry(es)+' · '+lanes.map(l=>laneLabel(l,es)+' ×'+stock[l]).join(' · ')
}
