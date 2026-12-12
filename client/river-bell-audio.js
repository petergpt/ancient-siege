// The same bronze strike announces each opening. Completion answers it a
// fifth higher. Slightly inharmonic upper partials decay before the hum.
export function playRiverBell(out,cue,pitched,hiss){
  if(!out||!['open','won'].includes(cue))return
  const strike=(f,at,gain)=>{
    for(const [ratio,life,amp] of [[.5,1.04,.10],[1,1.09,.23],[1.19,.72,.085],[2.02,.51,.105],[2.71,.33,.052],[4.16,.19,.031]]){
      pitched(out,'sine',f*ratio*1.004,f*ratio,life,amp*gain,at,.005)
    }
    hiss(out,3100,910,.055,.20*gain,at,'bandpass',.16)
  }
  strike(369.99,0,1)
  if(cue==='won')strike(554.37,.26,.92)
}
