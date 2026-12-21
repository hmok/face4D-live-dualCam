# PoseIQ Face 4D Live Dual-Camera (Face3D GNM 729)

Live dual-camera 3D face in the browser: PC webcam (Camera A) + phone (Camera B),
Google GNM face model, 729 landmarks per camera, markerless stereo calibration,
triangulated 3D face. Latest version at repo root: **v2.6.0 SPEED**.

Result so far (2026-12-21): rig angle 62.1°, 670–721 of 729 points triangulated
in 3D, mouth/jaw articulation visible. Still slow. Geometry works; metric
accuracy is NOT yet validated against ground truth.

## Version history

| Version | Status | What happened |
|---|---|---|
| v2.1.0 | ❌ do not use | Face3D upgraded to GNM 729 / WebGPU. Camera A perfect, Camera B ICE fail. |
| v2.1.1 | ❌ do not use | Added TURN relay attempt. Still failed. |
| v2.2.0 | ✅ milestone | Hand-3D-exact STUN-only connection. iPhone connected + preview streaming; phone GNM stuck loading, no B landmarks. |
| v2.3.0 | ❌ do not use | Main-side Camera B tracking added, but TURN list broke iPhone connection entirely. |
| v2.4.0 | ✅ milestone | STUN-only restored, iPhone skips LiteRT, main-tracked B overlay working. Calibration collection insufficient (pairs silently rejected, false "Face lost"). |
| v2.5.0 | ❌ superseded | Calibration pairing/readiness/speed fixes, but connection reported lost (signaling/cache). Replaced by v2.5.1 minimal delta. |
| v2.5.1 | ✅ milestone | Minimal delta from v2.4.0: badge fix, guarded A-landmark interpolation to B timestamp, rejection counters, signaling reconnect, QR issued only after room registered. Calibration fixed. |
| v2.6.0 | ✅ LATEST | SPEED: detector ROI reuse, detector input max 640 wide, batched overlay, render-on-demand, stage HUD (A/B/pair Hz, detector/crop/inference/overlay ms). Connection + calibration frozen from v2.5.1. |

## Run the latest

Complete runnable packages (with model/WASM binaries) are in the Release bundle
— see BACKUP-MANIFEST.md. This repo holds text source history only; binaries
(.tflite model, .wasm) are not in git.

From an unzipped complete package:

```bash
node server.mjs
# open http://localhost:8322/app.html
```

or drag the folder onto Netlify as a static site.

Test sequence:
1. Close Face tabs on PC and phone fully.
2. PC: confirm Build number, start Camera A, wait for pill "Camera B waiting".
3. Scan the fresh QR (room changes every load). Confirm phone shows the same Build.
4. Place phone 60–90° to the side of the PC camera, both seeing the face.
5. Calibrate: slow left/right, up/down, closer/farther, tilt and rotate.

## Rules learned (do not break these)

- **Never re-add TURN / TURN-TLS.** It broke iPhone Safari entirely (v2.3.0).
  STUN-only, Hand-3D-exact, is the working connection.
- **iPhone cannot run the LiteRT GNM path.** Phone sends preview only;
  PC main-tracks Camera B from the preview stream.
- **Pixel/Android ICE-fails** (Hand 3D too): device/network issue, not app code.
- **Placement matters:** ~20° rig = weak depth; 62.1° rig gave 721/729 points.
- Same Build number on both devices, fresh QR only, close old tabs.
- One named change at a time from the last working version. Bundling changes
  broke the connection twice (v2.3.0, v2.5.0).

## Backup state

Source history: this repo, one commit per version, v2.6.0 at root.
Complete packages: Release bundle `face4d-live-dualCam-release-bundle.zip`
(v2.2.0, v2.4.0, v2.5.1, v2.6.0). See BACKUP-MANIFEST.md for hashes.
Backup is complete only once that bundle is attached to Release v2.6.0
and the asset hash is verified.
