export const assaultThresholds=Object.freeze([0,50,125,225,350])
export const levelCredits=Object.freeze({3:250,4:400})
// The first battle cry and wave clash can unlock a style together. The
// next clashes can earn a signature. A beacon needs direct contributions.
export const talentLevel=2
export const levelDiscount=level=>5*(level-1)
export const discountedCooldown=(seconds,bonus)=>seconds*(100-bonus)/100
export const assaultRewards=Object.freeze({finish:10,laneAssist:5,wave:25,rally:25,heal:15,hero:20,assist:25,watcher:25,camp:30,escort:35})
export const waveXpRules=Object.freeze({range:20,activeSeconds:8,throughLevel:3})
export const rallyRules=Object.freeze({reach:10,hold:4,escort:18,cooldown:60,height:1.5,radius:.36})

// Each pair changes only the next cast. The ordinary profile also supplies the
// comparison values in the chooser. None of these modify a live effect.
export const roles = {
  scout: {
    base:{reach:18, cosine:.55}, I:{reach:12, cosine:0}, II:{reach:24, cosine:.8}
  },
  warden: {
    base:{duration:25, cooldown:50}, I:{duration:15, cooldown:36}, II:{duration:40, cooldown:64}
  },
  quartermaster: {
    base:{duration:12, hold:.75}, I:{duration:7, hold:.35}, II:{duration:22, hold:1.25}
  },
  medic: {
    base:{duration:2, heal:30}, I:{duration:1, heal:20}, II:{duration:3, heal:40}
  },
  trickster: {
    base:{delay:1, trail:3}, I:{delay:.25, trail:2}, II:{delay:2, trail:5}
  }
}
export const rallyOrder=value=>value==='beacon'||value==='role'
export const validTalent = value => value==='base' || value==='I' || value==='II'||rallyOrder(value)
