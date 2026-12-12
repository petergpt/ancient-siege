const spanishDirections = {ahead:'delante', behind:'detrás', left:'izquierda', right:'derecha'}
const mapDirections = {ahead:'↑', behind:'↓', left:'←', right:'→'}
const towerCue = type => ['tower-open', 'tower-threat', 'tower-closed'].includes(type)
const bankCue = type => type === 'river-enter' || type === 'river-exit'

export function isSocketInteraction(type) {
  return type === 'plant_start' || type === 'defuse_start' || type === 'channel_cancel'
}

function soundLabel(cue, language) {
  const es = language === 'es'
  const direction = cue.listeningEye?.overhead ? mapDirections[cue.direction] ?? cue.direction
    : es ? spanishDirections[cue.direction] ?? cue.direction : cue.direction
  const words = es ? cue.spanishText ?? cue.text : cue.text
  const distant = Number.isFinite(cue.intensity) && cue.intensity < 0.35
  return [direction, words, distant && (es ? 'lejos' : 'distant')].filter(Boolean).join(' · ')
}

// Keep time-sensitive world cues readable alongside ordinary sounds from the same snapshot.
export function createCueCaptions(stack) {
  const sounds = stack.querySelector('#sound-caption')
  const makeRow = id => ({ element: stack.querySelector(id), until: 0 })
  const radio = makeRow('#radio-subtitle')
  const arrival = makeRow('#arrival-caption')
  const burst = makeRow('#burst-caption')
  const caster = makeRow('#caster-caption')
  const interaction = makeRow('#socket-interaction-caption')
  const ordinary = makeRow('#ordinary-caption')
  const sites = { socket0: makeRow('#socket0-caption'), socket1: makeRow('#socket1-caption') }
  const localSounds = [arrival, burst, caster, interaction, ordinary]
  const rows = [radio, ...localSounds, ...Object.values(sites)]
  let listeningEye = null
  let language = 'en'
  let enabled = false
  let radioPriority = 0
  let hornUntil = 0
  let pendingOrdinary = null

  function hide(row) {
    row.until = 0
    row.listeningEye = null
    row.sound = null
    row.element.hidden = true
    row.element.textContent = ''
  }

  function clear() {
    for (const row of rows) hide(row)
    sounds.hidden = true
    radioPriority = 0
    hornUntil = 0
    pendingOrdinary = null
  }

  function showSoundGroup() {
    const following = listeningEye && listeningEye.eyeId !== listeningEye.ownerId
    sounds.hidden = !enabled || !(following || localSounds.some(row => row.until) || sites.socket0.until || sites.socket1.until)
  }

  function clearSocketInteraction() {
    if (!interaction.until) return
    hide(interaction)
    showSoundGroup()
  }

  function setListeningEye(next) {
    if (next === listeningEye) return
    const previous = listeningEye
    listeningEye = next
    if (!next || previous && (previous.ownerId !== next.ownerId || previous.matchId !== next.matchId)) {
      clear()
    } else {
      if (ordinary.listeningEye) hornUntil = 0
      if (pendingOrdinary?.listeningEye) pendingOrdinary = null
      for (const row of localSounds) if (row.listeningEye) hide(row)
    }
    expire(performance.now())
  }

  function configure(settings) {
    const next = settings.subtitleLanguage === 'es' ? 'es' : 'en'
    if (language !== next) {
      language = next
      for (const row of localSounds) {
        if (row.sound) presentSound(row, row.sound)
      }
    }
    enabled = Boolean(settings.captions)
    if (!enabled) clear()
    showSoundGroup()
    stack.style.fontSize = settings.captionScale * 14 + 'px'
    stack.classList.toggle('high-contrast', settings.captionContrast)
  }

  function presentSound(row, cue) {
    row.sound = cue
    if (row.element.lang !== language) row.element.lang = language
    row.element.textContent = soundLabel(cue, language)
  }

  function setCaster(active) {
    if (!enabled || !active || active.cue.listeningEye !== listeningEye) {
      if (caster.until) {
        hide(caster)
        showSoundGroup()
      }
      return
    }
    caster.until = active.until
    if (caster.sound === active.cue) return
    caster.listeningEye = listeningEye
    presentSound(caster, active.cue)
    caster.element.hidden = false
    showSoundGroup()
  }

  function receive(cue, now) {
    if (cue?.soundType === 'ranged_windup' || cue?.soundType === 'counterfire_windup') return // The submitted field frame controls this row.
    if (!enabled || !cue?.text || (cue.listeningEye && cue.listeningEye !== listeningEye)) return
    let row, label, duration
    if (cue.radio) {
      const priority = cue.priority || 1
      if (now < radio.until && priority < radioPriority) return
      radioPriority = priority
      row = radio
      label = 'Radio · ' + cue.text
      duration = cue.duration || 1600
    } else {
      row = sites[cue.site] ?? ordinary
      if (!cue.site && isSocketInteraction(cue.soundType)) {
        if (!cue.listeningEye) return
        row = interaction
      }
      if (cue.soundType === 'arrival') row = arrival
      if (cue.soundType === 'burst') row = burst
      if (cue.site) label = cue.text
      duration = cue.site ? cue.duration || 2400 : row === arrival ? 1500 : bankCue(cue.soundType) ? 930 : 1350
      if (row === ordinary) {
        // Personal terrain feedback yields to every live external cue. Keep a
        // tower opening through the wave chatter it causes, on the same row.
        const live = now < row.until && row.sound?.soundType
        if (bankCue(cue.soundType) && live && !bankCue(live)) return
        if (towerCue(live) && (cue.category === 'creep' || cue.soundType === 'wave' || cue.soundType === 'tower_shot')) return
        if (cue.soundType === 'horn_windup' || cue.soundType === 'horn_used') {
          hornUntil = now + duration
          pendingOrdinary = null
        } else if (now < hornUntil) {
          // The Horn can be interrupted during its note. Keep its directional onset readable.
          if (towerCue(pendingOrdinary?.cue.soundType) && cue.category === 'creep') return
          pendingOrdinary = { cue, until: now + duration, listeningEye: cue.listeningEye }
          return
        } else pendingOrdinary = null
      }
      sounds.hidden = false
    }
    row.listeningEye = cue.listeningEye
    row.until = now + duration
    if (cue.radio || cue.site) row.element.textContent = label
    else presentSound(row, cue)
    row.element.hidden = false
  }

  function expire(now) {
    for (const row of rows) {
      if (row.until && row.until <= now) hide(row)
    }
    if (pendingOrdinary && now >= hornUntil) {
      if (pendingOrdinary.until > now) {
        presentSound(ordinary, pendingOrdinary.cue)
        ordinary.element.hidden = false
        ordinary.until = pendingOrdinary.until
        ordinary.listeningEye = pendingOrdinary.listeningEye
      }
      pendingOrdinary = null
    }
    showSoundGroup()
  }

  return { configure, receive, expire, clear, clearSocketInteraction, setListeningEye, setCaster }
}
