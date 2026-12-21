# PoseIQ Face3D GNM 729 — v2.1.1 (LATEST, only version to run)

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
Build label must read: `Build: v2.1.1 · GNM 729`

## Deploy to Netlify (for the phone Camera B test)
1. Extract this zip.
2. Netlify → your test site → Deploys → drag the extracted folder
   (the folder containing `app.html`, `_headers`, `netlify.toml`) onto the
   deploy drop zone. No build command; `netlify.toml` publishes `.` and
   `_headers` sets COOP/COEP/CORP + wasm MIME.
3. Open `https://<your-test-site>/app.html` on the PC. Confirm the build
   label `Build: v2.1.1 · GNM 729` before testing — if it says anything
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

## v2.1.1 — ICE/TURN fix (read this)
Your v2.1.0 test proved it: Camera A GNM ready, pill "Camera B
negotiating" (signaling + offer OK), phone "ICE disconnected · WebRTC
failed". Failure stage = ICE, not signaling/GNM/QR. STUN-only cannot
traverse same-Wi-Fi host/mDNS/hairpin in your setup.
v2.1.1 adds TURN relay candidates (Open Relay public + PeerJS TURN)
alongside STUN, plus screenshot-able ICE diagnostics on both screens:
candidate types gathered (host/srflx/relay counts, no IP addresses),
candidate errors (code + server host), ICE state, selected pair types.
Test normally first (no extra flags). If ICE still fails, reopen
Camera A as `app.html?relay=1`, wait for Room ready, rescan the FRESH
QR (relay mode propagates through the QR) — that forces TURN-only.
In the PC log look for `ICE candidates gathered: ... relay/...` and
`ICE selected pair: relay ↔ relay`. No relay candidates = TURN servers
unreachable/blocked on that network; relay gathered but ICE failed =
screenshot both logs.
Privacy: free public TURN has no SLA; only encrypted WebRTC traffic
traverses it (relay cannot read landmarks/preview). Production needs
PoseIQ's own TURN server.

## What changed
Vs v1.1.25 (MediaPipe 468): GNM/GLR v4 729 landmarks on both cameras via
bundled LiteRT.js WebGPU worker (fp16, adj_x-fixed model), BlazeFace only
for ROI crop, 729-point stereo schema, raw-landmark calibration default,
auth gate removed, all runtimes vendored same-origin, COOP/COEP headers.
Stereo geometry/calibration/3D/UI layout were not redesigned.

Vs v2.0.3 (audit package, Camera B never connected):
- v2.1.1: STUN + Open Relay/PeerJS TURN relay candidates, ?relay=1
  force-relay mode propagated via QR, ICE candidate diagnostics both sides.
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
- Version/cache-bust v2.1.1 everywhere; `server.mjs` local runner;
  index.html redirects to app.html.

## Honest limits
- NOT tested on a real phone with v2.1.1. TURN fix is a hypothesis until
  your phone test above passes; sandbox here cannot reach TURN servers
  (proxy egress blocks UDP/DNS for them), so relay gathering is unproven
  until your log shows relay candidates. Phone GNM/WebGPU unproven.
- Camera A GNM/WebGPU proven on your PC in v2.1.0 (warmup 251 ms,
  inference 51 ms, fully delegated).
- PeerJS cloud signaling (0.peerjs.com) is still the signaling service,
  same as the working original. Landmarks/preview are peer-to-peer.

## Tests included
`node tests/stereo-self-tests.js` etc. See MANIFEST.md for vendor hashes
and the test results recorded at packaging time.
