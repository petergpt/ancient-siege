// Only the existing sight arms receive a projected distance. The center stays on axis.
const compensation = ['--recoil-x-px','--recoil-y-px','--outer-radius-px'];

export function paintSpreadReticle(crosshair, spread, crouched = false) {
  if (!crosshair) return;
  const style = crosshair.style;
  if (!spread || !Number.isFinite(spread.dispersionPx) || spread.dispersionPx < 0 ||
      crosshair.hidden || crosshair.classList.contains('dot')) {
    if (crosshair.hasAttribute('data-owner-spread')) {
      crosshair.removeAttribute('data-owner-spread');
      crosshair.removeAttribute('data-owner-crouched');
      style.removeProperty('--dispersion-px');
      for (const key of compensation) style.removeProperty(key);
    }
    return;
  }
  function set(name,value) {
    const css = value.toFixed(2) + 'px';
    if (style.getPropertyValue(name) !== css) style.setProperty(name,css);
  }
  set('--dispersion-px',spread.dispersionPx);
  if (spread.recoil && Number.isFinite(spread.outerRadiusPx)) {
    set('--recoil-x-px',spread.recoil.xPx);
    set('--recoil-y-px',spread.recoil.yPx);
    set('--outer-radius-px',spread.outerRadiusPx);
  } else if (style.getPropertyValue('--outer-radius-px')) {
    for (const key of compensation) style.removeProperty(key);
  }
  if (crosshair.hasAttribute('data-owner-crouched') !== crouched) {
    if (crouched) crosshair.setAttribute('data-owner-crouched', '');
    else crosshair.removeAttribute('data-owner-crouched');
  }
  if (!crosshair.hasAttribute('data-owner-spread')) crosshair.setAttribute('data-owner-spread','');
}
