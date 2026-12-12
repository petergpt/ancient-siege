// A qualified world draw supplies a screen pixel. Only its screen-space offset
// is used here, and only while its matching paid receipt is still on the HUD.
const flightMs = 460;
// Layout wrappers such as .hud-top can enclose empty battlefield. Test the
// individual painted cards, captions and controls, including pointer-events:none.
const finishInk = [
  '#hud > :not([hidden],.map-hud,.hud-top,.hud-bottom,.killfeed,.cue-stack,.interaction-feedback,#back-in-action,#crosshair,#hurt,#optic-ring)',
  '#hud :is(.map-hud,.hud-top,.hud-bottom,.killfeed,.interaction-feedback,#back-in-action,.cue-stack,#sound-caption) > :not([hidden],#sound-caption)',
  '#shield-impact:not([hidden]), #toast, #restoring:not([hidden])'
].join(',');
const textContexts = new WeakMap();
const visibleInk = el => el && (!el.checkVisibility || el.checkVisibility({opacityProperty:true,visibilityProperty:true}));
const within = (box,x,y,pad=0) => box.right > box.left && box.bottom > box.top &&
  x >= box.left-pad && x < box.right+pad && y >= box.top-pad && y < box.bottom+pad;

function reticleCovers(doc,x,y) {
  const cross = doc.getElementById('crosshair');
  if (!visibleInk(cross)) return false;
  const box = cross.getBoundingClientRect();
  if (within(box,x,y,1)) return true;
  const dx = x - (box.left+box.right)/2, dy = y - (box.top+box.bottom)/2;
  // ::after is a centered 34px multiplication glyph. Its whole line box
  // would mask the clear field beside the narrow glyph. Measure the actual
  // face, retaining a half-pixel guard and its full height inside that band.
  if (cross.classList.contains('hit') && Math.abs(dx) < 26 && Math.abs(dy) < 26) {
    if (cross.classList.contains('operator-hit') && Math.abs(dy) <= 4.5 &&
        Math.abs(Math.abs(dx)-8.5) <= 2) return true;
    const style = doc.defaultView.getComputedStyle(cross,'::after');
    let ctx = textContexts.get(doc);
    if (!ctx) {
      ctx = doc.createElement('canvas').getContext('2d');
      if (!ctx) return true;
      textContexts.set(doc,ctx);
    }
    ctx.font = style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
    const m = ctx.measureText('×');
    const glyphX = dx+m.width/2;
    if (!Number.isFinite(m.actualBoundingBoxRight) || (glyphX >= -m.actualBoundingBoxLeft-.5 &&
        glyphX <= m.actualBoundingBoxRight+.5)) return true;
  }
  for (const arm of cross.querySelectorAll('i')) {
    if (!visibleInk(arm)) continue;
    const a = arm.getBoundingClientRect();
    if (within(a,x,y,1)) return true;
    if (arm.matches('[data-owner-crouched] i:nth-child(4)') && y >= a.bottom-3 && y <= a.bottom+1 &&
        x >= a.left-5 && x <= a.right+5) return true;
  }
  return false;
}

export function clearFinishPixel(doc, {x,y,width,height}) {
  const win = doc.defaultView;
  if (!Number.isFinite(x) || x < 0 || x >= 1 || !Number.isFinite(y) || y < 0 || y >= 1 ||
      !win || width !== win.innerWidth || height !== win.innerHeight || !(width > 0 && height > 0)) return false;
  const canvas = doc.getElementById('game');
  const rect = canvas?.getBoundingClientRect();
  if (!rect || rect.left !== 0 || rect.top !== 0 || rect.width !== width || rect.height !== height) return false;
  const cx = x * width, cy = y * height;
  if (reticleCovers(doc,cx,cy)) return false;
  const optic = doc.getElementById('optic-ring');
  if (visibleInk(optic)) {
    const o = optic.getBoundingClientRect();
    if (Math.hypot(cx-(o.left+o.right)/2,cy-(o.top+o.bottom)/2) >= Math.min(o.width,o.height)/2-2) return false;
  }
  const cursor = doc.getElementById('arena-cursor');
  if (visibleInk(cursor)) {
    const o = cursor.getBoundingClientRect(), r = Math.min(o.width,o.height)/2;
    const d = Math.hypot(cx-(o.left+o.right)/2,cy-(o.top+o.bottom)/2);
    if (d >= r-3.5 && d <= r+1.5) return false;
  }
  // The radial hurt vignette's central 35% is transparent. This smaller
  // inscribed disc stays clear even at non-square canvas aspect ratios.
  if (Math.hypot(cx-width/2,cy-height/2) > .16*Math.min(width,height) && visibleInk(doc.getElementById('hurt'))) return false;
  for (const el of doc.querySelectorAll(finishInk)) {
    if (within(el.getBoundingClientRect(),cx,cy) && visibleInk(el)) return false;
  }
  return true;
}

