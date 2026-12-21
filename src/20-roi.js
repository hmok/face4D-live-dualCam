'use strict';
/* PoseIQ Face 4D v0.6 — 20-roi.js
   Face detection + ROI tracking. GLR expects a tight square face ROI:
   official metadata expansion_factor 0.2 (detector box x1.2), constant
   zero padding when the ROI extends beyond the frame.
   Auto mode: MediaPipe FaceDetector (BlazeFace short-range, ~230 KB),
   CPU delegate first, detectForVideo (synchronous) every ~80 ms or on loss.
   Manual mode: v0.5 zoom/position sliders.
   ROI state: {x, y, side, source:'auto'|'manual', confidence, updatedAt}
   in source-frame pixels. x/y may be negative (padding region). */
(function (root) {
  const PoseIQ = root.PoseIQ = root.PoseIQ || {};
  const CDN = 'https://cdn.jsdelivr.net/npm/';

  /* ---- pure ROI maths (Node-tested) ---- */

  // Detector box {x,y,w,h} -> square ROI expanded by factor (1.2), centred.
  PoseIQ.expandBoxToRoi = function (box, factor) {
    factor = factor || 1.2;
    const side = Math.max(box.w, box.h) * factor;
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    return { x: cx - side / 2, y: cy - side / 2, side };
  };

  // v0.5 manual crop: zoom + centre position percentages.
  PoseIQ.manualRoi = function (w, h, zoom, cxPct, cyPct) {
    const side = Math.min(w, h) / zoom;
    return { x: (w - side) * cxPct / 100, y: (h - side) * cyPct / 100, side };
  };

  /* Draw parameters for rendering an ROI into an NxN canvas with constant
     (zero/black) padding: clip the source rect to the frame, and place it
     at the matching destination offset so out-of-frame ROI area stays
     black — exactly the padding GLR metadata specifies.
     Returns {sx,sy,sw,sh, dx,dy,dw,dh} or null if ROI misses the frame. */
  PoseIQ.roiDrawParams = function (roi, frameW, frameH, N) {
    N = N || 448;
    const sx = Math.max(0, roi.x), sy = Math.max(0, roi.y);
    const ex = Math.min(frameW, roi.x + roi.side), ey = Math.min(frameH, roi.y + roi.side);
    const sw = ex - sx, sh = ey - sy;
    if (sw <= 0 || sh <= 0 || roi.side <= 0) return null;
    const scale = N / roi.side;
    return {
      sx, sy, sw, sh,
      dx: (sx - roi.x) * scale, dy: (sy - roi.y) * scale,
      dw: sw * scale, dh: sh * scale
    };
  };

  /* Temporal smoothing: EMA, time constant 350 ms (v0.6 used 90 ms at an
     80 ms detection cadence = alpha ~0.59, which visibly jittered the ROI
     around the face). Deadband: sub-1.5%-of-side centre moves and
     sub-2% size changes are detector noise, ignored. Snap instantly on a
     large jump (>35% of side) so a new face / fast move is not dragged. */
  PoseIQ.smoothRoi = function (prev, next, dtMs) {
    if (!prev) return { x: next.x, y: next.y, side: next.side };
    const jump = Math.hypot(next.x - prev.x, next.y - prev.y);
    if (jump > 0.35 * prev.side || Math.abs(next.side - prev.side) > 0.5 * prev.side)
      return { x: next.x, y: next.y, side: next.side };
    if (jump < 0.015 * prev.side && Math.abs(next.side - prev.side) < 0.02 * prev.side)
      return { x: prev.x, y: prev.y, side: prev.side };
    const alpha = 1 - Math.exp(-Math.max(1, dtMs) / 350);
    return {
      x: prev.x + alpha * (next.x - prev.x),
      y: prev.y + alpha * (next.y - prev.y),
      side: prev.side + alpha * (next.side - prev.side)
    };
  };

  /* ---- MediaPipe auto-ROI (browser only, lazily loaded) ---- */
  function RoiTracker(log) {
    this.log = log || PoseIQ.log;
    this.detector = null; this.loading = null; this.failed = false;
    this.roi = null; this.lastDetectAt = 0; this.lastSeenAt = 0;
    this.confidence = 0;
  }
  RoiTracker.prototype.load = function () {
    if (this.detector || this.failed) return Promise.resolve(!!this.detector);
    if (this.loading) return this.loading;
    const log = this.log;
    this.loading = (async () => {
      try {
        log('Loading MediaPipe FaceDetector (BlazeFace short-range, CPU delegate)…');
        let vision, wasmBase, modelPath;
        try {
          vision = await import(PoseIQ.vendorUrl('mediapipe/vision_bundle.mjs'));
          wasmBase = PoseIQ.vendorUrl('mediapipe/wasm');
          modelPath = PoseIQ.vendorUrl('mediapipe/blaze_face_short_range.tflite');
        } catch (e) {
          log('Vendored MediaPipe not found — CDN fallback.');
          vision = await import(CDN + '@mediapipe/tasks-vision@0.10.14/+esm');
          wasmBase = CDN + '@mediapipe/tasks-vision@0.10.14/wasm';
          modelPath = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';
        }
        const fileset = await vision.FilesetResolver.forVisionTasks(wasmBase);
        this.detector = await vision.FaceDetector.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: modelPath, delegate: 'CPU' },
          runningMode: 'VIDEO',
          minDetectionConfidence: 0.35
        });
        log('FaceDetector ready (auto-ROI).');
        return true;
      } catch (e) {
        this.failed = true;
        log('FaceDetector unavailable (' + (e.message || e) + ') — manual crop fallback active.');
        return false;
      } finally { this.loading = null; }
    })();
    return this.loading;
  };
  /* Call every preview frame; detection itself runs at most every 80 ms
     (or immediately when the face was lost). Returns current ROI or null. */
  RoiTracker.prototype.update = function (video, nowMs) {
    if (!this.detector || !video || video.readyState < 2 || !video.videoWidth) return this.roi;
    const lost = nowMs - this.lastSeenAt > 600;
    if (!lost && nowMs - this.lastDetectAt < 120) return this.roi;
    this.lastDetectAt = nowMs;
    let result;
    try { result = this.detector.detectForVideo(video, nowMs); }
    catch (e) { this.log('FaceDetector error: ' + (e.message || e)); return this.roi; }
    const det = result && result.detections && result.detections[0];
    if (det && det.boundingBox) {
      const b = det.boundingBox;
      // Expansion 1.5 (metadata minimum is 1.2 from a detector box, but
      // BlazeFace boxes are tight: at 1.2 forehead/chin were cut and
      // landmarks spilled onto hair/neck in Hossein's run).
      const target = PoseIQ.expandBoxToRoi(
        { x: b.originX, y: b.originY, w: b.width, h: b.height }, 1.5);
      const dt = this.roi ? nowMs - (this.roi.updatedAt || nowMs) : 80;
      const s = PoseIQ.smoothRoi(this.roi, target, dt);
      this.confidence = (det.categories && det.categories[0] && det.categories[0].score) || 0;
      this.roi = { x: s.x, y: s.y, side: s.side, source: 'auto',
                   confidence: this.confidence, updatedAt: nowMs };
      this.lastSeenAt = nowMs;
    } else if (lost) {
      this.roi = null; this.confidence = 0;
    }
    return this.roi;
  };
  /* Still-image detection (IMAGE running mode would need a second detector;
     detectForVideo accepts an image element in practice in tasks-vision,
     but to stay honest we only auto-ROI video/camera and let uploads use
     manual crop or the last ROI). */
  RoiTracker.prototype.reset = function () { this.roi = null; this.lastSeenAt = 0; };
  PoseIQ.RoiTracker = RoiTracker;

  if (typeof module !== 'undefined' && module.exports) module.exports = PoseIQ;
})(typeof window !== 'undefined' ? window : globalThis);
