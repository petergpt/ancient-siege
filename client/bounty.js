// Personal earnings have a different cadence to nearby shares. A shared
// credit in the same server frame must never inflate the displayed last hit.
export function personalBounty(groups,es=false) {
  let value=0,count=0,kind
  for(const row of groups){
    if(!((row.kind==='creep' && row.role==='finish') || (row.kind==='operator' && row.role==='kill') ||
      (row.kind==='camp' && row.role==='clear')))continue
    if(!Number.isSafeInteger(row.delta)||row.delta<=0)continue
    value+=row.delta
    count+=row.count
    kind=row.kind==='creep'?row.unit:row.kind
  }
  if(!value)return null
  const labels=es?{melee:'Cuerpo a cuerpo',ranged:'Mago',siege:'Asedio',vanguard:'Vanguardia',operator:'Héroe',camp:'Campamento'}:
    {melee:'Melee creep',ranged:'Caster',siege:'Siege creep',vanguard:'Vanguard',operator:'Hero',camp:'Camp'}
  return {value,label:count>1?(es?'Recompensas ×':'Bounties ×')+count:labels[kind]}
}
export function bountyBurst(hud){
  const root=hud.ownerDocument.createElement('div')
  root.id='bounty-burst'
  root.setAttribute('aria-hidden','true')
  hud.append(root)
  let timer,previous=0,chain=[]
  function clear(){
    clearTimeout(timer)
    root.replaceChildren()
    chain=[]; previous=0
  }
  function show(batch){
    if(!personalBounty(batch.groups))return
    // A second award used to erase the first before its coin was visible.
    // Roll quick finishes into one burst while keeping team shares out.
    const now=performance.now()
    if(now-previous>900)chain=[]
    previous=now
    chain.push(...batch.groups)
    const award=personalBounty(chain,batch.language==='es')
    clearTimeout(timer)
    root.replaceChildren()
    const doc=root.ownerDocument, sum=doc.createElement('b'),text=doc.createElement('span')
    sum.textContent='+'+award.value
    text.textContent=award.label
    root.append(doc.createElement('i'),doc.createElement('i'),doc.createElement('i'),sum,text)
    timer=setTimeout(clear,1650)
  }
  return {show,clear,dispose(){clear();root.remove()}}
}
