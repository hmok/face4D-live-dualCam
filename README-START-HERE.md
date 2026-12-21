# PoseIQ Face3D GNM 729 — v2.3.0 (LATEST, only version to run)

Full deployable package: face3d dual-camera app + Face 4D GNM/GLR v4
729 landmarks + LiteRT WebGPU. No GitHub repository was changed.
Nothing was deployed for you. **Not phone-tested here** — the test
below is the proof.

**No login / no auth gate.** `app.html` opens directly; the Camera B QR
link opens on the phone without signing in. Test/research build
(noindex header set, but anyone with the link can open it).

## Why v2.3.0 exists (your 2026-12-20 23:56 screenshot)

v2.2.0 on iPhone Camera B: **connected, preview streaming, but
"tracking stale", no B overlay, calibration disabled.** Connection,
data channel and preview all work. The phone never sends landmark
packets — iPhone Safari cannot run the LiteRT JSPI/WebGPU GNM tracker
(JSPI is Chromium; `initGNM` throws without `navigator.gpu`), or it is
still loading the 33 MB model. Pixel Android still ICE-fails, as Hand
reportedly also does on Android while working on iPhone.

v2.3.0 fixes the part that does not depend on the phone:

1. **Main-side Camera B tracking fallback.** Main already receives the
   preview video, so main runs the same GNM tracker on the preview
   (`videoB`) and drives the B overlay, telemetry, calibration pairing
   and 3D from those landmarks. It activates only when no phone
   landmark packet has arrived for >3 s after preview start (or the
   phone reports GNM failed). **Phone packets always take precedence**
   — if the phone starts sending, fallback switches off and the log
   says `Camera B phone landmarks resumed`. Badge honestly reads
   `Camera B connected · main-tracked` while fallback landmarks are
   fresh. A and B share one serialised inference queue, so each camera
   gets roughly half the inference rate while fallback is active.
2. **Phone GNM status now visible on main.** The phone forwards its
   GNM status (`GNM: …` lines in the main log), so an iPhone GNM
   failure reason is readable on the PC instead of silent stale.
3. **STUN + TURN on both peers** for the Pixel ICE failure: Hand STUN
   (google + twilio, proven on iPhone) plus Open Relay TURN
   (80/443 UDP/TCP/TLS) and PeerJS TURN. No relay forcing — TURN is
   only used if direct candidates fail, so the working iPhone path is
   unchanged. Main log shows ICE candidate types and the selected
   pair type (no IP addresses). Free public TURN, no SLA; WebRTC
   stays end-to-end encrypted, relay cannot decrypt.

Everything else is v2.2.0 Hand-exact: connection order
(camera → tracker → Peer → connect → preview → loop), `debug:1`,
errors display-only never teardown, **no COOP/COEP headers**,
GNM/stereo/calibration/geometry/3D/UI unchanged. Pair delta gate
unchanged (40 ms) — no thresholds weakened.

## Calibration honesty with main-tracked B

Preview video arrives with network + decode latency, so main-tracked
B timestamps are **estimated** (frame presentation time minus
estimated one-way delay, converted to phone clock). Move **slowly**
during calibration, keep both cameras fixed ~60–100° apart, and
expect fewer accepted pairs than phone-tracked. If pair delta stays
high, that is the latency estimate showing — screenshot the log.

## Run locally (Camera A only; phone needs HTTPS)
```
node server.mjs
```
Open exactly: http://localhost:8322/app.html
Build label must read: `Build: v2.3.0 · GNM 729`

## Deploy to Netlify (phone Camera B test)
1. Extract this zip.
2. Netlify → test site → Deploys → drag the extracted folder (the one
   containing `app.html`, `_headers`, `netlify.toml`). No build
   command; `netlify.toml` publishes `.`.
3. Open `https://<your-test-site>/app.html` on the PC. Confirm build
   label `Build: v2.3.0 · GNM 729` before testing — anything else =
   old deploy still live, do not test against it.

## Test sequence
**iPhone Camera B (expected flow):**
1. PC: open app.html, start Camera A, confirm 729 overlay + GNM ready.
2. iPhone: scan QR, tap Start front/rear camera.
3. Expect: `Camera B connected`, preview on PC, main log
   `Camera B: GNM: …` status lines from the phone (likely a GNM
   failure reason on Safari — that is now visible, not a blocker).
4. Within ~3 s of preview: log `Camera B landmarks: main-side
   tracking of preview…`, B overlay appears, badge
   `Camera B connected · main-tracked`, Start calibration enables.
5. Calibrate moving slowly. Screenshot PC screen + log either way.

**Pixel Android Camera B (TURN test):**
1. Same deploy, scan QR with Pixel, start Camera B.
2. Watch main log ICE lines: candidate types gathered
   (`host`/`srflx`/`relay`) and selected pair. `relay` in the pair =
   TURN carried it. If it still fails, screenshot the ICE log lines —
   they say whether relay candidates were even gathered.

**Phone-tracked regression (any Chromium phone that ran GNM):**
phone packets must win — no `main-tracked` badge, or it clears with
`Camera B phone landmarks resumed` once packets arrive.

## Honest limits
- Not tested on a real phone here. Headless/mock tests only (see
  MANIFEST). Fixed only when the iPhone flow above passes on your
  devices, and Pixel ICE only when its log shows connected.
- Main-tracked B sync is an estimate (preview latency); calibration
  quality from it is unproven until your slow-move test.
- A+B share one inference queue in fallback: rates drop for both.
- Phone GNM on iPhone Safari remains unsupported by the JSPI/WebGPU
  path; v2.3.0 routes around it instead of pretending otherwise.
- PeerJS cloud signaling (0.peerjs.com), same as Hand/original.
