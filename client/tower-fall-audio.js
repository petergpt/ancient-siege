// The existing global two-note report identifies the side. This additional
// short sound is positioned at the public plinth. Its two landings follow the
// lower and upper courses, even when the first frame arrived a little late.
export function playTowerFall(out,age,reduced,pitched,hiss){
  if(!out)return;
  const at=t=>Math.max(0,t-age);
  if(age<.12){
    hiss(out,2300,540,.20,.61,0,'bandpass',.34);
    pitched(out,'triangle',146,63,.23,.34);
  }
  hiss(out,710,135,.42,.74,at(.31),'lowpass',.87);
  pitched(out,'sine',111,43,.33,.48,at(.31),.006);
  hiss(out,1210,164,.44,.73,at(.49),'lowpass',.11);
  pitched(out,'triangle',87,39,.36,.39,at(.49),.008);
  if(!reduced){
    hiss(out,1750,480,.16,.35,at(.61),'bandpass',.55);
    hiss(out,2030,700,.13,.29,at(.71),'bandpass',.91);
    hiss(out,1420,610,.12,.19,at(.82),'bandpass',.62);
  }
}
