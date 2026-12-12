// Network editions retain the server's version check and reconnectable seat.
// The static build resolves this module to sites/match-host.js at build time.
export const localPlay = false
export function openMatchHost() {
  return new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws')
}
