// A sent command, an advancing movement ACK and an authoritative purchase are
// separate facts. Only the submitting owner's decision can settle this order.
export const ORDER_TIMEOUT_MS = 3500

export function armoryConfirmation(order, state, owner) {
  if (!order || !owner || order.matchId !== state?.matchId || order.ownerId !== owner.id) return null
  if (order.kind === 'fountain-loan') {
    if (order.death!==owner.deaths || !(owner.hp>0) || state.observerId!==owner.id) return null
    const receipt=owner.armoryReceipt, loan=owner.loanElection
    if (receipt?.inputSeq===order.seq && receipt.revision>order.revision && receipt.type==='notice' &&
        (receipt.action==='fountain-loan'||receipt.action==='armory')) return {accepted:false,receipt}
    if ((state.ack??owner.ack)>=order.seq && loan?.death===owner.deaths && loan.source==='fountain' &&
        loan.status==='granted' && loan.at>=order.at && loan.at<=state.time && owner.primary?.id==='smg' &&
        owner.primary.loan) return {accepted:true,fountainLoan:true}
    return null
  }
  if (order.kind === 'loan') {
    const election = owner.loanElection
    if (election?.inputSeq !== order.seq || election.death !== order.death || !election.requested) return null
    if (election.status === 'pending' || election.status === 'granted') return { accepted:true, loan:true }
    return election.status === 'ineligible' ? { accepted:false, loan:true } : null
  }
  const receipt = owner.armoryReceipt
  if (receipt?.inputSeq !== order.seq || !(receipt.revision > order.revision)) return null
  if (receipt.type === 'notice' && receipt.action === 'armory') return { accepted:false, receipt }
  // A fast return may replace the reservation receipt with its actual delivery
  // before the next client snapshot. The input sequence still identifies it.
  if(order.items[0]==='reserve'&&['queued','purchase'].includes(receipt.type)&&
      receipt.items?.length===1&&receipt.items[0]===order.items[1])return {accepted:true,receipt}
  const expected=order.items[0]==='reserve'?['reserved']:order.items[0]==='unreserve'?['cancelled']:['queued','purchase']
  if (!expected.includes(receipt.type) || !Array.isArray(receipt.items) ||
      receipt.items.length !== order.items.length || receipt.items.some((item,i)=>item !== order.items[i])) return null
  return { accepted:true, receipt }
}
