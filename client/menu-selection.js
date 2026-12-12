import {localPlay} from './match-host.js'
import { parseRoomQuery } from './room-invite.js'

const choices = ['regular', 'ancient-assault', 'tower-race', 'mid-rush', 'loadout', 'loadout-6v6', 'lane-camp']
const roomCode = value => /^[a-f0-9]{6}$/i.test(value || '') ? value.toUpperCase() : ''

export function initialSelection(search) {
  const selection = parseRoomQuery(search)
  const {room, variant, roster} = selection ?? {room:'', variant:'regular', roster:'5v5'}
  const params = new URLSearchParams(search)
  const defaultDraft = !selection || (!room && !params.has('mode') && !params.has('roster'))
  const choice = roster === '6v6' ? 'loadout-6v6' : selection?.singleLane ? 'mid-rush' : defaultDraft ? 'tower-race' : variant
  return {choice, party: room ? 'join' : 'solo', room}
}

export function starterEntry({choice, party, room}) {
  const six = choice === 'loadout-6v6'
  const mid = choice === 'mid-rush'
  return {
    variant: six ? 'loadout' : mid ? 'tower-race' : choice,
    ...(mid && party === 'solo' ? {singleLane:true} : {}),
    roster: six ? '6v6' : '5v5',
    mode: party === 'solo' ? 'practice' : party === 'unranked' ? 'unranked' : 'private',
    room: party === 'join' ? room : '',
  }
}

