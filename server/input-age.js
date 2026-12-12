// Timestamp this seat's own outbound snapshots on the host clock. A delayed
// batch must not become a new held action just because it arrived together.
// Keep the ring on the encoder so every new connection and round starts empty.
const size=64
export const maxPictureAge=1250
export function markPicture(wire,now){
  const sent=wire.sent??=new Array(size)
  sent[wire.serial%size]=now
}
export function pictureStatus(wire,seen,now){
  if(seen===undefined)return 'legacy'
  if(!Number.isSafeInteger(seen)||seen<1||seen>wire.serial||wire.serial-seen>=size)return 'expired'
  if(seen<=wire.pauseFloor)return 'paused'
  const sent=wire.sent?.[seen%size]
  return now>=sent&&now-sent<maxPictureAge?'current':'expired'
}
