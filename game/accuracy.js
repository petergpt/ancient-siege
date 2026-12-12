// Offsets are relative to the player's input, in radians. The first five
// rounds keep the familiar climb. Each automatic has a repeatable follow-up
// pattern that can be countered with the mouse. No extra RNG is consumed.
const opening=[[0,0],[.0006,.004],[-.0018,.008],[.0025,.013],[.004,.019]];
const pistol=[[.002,.021],[-.0035,.021],[-.005,.023],[.001,.025],[.005,.023]];
const sustained={
  rifle:[
    [.002,.021],[-.0035,.021],[-.007,.023],[-.011,.025],[-.012,.026],
    [-.008,.028],[-.003,.029],[.002,.029],[.007,.027],[.011,.026],
    [.013,.027],[.011,.029],[.007,.031],[.002,.031],[-.004,.029],
    [-.009,.028],[-.011,.026],[-.008,.025],[-.003,.026]
  ],
  // Faster handling, smaller corrections and a gentle rightward pull.
  carbine:[
    [.007,.020],[.009,.021],[.010,.023],[.008,.024],[.005,.025],
    [.002,.024],[-.002,.023],[-.005,.022],[-.006,.023],[-.004,.024]
  ],
  // Short changes of direction make the compact automatic a close-range gun.
  smg:[
    [.009,.021],[.014,.021],[.015,.023],[.008,.023],[-.001,.025],
    [-.009,.024],[-.015,.022],[-.012,.021],[-.006,.020],[.002,.020]
  ],
  // The heavy magazine settles into broad, slower sweeps.
  support:[
    [.005,.022],[.007,.025],[.009,.027],[.012,.029],[.014,.031],
    [.015,.033],[.014,.034],[.011,.034],[.007,.035],[.002,.035],
    [-.003,.034],[-.008,.033],[-.012,.032],[-.016,.032],[-.017,.031],
    [-.016,.030],[-.013,.030],[-.009,.029],[-.004,.028],[.001,.026]
  ]
};
const settleDelay=.20;
export const recoilReset=.32;

// The next accepted semi-auto tap must clear its cooldown on a 64 Hz tick.
// All automatic cadences, including carried fractions, are faster than
// settleDelay, so they give the same recoil throughout their cooldown.
export function previewShotTime(player,weapon,time) {
  const delay=Math.ceil(64*60/weapon.rpm)/64;
  return Math.max(time,player.lastFired+delay);
}

export function nextShotAccuracy(player,weapon,burstCount,time) {
  const gap=time-player.lastFired;
  const burst=gap>recoilReset?0:burstCount;
  const pattern=sustained[weapon];
  const index=burst-opening.length;
  const [yaw,pitch]=index<0 ? opening[burst] :
    pattern ? pattern[index%pattern.length] : pistol[Math.min(index,pistol.length-1)];
  // A slightly longer pause partially recovers the next round and unwinds
  // the remaining climb. Continuous fire never enters this interval.
  const t=burst && gap>settleDelay ? Math.min(1,(gap-settleDelay)/(recoilReset-settleDelay)) : 0;
  const retained=1-t*t*(3-2*t);
  const stance=player.crouched?.85:1;
  const scale=(weapon==='carbine'?.55:weapon==='smg'?.72:1)*stance*retained;
  const speedRatio=player.speed/4.8;
  let base=weapon==='marksman'?(player.scoped?.0001:.012):.0005;
  if(weapon==='rifle' && player.grounded){
    // The rifle settles into its accepted stance as lateral movement decays.
    // At full running speed both grips use the original moving cone.
    const resting=player.scoped?.00025:.0045;
    const moving=Math.min(1,speedRatio);
    base=resting*(1-moving)+base*moving;
  }
  const spread=(player.grounded?0:.044)+.014*speedRatio*(weapon==='smg'?.7:1)+base*stance;
  return {burst,nextBurst:1+Math.round(burst*retained),spread,yaw:yaw*scale,pitch:pitch*scale,
    resetSeconds:burst?Math.max(0,recoilReset-gap):0};
}