export function menuSelection(form, search = location.search, onPartyChange = () => {}) {
  const state = initialSelection(search)
  if(localPlay)Object.assign(state,{party:'solo',room:''})
  const partyButton=form.querySelector('[data-choose="friends"]')
  if(localPlay && partyButton){
    partyButton.setAttribute('aria-controls','deployment-practice')
    const label=partyButton.querySelector('span')
    label.dataset.starterEn=label.dataset.starterEs=label.textContent='Bots'
  }
  const levels=[...form.querySelectorAll('[data-bot-level]')]
  let botLevel='regular'
  try{botLevel=JSON.parse(localStorage.getItem('siege.profile'))?.difficulty??'regular'}catch{}
  if(!levels.some(b=>b.dataset.botLevel===botLevel))botLevel='regular'
  const primaryModes = ['ancient-assault', 'tower-race']
  if (!state.room && primaryModes.includes(form.dataset.pendingDraftMode))
    state.choice = form.dataset.pendingDraftMode
  delete form.dataset.pendingDraftMode
  let labelledRoom = new URLSearchParams(search).has('mode') ? state.room : ''
  const localModes = form.querySelector('[data-local-modes]')
  const hostMode = form.querySelector('[data-host-mode]')
  const pages = [...form.querySelectorAll('[data-chooser-page]')]
  const modes = [...form.querySelectorAll('[data-mode-choice]')]
  const views = [...form.querySelectorAll('[data-view-choice]')]
  const actions = [...form.querySelectorAll('[data-friends-action]')]
  const code = form.querySelector('[data-friends-code]')
  const watch = form.querySelector('[data-friends-watch]')
  let page = 'home', opener, locked = false, invalid = false
  let browsingRadios = false
  if (code) code.value = state.room

  function updateWatch() {
    if (!watch) return
    const room = page === 'friends' && !locked && roomCode(code.value.trim())
    watch.hidden = !room
    if (room) watch.href = '/client/observer.html?room=' + room
    else watch.removeAttribute('href')
  }

  function render() {
    const es = form.lang === 'es'
    const set = (selector, value) => {
      const el = form.querySelector(selector)
      if (el && el.textContent !== value) el.textContent = value
    }
    const selected = modes.find(button => button.dataset.modeChoice === state.choice)
    const view = views.find(input => input.checked)
    const joining = state.party === 'join'
    if (joining || state.party === 'unranked') form.setDraftStep('hero')
    const plan = form.querySelector('.draft-plan')
    if(plan) {
      plan.hidden = state.party !== 'solo'
      // Keep the separate Auto-run choice even when the lane itself is fixed.
      plan.toggleAttribute('data-fixed-lane',state.choice === 'mid-rush')
      plan.querySelector('fieldset').disabled = locked || plan.hidden || state.choice === 'mid-rush'
      if (locked || plan.hidden || state.choice === 'mid-rush' || page !== 'home') plan.open = false
    }
    const hostLabel = es ? 'Modo del anfitrión' : 'Host’s mode'
    const modeName = selected?.querySelector('strong').textContent
    const namedInvite = joining && labelledRoom === state.room
    set('[data-current-mode]', joining && !namedInvite ? hostLabel : modeName)
    form.showObjective(joining && !namedInvite ? null : state.choice)
    localModes.hidden = joining
    hostMode.hidden = !joining
    set('[data-host-mode]', namedInvite ? hostLabel + ' · ' + modeName : hostLabel)
    if (view) set('[data-current-view]', view.value==='overhead' ? (es?'Desde arriba':'Overhead') : (es?'Primera persona':'First person'))
    form.dataset.joinExisting=String(state.party==='join' && !!state.room)
    const party = {solo: es ? 'En solitario' : 'Solo', create: es ? 'Nueva sala privada' : 'New private room',
      join: (es ? 'Sala ' : 'Room ') + state.room, unranked: es ? 'Sin rango' : 'Unranked'}
    const skill=levels.find(b=>b.dataset.botLevel===botLevel)
    for(const option of levels)option.setAttribute('aria-pressed',String(option===skill))
    set('[data-current-party]', localPlay ? (skill?.textContent??botLevel) : party[state.party])
    for(const entry of form.querySelectorAll('[data-choose="practice"]'))entry.hidden=state.party!=='solo'
    const missingRoom = es ? 'Sala no encontrada. Comprueba el código.' : 'Room not found. Check the code.'
    set('[data-friends-status]', invalid === 'missing' ? missingRoom : invalid ? (es ? 'Introduce el código de 6 caracteres de la sala.' : 'Enter the 6-character room code.') : '')
    const restriction = es ? '6v6 requiere una partida en solitario o privada.' : 'Six per side requires solo or private play.'
    for (const button of [...modes, ...actions]) {
      if (button.dataset.modeChoice === 'mid-rush') button.hidden = state.party !== 'solo'
      const incompatible = (state.choice === 'loadout-6v6' && button.dataset.friendsAction === 'unranked') ||
        (state.party === 'unranked' && button.dataset.modeChoice === 'loadout-6v6')
      button.disabled = locked || incompatible || (joining && !!button.dataset.modeChoice)
      button.toggleAttribute('data-restricted',incompatible)
      button.title = incompatible ? restriction : ''
      button.setAttribute('aria-pressed', String((!joining && button === selected) || button.dataset.friendsAction === state.party))
    }
    updateWatch()
    for (const section of pages) section.hidden = section.dataset.chooserPage !== page
    if (code) {
      code.disabled = locked || page !== 'friends'
      code.setAttribute('aria-invalid', String(Boolean(invalid)))
    }
  }
  function back() {
    page = 'home'
    browsingRadios = false
    invalid = false
    if (code) code.value = state.room
    render()
    opener?.focus()
  }
  function chooseParty(action) {
    const room = action === 'join' ? roomCode(code.value.trim()) : ''
    if (action === 'join' && !room) {
      invalid = true
      render()
      code.focus()
      return
    }
    if (room !== state.room) {
      labelledRoom = ''
      const url = new URL(location.href)
      if (url.searchParams.has('room')) {
        url.searchParams.delete('room')
        if (location.protocol !== 'file:') history.replaceState(history.state, '', url)
      }
    }
    state.room = room
    state.party = action
    if (action !== 'solo' && state.choice === 'mid-rush') state.choice = 'tower-race'
    if (code) code.value = room
    back()
    onPartyChange()
  }
  form.addEventListener('click', event => {
    if (locked) return
    const level=event.target.closest('[data-bot-level]')
    if(level && !level.disabled && page==='practice'){
      botLevel=level.dataset.botLevel
      render()
      return
    }
    const format = event.target.closest('[data-draft-mode]')?.dataset.draftMode
    if (page === 'home' && state.party !== 'join' && primaryModes.includes(format)) {
      state.choice = format
      render()
      onPartyChange()
      return
    }
    if ((page === 'view' || page === 'kit') && event.target.matches('input[data-view-choice],input[data-starter-weapon]')) {
      if (!browsingRadios) back()
      return
    }
    const button = event.target.closest('[data-choose],[data-mode-choice],[data-friends-action],[data-chooser-back],[data-change-party]')
    if (!button || button.disabled) return
    if (button.hasAttribute('data-chooser-back')) return back()
    // An invitation owns its mode. Keep the code until the player actually
    // switches parties, and return focus to the ordinary party opener.
    if (button.hasAttribute('data-change-party')) return form.querySelector('[data-choose="friends"]').click()
    if (button.dataset.choose) {
      const destination=button.dataset.choose==='friends' && localPlay?'practice':button.dataset.choose
      const section = pages.find(el => el.dataset.chooserPage === destination)
      if (!section) return
      if(button.closest('[data-chooser-page=home]')) opener = button
      page = destination
      render()
      const selected = section.querySelector('[data-mode-choice][aria-pressed=true], input[data-view-choice]:checked, input[data-starter-weapon]:checked')
      const focusTarget = page === 'mode' && state.party === 'join' ? hostMode : selected ?? section.querySelector('h2')
      focusTarget?.focus()
    } else if (state.party !== 'join' && choices.includes(button.dataset.modeChoice)) {
      state.choice = button.dataset.modeChoice
      back()
      onPartyChange()
    } else if (['solo', 'create', 'join', 'unranked'].includes(button.dataset.friendsAction)) {
      chooseParty(button.dataset.friendsAction)
    }
  })
  form.addEventListener('pointerdown', () => { browsingRadios = false })
  form.addEventListener('keyup', () => { browsingRadios = false })
  form.addEventListener('keydown', event => {
    if (locked || page === 'home') return
    if ((page === 'view' || page === 'kit') && event.target.matches('input[data-view-choice],input[data-starter-weapon]')) {
      // Native arrows move the checked radio. Keep the group open while browsing.
      browsingRadios = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        if (!event.repeat) event.target.click()
        return
      }
    }
    if (event.key === 'Escape' || (event.key === 'Enter' && event.target === code)) {
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') back()
      else if (!event.repeat) chooseParty('join')
    }
  })
  code?.addEventListener('input', () => {
    if (invalid) { invalid = false; render() }
    else updateWatch()
  })
  // index.html synchronizes both radio groups before notifying the actual renderer.
  window.addEventListener('siege:camera-view', render)
  const controls = form.querySelectorAll('[data-choose],[data-chooser-back],[data-change-party],[data-mode-choice],[data-draft-mode],[data-draft-back],[data-team],[data-quick-role],[data-view-choice],[data-friends-action],[data-practice],[data-bot-level],#run-at-horn')
  render()
  return {
    botLevel:()=>botLevel,
    setBotLevel(value){if(levels.some(b=>b.dataset.botLevel===value))botLevel=value},
    back,
    entry() {
      if (state.party === 'join' && state.room !== labelledRoom)
        return {mode:'private', room:state.room}
      return starterEntry(state)
    },
    correctRoom() {
      if (state.party !== 'join' || !code) return false
      opener = form.querySelector('[data-choose=friends]')
      page = 'friends'
      invalid = 'missing'
      labelledRoom = ''
      render()
      code.focus()
      code.select()
      return true
    },
    returnHome({mode, variant, roster, singleLane}) {
      if(['training','duel','range','tour'].includes(mode)){back();return}
      form.setDraftStep('hero')
      state.choice = mode === 'practice' && variant === 'tower-race' && singleLane ? 'mid-rush' :
        variant === 'loadout' && roster === '6v6' ? 'loadout-6v6' :
        choices.includes(variant) ? variant : 'regular'
      state.party = mode === 'private' ? 'create' : mode === 'unranked' ? 'unranked' : 'solo'
      state.room = ''
      labelledRoom = ''
      if (code) code.value = ''
      opener = form.querySelector('[data-starter-buy]')
      const url = new URL(location.href)
      url.searchParams.delete('room')
      const rules = starterEntry(state)
      url.searchParams.set('mode', rules.singleLane ? 'mid-rush' : rules.variant)
      if (rules.roster === '6v6') url.searchParams.set('roster', rules.roster)
      else url.searchParams.delete('roster')
      if (location.protocol !== 'file:') history.replaceState(history.state, '', url)
      back()
      onPartyChange()
    },
    atHome: () => page === 'home',
    update(blocked) {
      locked = blocked
      for (const control of controls) control.disabled = blocked
      render()
    },
  }
}
