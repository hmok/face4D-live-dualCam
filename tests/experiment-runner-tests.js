const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function run(root, args) {
  const r = spawnSync('node', args, { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${args.join(' ')} failed\n${r.stdout}\n${r.stderr}`);
  return r;
}

function main() {
  const root = path.resolve(__dirname, '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poseiq-experiment-test-'));
  const dataset = path.join(dir, 'synthetic.json');
  const output = path.join(dir, 'baseline.json');
  run(root, ['experiments/create-synthetic-dataset.js', dataset]);
  run(root, ['experiments/run.js', '--dataset', dataset, '--config', 'experiments/configs/baseline-v754.json', '--output', output, '--no-ledger']);
  const result = JSON.parse(fs.readFileSync(output, 'utf8'));
  assert(result.schema === 'poseiq.experiment-result.v1', 'result schema mismatch');
  assert(result.calibration.success === true, 'synthetic replay calibration failed');
  assert(result.calibration.acceptedPairCount > 0, 'accepted pair count missing');
  assert(result.tracking.validReconstructionPct > 0, 'tracking metrics missing');
  assert(result.stability.medianBoneCvPct != null, 'bone CV missing');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('PASS experiment runner tests');
}

try { main(); } catch (err) { console.error(err && err.stack || err); process.exit(1); }
