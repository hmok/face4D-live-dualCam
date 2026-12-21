/* Production-artifact calibration smoke test.
   Loads the actual index.html script and calls the real solveCalibration path.
   Run with: node tests/production-calibration-smoke.js */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { productionScriptSource } = require('./production-script-loader');

async function loadNumeric(context) {
  const urls = [
    'https://cdnjs.cloudflare.com/ajax/libs/numeric/1.2.6/numeric.min.js',
    'https://cdn.jsdelivr.net/npm/numeric@1.2.6/numeric.min.js',
  ];
  let lastError;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url} ${res.status}`);
      vm.runInContext(await res.text(), context, { timeout: 5000 });
      if (context.numeric) return;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('numeric.js failed to load');
}

function makeElement() {
  return {
    textContent: '',
    className: '',
    disabled: false,
    value: '74',
    innerHTML: '',
    style: {},
    classList: { add() {}, remove() {}, toggle() {} },
    querySelector() { return makeElement(); },
    querySelectorAll() { return []; },
    append() {},
    prepend() {},
    addEventListener() {},
    remove() {},
    getBoundingClientRect() { return { width: 640, height: 360 }; },
  };
}

function makeContext() {
  const elements = new Map();
  const getElement = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement());
    return elements.get(id);
  };
  const context = {
    console,
    setTimeout,
    clearTimeout,
    requestAnimationFrame() {},
    addEventListener() {},
    location: { search: '', href: 'http://127.0.0.1/' },
    URL,
    URLSearchParams,
    Blob,
    devicePixelRatio: 1,
    navigator: { clipboard: null, mediaDevices: {} },
    document: {
      getElementById: getElement,
      querySelectorAll() { return []; },
      createElement() { return makeElement(); },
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
  await loadNumeric(context);
  vm.runInContext(scriptSource, context, { timeout: 5000 });

  if (typeof context.runGeometryPreflight !== 'function') throw new Error('runGeometryPreflight is not callable');
  if (typeof context.runSyntheticCalibrationSmokeTest !== 'function') throw new Error('runSyntheticCalibrationSmokeTest is not callable');

  const ready = vm.runInContext('runGeometryPreflight(true)', context, { timeout: 20000 });
  if (ready !== true) throw new Error('Geometry preflight did not return true');

  const cal = vm.runInContext('runSyntheticCalibrationSmokeTest()', context, { timeout: 20000 });
  for (const key of ['E', 'R', 't', 'medianError', 'medianReprojPx', 'cheirality', 'rigAngle']) {
    if (cal[key] == null || (typeof cal[key] === 'number' && !Number.isFinite(cal[key]))) {
      throw new Error(`Synthetic calibration result missing finite ${key}`);
    }
  }

  const debugSummary = vm.runInContext(`(() => {
    fixedIntrinsics = { dfovA: 74, dfovB: 74, source: 'SYNTHETIC_SMOKE' };
    calPairs = makeSyntheticCalibrationPairs(24);
    calRejected = 0;
    calMetrics = { collection: 100, geometry: 100 };
    calibration = solveCalibration(calPairs);
    const debug = buildCalibrationDebug();
    return {
      selectedPairs: debug.counts.selectedPairs,
      fovRows: debug.fovSensitivity.length,
      hasFirstTrace: !!debug.firstCorrespondenceTrace,
      hasPairs: debug.pairs.length,
    };
  })()`, context, { timeout: 30000 });

  if (!debugSummary.selectedPairs || !debugSummary.hasPairs || !debugSummary.hasFirstTrace) {
    throw new Error(`Debug export smoke failed: ${JSON.stringify(debugSummary)}`);
  }

  console.log('PASS production solveCalibration smoke test');
}

main().catch((err) => {
  console.error(err && err.stack || err);
  process.exit(1);
});
