// A friendly commitment changes wording in place when the objective opens.
// Avoid predicting a countdown. A wave can stop to fight or die on the way.
const lanes={en:{top:'Top',mid:'Mid',bottom:'Bottom'},es:{top:'Superior',mid:'Central',bottom:'Inferior'}}
const opened={
  en:{tower:'Tower open',barracks:'Barracks open',inner:'Inner tower open',ancient:'Ancient open'},
  es:{tower:'Torre abierta',barracks:'Cuartel abierto',inner:'Torre interior abierta',ancient:'Ancestro abierto'}
}

// The first escort can still be walking toward a fractured Ancient. The
// public socket tells both teams when a later wave is required to reopen it.
export function showRenewal(order,state,team){
  if(order.kind!=='push')return order
  const site=state.sockets?.[1-team]
  if(!site?.ancientAwaitingWave||site.shieldOpen||Math.hypot(order.x-site.x,order.z-site.z)>.1)return order
  return {...order,push:{stage:'escort',target:'ancient',fresh:true}}
}

export function pushText(order,es=false){
  const lang=es?'es':'en',push=order?.push
  if(order?.kind!=='push'||!push||!Object.hasOwn(lanes[lang],order.lane)||
      !Object.hasOwn(opened[lang],push.target))return null
  const lane=lanes[lang][order.lane]
  if(push.stage==='escort'){
    if(push.target==='ancient'&&push.fresh)return (es?'Trae otra oleada':'Bring a new wave')+' · '+lane
    const base=push.target!=='tower'
    return (es?(base?'Escolta a la base':'Escolta'):(base?'Escort to base':'Escort'))+' · '+lane
  }
  if(push.stage==='open')return opened[lang][push.target]+' · '+lane
  return null
}
