// The roster is a projection of the starter form, never a second selection.
// This also works before the network or WebGL boot finishes and on return to lobby.
const roles = ['scout','warden','quartermaster','medic','trickster']
const tool = [
  ['Observer eye','Ojo observador',0], ['Trip chime','Alarma',1],
  ['Ammo satchel','Bolsa de munición',3], ['Field dressing','Vendaje',2],
  ['Echo emitter','Emisor de eco',4]
]
const assets = '/assets/rampart/'
const resolvePlate = path => globalThis.siegePlates?.[path] ?? path
export function rampartSlot(selected, index) {
  // Wrap the five original buttons around the selected one, in keyboard order.
  const offset = (index - selected + 7) % 5 - 2
  const rightFacing = index >= 3
  return {offset, flip: rightFacing !== (offset < 0)}
}

function mountRampart(form) {
  const page = document.documentElement
  const pick = key => form.querySelector(key)
  const home = pick('[data-chooser-page=home]')
  const practice = pick('#deployment-practice')
  const pair = pick('.river-pair')
  const picture = pick('[data-starter-picture]')
  const identity = pick('#hero-home-identity')
  const ability = document.createElement('span')
  ability.className = 'r-tool'
  ability.setAttribute('aria-hidden','true')
  const roleTitle = document.createElement('b')
  const equipment = document.createElement('b')
  ability.append(roleTitle,equipment)
  identity.appendChild(ability)
  const actors = roles.map(role => {
    const button = pick('[data-quick-role="'+role+'"]')
    const profile = identity.querySelector('[data-hero-profile="'+role+'"]')
    const label = document.createElement('b')
    label.className = 'r-name'
    button.append(label)
    return {button, role, label, profile, description:button.querySelector('span')}
  })
  // Keep the last decoded figure during a weapon swap. A delayed load
  // cannot replace a more recent pick or its portrait on a narrow display.
  function paint(actor,src,reserve) {
    const {button}=actor
    const portrait = url => {
      if (button.dataset.slot==='0') home.style.setProperty('--portrait-hero','url("'+url+'")')
    }
    if (actor.hero) portrait(actor.hero.getAttribute('src'))
    if (src===actor.requested) return
    actor.requested=src
    if (src===actor.hero?.getAttribute('src')) return
    function image(url,priority) {
      const image = new Image()
      image.alt = ''
      image.draggable = false
      image.className = 'r-actor'
      image.fetchPriority=priority
      image.src=url
      return image
    }
    function place(next){
      button.removeAttribute('data-art-failed')
      if (actor.hero) actor.hero.replaceWith(next)
      else button.prepend(next)
      actor.hero=next
      portrait(next.getAttribute('src'))
    }
    // Show the compact plate as soon as it decodes, while the centre art
    // loads. The opening scene already has the two lead cutouts cached.
    if (!actor.hero && src!==reserve && button.dataset.slot==='0') {
      const preview=image(reserve,'high')
      preview.decode().then(()=>{
        if (actor.requested===src && !actor.hero)place(preview)
      },()=>{})
    }
    const next = image(src,button.dataset.slot==='0' ? 'high' : 'auto')
    next.decode().then(()=>{
      if (actor.requested!==src) return
      place(next)
    }).catch(()=>{
      if (actor.requested!==src) return
      if (src!==reserve) { paint(actor,reserve,reserve); return }
      actor.hero?.remove()
      actor.hero=null
      actor.requested=null
      if (button.dataset.slot==='0') home.style.setProperty('--portrait-hero','none')
      button.setAttribute('data-art-failed','')
    })
  }
  const narrow=matchMedia('(max-aspect-ratio: 6/5), (max-width:535px)')
  let lastKey
  function sync() {
    if (!practice.hidden) {
      const index=Math.max(0,roles.indexOf(page.dataset.deploymentRole))
      if(pair.dataset.role!==roles[index]){
        pair.dataset.role=roles[index]
        for(const side of ['radiant','dire']){
          const src=resolvePlate(assets+side+'-'+roles[index]+'-sm.webp')
          pair.style.setProperty('--duel-'+side,'url("'+src+'")')
        }
        pair.style.setProperty('--duel-facing',index>=3?1:-1)
      }
    }
    const visible = !form.hidden && form.dataset.draftStep === 'hero'
    if (!visible) {
      lastKey = null
      for (const {button} of actors) button.removeAttribute('aria-label')
      return
    }
    const team = page.dataset.deploymentTeam === 'dire' ? 'dire' : 'radiant'
    const index = Math.max(0,roles.indexOf(page.dataset.deploymentRole))
    const assigned = form.dataset.heroAssigned === 'true'
    const weapon = form.dataset.joinExisting === 'true' ? 'rifle' : picture.dataset.weapon
    const highRes = !narrow.matches && innerHeight * devicePixelRatio > 1800
    const key = [team,index,weapon,assigned,highRes,form.lang].join()
    if (key === lastKey) return
    lastKey = key
    const es = form.lang === 'es'
    roleTitle.textContent = actors[index].description.textContent
    equipment.textContent = tool[index][Number(es)]
    equipment.style.setProperty('--r-emblem',(tool[index][2]*100/6)+'%')
    for (const [i,actor] of actors.entries()) {
      const {button,role,label,profile,description}=actor
      const {offset,flip} = rampartSlot(index,i)
      const name = profile.querySelector('[data-hero-side="'+team+'"]').textContent
      label.textContent = assigned ? description.textContent : name
      button.setAttribute('aria-label',assigned ? description.textContent : name+', '+description.textContent)
      button.dataset.slot = offset
      button.style.setProperty('--facing',flip ? -1 : 1)
      const base = assets+team+'-'+role
      const reserve = resolvePlate(base+'-sm.webp')
      const src = !offset && weapon!=='rifle' ? resolvePlate(base+'-'+weapon+'.webp')
        : !offset || highRes ? resolvePlate(base+'.webp') : reserve
      paint(actor,src,reserve)
    }
  }
  const watch = new MutationObserver(sync)
  watch.observe(page,{attributes:true,attributeFilter:['data-deployment-role','data-deployment-team']})
  watch.observe(form,{attributes:true,attributeFilter:['data-draft-step','data-hero-assigned','hidden','lang','data-join-existing']})
  watch.observe(picture,{attributes:true,attributeFilter:['data-weapon']})
  watch.observe(practice,{attributes:true,attributeFilter:['hidden']})
  window.addEventListener('resize',sync)
  narrow.addEventListener('change',sync)
  // Left/right can be used immediately after a pointer pick, even on browsers
  // which leave focus on the body. Leave lane radios, dialogs and other menus alone.
  document.addEventListener('keydown',e=>{
    if (!['ArrowLeft','ArrowRight'].includes(e.key) || e.target!==document.body || e.defaultPrevented ||
        e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || form.dataset.draftStep!=='hero' ||
        form.hidden || form.inert || home.hidden || !home.checkVisibility() ||
        document.querySelector('#modal:not([hidden]), [role=dialog]:not([hidden]):not(dialog), dialog[open]')) return
    const i=roles.indexOf(page.dataset.deploymentRole)
    const next=actors[(i+(e.key==='ArrowLeft'?4:1))%5].button
    if (!next.disabled) { e.preventDefault(); next.focus({preventScroll:true}); next.click() }
  })
  sync()
  form.dataset.rampart = ''
}

if (typeof document!=='undefined') {
  const form=document.getElementById('starter-shop')
  if(form)mountRampart(form)
}
