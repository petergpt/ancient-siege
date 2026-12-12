const arrows = {north:'ArrowUp',east:'ArrowRight',south:'ArrowDown',west:'ArrowLeft'};
const centerKeys = ['Home','End','Numpad5'];

export function overheadLookKeys(bindings = {}) {
  const used = new Set(Object.values(bindings).flat());
  const keys = {};
  for (const [direction,code] of Object.entries(arrows)) {
    if (!used.has(code)) keys[direction] = code;
  }
  keys.center = centerKeys.find(code => !used.has(code));
  return keys;
}

export function overheadMouseOrders(bindings={}){
  return !Object.entries(bindings).some(([action,value])=>action!=='scope'&&[value].flat().includes('Mouse2'));
}

export function overheadWheelZoom(bindings={}){
  return !Object.values(bindings).flat().some(code=>code==='WheelUp'||code==='WheelDown');
}

export function overheadLookText(bindings, language, full = false) {
  const keys = overheadLookKeys(bindings), es = language === 'es';
  const symbols = {north:'↑',east:'→',south:'↓',west:'←'};
  const directions = Object.keys(arrows).filter(direction => keys[direction]);
  const pan = directions.length === 4 ? (es ? 'Flechas' : 'Arrows') : directions.map(d => symbols[d]).join(' ');
  const center = centerKeyLabel(bindings,es);
  const orders=overheadMouseOrders(bindings);
  if (!full) {
    if (!pan) return '';
    const camera=[pan + (es ? ' · Mirar' : ' · Pan'), center && (center + (es ? ' · Centrar' : ' · Center'))].filter(Boolean).join('    ');
    return [orders&&(es?'Clic derecho · Mover':'Right click · Move'),camera].filter(Boolean).join('\n');
  }
  const move = pan ? (es ? 'Mantén '+pan+' para desplazar la cámara. Al soltar, la vista se mantiene.' :
    'Hold '+pan+' to pan. Release to keep the view.') : (es ? 'Libera una flecha en Asignación de teclas para desplazar la cámara.' :
    'Free an arrow in Key bindings to pan.');
  const reset = center ? (es ? 'Pulsa '+center+' para centrarla.' : 'Press '+center+' to recenter.') :
    (es ? 'Libera Inicio, Fin o 5 numérico para centrarla.' : 'Free Home, End or Numpad 5 to recenter.');
  const edge = es ? 'Lleva el cursor al borde para mirar más lejos.' : 'Hold the cursor at the screen edge to look ahead.';
  const route=orders?(es?'Clic derecho para caminar. Las teclas de movimiento cancelan la ruta.':'Right-click to walk. Movement keys cancel the route.'):'';
  const aim=orders&&[bindings?.scope].flat().includes('Mouse2')?(es?'Alt + clic derecho para apuntar.':'Alt + right-click to aim.'):'';
  const zoom=overheadWheelZoom(bindings)?(es?'Usa la rueda para cambiar el zoom.':'Scroll to zoom.'):'';
  return [route,aim,zoom,edge,move,reset].filter(Boolean).join(' ');
}

export function createOverheadLook() {
  const held = new Set(), offset = {x:0,z:0};
  let edgeX = 0, edgeZ = 0, dwell = 0, waitForInterior = false;
  function reset() {
    held.clear();
    offset.x = offset.z = 0;
    edgeX = edgeZ = dwell = 0;
    waitForInterior = true;
  }
  return {
    offset, reset,
    press(code,keys) {
      if (code && code === keys.center) { reset(); return true; }
      if (!code || !Object.values(arrows).includes(code) || !Object.values(keys).includes(code)) return false;
      held.add(code);
      return true;
    },
    release(code) { return held.delete(code); },
    step(seconds, pointer, allowEdge = true, range = 5) {
      if (!(seconds > 0) || !Number.isFinite(seconds)) return offset;
      const elapsed = Math.min(seconds, .08);
      // The last 3% of the canvas on each side is the scroll zone.
      const horizontal = Math.abs(pointer?.x) >= .94 ? Math.sign(pointer.x) : 0;
      const vertical = Math.abs(pointer?.y) >= .94 ? -Math.sign(pointer.y) : 0;
      if (!horizontal && !vertical) waitForInterior = false;
      if (horizontal !== edgeX || vertical !== edgeZ || !allowEdge || held.size) dwell = 0;
      edgeX = horizontal;
      edgeZ = vertical;
      let x = +held.has(arrows.east) - +held.has(arrows.west);
      let z = +held.has(arrows.south) - +held.has(arrows.north);
      if (!held.size && allowEdge && !waitForInterior && (edgeX || edgeZ)) {
        dwell += elapsed;
        if (dwell >= .18) { x = edgeX; z = edgeZ; }
      }
      const distance = 1.8 * range * elapsed / (Math.hypot(x,z)||1);
      offset.x+=x*distance; offset.z+=z*distance;
      const radius=Math.hypot(offset.x,offset.z);
      if (radius>range) { offset.x*=range/radius; offset.z*=range/radius; }
      return offset;
    }
  };
}

// One deliberate recenter in first person. Look a few metres around a bend
// without locking the camera to the walker or ever selecting another actor.
export function routeHeading(owner,route){
  if(!owner||!route?.length)return null
  let from=owner,left=5
  for(const to of route){
    const dx=to.x-from.x,dz=to.z-from.z,d=Math.hypot(dx,dz)
    if(!Number.isFinite(d))return null
    if(d>=left){
      from={x:from.x+dx*left/d,z:from.z+dz*left/d}
      break
    }
    left-=d
    from=to
  }
  return Math.hypot(from.x-owner.x,from.z-owner.z)>.15?Math.atan2(from.x-owner.x,owner.z-from.z):null
}

export function centerKeyLabel(bindings,es){
  return ({Home:es?'Inicio':'Home',End:es?'Fin':'End',Numpad5:es?'5 numérico':'Numpad 5'})[overheadLookKeys(bindings).center]
}
