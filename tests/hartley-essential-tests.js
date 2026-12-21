/* Deterministic Hartley/Essential tests for the app solver path.
   Run with: node tests/hartley-essential-tests.js */

async function loadNumeric() {
  if (globalThis.numeric) return globalThis.numeric;
  const urls = [
    'https://cdnjs.cloudflare.com/ajax/libs/numeric/1.2.6/numeric.min.js',
    'https://cdn.jsdelivr.net/npm/numeric@1.2.6/numeric.min.js',
  ];
  let lastErr;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url} ${res.status}`);
      const src = await res.text();
      globalThis.window = globalThis;
      (0, eval)(src);
      if (globalThis.numeric) return globalThis.numeric;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('numeric.js failed to load');
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function matT(A) { return numeric.transpose(A); }
function matMul(A, B) { return numeric.dot(A, B); }
function col(M, j) { return M.map((r) => r[j]); }
function scaleM(A, s) { return A.map((r) => r.map((v) => v * s)); }
function addM(A, B) { return A.map((r, i) => r.map((v, j) => v + B[i][j])); }
function eye3() { return [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; }
function det3(M) { return M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]); }
function normalizedT(t) { const n = Math.hypot(...t) || 1; return t.map((x) => x / n); }
function median(a) { const b = [...a].filter(Number.isFinite).sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : Infinity; }
function percentile(a, p) { const b = [...a].filter(Number.isFinite).sort((x, y) => x - y); if (!b.length) return Infinity; return b[Math.min(b.length - 1, Math.max(0, Math.floor((b.length - 1) * p)))]; }

function rodrigues(v) {
  const th = Math.hypot(...v);
  if (th < 1e-12) return eye3();
  const k = v.map((x) => x / th);
  const K = [[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]];
  const K2 = matMul(K, K), s = Math.sin(th), c = Math.cos(th);
  return addM(addM(eye3(), scaleM(K, s)), scaleM(K2, 1 - c));
}

function epipolar(E, a, b) {
  const x1 = [a[0], a[1], 1], x2 = [b[0], b[1], 1];
  const Ex1 = [
    E[0][0] * x1[0] + E[0][1] * x1[1] + E[0][2],
    E[1][0] * x1[0] + E[1][1] * x1[1] + E[1][2],
    E[2][0] * x1[0] + E[2][1] * x1[1] + E[2][2],
  ];
  const Etx2 = [
    E[0][0] * x2[0] + E[1][0] * x2[1] + E[2][0],
    E[0][1] * x2[0] + E[1][1] * x2[1] + E[2][1],
    E[0][2] * x2[0] + E[1][2] * x2[1] + E[2][2],
  ];
  const r = x2[0] * Ex1[0] + x2[1] * Ex1[1] + Ex1[2];
  const den = Ex1[0] * Ex1[0] + Ex1[1] * Ex1[1] + Etx2[0] * Etx2[0] + Etx2[1] * Etx2[1];
  return den > 1e-15 ? Math.abs(r) / Math.sqrt(den) : Infinity;
}

function hartleyNormalize2D(pts) {
  const n = pts.length;
  if (n < 2) throw new Error('Too few points for Hartley normalization.');
  const mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
  const md = pts.reduce((s, p) => s + Math.hypot(p[0] - mx, p[1] - my), 0) / n;
  if (!Number.isFinite(md) || md < 1e-10) throw new Error('Degenerate point spread.');
  const sc = Math.SQRT2 / md, T = [[sc, 0, -sc * mx], [0, sc, -sc * my], [0, 0, 1]];
  return { pts: pts.map((p) => [sc * (p[0] - mx), sc * (p[1] - my)]), T };
}

function projectEssential(E) {
  const se = numeric.svd(E);
  let U = se.U, Vv = se.V;
  if (det3(U) < 0) U = scaleM(U, -1);
  if (det3(Vv) < 0) Vv = scaleM(Vv, -1);
  const ss = (se.S[0] + se.S[1]) / 2;
  const out = matMul(matMul(U, [[ss, 0, 0], [0, ss, 0], [0, 0, 0]]), matT(Vv));
  return { E: out, singularValuesBefore: se.S.slice(), singularValueTarget: ss };
}

function solveEightPointHartley(rawSubset) {
  if (rawSubset.length < 8) throw new Error('Eight correspondences required.');
  const n1 = hartleyNormalize2D(rawSubset.map((q) => q.a)), n2 = hartleyNormalize2D(rawSubset.map((q) => q.b));
  const rows = rawSubset.map((q, i) => {
    const a = n1.pts[i], b = n2.pts[i];
    return [b[0] * a[0], b[0] * a[1], b[0], b[1] * a[0], b[1] * a[1], b[1], a[0], a[1], 1];
  });
  const sv = numeric.svd(rows), V = sv.V, e = col(V, V[0].length - 1), E0 = [[e[0], e[1], e[2]], [e[3], e[4], e[5]], [e[6], e[7], e[8]]];
  const s0 = numeric.svd(E0);
  const Er2 = matMul(matMul(s0.U, [[s0.S[0], 0, 0], [0, s0.S[1], 0], [0, 0, 0]]), matT(s0.V));
  const Edenorm = matMul(matMul(matT(n2.T), Er2), n1.T);
  const beforeProjection = rawSubset.map((q) => epipolar(Edenorm, q.a, q.b));
  let E = projectEssential(Edenorm).E;
  const afterProjection = rawSubset.map((q) => epipolar(E, q.a, q.b));
  const norm = Math.sqrt(E.flat().reduce((s, x) => s + x * x, 0)) || 1;
  E = scaleM(E, 1 / norm);
  return { Efit: Edenorm, Eessential: E, beforeProjection, afterProjection };
}

function triangulateNorm(a, b, P1, P2) {
  const A = [
    P1[0].map((v, j) => a[0] * P1[2][j] - v),
    P1[1].map((v, j) => a[1] * P1[2][j] - v),
    P2[0].map((v, j) => b[0] * P2[2][j] - v),
    P2[1].map((v, j) => b[1] * P2[2][j] - v),
  ];
  const sv = numeric.svd(A), v = col(sv.V, 3), w = v[3];
  return Math.abs(w) < 1e-9 ? null : [v[0] / w, v[1] / w, v[2] / w];
}

function projectNorm(P, X) {
  const q = matMul(P, [...X, 1]), z = q[2] || 1e-9;
  return [q[0] / z, q[1] / z];
}

function camera2Center(R, t) {
  const Rt = matT(R), v = matMul(Rt, t);
  return v.map((x) => -x);
}

function recoverPoseBestEffort(E, raw) {
  const s = numeric.svd(E);
  let U = s.U, V = s.V;
  if (det3(U) < 0) U = scaleM(U, -1);
  if (det3(V) < 0) V = scaleM(V, -1);
  const W = [[0, -1, 0], [1, 0, 0], [0, 0, 1]], Wt = matT(W);
  let R1 = matMul(matMul(U, W), matT(V)), R2 = matMul(matMul(U, Wt), matT(V));
  if (det3(R1) < 0) R1 = scaleM(R1, -1);
  if (det3(R2) < 0) R2 = scaleM(R2, -1);
  const t = col(U, 2), candidates = [[R1, t], [R1, t.map((x) => -x)], [R2, t], [R2, t.map((x) => -x)]];
  let best = null, bestCount = -1;
  for (const [R, T] of candidates) {
    const P2 = R.map((r, i) => [...r, T[i]]);
    let count = 0;
    for (const q of raw) {
      const X = triangulateNorm(q.a, q.b, [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]], P2);
      if (!X) continue;
      const x2 = matMul(R, X).map((v, i) => v + T[i]);
      if (X[2] > 0 && x2[2] > 0) count++;
    }
    if (count > bestCount) { bestCount = count; best = { R, t: T, positive: count, total: raw.length }; }
  }
  return best;
}

function rotationErrorDeg(Ra, Rb) {
  const R = matMul(Ra, matT(Rb));
  const tr = R[0][0] + R[1][1] + R[2][2];
  return Math.acos(clamp((tr - 1) / 2, -1, 1)) * 180 / Math.PI;
}

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function sampleUnique(n, k, rng) {
  const out = [], used = new Set();
  while (out.length < k && used.size < n) {
    const i = Math.floor(rng() * n);
    if (!used.has(i)) { used.add(i); out.push(i); }
  }
  return out;
}

function gaussian(rng) {
  const u1 = Math.max(1e-9, rng()), u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function makeSynthetic(noisePx = 0) {
  const rng = seededRandom(42 + Math.round(noisePx * 100));
  const fx = 800, fy = 820;
  const R = rodrigues([0.06, -0.18, 0.04]);
  const t = normalizedT([0.72, 0.08, 0.22]);
  const P1 = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]];
  const P2 = R.map((r, i) => [...r, t[i]]);
  const raw = [];
  for (let i = 0; i < 70; i++) {
    const X = [
      -0.45 + 0.9 * rng(),
      -0.35 + 0.7 * rng(),
      2.2 + 2.0 * rng(),
    ];
    const x2 = matMul(R, X).map((v, j) => v + t[j]);
    if (x2[2] <= 0) continue;
    let a = projectNorm(P1, X), b = projectNorm(P2, X);
    if (noisePx) {
      a = [a[0] + gaussian(rng) * noisePx / fx, a[1] + gaussian(rng) * noisePx / fy];
      b = [b[0] + gaussian(rng) * noisePx / fx, b[1] + gaussian(rng) * noisePx / fy];
    }
    raw.push({ a, b, X });
  }
  return { R, t, P1, P2, raw, fx };
}

function evaluate(noisePx) {
  const truth = makeSynthetic(noisePx);
  const solved = solveEightPointHartley(truth.raw);
  const pose = recoverPoseBestEffort(solved.Eessential, truth.raw);
  const residuals = truth.raw.map((q) => epipolar(solved.Efit, q.a, q.b));
  const rotA = rotationErrorDeg(pose.R, truth.R);
  const rotB = rotationErrorDeg(pose.R, scaleM(truth.R, -1));
  const rotErr = Math.min(rotA, rotB);
  const td = Math.abs(numeric.dot(normalizedT(pose.t), truth.t));
  const reproj = [];
  const P2 = pose.R.map((r, i) => [...r, pose.t[i]]);
  for (const q of truth.raw) {
    const X = triangulateNorm(q.a, q.b, truth.P1, P2);
    if (!X) continue;
    const pa = projectNorm(truth.P1, X), pb = projectNorm(P2, X);
    reproj.push((Math.hypot(pa[0] - q.a[0], pa[1] - q.a[1]) + Math.hypot(pb[0] - q.b[0], pb[1] - q.b[1])) * truth.fx / 2);
  }
  return {
    noisePx,
    n: truth.raw.length,
    medianResidual: median(residuals),
    p90Residual: percentile(residuals, 0.90),
    medianResidualPxApprox: median(residuals) * truth.fx,
    projectionChangedMedian: median(solved.afterProjection) - median(solved.beforeProjection),
    fitMedianBeforeEssentialProjection: median(solved.beforeProjection),
    essentialMedianAfterProjection: median(solved.afterProjection),
    positiveDepth: pose.positive,
    rotationErrorDeg: rotErr,
    translationAbsDot: td,
    medianReprojectionPx: median(reproj),
  };
}

function evaluateRansac(noisePx) {
  const truth = makeSynthetic(noisePx), rng = seededRandom(900 + noisePx * 11), fx = truth.fx;
  const thr = Math.max(0.0025, (noisePx * 2.8) / fx);
  let best = [], bestMed = Infinity, bestDetail = null;
  for (let it = 0; it < 500; it++) {
    let d;
    try { d = solveEightPointHartley(sampleUnique(truth.raw.length, 9, rng).map((i) => truth.raw[i])); } catch (_) { continue; }
    const errs = truth.raw.map((q) => epipolar(d.Efit, q.a, q.b)), ins = [];
    for (let i = 0; i < errs.length; i++) if (errs[i] < thr) ins.push(i);
    const med = median(ins.map((i) => errs[i]));
    if (!bestDetail || ins.length > best.length || (ins.length === best.length && med < bestMed)) {
      best = ins; bestMed = med; bestDetail = d;
    }
  }
  const inRaw = best.map((i) => truth.raw[i]);
  const refit = solveEightPointHartley(inRaw);
  const pose = recoverPoseBestEffort(refit.Eessential, inRaw);
  const residuals = truth.raw.map((q) => epipolar(refit.Efit, q.a, q.b));
  const P2 = pose.R.map((r, i) => [...r, pose.t[i]]), reproj = [];
  for (const q of truth.raw) {
    const X = triangulateNorm(q.a, q.b, truth.P1, P2);
    if (!X) continue;
    const pa = projectNorm(truth.P1, X), pb = projectNorm(P2, X);
    reproj.push((Math.hypot(pa[0] - q.a[0], pa[1] - q.a[1]) + Math.hypot(pb[0] - q.b[0], pb[1] - q.b[1])) * fx / 2);
  }
  return {
    noisePx,
    inliers: best.length,
    n: truth.raw.length,
    thresholdPxApprox: thr * fx,
    medianResidualPxApprox: median(residuals) * fx,
    p90ResidualPxApprox: percentile(residuals, 0.90) * fx,
    projectionChangedMedian: median(refit.afterProjection) - median(refit.beforeProjection),
    positiveDepth: pose.positive,
    rotationErrorDeg: rotationErrorDeg(pose.R, truth.R),
    translationAbsDot: Math.abs(numeric.dot(normalizedT(pose.t), truth.t)),
    medianReprojectionPx: median(reproj),
    bestHypothesisProjectionShift: bestDetail ? median(bestDetail.afterProjection) - median(bestDetail.beforeProjection) : null,
  };
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function main() {
  await loadNumeric();

  const clean = evaluate(0);
  console.log('clean', clean);
  assert(clean.medianResidual < 1e-10, 'clean epipolar residual too high');
  assert(clean.positiveDepth >= clean.n - 1, 'clean cheirality failed');
  assert(clean.rotationErrorDeg < 1e-4, 'clean rotation recovery failed');
  assert(clean.translationAbsDot > 0.999999, 'clean translation direction recovery failed');
  assert(clean.medianReprojectionPx < 1e-6, 'clean triangulation/reprojection failed');

  for (const noise of [1, 2, 3]) {
    const r = evaluateRansac(noise);
    console.log(`noise ${noise}px`, r);
    assert(Number.isFinite(r.medianResidualPxApprox), `${noise}px residual invalid`);
    assert(r.inliers > r.n * 0.70, `${noise}px inlier support weak`);
    assert(r.positiveDepth > r.n * 0.85, `${noise}px cheirality weak`);
    assert(r.rotationErrorDeg < 12, `${noise}px rotation error unexpectedly high`);
    assert(r.translationAbsDot > 0.94, `${noise}px translation direction unexpectedly poor`);
    assert(r.medianResidualPxApprox < noise * 3.5 + 0.5, `${noise}px epipolar residual unexpectedly high`);
  }

  console.log('PASS Hartley/Essential synthetic solver tests');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
