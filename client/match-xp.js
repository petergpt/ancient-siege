import {WEAPONS} from '../game/combat.js';

const labels = {
  en:{title:'Match resupply',key:'Armory',ready:'resupply ready',done:'Track complete',next:'Next resupply',
    rules:'At 50 and 100 XP, choose one reserve magazine. Earn 25 for an assist, claiming a new Watcher, or escorting your wave within 16 m as you see it hit a new tower. A visible personal creep finish earns 10. XP lasts this match.',
    primary:'Primary',sidearm:'Sidearm',missing:'No gun',full:'Reserve full',rounds:'reserve rounds',
    assist:'Assist',escort:'Wave escort',watcher:'Watcher claimed',finish:'Creep finish',
    dead:'Available after you return.',unearned:'Earn the next resupply first.',granted:'Resupplied',waiting:'Reserve choice saved for later.'},
  es:{title:'Reabastecimiento de partida',key:'Armería',ready:'reabastecimiento disponible',done:'Progreso completo',next:'Próximo reabastecimiento',
    rules:'A los 50 y 100 XP, elige un cargador de reserva. Gana 25 por una asistencia, al reclamar un Vigilante nuevo o por ver a tu oleada golpear una torre nueva a 16 m o menos. Rematar a un súbdito visible da 10. Los XP duran esta partida.',
    primary:'Principal',sidearm:'Secundaria',missing:'Sin arma',full:'Reserva llena',rounds:'balas de reserva',
    assist:'Asistencia',escort:'Escolta de oleada',watcher:'Vigilante reclamado',finish:'Súbdito rematado',
    dead:'Disponible tras regresar.',unearned:'Gana el próximo reabastecimiento.',granted:'Reabastecido',waiting:'Elección guardada para más tarde.'}
};
const languageFor = value => value==='es'?'es':'en';
function write(element, text) {
  if(element && element.textContent!==text)element.textContent=text;
}

export function mountMatchXp(parent, language, choose) {
  const lang=languageFor(language), c=labels[lang];
  parent.insertAdjacentHTML('afterbegin','<section id="loadout-xp" lang="'+lang+'" aria-labelledby="match-xp-title">'+
    '<h3 class="panel-section" id="match-xp-title">'+c.title+'</h3><p class="copy" data-xp-progress></p>'+
    '<div class="panel-actions"><button class="secondary" type="button" data-xp-choice="primary"></button>'+
    '<button class="secondary" type="button" data-xp-choice="sidearm"></button></div>'+
    '<p class="copy" data-xp-status role="status"></p><details><summary>'+ (lang==='es'?'Cómo ganar XP':'How to earn XP')+
    '</summary><p class="copy">'+c.rules+'</p></details></section>');
  const section=parent.querySelector('#loadout-xp');
  section.addEventListener('click',event=>{
    const button=event.target.closest('[data-xp-choice]');
    if(button && !button.disabled){event.stopPropagation();choose(button.dataset.xpChoice);}
  });
}

export function showMatchXp(hud, section, state, owner, key, language) {
  const xp=state.variant==='loadout' && owner.matchXp, lang=languageFor(language), c=labels[lang];
  const hidden=!xp || state.phase==='ended';
  if(hud.hidden!==hidden)hud.hidden=hidden;
  if(!xp){
    write(hud,'');
    section?.remove();
    return;
  }
  const total=xp.xp+'/'+(xp.target??xp.cap)+' XP';
  const last=xp.last?'+'+xp.last.amount+' '+c[xp.last.reason]:'';
  const available=xp.available?' · '+key+' · '+c.ready:'';
  write(hud, total + available + (last && xp.last.at>=state.time-5?' · '+last:''));
  if(hud.lang!==lang)hud.lang=lang;
  if(!section)return;
  const status=section.querySelector('[data-xp-status]');
  const forecast=xp.target?c.next+' · '+xp.target+' XP':c.done;
  write(section.querySelector('[data-xp-progress]'),'Lv '+xp.level+' · '+total+' · '+forecast+
    (xp.available?' · '+xp.available+' × '+c.ready:'')+(last?' · '+last:''));
  for(const button of section.querySelectorAll('[data-xp-choice]')){
    const choice=button.dataset.xpChoice,gun=owner[choice],spec=gun&&WEAPONS[gun.id];
    const amount=spec?Math.min(spec.mag,spec.reserve-gun.reserve):0;
    button.disabled=!(xp.available && owner.hp>0 && state.phase==='live' && !state.paused && amount>0);
    write(button,c[choice]+' · '+(!spec?c.missing:amount<=0?c.full:'+'+amount+' '+c.rounds));
  }
  const claim=xp.claim;
  const receipt=claim?.result==='filled'?c.granted+' · '+c[claim.choice]+' +'+claim.amount:
    claim?c[claim.result]:'';
  write(status,owner.hp<=0 && xp.available?c.dead:receipt || '');
}
