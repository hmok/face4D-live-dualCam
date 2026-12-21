'use strict';
/* PoseIQ Face 4D v0.7 — 00-core.js
   Config, statistics, filters and small helpers. Pure / Node-testable:
   no DOM access at load time. Attaches to window.PoseIQ in the browser. */
(function (root) {
  const PoseIQ = root.PoseIQ = root.PoseIQ || {};

  PoseIQ.VERSION = '1.6.1-webgpu';
  // Same-origin vendored dependencies (vendor/). Mandatory for threaded
  // WASM: pthread Workers cannot be constructed from cross-origin scripts.
  PoseIQ.vendorUrl = function (rel) {
    return (typeof document !== 'undefined' && document.baseURI)
      ? new URL('vendor/' + rel, document.baseURI).href : 'vendor/' + rel;
  };
  PoseIQ.config = {
    N: 448,                 // GLR ROI input is [1,448,448,3] uint8 raw RGB
    K: 729,                 // GLR landmarks
    edges: 637,             // official connectivity edges
    meshUrl: 'https://huggingface.co/google/gnm-v4/resolve/main/v4_0/gnm_head.npz',
    cdn: 'https://cdn.jsdelivr.net/npm/',
    litertVersion: '2.6.0',
    roiExpansion: 1.2,      // metadata expansion_factor 0.2 -> box x1.2
    strategies: ['webgpu']
  };

  /* ---------- statistics ---------- */
  function sortedCopy(a) { return Array.from(a).sort((x, y) => x - y); }
  function quantile(sorted, q) {
    if (!sorted.length) return NaN;
    const i = Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)));
    return sorted[i];
  }
  PoseIQ.median = function (a) { return quantile(sortedCopy(a), 0.5); };

  // Fixed-capacity ring of recent samples with median / p90 / min / mean.
  function RingStats(capacity) {
    this.capacity = capacity || 120;
    this.buf = new Float64Array(this.capacity);
    this.count = 0; this.head = 0;
  }
  RingStats.prototype.push = function (v) {
    if (!Number.isFinite(v)) return;
    this.buf[this.head] = v; this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  };
  RingStats.prototype.values = function () {
    const out = new Array(this.count);
    for (let i = 0; i < this.count; i++) out[i] = this.buf[(this.head - this.count + i + this.capacity * 2) % this.capacity];
    return out;
  };
  RingStats.prototype.median = function () { return this.count ? quantile(sortedCopy(this.values()), 0.5) : NaN; };
  RingStats.prototype.p90 = function () { return this.count ? quantile(sortedCopy(this.values()), 0.9) : NaN; };
  RingStats.prototype.min = function () { return this.count ? Math.min.apply(null, this.values()) : NaN; };
  RingStats.prototype.mean = function () {
    if (!this.count) return NaN;
    let s = 0; for (const v of this.values()) s += v; return s / this.count;
  };
  RingStats.prototype.clear = function () { this.count = 0; this.head = 0; };
  PoseIQ.RingStats = RingStats;

  // Event-rate meter over genuine event timestamps; never extrapolates.
  // Rate = (n-1)/span of recent events (up to 10 s back), so slow genuine
  // rates (<0.5 FPS during heavy load) still display instead of reading
  // 0.0; returns 0 only when no event for >4 s (actually stopped).
  function FpsMeter(windowMs) {
    this.windowMs = windowMs || 10000;
    this.times = [];
  }
  FpsMeter.prototype.tick = function (now) {
    now = now === undefined ? performance.now() : now;
    this.times.push(now);
    if (this.times.length > 240) this.times.splice(0, this.times.length - 240);
  };
  FpsMeter.prototype.fps = function (now) {
    now = now === undefined ? performance.now() : now;
    const cut = now - this.windowMs;
    while (this.times.length && this.times[0] < cut) this.times.shift();
    if (this.times.length < 2) return 0;
    if (now - this.times[this.times.length - 1] > 4000) return 0;
    const span = this.times[this.times.length - 1] - this.times[0];
    return span > 0 ? (this.times.length - 1) * 1000 / span : 0;
  };
  FpsMeter.prototype.clear = function () { this.times.length = 0; };
  PoseIQ.FpsMeter = FpsMeter;

  /* ---------- One-Euro filter (Casiez et al.) ----------
     Used for expression-coefficient smoothing: minCutoff 1.5 Hz, beta 0.05
     (defaults chosen so slow drift is smoothed but fast expression onsets
     pass with little lag). State both numbers wherever smoothing is shown. */
  function OneEuroFilter(minCutoff, beta, dCutoff) {
    this.minCutoff = minCutoff === undefined ? 1.5 : minCutoff;
    this.beta = beta === undefined ? 0.05 : beta;
    this.dCutoff = dCutoff === undefined ? 1.0 : dCutoff;
    this.xPrev = null; this.dxPrev = 0; this.tPrev = null;
  }
  function alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  OneEuroFilter.prototype.filter = function (x, tSeconds) {
    if (this.xPrev === null || this.tPrev === null) {
      this.xPrev = x; this.tPrev = tSeconds; this.dxPrev = 0; return x;
    }
    let dt = tSeconds - this.tPrev;
    if (!(dt > 0)) dt = 1 / 30;
    if (dt > 1) { this.xPrev = x; this.tPrev = tSeconds; this.dxPrev = 0; return x; } // gap: resync, no lag
    const dx = (x - this.xPrev) / dt;
    const aD = alpha(this.dCutoff, dt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = alpha(cutoff, dt);
    const xHat = a * x + (1 - a) * this.xPrev;
    this.xPrev = xHat; this.dxPrev = dxHat; this.tPrev = tSeconds;
    return xHat;
  };
  OneEuroFilter.prototype.reset = function () { this.xPrev = null; this.tPrev = null; this.dxPrev = 0; };
  PoseIQ.OneEuroFilter = OneEuroFilter;

  /* ---------- image preprocessing (pure, tested) ----------
     RGBA (448x448x4) -> packed RGB (448x448x3) into a caller-pooled buffer.
     No allocation when `out` is supplied. */
  PoseIQ.rgbaToRgb = function (rgba, out) {
    const n = (rgba.length / 4) | 0;
    out = out && out.length >= n * 3 ? out : new Uint8Array(n * 3);
    for (let i = 0, j = 0; i < n * 4; i += 4) {
      out[j++] = rgba[i]; out[j++] = rgba[i + 1]; out[j++] = rgba[i + 2];
    }
    return out;
  };

  /* ---------- strategy parsing ---------- */
  PoseIQ.parseStrategy = function () { return 'webgpu'; };

  /* ---------- browser helpers (guarded) ---------- */
  PoseIQ.download = function (content, name, mime) {
    if (typeof document === 'undefined') return;
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'text/plain' });
    const u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1500);
  };
  // App installs the real logger; modules call PoseIQ.log safely before that.
  PoseIQ.log = function (msg) { if (typeof console !== 'undefined') console.log('[PoseIQ]', msg); };

  PoseIQ.fmt = function (v, digits) {
    return Number.isFinite(v) ? v.toFixed(digits === undefined ? 1 : digits) : '–';
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = PoseIQ;
})(typeof window !== 'undefined' ? window : globalThis);
