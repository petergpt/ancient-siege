import test from 'node:test'
import assert from 'node:assert/strict'
import { createComms } from '../client/comms.js'

test('releasing push-to-talk during the microphone prompt keeps the eventual track silent', async t => {
  let resolve
  const pending = new Promise(done => { resolve = done })
  const track = { enabled: true, stopped: false, stop() { this.stopped = true } }
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] }
  const status = []
  const before = Object.getOwnPropertyDescriptor(globalThis, 'RTCPeerConnection')
  const media = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices')
  Object.defineProperty(globalThis, 'RTCPeerConnection', { value: class {}, configurable: true })
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => pending }, configurable: true })
  t.after(() => {
    if (before) Object.defineProperty(globalThis, 'RTCPeerConnection', before)
    else delete globalThis.RTCPeerConnection
    if (media) Object.defineProperty(navigator, 'mediaDevices', media)
    else delete navigator.mediaDevices
  })
  const comms = createComms(() => {}, () => [], () => null, () => {}, value => status.push(value))
  const pressed = comms.push()
  comms.release()
  resolve(stream)
  await pressed
  assert.equal(track.enabled, false)
  assert.equal(status.at(-1), 'Ready')
  comms.reset()
  assert.equal(track.stopped, true)

  const stale = { ...track, stopped: false, enabled: true }
  let releasePrompt
  navigator.mediaDevices.getUserMedia = () => new Promise(done => { releasePrompt = done })
  const abandoned = comms.push()
  comms.disconnect()
  releasePrompt({ getTracks: () => [stale], getAudioTracks: () => [stale] })
  await abandoned
  assert.equal(stale.stopped, true)
  assert.equal(status.at(-1), 'Off')
})

test('a browser rejecting the relay configuration can receive offers using direct ICE', async t => {
  const configurations = [], notices = []
  const originalPc = Object.getOwnPropertyDescriptor(globalThis, 'RTCPeerConnection')
  const originalAudio = Object.getOwnPropertyDescriptor(globalThis, 'Audio')
  class LocalPeer {
    constructor(options) {
      configurations.push(options?.iceServers?.length ?? 0)
      if (options?.iceServers?.length) throw new DOMException('Unsupported relay URL', 'SyntaxError')
    }
    close() {}
  }
  Object.defineProperty(globalThis, 'RTCPeerConnection', { configurable: true, value: LocalPeer })
  Object.defineProperty(globalThis, 'Audio', { configurable: true, value: class { pause() {} } })
  t.after(() => {
    if (originalPc) Object.defineProperty(globalThis, 'RTCPeerConnection', originalPc)
    else delete globalThis.RTCPeerConnection
    if (originalAudio) Object.defineProperty(globalThis, 'Audio', originalAudio)
    else delete globalThis.Audio
  })
  const local = { id: 'p0', team: 0 }, ally = { id: 'p1', team: 0, connected: true, bot: false }
  const comms = createComms(() => {}, () => [ally], () => local, message => notices.push(message))
  comms.configure([{ urls: 'stuns:unsupported.test' }])
  comms.receive(ally.id, { candidate: { candidate: 'fixture' } })
  assert.deepEqual(configurations, [1, 0])
  assert.equal(notices.length, 1)
  comms.reset()
})
