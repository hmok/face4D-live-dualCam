# PoseIQ Face3D GNM 729 — v2.1.0 (LATEST, only version to run)

Full deployable package: face3d v1.1.25 dual-camera app (uploaded
face3d-main.zip, source of truth) upgraded to Face 4D GNM/GLR v4
729 landmarks + LiteRT WebGPU, with Camera B connection fixes.
No GitHub repository was changed. Nothing was deployed for you.

**No login / no auth gate in this package.** `app.html` opens directly and
the Camera B QR link opens on the phone without signing in. Do not put this
exact folder on a public production URL if you need private access — it is a
test/research build (noindex headers are set, but anyone with the link can open it).

## Run locally (Camera A only; phone needs HTTPS)
```
node server.mjs
```
Then open exactly: http://localhost:8322/app.html
Build label must read: `Build: v2.1.0 · GNM 729`

## Deploy to Netlify (for the phone Camera B test)
1. Extract this zip.
2. Netlify → your test site → Deploys → drag the extracted folder
   (the folder containing `app.html`, `_headers`, `netlify.toml`) onto the
   deploy drop zone. No build command; `netlify.toml` publishes `.` and
   `_headers` sets COOP/COEP/CORP + wasm MIME.
3. Open `https://<your-test-site>/app.html` on the PC. Confirm the build
   label `Build: v2.1.0 · GNM 729` before testing — if it says anything
   else, the old deploy is still live; do not test Camera B against it.

## Camera B test sequence (exact)
1. PC: open app.html, Start Camera A. Confirm 729 overlay on your face.
2. PC: wait for the log line `Room ready: poseiq-face3d-...` BEFORE
   scanning. No Room ready = PeerJS signaling/registration fault on PC;
   do not scan yet, screenshot the log + peer pill.
3. Phone: scan QR, tap Start rear camera (or front). Status must step:
   Opening camera → Registering with PeerJS signaling → Signaling
   connected. Joining Camera A room → ICE state → Connected · loading
   GNM → Connected.
   - Stuck at Registering = phone signaling fault.
   - Stuck at ICE checking/failed = ICE fault; note the exact ICE/WebRTC text.
   - "Connected · GNM failed" = transport FIXED; phone GNM/WebGPU is the
     remaining fault. Data + preview stay connected on purpose now.
4. PC log must show: Camera B connection offer received → Camera B data
   channel connected → Camera B preview connected → Camera B GNM ready ·
   729 landmarks. Then calibration can start.
5. Repeat once with phone on mobile data and PC on Wi-Fi (the original
   v1.1.25 cross-network proof).
If it fails, send: phone status text verbatim, PC log verbatim, and whether
Room ready appeared. That identifies the stage in one run.

## What changed
Vs v1.1.25 (MediaPipe 468): GNM/GLR v4 729 landmarks on both cameras via
bundled LiteRT.js WebGPU worker (fp16, adj_x-fixed model), BlazeFace only
for ROI crop, 729-point stereo schema, raw-landmark calibration default,
auth gate removed, all runtimes vendored same-origin, COOP/COEP headers.
Stereo geometry/calibration/3D/UI layout were not redesigned.

Vs v2.0.3 (audit package, Camera B never connected):
- Original STUN-only ICE restored as default (PeerJS default TURN removed).
- PeerJS 1.5.4 + QRious 4.0.2 + numeric 1.2.6 vendored same-origin
  (`vendor/`), CDN only as fallback; `crossOrigin` set before `src`.
- QR/link re-issued when the room actually registers; PeerJS
  `disconnected` → reconnect on both peers instead of a dead QR.
- Phone GNM failure / peer warnings no longer tear down an open
  data+preview connection.
- LiteRT vendor layout reconciled to proven Face 4D v1.7:
  `vendor/litert/dist/index.js` + `wasm-utils/index.js` (audit expected
  non-existent `runtime/litert.mjs`); proven v1.7 worker restored
  (`loadLiteRt(wasmDir, {jspi:true})`, strategy passed explicitly);
  deployment HEAD checks updated to the real paths.
- Version/cache-bust v2.1.0 everywhere; `server.mjs` local runner;
  index.html redirects to app.html.

## Honest limits
- NOT tested on a real phone. Camera B fix is a hypothesis until your
  phone test above passes. Phone GNM/WebGPU performance is unproven.
- Camera A GNM/WebGPU was proven on your PC in v2.0.3 (~31 ms); this
  package changes the LiteRT import path to the proven Face 4D v1.7
  layout, verified here by asset/syntax/reference checks only — your PC
  run is the GPU proof.
- PeerJS cloud signaling (0.peerjs.com) is still the signaling service,
  same as the working original. Landmarks/preview are peer-to-peer.

## Tests included
`node tests/stereo-self-tests.js` etc. See MANIFEST.md for vendor hashes
and the test results recorded at packaging time.
