import {earnMatchXp} from './match-xp.js'

// Effects snapshot their upgrade at placement. Later gains, deaths and talent
// changes cannot upgrade a device that is already on the ground.
export const signatureRules=Object.freeze({
  flankRange:8,extraReach:12,
  repairRange:9,repairHp:32,repairCount:3,repairDelay:.75,
  supplyRange:8,healRange:7,healHp:18,smokeSeconds:4
})

function receipt(s,source,target,amount,others=0,extra={}){
  if(source._withholdSignature&&target===source.owner)return
  const life=s.players.find(p=>p.id===target)?.deaths
  s.emit('signature',{role:source.role,actor:source.owner,target,life,amount,others,x:source.x,z:source.z,...extra})
}

export function reportScan(s,e,count){
  if(count)receipt(s,e,e.owner,count)
}
export function reportSmoke(s,e,cloud){
  receipt(s,e,e.owner,signatureRules.smokeSeconds,0,{cloud:cloud.id})
}

const near=(a,b,r)=>Math.hypot(a.x-b.x,a.z-b.z)<=r
const above=(a,h)=>({x:a.x,y:a.y+h,z:a.z})

export function repairWave(s,e,clear){
  const {repairRange,repairHp,repairCount}=signatureRules
  const hurt=s.creeps.filter(c=>c.team===e.team&&c.hp>0&&c.hp<c.maxHp&&near(c,e,repairRange)&&
    clear(s,above(e,1),above(c,1)))
  hurt.sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp)
  let total=0
  const chosen=hurt.slice(0,repairCount)
  for(const c of chosen){
    const gain=Math.min(repairHp,c.maxHp-c.hp)
    c.hp+=gain
    total+=gain
  }
  receipt(s,e,e.owner,total,chosen.length,{radius:repairRange})
}

// Give up to half a magazine of reserves. Prefer a stowed primary that
// needs ammunition, then a sidearm. Leave the normal satchel visit intact.
export function refillGain(p,weapons){
  for(const gun of [p.primary,p.sidearm]){
    const w=weapons[gun?.id]
    if(w&&gun.reserve<w.reserve)return {gun,amount:Math.min(w.reserve-gun.reserve,Math.ceil(w.mag/2))}
  }
}
export function shareReserves(s,e,clear,eye,weapons){
  const radius=signatureRules.supplyRange
  let total=0,others=0
  for(const p of s.players){
    if(p.team!==e.team||!p.connected||p.hp<=0||!near(p,e,radius)||!clear(s,above(e,1),eye(p)))continue
    const gain=refillGain(p,weapons)
    if(!gain)continue
    gain.gun.reserve+=gain.amount
    total+=gain.amount
    if(p.id!==e.owner){others++;receipt(s,e,p.id,gain.amount)}
  }
  receipt(s,e,e.owner,total,others,{radius})
}

export function healGroup(s,p,patient,clear,eye){
  const radius=signatureRules.healRange
  const source={role:p.role,owner:p.id,x:patient.x,z:patient.z}
  let total=0,others=0,allies=0
  for(const ally of s.players){
    if(ally===patient||ally.team!==p.team||!ally.connected||ally.hp<=0||ally.hp>=ally.maxHp||
      !near(ally,patient,radius)||!clear(s,eye(patient),eye(ally)))continue
    const amount=Math.min(signatureRules.healHp,ally.maxHp-ally.hp)
    ally.hp+=amount
    total+=amount
    if(ally!==p){
      allies+=amount
      others++
      receipt(s,source,ally.id,amount)
      earnMatchXp(s,p,'heal','heal:'+ally.id)
    }
  }
  receipt(s,source,p.id,total,others,{radius})
  return {total,allies}
}
