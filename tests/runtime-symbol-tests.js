/* Static runtime-symbol regression test for app.html.
   Run with: node tests/runtime-symbol-tests.js */

const fs = require('fs');
const path = require('path');
const { productionScriptSource } = require('./production-script-loader');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'app.html'), 'utf8');
const scriptSource = productionScriptSource(root);
new Function(scriptSource);

const requiredFunctions = [
  'assertGeometryRuntime', 'runGeometryPreflight', 'runSyntheticCalibrationSmokeTest', 'makeSyntheticCalibrationPairs',
  'traceFirstCorrespondence', 'fovSensitivityDiagnostics', 'buildCalibrationDebug', 'downloadCalibrationDebug',
  'readFixedIntrinsics', 'selectCalibrationPairs', 'buildV1Raw', 'solveCalibration', 'solveCalibrationAtFov', 'solveV1All',
  'solveEightPoint', 'solveEightPointHartley', 'solveEightPointHartleyDetailed', 'hartleyNormalize2D',
  'sampleFrameDiverse', 'sampleUnique', 'seededRandom', 'frameKey',
  'epipolar', 'recoverPoseFromEssential', 'recoverPoseBestEffort', 'triangulateNorm', 'projectNorm',
  'evaluateStereoModel', 'refinePoseLM', 'robustRefineRaw', 'residualVectorForModel', 'modelFromParams',
  'rodrigues', 'veeAngle', 'normalizedT', 'rigidTemplate', 'frameGroups', 'constrainedResidual', 'rms',
  'cameraRigAngle', 'camera2Center', 'triangulationAngle', 'residualStats', 'makeRansacSummary',
  'KForFov', 'normPt', 'pixelPt', 'normObj', 'pairDebug',
  'handCenter', 'palmScale2D', 'median', 'percentile', 'clamp', 'matMul', 'matT', 'col', 'det3', 'scaleM', 'addM', 'eye3', 'dist3',
];

const trackingFunctions = [
  'validLandmarkPoint', 'validLandmarkArray', 'sanitizeLandmarks', 'cloneLm',
  'filterLandmarksAtIngestion', 'oneEuro2D', 'reportPoseIQTrackingError', 'trackingLog',
  'restartMainTracker', 'restartRemoteTracker', 'updateTrackingTelemetry',
  'markRate', 'rateHz', 'ageText', 'hzAgeText',
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

for (const name of requiredFunctions) {
  const declaration = new RegExp(`function\\s+${name}\\s*\\(`);
  assert(declaration.test(scriptSource), `Missing function declaration: ${name}`);

  const duplicate = new RegExp(`function\\s+${name}\\s*\\(`, 'g');
  const matches = scriptSource.match(duplicate) || [];
  assert(matches.length === 1, `Expected one declaration for ${name}, found ${matches.length}`);
}

for (const name of trackingFunctions) {
  const declaration = new RegExp(`function\\s+${name}\\s*\\(`);
  assert(declaration.test(scriptSource), `Missing tracking function declaration: ${name}`);

  const duplicate = new RegExp(`function\\s+${name}\\s*\\(`, 'g');
  const matches = scriptSource.match(duplicate) || [];
  assert(matches.length === 1, `Expected one declaration for tracking function ${name}, found ${matches.length}`);
}

const guardStart = scriptSource.indexOf('const GEOMETRY_PREFLIGHT_FUNCTIONS=');
assert(guardStart >= 0, 'GEOMETRY_PREFLIGHT_FUNCTIONS list is missing');

const guardEnd = scriptSource.indexOf('function readFixedIntrinsics', guardStart);
assert(guardEnd > guardStart, 'Could not locate end of geometry preflight block');

const guardSource = scriptSource.slice(guardStart, guardEnd);
for (const name of requiredFunctions) {
  assert(guardSource.includes(name), `Runtime guard does not check: ${name}`);
}

const bootStart = scriptSource.indexOf('(async function boot()');
assert(bootStart >= 0, 'Boot function is missing');

const bootSource = scriptSource.slice(bootStart, scriptSource.indexOf('})();', bootStart));
assert(bootSource.includes('runGeometryPreflight(true)'), 'Boot does not run geometry preflight');

const declaredIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
const referencedIds = new Set([...scriptSource.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]));
// v2.1.0 GNM: remoteCalibrationToggle element was removed (local solver
// only); experiment-options.js guards it with if(remote). Allow that one.
const optionalIds = new Set(['remoteCalibrationToggle']);
for (const id of referencedIds) {
  if (optionalIds.has(id)) continue;
  assert(declaredIds.has(id), `Missing DOM id referenced by $(): ${id}`);
}

const loopMainStart = scriptSource.indexOf('function loopMainHands()');
const loopRemoteStart = scriptSource.search(/function loopRemoteHands\(/);
assert(loopMainStart >= 0, 'loopMainHands is missing');
assert(loopRemoteStart >= 0, 'loopRemoteHands is missing');

const loopMainSource = scriptSource.slice(loopMainStart, scriptSource.indexOf('function getVideoMeta', loopMainStart));
const loopRemoteSource = scriptSource.slice(loopRemoteStart, scriptSource.indexOf('async function flipRemote', loopRemoteStart));
assert(loopMainSource.includes('restartMainTracker()'), 'Camera A loop does not call restartMainTracker');
assert(loopRemoteSource.includes('restartRemoteTracker()'), 'Camera B loop does not call restartRemoteTracker');
assert(!/await\s+handsA\.send/.test(loopMainSource), 'Camera A loop awaits Hands.send and can stall permanently');
assert(!/await\s+rHands\.send/.test(loopRemoteSource), 'Camera B loop awaits Hands.send and can stall permanently');
assert(scriptSource.includes('Camera B connected · tracking stale'), 'Camera B stale tracking message is missing');
assert(scriptSource.includes('Malformed PoseIQ tracking landmarks rejected'), 'Malformed landmark rejection log is missing');
assert(scriptSource.includes('Camera B connected · tracker failed'), 'Camera B tracker failed message is missing');

console.log('PASS runtime symbol regression test');
