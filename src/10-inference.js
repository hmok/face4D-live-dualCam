'use strict';
/* PoseIQ: dedicated LiteRT WebGPU worker client. */
(function(root){
  const PoseIQ = root.PoseIQ = root.PoseIQ || {};
  const K = 729;
  function validate(xy, variance, label) {
    if (!xy || xy.length !== K * 2 || !variance || variance.length !== K)
      throw new Error(label + ' signature mismatch (expected 729 x/y pairs + 729 variances)');
    for (let i = 0; i < K; i++) {
      if (!Number.isFinite(xy[2 * i]) || !Number.isFinite(xy[2 * i + 1]) ||
          !Number.isFinite(variance[i]) || variance[i] < 0)
        throw new Error(label + ' invalid output at landmark ' + i);
    }
  }

  function createLiteRtWorkerRuntime(strategy, opts, log) {
    const info = { kind: 'litert-worker', strategy, options: null, isFullyAccelerated: null };
    let w = null, seq = 0, dead = false;
    const pending = new Map();
    function abort(err) {
      if (dead) return; dead = true;
      for (const item of pending.values()) { clearTimeout(item.timer); item.reject(err); }
      pending.clear(); if (w) w.terminate();
    }
    function call(action, data, timeout, transfer) {
      if (dead) return Promise.reject(Error('LiteRT worker stopped; reload the page.'));
      return new Promise((resolve, reject) => {
        const id = ++seq;
        const timer = setTimeout(() => abort(Error(action + ' timed out after ' + timeout / 1000 + ' s')), timeout);
        pending.set(id, { resolve, reject, timer });
        try { w.postMessage({ id, action, data }, transfer || []); } catch (e) { abort(e); }
      });
    }
    return {
      kind: 'litert-worker', info,
      async load(buffer) {
        if (!navigator.gpu)
          throw new Error('WebGPU is not available in this browser/context.');
        log('Loading LiteRT.js 2.6.0 in worker, strategy=' + strategy +
            ' crossOriginIsolated=' + (typeof crossOriginIsolated !== 'undefined' ? crossOriginIsolated : '?'));
        w = new Worker(PoseIQ.vendorUrl('../src/litert-worker.js?v=2.3.0'));
        w.onmessage = e => {
          const d = e.data, item = pending.get(d.id);
          if (!item) return;
          pending.delete(d.id); clearTimeout(item.timer);
          d.ok ? item.resolve(d.output) : item.reject(Error(d.error));
        };
        w.onerror = e => abort(Error(e.message || 'LiteRT worker failed to start. Check deployment files and browser console.'));
        const out = await call('load',
          { buffer, strategy: 'webgpu', precision: 'fp16' },
          120000, [buffer]);
        info.options = out.options; info.isFullyAccelerated = out.isFullyAccelerated;
        log('LiteRT worker compile ' + out.compileMs.toFixed(1) + ' ms; model.options=' +
            JSON.stringify(out.options));
        log('model.isFullyAccelerated = ' + out.isFullyAccelerated +
            (out.isFullyAccelerated === false
              ? '  <-- NOT fully delegated (CPU WASM). Do not read as GPU speed.'
              : out.isFullyAccelerated === true ? '  (full delegation reported)' : '  (unverified)'));
      },
      async infer(rgb) {
        const out = await call('infer',
          rgb.buffer.slice(rgb.byteOffset, rgb.byteOffset + rgb.byteLength), 30000);
        validate(out.xy, out.variance, 'LiteRT worker');
        return out;
      },
      close() { abort(Error('LiteRT worker closed')); }
    };
  }


  PoseIQ.createRuntime = function(strategy, opts, log) {
    if (strategy !== 'webgpu') throw Error('Only LiteRT WebGPU is supported.');
    return createLiteRtWorkerRuntime('webgpu', {}, log || PoseIQ.log);
  };
})(typeof window !== 'undefined' ? window : globalThis);
