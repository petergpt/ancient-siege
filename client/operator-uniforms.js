// Field kit silhouettes stay between the existing shoulders and helmet cap.
// Opposing specialists share the shape of the equipment they can deploy.
import {sculptMedicSatchel} from './medic-satchel.js';
import {wardenYoke} from './warden-yoke.js';

const cloth = ['#61796c','#98715b'];
const seam = ['#abb59c','#c8ac81'];
const hard = ['#455b59','#704d46'];

export function fieldUniform(s,team,role,detailed){
  const metal=hard[team],canvas=cloth[team],edge=seam[team];
  switch(role){
    case 'warden':
      // Split gorget with a protective brow and two folded gate posts.
      s.wedge(metal,0,1.455,.003,.316,.144,.279,-.14,.22,0,8);
      s.wedge(canvas,0,1.70,-.012,.333,.084,.326,.095,0,0,8);
      wardenYoke(s,team);
      for(const sign of [-1,1]){
        s.box(metal,sign*.148,1.582,-.045,.044,.103,.145,-.20,0,sign*.09);
      }
      if(detailed){
        s.box(edge,0,1.679,-.164,.112,.013,.013);
        s.box(metal,0,1.248,-.190,.120,.116,.035,-.12);
      }
      break;
    case 'quartermaster':
      // Canvas bedroll, strapped crate and a short-brim field cap.
      s.cyl(canvas,0,1.435,.152,.145,.401,.145,0,0,Math.PI/2,8);
      for(const sign of [-1,1]){
        s.cyl(metal,sign*.130,1.435,.152,.150,.032,.150,0,0,Math.PI/2,8);
        s.wedge(canvas,sign*.183,1.007,.079,.129,.154,.139,0,.35,0,6);
      }
      s.wedge(canvas,0,1.692,-.033,.318,.067,.369,.11,.16,0,8);
      if(detailed){
        s.cyl(edge,.203,1.435,.152,.093,.007,.094,0,0,Math.PI/2);
        s.box(edge,.117,1.253,-.190,.056,.038,.019);
      }
      break;
    case 'medic':
      sculptMedicSatchel(s,team,detailed);
      if(detailed){
        s.wedge('#bfb394',-.185,1.428,-.013,.145,.130,.202,.20,.30,-.36,6);
        s.wedge(canvas,0,1.726,0,.294,.104,.30,-.11,.13,0,8);
        s.box('#d4c7a6',0,1.711,-.142,.092,.042,.020,-.16);
        s.box(metal,0,1.714,-.156,.018,.041,.008);
        s.box(metal,0,1.714,-.158,.049,.014,.006);
        s.rod(edge,[-.136,1.414,-.122],[-.09,1.177,-.203],.022,5);
      }
      break;
    case 'trickster':
      // A hooded radio operator with paired parabolic emitters on the pack.
      if(detailed)s.wedge(canvas,0,1.711,.018,.312,.159,.317,-.19,.22,0,7);
      s.wedge(metal,0,1.492,.006,.288,.157,.255,.09,.21,0,7);
      for(const sign of [-1,1]){
        s.cyl(metal,sign*.151,1.316,.178,.127,.055,.127,0,0,Math.PI/2,8);
        s.cyl('#a394af',sign*.181,1.316,.178,.092,.008,.092,0,0,Math.PI/2,8);
      }
      if(detailed){
        s.rod(metal,[-.134,1.388,.170],[-.161,1.554,.176],.013,5);
        s.clothFace(edge,[.096,1.50,.103],[.163,1.427,.121],[.138,1.324,.169]);
      }
      break;
  }
  if(detailed){
    // Signature webbing weaves through the carrier on both front and back.
    s.rod(canvas,[-.122,1.409,-.132],[.135,1.113,-.198],.033,5);
    s.box(edge,-.002,1.29,-.164,.046,.028,.019,-.12,0,.58);
    if(role!=='medic')s.box(metal,-.091,1.292,.277,.086,.044,.020);
  }
}
