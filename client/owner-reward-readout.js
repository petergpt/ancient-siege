import {finishCoinHandoff} from './finish-coin-handoff.js';

const finishDwellMs = 4200;

const fallenUnit = {
  en: {melee:'Melee creep down', ranged:'Ranged creep down', siege:'Siege creep down', vanguard:'Vanguard down'},
  es: {melee:'Cayó el súbdito cuerpo a cuerpo', ranged:'Cayó el súbdito a distancia', siege:'Cayó el súbdito de asedio', vanguard:'Cayó la vanguardia'},
};

function finishLabel(count, language) {
  if (count === 1) return language === 'es' ? 'Tu remate' : 'Your finish';
  return language === 'es' ? 'Tus ' + count + ' remates' : 'Your ' + count + ' finishes';
}

// Each entry here has already passed the owner's credit-ID deduplication.
// The field effect may disappear behind cover without changing this receipt.
export function earnedLines(groups, language) {
  let finishes = 0, finishAmount = 0, shareAmount = 0, campAmount = 0, unknownSource = false;
  for (const group of groups) {
    if (group.kind === 'creep' && group.role === 'finish' ||
        group.kind === 'operator' && group.role === 'kill') {
      finishes += group.count;
      finishAmount += group.delta;
    } else if (group.kind === 'camp') {
      campAmount += group.delta;
    } else if ((group.kind === 'lane' || group.kind === 'creep') && group.role === 'share') {
      shareAmount += group.delta;
      // An anonymous lane grant can also be a distant finish outside sight.
      if (group.kind === 'lane') unknownSource = true;
    }
  }
  const es = language === 'es';
  const result = [];
  if (campAmount) result.push({kind:'camp', label:es?'Campamento':'Camp bounty', amount:campAmount});
  if (finishes) {
    result.push({kind:'finish', count:finishes, label:finishLabel(finishes, language), amount:finishAmount});
  }
  if (shareAmount) {
    const label = groups.length===1 && groups[0].unit==='vanguard' ? (es?'Reparto de vanguardia':'Vanguard share') :
      unknownSource ? (es ? 'Ingreso de línea' : 'Lane credit') :
      (es ? 'Reparto cercano' : 'Nearby share');
    result.push({kind:'share', label, amount:shareAmount});
  }
  return result;
}

export function mountRewardReadout(node) {
  const slots = new Map();
  const picture = finishCoinHandoff(node);
  function remove(kind) {
    const slot = slots.get(kind);
    if (!slot) return;
    clearTimeout(slot.timer);
    if (kind === 'finish') picture.clear();
    slot.row.remove();
    slots.delete(kind);
    node.hidden = slots.size === 0;
  }
  function present(batch) {
    const lines = earnedLines(batch.groups, batch.language);
    const now = performance.now();
    for (const {kind,count,label,amount} of lines) {
      let slot = slots.get(kind);
      if (!slot) {
        const doc = node.ownerDocument;
        const row = doc.createElement('span');
        const name = doc.createElement('span');
        const sum = doc.createElement('strong');
        row.dataset.earning = kind;
        row.append(name, doc.createTextNode(' '), sum);
        let coin;
        if (kind === 'finish') {
          coin = doc.createElement('span');
          coin.className = 'owner-finish-coin';
          coin.setAttribute('aria-hidden', 'true');
          row.prepend(coin);
          node.prepend(row);
        } else {
          node.append(row);
        }
        slot = {row, name, sum, coin};
        slots.set(kind, slot);
      }
      clearTimeout(slot.timer);
      slot.row.lang = batch.language === 'es' ? 'es' : 'en';
      if (kind === 'finish') {
        // A throttled timer can leave an expired row in the DOM.
        const continuing = now < slot.expiresAt;
        if (!continuing) delete slot.row.dataset.witnessed;
        slot.count = continuing ? slot.count + count : count;
        slot.amount = continuing ? slot.amount + amount : amount;
        slot.expiresAt = now + finishDwellMs;
        picture.paid(batch.awards,slot.expiresAt,continuing);
        slot.name.textContent = finishLabel(slot.count, batch.language);
        slot.sum.textContent = '+' + slot.amount + ' CR';
      } else {
        slot.name.textContent = label;
        slot.sum.textContent = '+' + amount + ' CR';
      }
      node.hidden = false;
      // A later nearby payment has its own clock and cannot replace the finish.
      slot.timer = setTimeout(() => remove(kind), kind === 'finish' ? finishDwellMs : 2000);
    }
    // Wallet-label suppression compares only the newly accepted batch.
    return lines.reduce((total, line) => total + line.amount, 0);
  }
  function witnessed(creditId) {
    const slot = slots.get('finish');
    const unit = slot && picture.witnessed(creditId);
    if (!unit) return;
    slot.row.dataset.witnessed = 'true';
    if (slot.count === 1) slot.name.textContent = fallenUnit[slot.row.lang][unit];
  }
  return {present, witnessed, handoff:proof=>picture.handoff(proof,slots.get('finish')?.coin), clearHandoff:picture.clear, clear() { remove('finish'); remove('share'); remove('camp'); }};
}
