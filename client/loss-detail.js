// Draw only permanent geography and the two rounded positions recorded by
// the victim. No live actors, paths between samples or current structure state.
import {OBSTACLES, PATHS, LIMIT, riverDistance} from '../game/map.js'

const n=v=>Number(v.toFixed(2))
const water=Array.from({length:115},(_,i)=>{
  const x=i*2-114
  return x+','+n(-riverDistance(x,0)/.81)
}).join(' ')
const lanes=PATHS.map(({kind,width,points})=>{
  const xs=points.map(p=>p.x),zs=points.map(p=>p.z)
  return {left:Math.min(...xs)-width,right:Math.max(...xs)+width,top:Math.min(...zs)-width,bottom:Math.max(...zs)+width,
    line:'<polyline fill="none" stroke="'+(kind==='lane'?'#927e60':'#4b5548')+'" stroke-width="'+width+'" stroke-linejoin="round" points="'+points.map(p=>n(p.x)+','+n(p.z)).join(' ')+'"/>'}
})
const terrain=OBSTACLES.filter(o=>['tree','cliff','panel','fence','gate-post','defender-post','core'].includes(o.type))
const towerSites=OBSTACLES.filter(o=>o.type==='building'&&o.id.startsWith('tower-'))
const stamp=(x,z,body)=>'<g transform="translate('+n(x)+' '+n(z)+')">'+body+'</g>'

export function closeMap(r){
  const a=r.first,b=r.fallen
  const x=(a.x+b.x)/2,z=(a.z+b.z)/2
  const span=Math.max(30,Math.abs(b.x-a.x)*2.45,Math.abs(b.z-a.z)*2.45)
  const scale=120/span,px=o=>60+(o.x-x)*scale,pz=o=>60+(o.z-z)*scale
  const near=o=>Math.abs(o.x-x)<span/2+2&&Math.abs(o.z-z)<span/2+2
  const close=Math.hypot(a.x-b.x,a.z-b.z)*scale<18
  const half=span/2
  const length=span>100?25:span>50?10:5
  const sites=towerSites.filter(near)
  let map='<svg class="loss-map loss-close" viewBox="0 0 120 120" aria-hidden="true" focusable="false">'+
    '<g transform="translate(60 60) scale('+scale+') translate('+(-x)+' '+(-z)+')">'+
    '<rect x="-'+LIMIT+'" y="-'+LIMIT+'" width="'+2*LIMIT+'" height="'+2*LIMIT+'" fill="#233c36"/>'+
    lanes.filter(o=>o.left<x+half&&o.right>x-half&&o.top<z+half&&o.bottom>z-half).map(o=>o.line).join('')+
    '<polyline points="'+water+'" fill="none" stroke="#317682" stroke-width="10"/>'+
    '<polyline points="'+water+'" fill="none" stroke="#73b9c3" stroke-width=".22" stroke-dasharray="2 3"/>'
  for(const o of terrain)if(near(o)){
    if(o.type==='tree')map+='<circle cx="'+n(o.x)+'" cy="'+n(o.z)+'" r=".86" stroke="#587563" stroke-width=".19" fill="#0e2220"/>'
    else if(o.halfX)map+='<rect x="'+n(o.x-o.halfX)+'" y="'+n(o.z-o.halfZ)+'" width="'+n(2*o.halfX)+'" height="'+n(2*o.halfZ)+'" fill="#dec9a0" stroke="#171c20" stroke-width=".13"/>'
    else map+='<circle cx="'+n(o.x)+'" cy="'+n(o.z)+'" r="'+n(o.r)+'" fill="#637476" stroke="#182a2b" stroke-width=".16"/>'
  }
  // Outlines mark fixed tower sites regardless of whether a tower survives.
  for(const o of sites)map+=stamp(o.x,o.z,'<path d="M-1.3-1.3H1.3V1.3H-1.3Z" fill="#263034" stroke="#c2c4ae" stroke-width=".26" stroke-dasharray=".7 .25"/>')
  map+='</g>'
  if(r.hits>1){
    const d=close?14:7
    map+=stamp(px(a),pz(a),'<path d="M0-'+d+' '+d+' 0 0 '+d+' -'+d+' 0Z" stroke="#07161a" stroke-width="5" fill="none"/>'+
      '<path d="M0-'+d+' '+d+' 0 0 '+d+' -'+d+' 0Z" stroke="#77efd5" stroke-width="2.6" fill="none"/><circle r="2" fill="#77efd5"/>')
  }
  map+=stamp(px(b),pz(b),'<g transform="rotate('+b.heading+')" stroke="#101519" stroke-width="2">'+
    '<path d="M-5-8 0-17 5-8Z" fill="#ffce70"/><circle r="7.5" fill="#122228"/><circle r="6" fill="none" stroke="#ffd378"/><circle r="2" fill="#fff3c9" stroke="none"/></g>')
  return map+'<path fill="#07161acc" d="M0 0H18V27H0ZM0 103H'+(n(length*scale)+41)+'V120H0Z"/>'+
    '<path d="M5 12 9 2 13 12 9 10Z" fill="#f2d391"/><path d="M6 108v4h'+n(length*scale)+'v-4" fill="none" stroke="#ffebbc" stroke-width="1.5"/>'+
    '<g fill="#fff0cb" font-family="sans-serif" font-weight="700" font-size="10"><text x="5" y="23">N</text><text x="'+(n(length*scale)+11)+'" y="115">'+length+' m</text></g></svg>'
}

// Old recordings retain their aggregate. Never reconstruct health from
// totals, since armor, healing and overkill can all change that inference.
export function lossSequence(r,es){
  const steps=r.steps
  if(r.hits<2||!Array.isArray(steps)||steps.length!==Math.min(6,r.hits))return ''
  const end=Math.round(r.span*10)
  let total=0
  for(let i=0;i<steps.length;i++){
    const v=steps[i],prior=steps[i-1],last=i===steps.length-1
    if(!v||![v.tenths,v.lost,v.hp].every(Number.isSafeInteger)||v.tenths<0||v.tenths>end||
       v.lost<=0||v.hp<0||(!last&&!v.hp)||last&&(v.hp||v.lost!==r.finalDamage||v.tenths!==end)||
       prior&&(v.tenths<prior.tenths||v.hp+v.lost<prior.hp))return ''
    total+=v.lost
  }
  if(total>r.damage||steps.length===r.hits&&(steps[0].tenths||total!==r.damage))return ''
  const omitted=r.hits-steps.length
  const title=omitted?(es?'Últimos 6 impactos':'Last 6 hits'):(es?'Cada impacto':'Each hit')
  const hp=es?' PV':' HP'
  const stamp=t=>(t/10).toFixed(1).replace('.',es?',':'.')+' s'
  return '<div class="loss-sequence"><span class="loss-key">'+title+'<br>'+(es?'Daño → PV':'Loss → HP')+'</span>'+
    steps.map((v,i)=>{
      const gain=i?v.hp+v.lost-steps[i-1].hp:0
      const text=(gain?'+'+gain+hp+(es?' recuperados, ':' restored, '):'')+stamp(v.tenths)+
        (es?' desde el primer impacto, perdiste ':' from first hit, lost ')+v.lost+hp+(es?', quedan ':', remaining ')+v.hp+hp
      return '<span class="loss-step" title="'+text+'"><span class="loss-sr">'+text+'</span><span aria-hidden="true">'+
        '<small>+'+stamp(v.tenths)+'</small>'+(gain?'<i>+'+gain+'</i> ':'')+'<b>−'+v.lost+'</b> → '+v.hp+'</span></span>'
    }).join('')+'</div>'
}
