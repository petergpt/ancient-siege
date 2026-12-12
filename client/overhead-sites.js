import {fieldVisible,lotusOffsets} from './field-view.js';

// Fixed sites are in every participant packet. Only project the visible
// ornament. A site row alone does not authorize progress, occupants or scans.
// Samples follow the raised models in field-view.js, clear of their plinths.
const ornaments={
  rune:[[0,.88,0],[0,1.15,0]],
  bounty:[[0,.76,0],[0,1.06,0]],
  shrine:[[0,3.65,0],[0,4.23,0]],
  watcher:[[0,2.12,0],[0,2.31,0]],
  gate:[[0,4.5,0],[-1.9,2.45,0],[1.9,2.45,0],[0,.4,0]],
};

export function addOverheadSites(result,state,groundClear,inOverheadFrame,displayTime=state.time){
  for(const site of state.field??[]){
    if(site.kind!=='site'||site.active===false||typeof site.id!=='string'||
       !Number.isFinite(site.x)||!Number.isFinite(site.y)||!Number.isFinite(site.z)||
       !fieldVisible(site,displayTime))continue;
    const {id,kind,type,x,y,z}=site;
    const visible=([dx,dy,dz])=>{
      const point={x:x+dx,y:y+dy,z:z+dz};
      return (!inOverheadFrame||inOverheadFrame(point,site))&&groundClear(point)===true;
    };
    const row={id,kind,type,x,y,z,team:-1};
    if(type==='lotus'){
      let mask=0;
      for(let i=0;i<lotusOffsets.length&&i<site.charge;i++){
        const [dx,dz]=lotusOffsets[i];
        if(visible([dx,.31,dz]))mask|=1<<i;
      }
      if(!mask)continue;
      row.visibleLotuses=mask;
      row.charge=mask===3?2:1;
    }else{
      if(!ornaments[type]?.some(visible))continue;
      if(type==='gate')row.flareUntil=site.flareUntil;
      else if(type==='watcher'){
        const dark=site.darkUntil>state.time;
        row.owner=!dark&&(site.owner===0||site.owner===1)?site.owner:-1;
        if(dark)row.darkUntil=site.darkUntil;
      }else{
        row.charge=1;
        if(type==='rune')row.effect=site.effect;
      }
    }
    result.field.push(row);
  }
}
