// The strip describes the accepted inventory of the operator whose living
// first-person frame is on screen. A local slot request never selects a row.
import {WEAPONS} from '../game/combat.js'
import {spanishWeapons} from './sparse-wallet.js'
import {bindingKeyName,bindingLabel} from './weapon-controls.js'

const slots=['primary','sidearm','knife']
export const weaponSlotsMarkup='<div id="weapon-slots" role="list" hidden>'+slots.map(slot=>
  '<div role="listitem" data-weapon-slot="'+slot+'"><i data-slot-picture aria-hidden="true"></i><span data-slot-name></span> <kbd data-slot-keys></kbd> <span data-slot-ammo hidden></span></div>'
).join('')+'</div>'

export function weaponSlotsOwner(state,owner,picture) {
  return Boolean(state && owner && owner.connected!==false && owner.hp>0 &&
    state.phase==='live' && !state.paused && !state.result && state.observerId===owner.id &&
    picture?.phase==='self' && picture.matchId===state.matchId && picture.ownerId===owner.id &&
    picture.viewedId===owner.id)
}

export function weaponSlotRow(slot,owner,bindings,language,keycap) {
  const es=language==='es', knife=slot==='knife'
  const item=knife?'knife':owner[slot]?.id
  const weapon=WEAPONS[item]
  const id=knife||weapon?.slot===slot?item:null
  const keys=bindings[slot], codes=(Array.isArray(keys)?keys:[keys]).filter(Boolean)
  const name=knife?(es?'Cuchillo':'Knife'):id?(es?spanishWeapons[id]:weapon.name):(es?'Sin equipar':'Empty')
  const loan=Boolean(id && !knife && owner[slot]?.loan)
  const itemName=loan?name+(es?' · Préstamo':' · Bound'):name
  const binding=codes.map(code=>bindingKeyName(code,keycap(code),language)).join(' / ')||(es?'Sin asignar':'Unbound')
  return {id,itemName,binding,selected:Boolean(id && owner.slot===slot && owner.weapon===id),
    loan, label:bindingLabel(slot,language)}
}

// A switch can interrupt a reload. Show what is actually in the other gun
// without promising a shot before its normal draw and firing deadlines.
export function fallbackAmmoSlot(owner,time) {
  const slot=owner.slot
  if(slot!=='primary' && slot!=='sidearm')return null
  const held=owner[slot]
  if(!held || held.id!==owner.weapon || WEAPONS[held.id]?.slot!==slot)return null
  if(held.mag!==0 && !(owner.reloadUntil>time))return null
  const alternate=slot==='primary'?'sidearm':'primary'
  const gun=owner[alternate]
  if(!gun || WEAPONS[gun.id]?.slot!==alternate)return null
  return Number.isSafeInteger(gun.mag) && gun.mag>=0 &&
    Number.isSafeInteger(gun.reserve) && gun.reserve>=0 ? alternate : null
}

export function createWeaponSlots(region,keycap) {
  const rows=slots.map(slot=>{
    const node=region.querySelector('[data-weapon-slot="'+slot+'"]')
    return {node,name:node.querySelector('[data-slot-name]'),keys:node.querySelector('[data-slot-keys]'),
      ammo:node.querySelector('[data-slot-ammo]')}
  })
  let inventory=null
  function clear() {
    if (!inventory) return
    region.hidden=true
    for(const {node,name,keys,ammo} of rows){
      delete node.dataset.weapon
      delete node.dataset.selected
      delete node.dataset.loan
      delete node.dataset.empty
      delete node.dataset.available
      node.removeAttribute('aria-current')
      node.removeAttribute('aria-label')
      name.textContent=keys.textContent=ammo.textContent=''
      ammo.hidden=true
    }
    inventory=null
  }
  function present(owner,bindings,language,time) {
    if (!owner) {clear();return}
    const alternate=fallbackAmmoSlot(owner,time)
    const gun=alternate?owner[alternate]:null
    const signature=[owner.primary?.id,owner.primary?.loan,owner.sidearm?.id,owner.sidearm?.loan,
      owner.slot,owner.weapon,alternate,gun?.mag,gun?.reserve,language,bindings.primary,bindings.sidearm,bindings.knife]
    if(inventory && signature.every((value,index)=>value===inventory[index]))return
    inventory=signature
    region.lang=language==='es'?'es':'en'
    region.setAttribute('aria-label',language==='es'?'Tus armas':'Your weapons')
    rows.forEach(({node,name,keys,ammo},index)=>{
      const slot=slots[index],row=weaponSlotRow(slot,owner,bindings,language,keycap)
      name.textContent=row.itemName;keys.textContent=row.binding
      node.dataset.weapon=row.id??''
      node.toggleAttribute('data-empty',!row.id)
      node.toggleAttribute('data-loan',row.loan)
      node.toggleAttribute('data-selected',row.selected)
      node.dataset.available=String(Boolean(row.id))
      if (row.selected) node.setAttribute('aria-current','true')
      else node.removeAttribute('aria-current')
      const selected=row.selected ? (language==='es'?' · En mano':' · In hand') : ''
      const showAmmo=slot===alternate
      ammo.hidden=!showAmmo
      ammo.textContent=showAmmo?gun.mag+'/'+gun.reserve:''
      let amounts=''
      if(showAmmo)amounts=language==='es'?' · Cargador: '+gun.mag+' · Reserva: '+gun.reserve
        :' · Magazine: '+gun.mag+' · Reserve: '+gun.reserve
      node.setAttribute('aria-label',row.label+' · '+row.itemName+' · '+row.binding+selected+amounts)
    })
    region.hidden=false
  }
  return {present,clear}
}
