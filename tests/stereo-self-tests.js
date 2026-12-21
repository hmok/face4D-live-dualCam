/* Lightweight deterministic self-tests for PoseIQ stereo geometry.
   Run with: node tests/stereo-self-tests.js */

const EPS = 1e-6;

function assertNear(actual, expected, tol, label) {
  if (!Number.isFinite(actual) || Math.abs(actual - expected) > tol) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`);
  }
}

function assertVectorNear(actual, expected, tol, label) {
  if (actual.length !== expected.length) throw new Error(`${label}: length mismatch`);
  for (let i = 0; i < actual.length; i++) assertNear(actual[i], expected[i], tol, `${label}[${i}]`);
}

function dot(a, b) {
  return a.reduce((s, x, i) => s + x * b[i], 0);
}

function matVec(A, x) {
  return A.map((r) => dot(r, x));
}

function matT(A) {
  return A[0].map((_, j) => A.map((r) => r[j]));
}

function matMul(A, B) {
  const Bt = matT(B);
  return A.map((r) => Bt.map((c) => dot(r, c)));
}

function camera2Center(R, t) {
  const Rt = matT(R);
  const v = matVec(Rt, t);
  return v.map((x) => -x);
}

function hartleyNormalize2D(pts) {
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  const md = pts.reduce((s, p) => s + Math.hypot(p[0] - mx, p[1] - my), 0) / n;
  const sc = Math.SQRT2 / md;
  return {
    pts: pts.map((p) => [sc * (p[0] - mx), sc * (p[1] - my)]),
    T: [[sc, 0, -sc * mx], [0, sc, -sc * my], [0, 0, 1]],
  };
}

function solve3(A, b) {
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    let pivot = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[pivot][c])) pivot = r;
    if (Math.abs(M[pivot][c]) < 1e-12) throw new Error('singular 3x3 system');
    [M[c], M[pivot]] = [M[pivot], M[c]];
    const div = M[c][c];
    for (let j = c; j < 4; j++) M[c][j] /= div;
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = M[r][c];
      for (let j = c; j < 4; j++) M[r][j] -= f * M[c][j];
    }
  }
  return [M[0][3], M[1][3], M[2][3]];
}

function leastSquares(A, b) {
  const At = matT(A);
  const AtA = matMul(At, A);
  const Atb = matVec(At, b);
  return solve3(AtA, Atb);
}

function projectNorm(P, X) {
  const q = matVec(P, [...X, 1]);
  return [q[0] / q[2], q[1] / q[2]];
}

function triangulateNormLinear(a, b, P1, P2) {
  const rows4 = [
    P1[0].map((v, j) => a[0] * P1[2][j] - v),
    P1[1].map((v, j) => a[1] * P1[2][j] - v),
    P2[0].map((v, j) => b[0] * P2[2][j] - v),
    P2[1].map((v, j) => b[1] * P2[2][j] - v),
  ];
  const A = rows4.map((r) => r.slice(0, 3));
  const rhs = rows4.map((r) => -r[3]);
  return leastSquares(A, rhs);
}

function skew(t) {
  return [[0, -t[2], t[1]], [t[2], 0, -t[0]], [-t[1], t[0], 0]];
}

function epipolarResidual(E, a, b) {
  const x1 = [a[0], a[1], 1];
  const x2 = [b[0], b[1], 1];
  return dot(x2, matVec(E, x1));
}

function worldToThree(p, center = [0, 0, 0], scale = 1) {
  return [(p[0] - center[0]) * scale, -(p[1] - center[1]) * scale, -(p[2] - center[2]) * scale];
}

function worldRotationToThree(RcameraToWorld) {
  const S = [[1, 0, 0], [0, -1, 0], [0, 0, -1]];
  return matMul(S, RcameraToWorld);
}

function threeToWorld(p, center = [0, 0, 0], scale = 1) {
  return [p[0] / scale + center[0], -p[1] / scale + center[1], -p[2] / scale + center[2]];
}

function testHartleyNormalization() {
  const pts = [[0.1, 0.2], [0.4, 0.1], [-0.2, 0.3], [0.7, -0.5], [-0.4, -0.2]];
  const n = hartleyNormalize2D(pts).pts;
  const cx = n.reduce((s, p) => s + p[0], 0) / n.length;
  const cy = n.reduce((s, p) => s + p[1], 0) / n.length;
  const meanR = n.reduce((s, p) => s + Math.hypot(p[0], p[1]), 0) / n.length;
  assertNear(cx, 0, EPS, 'Hartley centroid x');
  assertNear(cy, 0, EPS, 'Hartley centroid y');
  assertNear(meanR, Math.SQRT2, EPS, 'Hartley mean radius');
}

function testCameraCenter() {
  const R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const t = [1, 0, 0];
  assertVectorNear(camera2Center(R, t), [-1, 0, 0], EPS, 'Camera center from R,t');
}

function testTriangulationAndReprojection() {
  const R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const t = [1, 0, 0];
  const P1 = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]];
  const P2 = R.map((r, i) => [...r, t[i]]);
  const X = [0.25, -0.18, 3.2];
  const a = projectNorm(P1, X);
  const b = projectNorm(P2, X);
  const Xr = triangulateNormLinear(a, b, P1, P2);
  assertVectorNear(Xr, X, 1e-9, 'Triangulated point');
  assertVectorNear(projectNorm(P1, Xr), a, 1e-9, 'Reprojection camera A');
  assertVectorNear(projectNorm(P2, Xr), b, 1e-9, 'Reprojection camera B');
}

function testKnownEssentialResidual() {
  const R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const t = [1, 0, 0];
  const E = matMul(skew(t), R);
  const P1 = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]];
  const P2 = R.map((r, i) => [...r, t[i]]);
  for (const X of [[0.1, 0.2, 2.5], [-0.4, 0.05, 4], [0.3, -0.2, 1.8]]) {
    assertNear(epipolarResidual(E, projectNorm(P1, X), projectNorm(P2, X)), 0, 1e-12, 'Known Essential residual');
  }
}

function testWorldThreeRoundTrip() {
  const center = [0.2, -0.4, 2.1];
  const scale = 3.5;
  const X = [1.3, 0.5, 4.2];
  assertVectorNear(threeToWorld(worldToThree(X, center, scale), center, scale), X, EPS, 'World/Three round trip');
}

function testCameraAOpticalAxisMapsToSceneNegativeZ() {
  const Rscene = worldRotationToThree([[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  assertVectorNear(matVec(Rscene, [0, 0, 1]), [0, 0, -1], EPS, 'Camera A optical axis scene mapping');
}

function testClockOffsetSign() {
  const trueOffset = 7321;
  const hostSend = 100000;
  const remoteReceive = hostSend + trueOffset + 14;
  const remoteReply = remoteReceive + 2;
  const hostReceive = hostSend + 30;
  const estimatedOffset = ((remoteReceive - hostSend) + (remoteReply - hostReceive)) / 2;
  const remoteFrameTs = 120000 + trueOffset;
  const remoteHostTs = remoteFrameTs - estimatedOffset;
  assertNear(estimatedOffset, trueOffset + 0, 1, 'NTP-style clock offset sign');
  assertNear(remoteHostTs, 120000, 1, 'remote timestamp converted to host time');
}

const tests = [
  testHartleyNormalization,
  testCameraCenter,
  testTriangulationAndReprojection,
  testKnownEssentialResidual,
  testWorldThreeRoundTrip,
  testCameraAOpticalAxisMapsToSceneNegativeZ,
  testClockOffsetSign,
];

for (const test of tests) {
  test();
  console.log(`PASS ${test.name}`);
}

console.log(`PASS ${tests.length} stereo self-tests`);
