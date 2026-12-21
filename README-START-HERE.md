# PoseIQ Face3D GNM 729 — v2.5.1 (only version to run)

## v2.5.1: minimal delta from proven v2.4.0

v2.4.0 connected on iPhone (main-tracked, overlay) 2026-12-21 09:48.
v2.5.0 then reported no connection, and rolled-back v2.4.0 also did
not connect in that session, so v2.5.1 goes back to exact v2.4.0 and
keeps only: main-tracked Face checkmark badge, guarded Camera A
landmark interpolation to Camera B timestamp for main-tracked
calibration pairs (falls back to v2.4 nearest-pair on any error),
calibration rejection counters/log, rig-angle side-placement cue,
plus additive signaling resilience (main/phone reconnect on
signaling disconnect, phone retries once after 2.5 s on
peer-unavailable, QR shown only after room registered, peer error
text visible in pill/status). ROI reuse, ui-state freshness change
and 100 ms throttle from v2.5.0 are NOT in this build. ICE/STUN
unchanged, no TURN.

## Test steps (exact)

1. Deploy this zip. Close the Face tab FULLY on PC and iPhone.
2. Open fresh on PC. Confirm **Build: v2.5.1** on PC.
3. Wait for pill **Camera B waiting** (QR appears only then).
4. Scan the FRESH QR. On phone confirm **Build: v2.5.1** too —
   both devices must show v2.5.1 before starting Camera B.
5. Start Camera B. Expect Connected, preview, main-tracked badge
   with Face checkmark.
6. Calibration: iPhone well to your side, 60-90 degrees from PC
   camera, face visible in both. Move slowly left/right, up/down,
   closer/farther, tilt/rotate. Watch accepted/rejected log line.

---

Full deployable package: face3d dual-camera app + Face 4D GNM/GLR v4
729 landmarks + LiteRT WebGPU. No GitHub repository was changed.
Nothing was deployed for you. **Not real-phone-tested here** — a real
two-page headless connection test (local PeerJS signaling + fake
cameras) was run here before packaging; your iPhone test is the proof.

**No login / no auth gate.** `app.html` opens directly; the Camera B QR
link opens on the phone without signing in. Test/research build.

## What happened, and what v2.4.0 is

- **v2.2.0 iPhone: connected, preview streaming**, Camera A GNM ready,
  but B "tracking stale" — iPhone Safari hung loading LiteRT, so no
  phone landmark packets. Pixel Android ICE-failed (Hand reportedly
  same on Android, works on iPhone).
- **v2.3.0 iPhone: broke entirely.** Its only connection change was
  STUN-only → 8-server STUN+TURN list including TURN-over-TLS.
  WebKit bug 219274: Safari TURN-TLS relay candidates fail on
  non-Google CA roots. TURN list = prime suspect. **Removed.**
- **v2.4.0 = v2.2.0 proven connection + main-side B tracking, only:**
  1. ICE is exact v2.2.0/Hand inline STUN-only on both peers
     (google + twilio, `debug:1`). No TURN anywhere. **Do not re-add
     TURN** — it broke the working iPhone path and never proved any
     Pixel benefit (v2.1.1 also failed).
  2. **Main-side Camera B tracking**: PC runs GNM on the preview video
     it already receives. Activates when no phone landmark packet for
     >3 s, or immediately when the phone reports tracking unavailable.
     Phone packets always take precedence. B inference is throttled
     (max one send per 150 ms, never more than one pending) so
     Camera A / preview / ICE are not starved. Badge honestly reads
     `Camera B connected · main-tracked`. A and B share one serialised
     inference queue, so rates drop while fallback is active.
  3. **Phone capability gate**: the phone only runs GNM if it has
     WebGPU **and** JSPI (`WebAssembly.Suspending`). iPhone Safari
     has no JSPI, so it never loads LiteRT or the 33 MB model at all —
     it just sends preview + data and tells main
     `GNM: phone tracking unavailable on this browser · main-side
     tracking`. Chrome Android (WebGPU+JSPI) keeps phone tracking.
  4. Phone GNM status is forwarded to the main log when phone
     tracking actually runs.

Everything else is v2.2.0 Hand-exact: connection order, errors
display-only never teardown, **no COOP/COEP headers**,
GNM/stereo/calibration/geometry/3D/UI unchanged. Pair delta gate
unchanged (40 ms) — no thresholds weakened.

## Pixel Android — honest note

STUN-only is the proven iPhone configuration. The Pixel ICE failure
is a device/network issue (same failure reported for Hand on that
Android): check VPN off, Chrome local-network permission for the
site, Wi-Fi client isolation, or try mobile data. TURN was removed
because it broke iPhone; do not re-add it to chase the Pixel.

## Calibration honesty with main-tracked B

Preview arrives with network + decode latency, so main-tracked B
timestamps are **estimated** (frame presentation time minus estimated
one-way delay, converted to phone clock). Move **slowly** during
calibration, cameras fixed ~60–100° apart, expect fewer accepted
pairs than phone-tracked.

## Run locally (Camera A only; phone needs HTTPS)
```
node server.mjs
```
Open exactly: http://localhost:8322/app.html
Build label must read: `Build: v2.4.0 · GNM 729`

## Deploy to Netlify (phone Camera B test)
1. Extract this zip.
2. Netlify → test site → Deploys → drag the extracted folder (the one
   containing `app.html`, `_headers`, `netlify.toml`). No build
   command; `netlify.toml` publishes `.`.
3. Open the site on the PC. Confirm build label
   `Build: v2.4.0 · GNM 729` before testing — anything else = old
   deploy still live, do not test against it.

## Test sequence — iPhone Camera B (expected flow)
1. PC: open app.html, start Camera A, confirm 729 overlay + GNM ready.
2. iPhone: scan QR, tap Start front/rear camera.
3. Expect: pill `Camera B connected`, preview on main, main log
   `Camera B: GNM: phone tracking unavailable…`, then B overlay +
   badge `Camera B connected · main-tracked`, Start calibration
   enabled. Phone screen: `Preview streaming · main device tracks
   this camera` — no LiteRT loading hang.
4. Start calibration, move head slowly through shared view.
5. Screenshot main screen + log either way.

## Limits
- Not real-phone-tested in the build sandbox; iPhone/Pixel and
  calibration quality with estimated B timestamps remain yours to prove.
- Main-tracked B shares the PC inference queue: lower rates.
- Safari phone-side GNM is unsupported and now routed around, not fixed.
