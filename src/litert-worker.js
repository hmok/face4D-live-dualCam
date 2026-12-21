'use strict';
/* PoseIQ Face 4D v0.7 — LiteRT inference worker (classic worker, real
   same-origin file: blob workers break relative .wasm URL resolution and
   module workers break LiteRT's importScripts-based wasm loader — both
   verified in headless Chromium 2026-12-18).
   Keeps GLR inference off the main thread so camera preview, ROI tracking
   and 3D rendering stay smooth while inference runs. */
const base = self.location.href.replace(/src\/litert-worker\.js.*$/, '');
if (self.name === 'em-pthread') {
  // Spawned by Emscripten as a pthread pool worker: load the threaded
  // glue (it registers its own onmessage) and nothing else.
  importScripts(base + 'vendor/litert/wasm/litert_wasm_threaded_internal.js');
} else {
let api = null, model = null;
self.onmessage = async (e) => {
  const { id, action, data } = e.data;
  try {
    if (action === 'load') {
      const { buffer, strategy, numThreads, precision } = data;
      if (!api) api = await import(base + 'vendor/litert/dist/index.js');
      // Emscripten resolves .wasm + pthread workers relative to the worker
      // script (src/) unless told otherwise — point it at vendor/.
      const wasmDir = base + 'vendor/litert/wasm/';
      const jsName = strategy === 'wasm' ? 'litert_wasm_threaded_internal.js'
                                         : 'litert_wasm_jspi_internal.js';
      self.Module = {
        locateFile: (path) => wasmDir + path,
        mainScriptUrlOrBlob: wasmDir + jsName
      };
      await api.loadLiteRt(wasmDir,
        strategy === 'wasm' ? { threads: true } : { jspi: true });
      const opts = { accelerator: strategy };
      if (strategy === 'wasm') opts.cpuOptions = { numThreads };
      if (strategy === 'webgpu') opts.gpuOptions = { precision: precision || 'fp32' };
      const t = performance.now();
      model = await api.loadAndCompile(new Uint8Array(buffer), opts);
      let options = null, fully = null;
      try { options = JSON.parse(JSON.stringify(model.options)); } catch (_) {}
      try { fully = model.isFullyAccelerated; } catch (_) {}
      self.postMessage({ id, ok: true, output: {
        compileMs: performance.now() - t, options, isFullyAccelerated: fully } });
    } else if (action === 'infer') {
      if (!model) throw new Error('LiteRT model not loaded');
      let input = null, outs = [];
      try {
        input = new api.Tensor(new Uint8Array(data), [1, 448, 448, 3], 'uint8');
        const t = performance.now();
        const result = await model.run(input);
        outs = Array.isArray(result) ? result : Object.values(result);
        const arrays = await Promise.all(outs.map(async o => Float32Array.from(await o.data())));
        const inferMs = performance.now() - t;
        const xy = arrays.find(a => a.length === 729 * 2);
        const variance = arrays.find(a => a.length === 729);
        if (!xy || !variance) throw new Error('LiteRT signature mismatch');
        self.postMessage({ id, ok: true, output: { xy, variance, inferMs } },
          [xy.buffer, variance.buffer]);
      } finally {
        if (input) input.delete();
        for (const o of new Set(outs)) { try { o.delete(); } catch (_) {} }
      }
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.stack) || err) });
  }
};
}
