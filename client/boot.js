import {localPlay} from './match-host.js';
import {parseRoomQuery,selectedInvitePath} from './room-invite.js';
import {reserveReturningSeat,seatEntry,chooseSeat} from './return-seat.js';
// The module entry stays small enough to display a retry screen when the renderer
// or a mandatory asset fails to load. All URLs resolve within this page's release.
const boot=document.querySelector('#startup');
const text=boot.querySelector('p'), retry=boot.querySelector('button');
const es=document.documentElement.dataset.starterLanguage==='es';
if(es){
  boot.lang='es';
  text.textContent='Cargando el campo de batalla…';
  retry.textContent='Volver a intentar';
}
let failure=false;
retry.onclick=()=>location.reload();
function failed(e){
  failure=true;
  const starter=document.getElementById('starter-shop'), aim=starter?.pendingStarterAim;
  if(aim){
    aim.interrupted=true;
    aim.detach();
    aim.ready.then(()=>{
      if(starter.pendingStarterAim===aim && document.pointerLockElement===document.getElementById('game'))
        document.exitPointerLock();
    });
  }
  boot.hidden=false;retry.hidden=false;boot.setAttribute('role','alert');
  text.textContent=(es?'No se pudo cargar el campo de batalla. ':'The battlefield could not load. ')+
    (e?.message||(es?'Comprueba la conexión y vuelve a intentarlo.':'Check your connection and try again.'));
  retry.focus();
}
async function loadAsset(item,cache){
  const name=item.url.split('/').at(-1);
  const response=await fetch(item.url,{cache});
  if(!response.ok)throw Error(name+' returned '+response.status+'.');
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength!==item.bytes)throw Error('Incomplete download for '+name+'.');
  if(crypto.subtle && item.sha256){
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    const hex=Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('');
    if(hex!==item.sha256)throw Error('The downloaded '+name+' failed its integrity check.');
  }
}
async function preload(){
  const response=await fetch('/asset-manifest.json');
  if(!response.ok){
    if(response.status===404 && !(await (await fetch('/health')).json()).protocol)return;
    throw Error('Asset manifest is unavailable.');
  }
  const {assets}=await response.json();
  let loaded=0;
  const total=assets.reduce((n,a)=>n+a.bytes,0);
  function progress(){
    if(failure)return;
    const remaining=Math.ceil((total-loaded)/1024);
    const info=remaining>0?(es?'Preparando la partida · Faltan '+remaining.toLocaleString('es-ES')+' KiB':
      'Preparing battlefield · '+remaining.toLocaleString()+' KiB remaining'):(es?'Campo de batalla listo':'Battlefield ready');
    boot.style.setProperty('--loaded',(total?100*loaded/total:100)+'%');
    text.textContent=info;
    window.siegeLoading={remaining,total,text:info};
    const label=document.querySelector('#asset-status');
    if(label){label.hidden=!remaining;label.textContent=info;}
    window.dispatchEvent(new CustomEvent('siege:loading',{detail:{remaining,total,text:info}}));
  }
  progress();
  const work=assets.slice();await Promise.all(Array.from({length:6},async()=>{
    while(work.length){
      const item=work.shift();
      try{await loadAsset(item,'force-cache');}
      catch{await loadAsset(item,'reload');}
      loaded+=item.bytes;progress();
    }
  }));
}
function showInviteChoice(){
  const entry=seatEntry();
  if(!entry.conflict)return false;
  const panel=document.querySelector('#seat-invite-choice');
  const invite=panel.querySelector('[data-seat-choice=invite]'),resume=panel.querySelector('[data-seat-choice=resume]');
  document.querySelector('#seat-choice-copy').textContent='You were invited to private room '+entry.invite+'. This tab also has a seat in room '+entry.seat.room+'.';
  invite.textContent='Join private room '+entry.invite;
  resume.textContent='Resume previous match '+entry.seat.room;
  if(es){
    panel.lang='es';
    panel.querySelector('h1').textContent='Elige tu partida';
    panel.querySelector('#seat-choice-copy').textContent='Tienes una invitación a la sala privada '+entry.invite+'. Esta pestaña conserva tu plaza en la sala '+entry.seat.room+'.';
    invite.textContent='Unirse a la sala privada '+entry.invite;
    resume.textContent='Reanudar la partida '+entry.seat.room;
    panel.querySelector('[data-invite-new-tab]').textContent='Abrir la invitación en otra pestaña';
  }
  // The choice resolves by navigation. Keep Tab inside the two destinations.
  document.querySelector('#starter-shop').inert=true;
  let leaving=false;
  panel.addEventListener('click',event=>{
    const choice=event.target.closest('[data-seat-choice]');
    if(!choice||leaving)return;
    try{
      const destination=chooseSeat(entry,choice.dataset.seatChoice);
      if(!destination){location.reload();return;}
      leaving=true;invite.disabled=resume.disabled=true;location.replace(destination);
    }catch{
      document.querySelector('#seat-choice-copy').textContent=es?'No se pudo guardar tu plaza en la sala '+entry.seat.room+'. Reanuda aquí o abre la invitación en otra pestaña.':'This tab could not back up your seat in room '+entry.seat.room+'. Resume here or open the invitation in a new tab.';
      const link=panel.querySelector('[data-invite-new-tab]');
      link.href=selectedInvitePath(entry.invite,location.search);link.hidden=false;link.focus();
    }
  });
  boot.hidden=true;panel.hidden=false;invite.focus();
  return true;
}
async function start(){
  reserveReturningSeat();
  // The static edition uses hashed bundles. The browser already loads and validates
  // their module graph. Optional art loads on use in both editions.
  window.siegeAssetsReady=localPlay?Promise.resolve():preload();
  window.siegeAssetsReady.catch(failed);
  await import('./main.js');
  // Operations can accept a deployment or open the manual while its 3D scene warms.
  // The join path waits for both the mandatory files and GPU preparation.
  if(retry.hidden){
    boot.hidden=true;
    const label=document.querySelector('#asset-status');
    if(label&&window.siegeLoading){label.hidden=!window.siegeLoading.remaining;label.textContent=window.siegeLoading.text;}
    performance.mark('siege-lobby-interactive');
  }
}
if(!parseRoomQuery(location.search)||localPlay&&new URLSearchParams(location.search).has('room')){
  document.getElementById('starter-shop').hidden=true;
  const spanish = document.documentElement.dataset.starterLanguage === 'es';
  boot.hidden=false;boot.setAttribute('role','alert');
  text.textContent=spanish?'La sala o el modo del enlace no es válido.':'Invalid room or game mode in this link.';
  const lobby=document.createElement('a');lobby.href=localPlay?location.pathname:'/';lobby.textContent=spanish?'Volver al inicio':'Back to hero selection';text.append(' ',lobby);
}else try{if(!showInviteChoice())await start();}catch(e){failed(e);}