export function finishCoinHandoff(node) {
  const doc = node.ownerDocument;
  const pending = new Map();
  let coin, moving, motion, timer;
  function stop() {
    clearTimeout(timer);
    motion?.cancel();
    moving?.remove();
    if (coin) delete coin.dataset.witnessed;
    motion = moving = coin = null;
  }
  function clear() {
    stop();
    pending.clear();
  }
  function paid(awards, expiresAt, continuing) {
    if (!continuing) clear();
    for (const award of awards ?? []) {
      if (award.kind === 'creep' && award.role === 'finish' && Number.isSafeInteger(award.id) && award.id > 0 && award.delta > 0) {
        pending.set(award.id,{expiresAt, unit:award.vanguard?'vanguard':award.unit});
      }
    }
    const now = performance.now();
    for (const [id,entry] of pending) if (now >= entry.expiresAt) pending.delete(id);
  }
  // A body witness may mark the fixed receipt even when no metal pixel survived.
  // It carries only the accepted credit ID. A flying coin still needs its own pixel.
  function witnessed(creditId) {
    const entry = pending.get(creditId);
    if (!entry || entry.witnessed || performance.now() >= entry.expiresAt ||
        !['melee','ranged','siege','vanguard'].includes(entry.unit)) return null;
    entry.witnessed = true;
    return entry.unit;
  }
  function handoff(proof, destination) {
    const expiry = pending.get(proof?.creditId)?.expiresAt;
    if (!expiry || !destination) return false;
    pending.delete(proof.creditId);
    const win = doc.defaultView;
    const hud = node.closest('#hud');
    if (!Number.isFinite(proof.x) || proof.x < 0 || proof.x >= 1 ||
        !Number.isFinite(proof.y) || proof.y < 0 || proof.y >= 1 ||
        performance.now() >= expiry || !win || doc.hidden || !doc.hasFocus() ||
        hud?.dataset.perspective !== 'self' || !destination.checkVisibility?.({opacityProperty:true,visibilityProperty:true}) ||
        proof.width !== win.innerWidth || proof.height !== win.innerHeight) return false;
    stop();
    coin = destination;
    coin.dataset.witnessed = 'true';
    if (!proof.reducedMotion && !win.matchMedia('(prefers-reduced-motion: reduce)').matches &&
        clearFinishPixel(doc,proof)) {
      const dest = coin.getBoundingClientRect();
      const startX = proof.x * proof.width, startY = proof.y * proof.height;
      const dx = dest.left + dest.width/2 - startX, dy = dest.top + dest.height/2 - startY;
      moving = doc.createElement('span');
      moving.className = 'witnessed-finish-coin';
      moving.setAttribute('aria-hidden','true');
      moving.style.left = (startX - dest.width/2) + 'px';
      moving.style.top = (startY - dest.height/2) + 'px';
      moving.style.width = dest.width + 'px';
      moving.style.height = dest.height + 'px';
      // The canvas and the HUD are siblings. Paint beneath the HUD to retain
      // normal masking, including when the fixed path crosses a caption or map.
      doc.getElementById('game').after(moving);
      motion = moving.animate([
        {transform:'scale(.72)',offset:0},
        {transform:'scale(1.12)',offset:.22},
        {transform:'translate('+dx+'px,'+dy+'px) scale(1)',offset:1}
      ], {duration:flightMs,easing:'cubic-bezier(.18,.64,.36,1)',fill:'both'});
    }
    timer = setTimeout(stop,flightMs);
    return true;
  }
  return {paid,witnessed,handoff,clear};
}
