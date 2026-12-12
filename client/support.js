// The server owns case visibility and appeal eligibility. Retain only the current modal's state.
const el=(tag,text,cls)=>{
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(cls)node.className=cls;
  return node;
};
export function openSupport({matchId,token}) {
  const previous=document.querySelector('dialog.siege-support');
  if(previous){previous.focus();return;}
  const dialog=el('dialog',undefined,'siege-support modalbox');
  dialog.style.cssText='position:fixed;inset:0;margin:auto;width:min(600px,92vw);max-height:82vh;padding:24px;overflow:auto;color:#eee9d8;background:#172329;border:1px solid #52605d;border-radius:8px;box-shadow:0 16px 80px #000b';
  const title=el('h2','Report history & appeals');
  title.id='support-dialog-title';dialog.setAttribute('aria-labelledby',title.id);
  const meta=el('p','Match '+(matchId||'unavailable'),'copy');
  const list=el('div');const status=el('p','Loading case history…','copy');status.setAttribute('role','status');
  const foot=el('div',undefined,'panel-actions');
  const close=el('button','Close');close.onclick=()=>dialog.close();
  const refresh=el('button','Refresh');refresh.onclick=()=>load();
  const policy=el('details'),summary=el('summary','Privacy and retention');
  policy.append(summary,el('p','A report records your seat, the reported seat, your reason, the server match ID and the tick. Match staff review the recorded interaction. Default retention is 30 days for replays, 90 days after a decision for cases, and 365 days for review audit records. Open cases, appeals, and incidents retain their evidence.','copy'));
  foot.append(refresh,close);dialog.append(title,meta,list,status,policy,foot);
  const cancel=new AbortController();
  dialog.addEventListener('close',()=>{cancel.abort();dialog.remove();},{once:true});
  for(const type of ['keydown','keyup'])dialog.addEventListener(type,event=>event.stopPropagation());
  document.body.append(dialog);dialog.showModal();close.focus();
  async function request(message){
    if(!matchId||!token)throw Error('Join a match to view your cases.');
    const response=await fetch('/api/support/'+encodeURIComponent(matchId),{method:'POST',cache:'no-store',credentials:'omit',signal:cancel.signal,
      headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(message)});
    if(!response.ok)throw Error((await response.text()).slice(0,240)||'Case history is unavailable.');
    return response.json();
  }
  async function load(){
    refresh.disabled=true;
    try{
      const {cases,resultReview,recording}=await request({type:'supportStatus'});
      list.replaceChildren();
      status.textContent=cases.length?'':'No cases associated with your seat in this match.';
      if(recording?.state==='unsealed'){
        const when={assembly:'during squad assembly',live:'after the horn',finalization:'while saving the result'}[recording.phase];
        list.append(el('p','The match service stopped reporting '+when+'. The recording has no final receipt.','copy'));
      }
      if(resultReview?.disposition==='void'){
        const note=el('p','Match result voided after a recorded service incident.','copy');
        list.append(note);
      }
      for(const c of cases) {
        const card=el('section');
        card.style.cssText='border-top:1px solid #405049;margin-top:18px;padding-top:12px';
        const title=c.state==='appealed'?'Appeal under review':(c.disposition||c.decision||c.state).replace(/^./,m=>m.toUpperCase());
        const head=el('h3',title,'panel-section');
        card.append(head,el('p',c.caseId,'copy'));
        if(c.reason)card.append(el('p',c.reason));
        if(c.decisionReason)card.append(el('p',c.decisionReason,'copy'));
        if(c.dispositionReason)card.append(el('p',c.dispositionReason,'copy'));
        if(c.canAppeal){
          const form=el('form'),label=el('label','Reason for appeal','form-line'),input=el('textarea'),submit=el('button','Submit appeal');
          input.required=true;input.minLength=2;input.maxLength=500;input.rows=3;
          label.append(input);submit.type='submit';form.append(label,submit);
          form.onsubmit=async ev=>{
            ev.preventDefault();submit.disabled=true;
            try{await request({type:'appeal',caseId:c.caseId,reason:input.value.trim()});await load();}
            catch(err){if(!cancel.signal.aborted)status.textContent=err.message;}
            finally{submit.disabled=false;}
          };
          card.append(form);
        }
        list.append(card);
      }
    }catch(err){if(!cancel.signal.aborted)status.textContent=err.message;}
    finally{refresh.disabled=false;}
  }
  void load();
}
