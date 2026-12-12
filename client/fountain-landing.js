import { assaultWeaponPurpose, equipmentUse, firingStats } from './weapon-purpose.js'
import { WEAPONS } from '../game/firearms.js'
// Keep the first HTML form and native radio choices when the full operations UI mounts.
import { menuSelection } from './menu-selection.js'

const launchers = new WeakMap()
export function fountainLanding(form) {
  if (!form) return null
  if (launchers.has(form)) return launchers.get(form)
  const options = [...form.querySelectorAll('[data-starter-weapon]')]
  const buy = form.querySelector('[data-starter-buy]'), free = form.querySelector('[data-starter-free]')
  const status = form.querySelector('[data-starter-status]'), wallet = Number(form.dataset.credits)
  const es = () => form.lang === 'es'
  const amount = n => n.toLocaleString(es()?'es-ES':'en-US',{useGrouping:'always'}) + ' CR'
  const loading = () => es()?'Preparando tu partida…':'Preparing your match…'
  const selection = () => options.find(input => input.checked && !input.disabled)
  // A pointer can compare rows before committing. Leave the funded choice
  // and its authoritative quote intact while previewing another item.
  const display = form.querySelector('.choice-display')
  // Share the lightweight catalog with the match before the renderer loads.
  const panel = document.createElement('dl')
  panel.className = 'choice-specs'
  const specs = Array.from({length:3}, () => {
    const cell = document.createElement('div')
    cell.append(document.createElement('dt'), document.createElement('dd'))
    return cell
  })
  panel.append(...specs)
  display.querySelector('.kit-balance').before(panel)
  let comparison
  function showSpecs(option) {
    const weapon = WEAPONS[option.value]
    const labels = es() ? ['Cargador', 'Daño pleno', 'Recarga'] : ['Magazine', 'Full damage', 'Reload']
    const seconds = weapon.reload.toLocaleString(es() ? 'es-ES' : 'en-US')
    const values = [weapon.mag, weapon.range + ' m', seconds + ' s']
    for (const [index, cell] of specs.entries()) {
      cell.firstElementChild.textContent = labels[index]
      cell.lastElementChild.textContent = values[index]
    }
  }
  function preview(option) {
    if (!option) return
    const difference = wallet - Number(option.dataset.price)
    const budget=display.querySelector('[data-choice-budget]')
    const comparisonLabel=display.querySelector('[data-choice-preview]')
    budget.hidden = !option.checked
    comparisonLabel.hidden = option.checked
    const stats=firingStats(option.value,es())
    const heading=option.checked ? (es()?'Fondos ':'Budget ')+amount(wallet) : es()?'Vista previa':'Preview'
    const caption=option.checked?budget:comparisonLabel
    caption.textContent = [heading,stats.mode,stats.cadence].join(' · ')
    display.querySelector('[data-choice-art]').dataset.weapon = option.value
    display.querySelector('[data-choice-name]').textContent = option.closest('label').querySelector('b').textContent
    display.querySelector('[data-choice-note]').textContent = equipmentUse(menu.entry(),option.value,es())
    showSpecs(option)
    display.querySelector('[data-choice-cost]').textContent = difference < 0
      ? (es() ? 'Faltan' : 'Short by') : (es() ? 'Saldo tras la compra' : 'Balance after purchase')
    display.querySelector('[data-starter-balance]').hidden = !option.checked
    const alternative = display.querySelector('[data-choice-balance]')
    alternative.hidden = option.checked
    alternative.textContent = amount(Math.abs(difference))
  }
  for (const option of options) {
    const row = option.closest('label')
    row.addEventListener('pointerenter',event=>{
      if (event.pointerType !== 'mouse') return
      comparison = option
      preview(option)
    })
    row.addEventListener('pointerleave',()=>{comparison = undefined; preview(selection())})
    option.addEventListener('focus',()=>{comparison = undefined; preview(option)})
  }
  let join, queued, unavailable = false
  let chosenRole, chosenTeam
  const initial = options.find(input => input.value === form.dataset.pendingStarter && !input.disabled)
  const menu = menuSelection(form, location.search, refresh)
  if (initial) queued = {entry: menu.entry(), items: initial.value === 'pistol' ? [] : [initial.value]}
  if (form.dataset.pendingJoin==='true' && menu.entry().room) queued={entry:menu.entry(),items:[]}
  delete form.dataset.pendingJoin
  delete form.dataset.pendingStarter
  form.dataset.starterWired = 'true'
  function refresh() {
    const item = selection()
    if (!item) return
    const price = Number(item.dataset.price)
    form.querySelector('[data-starter-title]').textContent = item.closest?.('label')?.querySelector('b')?.textContent || item.dataset.name
    form.querySelector('[data-starter-picture]').dataset.weapon = item.value
    const entry = menu.entry()
    const handling = assaultWeaponPurpose(entry,item.value,es())
    const spec = es() ? item.dataset.spec.replace('Primary','Principal').replace('Sidearm','Secundaria') : item.dataset.spec
    const description = form.querySelector('[data-starter-spec]')
    description.textContent = handling || equipmentUse(entry,item.value,es()) || spec
    for (const option of options) {
      const card = option.closest('label')
      const use = equipmentUse(entry,option.value,es())
      const detail=firingStats(option.value,es()).description+' · '+use
      card.title = detail
      option.setAttribute('aria-description',detail)
    }
    description.toggleAttribute('data-assault-purpose',Boolean(handling))
    form.querySelector('[data-starter-total]').textContent = amount(price)
    const remaining = amount(wallet - price)
    form.querySelector('[data-starter-balance]').textContent = remaining
    // The full game can finish loading while the pointer is still on a row.
    preview(comparison || item)
    form.querySelector('[data-draft-remaining]').textContent = es() ? 'Quedan '+remaining : remaining+' left'
    // Private rooms reserve a seat on the selected side. Matchmaking assigns
    // a side even when the party choice precedes the first full UI update.
    const assigned = entry.mode === 'unranked'
    form.dataset.heroAssigned = String(assigned)
    if (chosenRole && chosenTeam) {
      const roleNames={Scout:'Explorador',Warden:'Guardián',Quartermaster:'Intendente',Medic:'Médico',Trickster:'Embaucador'}
      const roleName = es() ? roleNames[chosenRole] : chosenRole
      form.querySelector('[data-starter-role]').textContent = assigned ? roleName : es() ? roleName+' '+chosenTeam : chosenTeam+' '+roleName
    } else form.markDraftPick()
    const creating = entry.mode === 'private' && !entry.room
    buy.querySelector('span').textContent = creating ? (es() ? 'Crear sala' : 'Create room')
      : assigned ? (es() ? 'Buscar partida' : 'Find match') : (es() ? 'Jugar con bots' : 'Play with bots')
    const alternate = creating ? (es() ? 'Crear con pistola' : 'Host with pistol')
      : assigned ? (es() ? 'Buscar con pistola' : 'Queue with pistol') : (es() ? 'Jugar con pistola' : 'Start with pistol')
    free.textContent = alternate + ' · 0 CR'
    buy.disabled = free.disabled = unavailable || queued !== undefined
    free.hidden = !price
  }
  function launch(items, event, practice) {
    if (unavailable || queued !== undefined || !menu.atHome()) return
    const entry = practice ? {mode:practice,variant:'regular',roster:'5v5'} : menu.entry()
    if (entry.mode==='private' && entry.room) items=[]
    if (join) {
      if (!document.hasFocus() && window!==window.top) form.reserveStarterAim?.(event)
      join(items, entry)
    }
    else {
      form.reserveStarterAim?.(event)
      queued = {items, entry}
      menu.update(true)
      refresh()
      status.textContent = loading()
    }
  }
  form.querySelector('button[data-join-existing]')?.addEventListener('click', event => {
    if(menu.entry().room) launch([], event)
  })
  form.addEventListener('change', event => {
    if (event.target.matches('[data-starter-weapon]')) refresh()
  })
  form.addEventListener('click',event=>{
    const button=event.target.closest('[data-practice]')
    if(button && !button.disabled && !unavailable && queued===undefined){
      menu.back()
      launch([],event,button.dataset.practice)
    }
  })
  for (const action of [buy, free]) action.addEventListener('click', event => {
    const chosen = selection()
    if (!chosen || action.disabled || menu.entry().room) return
    launch(action === free || chosen.value === 'pistol' ? [] : [chosen.value], event)
  })
  let atlas
  function checkAtlas() {
    if(atlas)return
    atlas = new Image()
    atlas.onerror = () => form.querySelectorAll('.fountain-gun').forEach(gun => gun.setAttribute('data-fallback', ''))
    atlas.src = new URL('../assets/armory/fountain-weapons.webp', import.meta.url).href
  }
  if(document.documentElement.dataset.entryDefault==='solo')checkAtlas()
  const api = {
    buy,
    entry: menu.entry,
    botLevel: menu.botLevel,
    setBotLevel: menu.setBotLevel,
    returnHome: menu.returnHome,
    correctRoom: menu.correctRoom,
    update(visible, blocked, enter, role, team, language, scale) {
      join = visible ? enter : null
      unavailable = blocked || !visible
      form.hidden = !visible
      if(visible)checkAtlas()
      if (form.lang !== language) {
        form.lang = language
        for(const el of form.querySelectorAll('[data-starter-es]'))el.textContent = es() ? el.dataset.starterEs : el.dataset.starterEn
        for(const el of form.querySelectorAll('[data-starter-aria-es]'))el.setAttribute('aria-label',es()?el.dataset.starterAriaEs:el.dataset.starterAriaEn)
      }
      form.showLane?.()
      menu.update(unavailable)
      document.documentElement.style.setProperty('--starter-scale',scale)
      chosenRole = role
      chosenTeam = team
      status.textContent = blocked && visible ? loading() : ''
      form.querySelector('[data-starter-cancel]').hidden = !blocked || !visible
      form.querySelector('#deployment-kit fieldset').disabled = blocked
      for (const button of form.querySelectorAll('[data-panel],[data-starter-modes],[data-team],[data-quick-role]')) button.disabled = blocked
      if (queued !== undefined) {
        const order = queued
        queued = undefined
        if (!unavailable) queueMicrotask(() => { if (join && !unavailable) join(order.items, order.entry) })
      }
      const pendingPanel = form.dataset.pendingPanel
      delete form.dataset.pendingPanel
      if (pendingPanel && !unavailable && !queued) {
        const button = pendingPanel === 'modes' ? form.querySelector('[data-starter-modes]') : [...form.querySelectorAll('[data-panel]')].find(b => b.dataset.panel === pendingPanel)
        if(button)queueMicrotask(() => {if(join && !unavailable)button.click()})
      }
      refresh()
    },
  }
  launchers.set(form, api)
  menu.update(queued !== undefined)
  const chooser = form.dataset.pendingChooser
  delete form.dataset.pendingChooser
  if (queued === undefined && ['mode','kit','view','friends','practice'].includes(chooser))
    form.querySelector('[data-choose="' + chooser + '"]')?.click()
  refresh()
  return api
}
if (typeof document !== 'undefined') fountainLanding(document.getElementById('starter-shop'))
