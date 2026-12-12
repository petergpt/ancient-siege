// These strings present the owner's accepted grant and buy window. The tracker
// supplies the source, latest credit ID, personal amount and share count.
import {savingsText} from './armory-savings.js'

const sources={
  en:{level:'Level bonus',lane:'Lane bounty',income:'Team income',elimination:'Operator reward',assist:'Assist',refund:'Refund',other:'Wallet'},
  es:{level:'Bono de nivel',lane:'Recompensa de línea',income:'Ingresos del equipo',elimination:'Recompensa por operador',assist:'Asistencia',refund:'Reembolso',other:'Saldo'}
}
export const spanishWeapons={pistol:'Pistola de servicio',heavy:'Pistola pesada',smg:'Subfusil compacto',scatter:'Escopeta',carbine:'Carabina',rifle:'Fusil de servicio',support:'Fusil de apoyo',marksman:'Fusil de tirador'}

export function walletCueCopy(cue,status,lane,buyKey,language){
  const lang=language==='es'?'es':'en'
  const source=sources[lang][cue.source]??sources[lang].other
  const sameGrant=cue.source==='lane'&&cue.creditId!=null&&lane?.id===cue.creditId
  if(cue.kind==='upgrade'){
    const es=lang==='es',price=cue.price.toLocaleString(es?'es-ES':'en-US',{useGrouping:'always'})+' CR'
    const item=es?spanishWeapons[cue.id]:cue.name
    const action=buyKey?' · '+buyKey+(es?' Armería':' Armory'):''
    const visible=item+' · '+price+action
    return {visible,announcement:source+' · '+visible,lang}
  }
  if(cue.kind==='return'){
    const es=lang==='es',price=cue.price.toLocaleString(es?'es-ES':'en-US',{useGrouping:'always'})+'\u00a0CR'
    // Use the name printed on the fountain's actual equipment button.
    const item=cue.name+(es?' disponible · ':' affordable · ')+price
    const action=buyKey?buyKey+(es?' abre la armería':' opens Armory'):(es?'Armería':'Armory')
    const visible=(sameGrant?'':source+' · ')+item+' · '+action
    const announcement=source+' · '+cue.name+(es?' disponible por ':' now affordable for ')+price+' · '+action
    return {visible,announcement,lang}
  }
  if(status?.reserve){
    const es=lang==='es',name=es?spanishWeapons[status.id]??status.name:status.name
    const line=savingsText({...status,name},buyKey,false,lang)
    return {visible:line,announcement:source+' · '+line,lang}
  }
  let full,short
  if(lang==='es'){
    const name=spanishWeapons[status.id]??status.name
    const action={closed:'Armería cerrada',reforming:'Tras la reaparición con Égida',field:buyKey+' en la fuente o en el próximo refuerzo',
      fountain:buyKey+' para comprar en la fuente',reinforcement:buyKey+' para encargar el arma para el refuerzo'}[status.window]
    full=name+' disponible'+(action?' · '+action:'')
    short=status.window==='field'?name+' disponible · '+buyKey+' en fuente o refuerzo':full
  }else{
    full=savingsText(status,buyKey)
    short=status.window==='field'?status.name+' affordable · '+buyKey+' at fountain or reinforcement':full
  }
  return {visible:(sameGrant?'':source+' · ')+short,announcement:source+' · '+full,lang}
}
