import {BUILD} from '../game/release.js';
import {createSoloHost} from './solo-host.js';

// The normal worker and the restricted-embed fallback use the same clock.
// A paused match only wakes to send heartbeats. A completed match sleeps.
export function createSoloLoop(send, fail = error => { throw error; }) {
  const host = createSoloHost({build:BUILD, send});
  let timer, scheduled = Infinity, closed = false;

  function close() {
    closed = true;
    clearTimeout(timer);
  }

  function dispatch(packet) {
    if (closed) return;
    try {
      if (packet === undefined) host.pump();
      else host.receive(packet);
      const next = host.deadline();
      if (next === scheduled) return;
      clearTimeout(timer);
      scheduled = next;
      if (Number.isFinite(next)) {
        timer = setTimeout(() => {
          scheduled = Infinity;
          dispatch();
        }, Math.max(0, Math.ceil(next - performance.now())));
      }
    } catch (error) {
      close();
      fail(error);
    }
  }
  return {receive:dispatch, close};
}
