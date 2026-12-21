/* Production-artifact PoseIQ tracking runtime regression tests.
   Run with: node tests/tracking-runtime-tests.js */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { productionScriptSource } = require('./production-script-loader');

function makeElement(id) {
  const ctx = {
    clearRect() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    setTransform() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    arc() {},
    fill() {},
  };
  return {
    id,
    textContent: '',
    className: '',
    disabled: false,
    value: '74',
    innerHTML: '',
    width: 640,
    height: 360,
    videoWidth: 1280,
    videoHeight: 720,
    readyState: 4,
    style: {},
    classList: { add() {}, remove() {}, toggle() {} },
    querySelector() { return makeElement(`${id}-child`); },
    querySelectorAll() { return []; },
    append() {},
    prepend() {},
    addEventListener() {},
    remove() {},
    play() { return Promise.resolve(); },
    getContext() { return ctx; },
    getBoundingClientRect() { return { width: 640, height: 360 }; },
  };
}

function makeContext() {
  const elements = new Map();
  const getElement = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  class HandsStub {
    constructor() {
      this.closed = false;
    }
    setOptions() {}
    onResults(cb) {
      this.cb = cb;
    }
    send() {
      return Promise.resolve();
    }
    close() {
      this.closed = true;
      return Promise.resolve();
    }
  }
  const context = {
    console,
    setTimeout,
    clearTimeout,
    setInterval() { return 1; },
    clearInterval() {},
    requestAnimationFrame() {},
    addEventListener() {},
    performance: { now: () => Date.now() },
    location: { search: '', href: 'http://127.0.0.1/' },
    URL,
    URLSearchParams,
    Blob,
    devicePixelRatio: 1,
    Hands: HandsStub,
    Peer: function PeerStub() {},
    ResizeObserver: class ResizeObserverStub {
      constructor() {}
      observe() {}
      disconnect() {}
    },
    navigator: { clipboard: null, mediaDevices: {} },
    document: {
      getElementById: getElement,
      querySelectorAll() { return []; },
      createElement() { return makeElement('created'); },
      head: { appendChild() {} },
    },
  };
  context.window = context;
  context.globalThis = context;
  return vm.createContext(context);
}

async function main() {
  const root = path.resolve(__dirname, '..');
  const scriptSource = productionScriptSource(root);

  const context = makeContext();
  vm.runInContext(scriptSource, context, { timeout: 5000 });

  const valid = Array.from({ length: 21 }, (_, i) => ({
    x: 0.32 + i * 0.004,
    y: 0.42 + i * 0.003,
    z: i * 0.001,
  }));
  const missingPoint = valid.slice();
  missingPoint[8] = undefined;
  const nanPoint = valid.slice();
  nanPoint[5] = { x: NaN, y: 0.5, z: 0 };

  context.__valid = valid;
  context.__missingPoint = missingPoint;
  context.__nanPoint = nanPoint;

  vm.runInContext(`
    if (!sanitizeLandmarks(__valid)) throw new Error('Valid landmarks were rejected');
    if (sanitizeLandmarks(__missingPoint) !== null) throw new Error('Undefined landmark was accepted');
    if (sanitizeLandmarks(__nanPoint) !== null) throw new Error('NaN landmark was accepted');
    if (cloneLm(__missingPoint) !== null) throw new Error('cloneLm accepted malformed landmarks');

    ingestFilterB[8] = undefined;
    const filtered = filterLandmarksAtIngestion(__valid, ingestFilterB, 1000);
    if (!filtered || filtered.length !== 21) throw new Error('Filter did not recover from missing bank entry');
    if (filterLandmarksAtIngestion(__missingPoint, ingestFilterB, 1033) !== null) throw new Error('Filter accepted undefined landmark');
    if (filterLandmarksAtIngestion(__nanPoint, ingestFilterB, 1066) !== null) throw new Error('Filter accepted NaN landmark');
  `, context, { timeout: 5000 });

  vm.runInContext(`
    rRunning = true;
    rConn = { open: true, sent: [], send(d) { this.sent.push(d); } };
    rStream = { getVideoTracks() { return [{ getSettings() { return { width: 1280, height: 720, frameRate: 30, facingMode: 'environment' }; } }]; } };
    rLastSend = 0;
    remoteInputTs = 2000;
    rProcessing = true;
    onRemoteHand({ multiHandLandmarks: [__missingPoint] });
    if (rProcessing) throw new Error('Malformed result left Camera B processing stuck');
    if (rConn.sent.some(d => d.type === 'hand')) throw new Error('Malformed result was sent as a hand packet');

    remoteInputTs = 2100;
    onRemoteHand({ multiHandLandmarks: [__valid], multiHandedness: [{ label: 'Right', score: 1 }] });
    if (!rConn.sent.some(d => d.type === 'hand' && d.landmarks && d.landmarks.length === 21)) {
      throw new Error('Next valid Camera B result did not recover');
    }
  `, context, { timeout: 5000 });

  await vm.runInContext(`
    (async () => {
      calibration = { K: 'keep', R: [[1,0,0],[0,1,0],[0,0,1]], t: [1,0,0] };
      metricScaleMm = 123;
      ingestFilterB = Array.from({ length: 21 }, () => [{ x: 1 }, { x: 1 }]);
      rHands = makeHands(onRemoteHand);
      rRunning = true;
      rProcessing = true;
      rInferStartAt = now() - 2000;
      rLastTrackerRestartAt = 0;
      rTrackerRestarting = false;
      rTrackerRecovering = false;
      rTrackerRestartAttempts = 0;
      await restartRemoteTracker();
      if (rProcessing) throw new Error('Restart did not release Camera B processing flag');
      if (!rTrackerRecovering) throw new Error('Restart did not enter recovery state');
      if (calibration.K !== 'keep' || metricScaleMm !== 123) throw new Error('Tracker restart changed calibration state');
      if (!ingestFilterB.every(v => Array.isArray(v) && v[0] === null && v[1] === null)) {
        throw new Error('Tracker restart did not reset Camera B ingestion filter');
      }
      remoteInputTs = 2300;
      onRemoteHand({ multiHandLandmarks: [__valid] });
      if (rTrackerRecovering) throw new Error('Valid result did not clear recovery state');
      if (!rConn.sent.some(d => d.message === 'Camera B tracking recovered')) {
        throw new Error('Recovery status was not sent');
      }
    })()
  `, context, { timeout: 10000 });

  console.log('PASS tracking runtime regression tests');
}

main().catch((err) => {
  console.error(err && err.stack || err);
  process.exit(1);
});
