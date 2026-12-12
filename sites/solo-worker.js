import {createSoloLoop} from './solo-loop.js';

const match = createSoloLoop(packet => self.postMessage(packet));
self.onmessage = event => match.receive(event.data);
