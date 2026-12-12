// Each microphone and direct connection belongs to the current live signaling session.
export function createComms(send, getPeers, getSeat, notice, status = () => {}) {
  const peers = new Map(), muted = new Set(), blocked = new Set()
  let stream = null, request = null, held = false, generation = 0, iceServers = [], volume = 1
  const teammate = id => {
    const seat = getSeat()
    return seat && id !== seat.id && getPeers().some(p => p.id === id && p.team === seat.team && p.connected && !p.bot)
  }
  function close(id) {
    const entry = peers.get(id)
    if (!entry) return
    peers.delete(id)
    entry.speaker.pause()
    entry.speaker.srcObject = null
    entry.pc.close()
  }
  function peer(id) {
    if (!teammate(id) || blocked.has(id) || !globalThis.RTCPeerConnection) return null
    if (peers.has(id)) return peers.get(id)
    let pc
    try {
      pc = new RTCPeerConnection({ iceServers })
    } catch {
      if (!iceServers.length) return null
      iceServers = []
      notice('The configured voice relay is unavailable. Trying a direct connection.')
      try { pc = new RTCPeerConnection() } catch { return null }
    }
    const speaker = new Audio()
    const entry = { pc, speaker, making: false, ignore: false, queue: [], received: Promise.resolve() }
    peers.set(id, entry)
    speaker.autoplay = true
    speaker.volume = volume
    speaker.muted = muted.has(id)
    const active = () => peers.get(id) === entry
    pc.onicecandidate = event => {
      if (active() && event.candidate) send({ type: 'voice', to: id, data: { candidate: event.candidate.toJSON() } })
    }
    pc.ontrack = event => {
      if (!active()) return
      speaker.srcObject = event.streams[0] ?? new MediaStream([event.track])
      speaker.play().catch(() => {})
    }
    pc.onconnectionstatechange = () => {
      if (active() && pc.connectionState === 'failed') close(id)
    }
    pc.onnegotiationneeded = async () => {
      try {
        entry.making = true
        await pc.setLocalDescription()
        if (active()) send({ type: 'voice', to: id, data: { description: pc.localDescription.toJSON() } })
      } catch {} finally { entry.making = false }
    }
    if (stream) for (const track of stream.getAudioTracks()) pc.addTrack(track, stream)
    return entry
  }
  function roster() {
    for (const id of peers.keys()) if (!teammate(id)) close(id)
    if (held && stream) for (const player of getPeers()) if (teammate(player.id)) peer(player.id)
  }
  async function push() {
    held = true
    if (!globalThis.RTCPeerConnection || !navigator.mediaDevices?.getUserMedia) {
      status('Unavailable')
      notice('Voice requires a microphone and a secure browser connection. Team pings and text are available.')
      return
    }
    const at = generation
    try {
      if (!stream) {
        status('Requesting mic')
        request ??= navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
        const result = await request
        if (generation !== at) { result.getTracks().forEach(t => t.stop()); return }
        if (!stream) {
          stream = result
          for (const track of stream.getAudioTracks()) {
            track.enabled = held
            for (const { pc } of peers.values()) pc.addTrack(track, stream)
          }
        }
      }
      stream.getAudioTracks().forEach(t => { t.enabled = held })
      status(held ? 'Talking' : 'Ready')
      roster()
    } catch {
      if (generation !== at) return
      request = null
      held = false
      status('Denied')
      notice('Microphone unavailable. Team pings and text are available.')
    }
  }
  function release() {
    held = false
    if (stream) {
      for (const track of stream.getAudioTracks()) track.enabled = false
      status('Ready')
    }
  }
  function receive(id, data) {
    const entry = peer(id)
    if (!entry) return
    const { pc } = entry
    // ICE and SDP arrive in WebSocket order but setRemoteDescription is asynchronous.
    entry.received = entry.received.then(async () => {
      if (peers.get(id) !== entry) return
      if (data.description) {
        const offer = data.description.type === 'offer'
        const collision = offer && (entry.making || pc.signalingState !== 'stable')
        entry.ignore = collision && getSeat().id < id
        if (entry.ignore) return
        await pc.setRemoteDescription(data.description)
        for (const candidate of entry.queue.splice(0)) await pc.addIceCandidate(candidate)
        if (offer) {
          await pc.setLocalDescription()
          if (peers.get(id) === entry) send({ type: 'voice', to: id, data: { description: pc.localDescription.toJSON() } })
        }
      } else if (data.candidate && !entry.ignore) {
        if (pc.remoteDescription) await pc.addIceCandidate(data.candidate)
        else if (entry.queue.length < 32) entry.queue.push(data.candidate)
      }
    }).catch(() => {})
  }
  function disconnect() {
    generation++
    held = false
    stream?.getTracks().forEach(t => t.stop())
    stream = request = null
    for (const id of peers.keys()) close(id)
    status('Off')
  }
  return {
    push, release, receive, roster, close, disconnect,
    unlock() {
      for (const { speaker } of peers.values()) if (speaker.paused && speaker.srcObject) speaker.play().catch(() => {})
    },
    setVolume(value) {
      volume = Math.max(0, Math.min(1, value))
      for (const { speaker } of peers.values()) speaker.volume = volume
    },
    configure(servers = [], excluded = []) {
      iceServers = servers
      for (const id of excluded) { blocked.add(id); close(id) }
    },
    mute(id, value) {
      if (value) muted.add(id)
      else muted.delete(id)
      const entry = peers.get(id)
      if (entry) entry.speaker.muted = value
    },
    block(id) { blocked.add(id); close(id) },
    reset() { disconnect(); muted.clear(); blocked.clear(); iceServers = [] },
  }
}
