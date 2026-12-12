// A command and its receipts belong to the caster. Even a confirmed block
// outside the camera must not acquire a bearing or reveal the unit's range.
export function createCryAudio(place,tone,noise){
  let last=-1,lastWave=-Infinity
  function reset(){last=-1;lastWave=-Infinity}
  function play(e,owner){
    if(!owner||e.actor!==owner||!Number.isSafeInteger(e.id)||e.id<=last||!Number.isFinite(e.t))return
    const block=e.type==='guard_block'
    if(block?!e.target:e.type!=='battle_cry'||!['rush','guard'].includes(e.kind))return
    last=e.id
    const wave=block&&e.target!==owner
    if(wave){
      if(e.t-lastWave<.19)return
      lastWave=e.t
    }
    const out=place('equipment',null,1,wave?.26:.54)
    if(!out)return
    if(block){
      // A low hollow stop under two falling fragments. A wave can stop
      // several bolts on one tick. Keep its quieter receipt distinct.
      if(!wave)tone(out,'sine',155,67,.18,.34)
      noise(out,4100,820,.09,.45,0,'bandpass',.27)
      tone(out,'sine',1303,1150,.17,.22,.012)
      tone(out,'sine',956,724,.23,.15,.054)
    }else if(e.kind==='guard'){
      // A fifth under a slightly sharp upper partial gives the ward its ring.
      tone(out,'sine',310,310,.46,.26,0,.01)
      tone(out,'sine',620,620,.57,.18,.018,.015)
      tone(out,'sine',934,934,.45,.12,.022,.013)
      noise(out,1900,640,.1,.20,0,'bandpass',.62)
    }else{
      // Short two-step horn with a swept breath. Leave room for the lane.
      noise(out,490,3100,.34,.42,0,'bandpass',.38)
      tone(out,'triangle',175,196,.25,.29,0,.032)
      tone(out,'sine',350,392,.23,.12,0,.029)
      tone(out,'triangle',255,293,.32,.25,.105,.034)
      tone(out,'sine',510,586,.30,.09,.105,.035)
    }
  }
  return {play,reset}
}
