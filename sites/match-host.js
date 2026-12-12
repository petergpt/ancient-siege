// The normal worker speaks the game protocol over structured clone. There is
// no stringify/parse cycle, network hop or cross-tab credential for a bot match.
export const localPlay = true
export function openMatchHost() {
  let worker, local, joining, watchdog, accepted = false, loading = false
  const socket = {
    readyState: WebSocket.CONNECTING,
    send(packet) {
      if (socket.readyState !== WebSocket.OPEN) return
      if (!accepted && packet.type === 'join') {
        joining = packet
        if (worker) watchdog = setTimeout(usePage, 10000)
      }
      if (worker) worker.postMessage(packet)
      else if (local) postToPage(packet)
    },
    close() {
      if (socket.readyState === WebSocket.CLOSED) return
      socket.readyState = WebSocket.CLOSED
      clearTimeout(watchdog)
      worker?.terminate()
      local?.close()
      worker = local = joining = null
    },
  }

  function deliver(event) {
    if (socket.readyState !== WebSocket.OPEN) return
    if (event.data?.type === 'welcome') {
      accepted = true
      joining = null
      clearTimeout(watchdog)
    }
    socket.onmessage?.(event)
  }
  function fail() {
    if (socket.readyState === WebSocket.CLOSED) return
    socket.close()
    socket.onclose?.({code:1011})
  }

  // Some embeds permit application scripts but forbid workers or Blob URLs.
  // Load the same engine on the page only if no match was accepted. An error
  // after the welcome must never silently start a replacement game.
  function postToPage(packet) {
    const data = structuredClone(packet)
    queueMicrotask(() => local?.receive(data))
  }
  async function usePage() {
    if (accepted || loading || socket.readyState === WebSocket.CLOSED) return
    loading = true
    clearTimeout(watchdog)
    worker?.terminate()
    worker = null
    try {
      const {createSoloLoop} = await import('./solo-loop.js')
      if (socket.readyState === WebSocket.CLOSED) return
      local = createSoloLoop(packet => {
        const data = structuredClone(packet)
        queueMicrotask(() => deliver({data}))
      }, fail)
      if (joining) postToPage(joining)
    } catch {
      fail()
    }
  }

  let blob
  try {
    const inline = document.getElementById('match-worker')
    if (inline) blob = URL.createObjectURL(new Blob([inline.textContent], {type:'text/javascript'}))
    const thread = worker = new Worker(blob || MATCH_WORKER_PATH, {name:'Ancient Siege match'})
    thread.onmessage = event => {
      if (worker === thread) deliver(event)
    }
    thread.onmessageerror = thread.onerror = event => {
      if (worker !== thread) return
      if (accepted) return fail()
      event.preventDefault?.()
      void usePage()
    }
  } catch {
    void usePage()
  } finally {
    if (blob) URL.revokeObjectURL(blob)
  }

  queueMicrotask(() => {
    if (socket.readyState !== WebSocket.CONNECTING) return
    socket.readyState = WebSocket.OPEN
    socket.onopen?.()
  })
  return socket
}
