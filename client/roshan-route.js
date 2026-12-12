const sideName=side=>side==='top'?'Top':'Bottom';
const clock=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');

export function roshanRouteText(r, language = 'en'){
  if(!r)return null;
  if (language === 'es') {
    const pit = side => 'foso ' + (side === 'top' ? 'norte' : 'sur');
    let place = r.pit === 'top' ? 'Foso norte' : 'Foso sur';
    let next = r.nextPit ? 'Próximo ' + pit(r.nextPit) + ' · ' + clock(r.nextAt) : '';
    let alert = '';
    if (r.status === 'waiting') place = r.spawnAt != null ? 'Aparece en el ' + pit(r.pit) + ' · ' + clock(r.spawnAt) : 'Fuera del mapa';
    if (r.status === 'deferred') {
      next = 'Traslado al ' + pit(r.destination) + ' aplazado';
      alert = 'Traslado de Roshan al ' + pit(r.destination) + ' aplazado';
    }
    if (r.status === 'travel') {
      place = 'En camino al ' + pit(r.destination);
      alert = 'Roshan en camino al ' + pit(r.destination);
    }
    return {place:'Roshan · ' + place, next, alert};
  }
  const pit=sideName(r.pit),next=r.nextPit?'Next '+sideName(r.nextPit)+' '+clock(r.nextAt):'';
  const target=r.destination&&sideName(r.destination);
  let place=pit+' pit',alert='';
  if(r.status==='waiting')place=r.spawnAt!=null?pit+' spawn '+clock(r.spawnAt):'Off map';
  if(r.status==='deferred')alert='Roshan migration delayed → '+target+' pit';
  if(r.status==='travel'){
    place='Travelling to '+target;
    alert='Roshan travelling → '+target+' pit';
  }
  const change=r.status==='deferred'?'Move to '+target+' delayed':next;
  return {place:'Roshan · '+place,next:change,alert};
}
