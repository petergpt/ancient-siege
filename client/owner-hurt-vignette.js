// The full-screen edge tint belongs to the picture receiving the personal cue.
export function createOwnerHurtVignette(node) {
  let timer, activePicture, arc, hitAt, sector

  function hideArc() {
    if (arc) arc.hidden = true
    hitAt = sector = undefined
  }

  function pointArc(cue, owner, camera, overheadAnchor) {
    if (cue) {
      hitAt = cue.at
      sector = owner?.hurtSector
    }
    // Only a fresh, observed HP loss can start this cue. Subsequent frames
    // change its screen angle as the camera turns, never its world bearing.
    if (!owner || !camera || !Number.isInteger(sector) || sector < 0 || sector >= 16 ||
        !Number.isFinite(hitAt) || owner.lastDamaged !== hitAt || owner.hurtSector !== sector ||
        !(owner.hp > 0) || camera.ownerId !== owner.id || camera.deaths !== owner.deaths) return hideArc()
    const bearing = sector * Math.PI / 8
    const anchor = camera.overhead ? overheadAnchor?.(bearing)
      : {left:50, top:50, angle:bearing - camera.yaw}
    if (!Number.isFinite(anchor?.angle)) return hideArc()
    if (!arc) {
      arc = node.ownerDocument.createElement('span')
      arc.className = 'hurt-sector'
      arc.setAttribute('aria-hidden','true')
      node.append(arc)
    }
    arc.style.left = anchor.left + '%'
    arc.style.top = anchor.top + '%'
    arc.style.transform = 'rotate(' + anchor.angle + 'rad)'
    arc.hidden = false
  }

  function clear() {
    if (!activePicture) return
    clearTimeout(timer)
    activePicture = undefined
    hideArc()
    // A CSS fade may still be visible after the 210 ms hold has ended.
    node.style.transition = 'none'
    node.style.opacity = '0'
    node.style.visibility = 'hidden'
  }

  function present(picture, cue, strength, owner, camera, overheadAnchor) {
    if (picture !== activePicture || !(strength > 0)) clear()
    if (strength > 0 && picture === 'self' && (cue?.kind === 'hurt' || sector !== undefined))
      pointArc(cue,owner,camera,overheadAnchor)
    if (!(strength > 0) || !(picture === 'self' && cue?.kind === 'hurt' ||
        picture === 'fall' && cue?.kind === 'death')) return
    activePicture = picture
    clearTimeout(timer)
    // A slow frame must still show the direction on the first paint.
    // The usual 220 ms fade-in can outlast the entire 210 ms hold.
    node.style.transition = sector === undefined ? '' : 'none'
    node.style.visibility = ''
    node.style.opacity = String(strength)
    timer = setTimeout(() => {
      node.style.transition = ''
      node.style.opacity = '0'
    }, 210)
  }

  return {clear, present}
}
