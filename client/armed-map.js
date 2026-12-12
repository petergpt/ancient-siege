// The two fuse deadlines are public. Channel ownership and incomplete holds are private.
export function armedMapSites(state, language = 'en') {
  if (state.phase === 'ended' || state.result || !Number.isFinite(state.time)) return []
  const sites = []
  for (const socket of state.sockets ?? []) {
    if (!Number.isFinite(socket.armedAt) || !Number.isFinite(socket.fuseEnd) ||
        socket.armedAt > state.time || socket.fuseEnd <= state.time) continue
    const team = socket.team
    if ((team !== 0 && team !== 1) || !Number.isFinite(socket.x) || !Number.isFinite(socket.z)) continue
    const side = team === 0 ? 'Radiant' : 'Dire'
    const seconds = Math.ceil(socket.fuseEnd - state.time)
    const title = language === 'es' ? 'Ancestro de ' + side + ' armado' : side + ' Ancient armed'
    const short = side.toUpperCase() + (language === 'es' ? ' ARMADO' : ' ARMED')
    sites.push({ team, x:socket.x, z:socket.z, title, seconds, readout:title + ' · ' + seconds + ' s', badge:short + ' · ' + seconds + ' s' })
  }
  return sites
}

export function syncMapFuseTimers(list, sites) {
  if (!list) return
  list.hidden = sites.length === 0
  for (const row of list.children) {
    const active = sites.find(site => site.team === Number(row.dataset.fuseTeam))
    row.hidden = !active
    const label = row.firstElementChild, timer = row.lastElementChild
    const title = active?.title ?? '', time = active ? active.seconds + ' s' : ''
    if (label.textContent !== title) label.textContent = title
    if (timer.getAttribute('aria-label') !== title) timer.setAttribute('aria-label', title)
    if (timer.textContent !== time) timer.textContent = time
  }
}

export function drawArmedMapSites(c, at, sites, large, size, displayWidth) {
  if (!sites.length) return
  const scale = size / (displayWidth || size)
  const radius = Math.max(size * .025, (large ? 9 : 5) * scale)
  const amber = '#ffd18a', dark = '#371d16'
  c.save()
  for (const site of sites) {
    const x = at(site.x), y = at(site.z), right = x < size / 2
    // Keep the centre clear for an operator standing on the socket.
    c.beginPath()
    c.arc(x, y, radius, 0, Math.PI * 2)
    c.strokeStyle = dark
    c.lineWidth = 3.5 * scale
    c.stroke()
    c.strokeStyle = amber
    c.lineWidth = 1.7 * scale
    c.stroke()

    const badge = (large ? 5.5 : 3.7) * scale
    const bx = x + (right ? -1 : 1) * radius * .72, by = y - radius * .72
    c.beginPath()
    c.moveTo(bx, by - badge)
    c.lineTo(bx + badge, by + badge * .82)
    c.lineTo(bx - badge, by + badge * .82)
    c.closePath()
    c.fillStyle = amber
    c.fill()
    c.strokeStyle = dark
    c.lineWidth = scale
    c.stroke()
    c.fillStyle = dark
    c.fillRect(bx - badge * .12, by - badge * .42, badge * .24, badge * .66)
    c.fillRect(bx - badge * .12, by + badge * .36, badge * .24, badge * .24)

    if (large) {
      const pad = 5 * scale, height = 19 * scale
      c.font = '700 ' + Math.round(14 * scale) + 'px "Barlow Condensed", sans-serif'
      const width = c.measureText(site.badge).width + 2 * pad
      const left = Math.max(1, Math.min(size - width - 1, right ? x + radius + scale : x - radius - scale - width))
      const top = Math.max(1, Math.min(size - height - 1, y - height / 2))
      c.fillStyle = dark
      c.fillRect(left, top, width, height)
      c.fillStyle = amber
      c.fillRect(right ? left : left + width - 2 * scale, top, 2 * scale, height)
      c.textAlign = 'left'
      c.textBaseline = 'middle'
      c.fillText(site.badge, left + pad, top + height / 2 + scale * .5)
    }
  }
  c.restore()
}
