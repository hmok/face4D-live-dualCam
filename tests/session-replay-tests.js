const path = require('path');
const vm = require('vm');
const { loadProductionContext } = require('../experiments/lib/production-context');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  const root = path.resolve(__dirname, '..');
  const { context } = await loadProductionContext(root);
  const result = await vm.runInContext(`(() => {
    fixedIntrinsics = { dfovA: 74, dfovB: 74, source: 'TEST' };
    const pairs = makeSyntheticCalibrationPairs(18);
    const session = poseiqSessionFromPairs(pairs, {
      sessionId: 'roundtrip-test',
      tags: ['DEV', 'SYNTHETIC'],
      cameraA: { width: 1280, height: 720, frameRate: 30, facing: 'environment' },
      cameraB: { width: 1280, height: 720, frameRate: 30, facing: 'environment' }
    });
    const replayPairs = poseiqPairsFromSession(session);
    let fastCount = 0;
    const src = createPoseiqReplaySource(session, { mode: 'FAST', onPair: () => fastCount++ });
    return src.start().then(() => ({
      schema: session.schema,
      frames: session.frames.length,
      roundTrip: replayPairs.length,
      firstRaw: replayPairs[0].rawA[0].x,
      firstCal: replayPairs[0].a.landmarks[0].x,
      fastCount,
      defaultDfovA: poseiqDefaultExperimentConfig().intrinsics.dfovA
    }));
  })()`, context, { timeout: 30000 });
  assert(result.schema === 'poseiq.stereo-session.v1', 'schema mismatch');
  assert(result.frames === 18 && result.roundTrip === 18 && result.fastCount === 18, 'roundtrip count mismatch');
  assert(Number.isFinite(result.firstRaw) && Number.isFinite(result.firstCal), 'landmarks did not roundtrip');
  assert(result.defaultDfovA === 74, 'default FOV changed');
  console.log('PASS session replay tests');
}

main().catch((err) => {
  console.error(err && err.stack || err);
  process.exit(1);
});
