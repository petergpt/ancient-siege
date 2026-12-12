// Assembly uses the same team-scoped inventory and lane declarations as the play HUD.
import {shopItemName} from './personal-supplies.js';
import {laneLabel} from './lane-map.js';

const targets={top:2,mid:1,bottom:2};
const credits={en:new Intl.NumberFormat('en-US'),es:new Intl.NumberFormat('es-ES',{useGrouping:'always'})};

export function preparationPanel(onMap=false,es=false){
  return `<details class="assembly-prep" id="assembly-prep" lang="${es?'es':'en'}" open hidden>
    <summary><strong>${es?'Compras del equipo':'Squad buys'}</strong><span class="prep-coverage" aria-label="${es?'Carriles elegidos y distribución sugerida':'Declared lanes versus suggested opening'}">
      ${Object.keys(targets).map(lane=>'<span data-coverage="'+lane+'"></span>').join('')}</span></summary>
    <table ${onMap?'id="map-lane-assignments"':''} aria-label="${es?'Compras iniciales y carriles del equipo':'Allied opening purchases and lane declarations'}">
      <thead><tr>${(es?['Héroe','Equipo','Créditos','Carril']:['Operator','Firearm','Credits','Lane']).map(title=>'<th scope="col">'+title+'</th>').join('')}</tr></thead><tbody></tbody>
    </table></details>`;
}

function text(element,value){
  if(element.textContent!==value)element.textContent=value;
}

function seatRow(body,seat){
  const row=body.insertRow();row.dataset.prepSeat=seat.id;
  const name=row.insertCell();
  name.append(document.createElement('span'),' ',document.createElement('small'));
  row.insertCell();row.insertCell();row.insertCell();
  return row;
}

export function refreshPreparation(panel,state,me){
  if(!panel)return false;
  const active=state.phase==='assembly'&&['private','unranked','practice'].includes(state.mode);
  if(panel.hidden===active)panel.hidden=!active;
  if(!active)return false;
  const es=panel.lang==='es';
  const allies=state.players.filter(p=>p.team===me.team);
  const plans=new Map((state.lanePlans??[]).map(p=>[p.actor,p.lane]));
  const counts={top:0,mid:0,bottom:0},body=panel.querySelector('tbody');
  for(const [index,p] of allies.entries()){
    let row=body.rows[index];
    if(!row)row=seatRow(body,p);
    if(row.dataset.prepSeat!==p.id)row.dataset.prepSeat=p.id;
    const lane=plans.get(p.id);
    if(Object.hasOwn(targets,lane))counts[lane]++;
    const seatLabel=p.id===me.id?(es?'Tú':'You'):p.bot?(state.waitingFor>0?(es?'Libre':'Open'):'Bot'):p.connected?'':(es?'Ausente':'Away');
    text(row.cells[0].firstChild,p.name);
    text(row.cells[0].lastChild,seatLabel);
    const gun=p.primary?.id??p.sidearm?.id;
    const item=shopItemName(gun,es)??'—';
    text(row.cells[1],!p.primary&&gun?(es?'Solo '+item:item+' only'):item);
    text(row.cells[2],Number.isFinite(p.credits)?credits[es?'es':'en'].format(p.credits):'—');
    text(row.cells[3],Object.hasOwn(targets,lane)?laneLabel(lane,es):(es?'Sin elegir':'Undeclared'));
  }
  while(body.rows.length>allies.length)body.deleteRow(-1);
  for(const [lane,normal] of Object.entries(targets)){
    const el=panel.querySelector('[data-coverage="'+lane+'"]'),n=counts[lane];
    el.hidden=!!state.singleLane&&lane!=='mid';
    if(el.hidden)continue;
    const target=state.singleLane?allies.length:normal;
    text(el,laneLabel(lane,es)+' '+n+'/'+target);
    const status=n<target?'short':n===target?'ready':'over';
    if(el.dataset.status!==status)el.dataset.status=status;
    const description=laneLabel(lane,es)+(es?' · '+n+' asignados, '+target+' recomendados':
      ' lane · '+n+' declared, '+target+' suggested');
    if(el.title!==description)el.title=description;
  }
  return true;
}
