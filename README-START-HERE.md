# PoseIQ Face3D GNM 729 — v2.2.0 "Hand-exact connection" (LATEST, only version to run)

Full deployable package: face3d dual-camera app upgraded to Face 4D
GNM/GLR v4 729 landmarks + LiteRT WebGPU. Camera B connection code is
replicated line-for-line from the working PoseIQ Hand 3D app
(poseiq-hand3d-main, uploaded 2026-12-20). No GitHub repository was
changed. Nothing was deployed for you. **Not phone-tested here** — the
test below is the proof.

**No login / no auth gate.** `app.html` opens directly; the Camera B QR
link opens on the phone without signing in. Test/research build
(noindex header set, but anyone with the link can open it).

## Why v2.2.0 exists
v2.1.0 and v2.1.1 both failed Camera B at ICE on your devices, even
with TURN added. Hand 3D connects on the same kind of setup with plain
STUN-only PeerJS. So v2.2.0 removes every Face-only deviation around
the connection and replicates Hand exactly. If Hand connects and this
does not, the remaining difference is GNM itself, not transport.

## Hand vs v2.2.0 vs v2.1.1

| Piece | Hand (working) | v2.2.0 (this) | v2.1.1 (failed) |
|---|---|---|---|
| PeerJS | 1.5.4, awaited hard | same (vendored bytes first, then Hand CDN order) | optional try/catch |
| ICE servers | STUN google+twilio only | identical, inline at both call sites | STUN + TURN + `?relay=1` |
| Peer debug | 1 | 1 | 2 |
| Headers | nosniff + referrer-policy only | identical (no COOP/COEP/CORP) | COOP same-origin + COEP require-corp + CORP |
| Phone order | camera → tracker → Peer → connect → data open → loop | identical (tracker = GNM, inits lazily on first send) | camera → Peer → connect → await GNM init → loop |
| Main order | peer at UI init; camera → tracker → loop | identical | await GNM init before camera |
| Peer/data error | display text only, never teardown | identical | session guards, `failRemoteSession` teardown |
| Preview call | stop old, then call | identical | open-guard, diagnostics |
| ICE diagnostics | none | none | candidate logging both sides |
| Clock sync / reliable data | yes | identical code | yes, with session guards |

Only adaptations from Hand code: room prefix `poseiq-face3d-`, preview
metadata kind `poseiq-face3d-preview`, Face/GNM status text, GNM 729
landmark packet (`schema:'google.glr-v4.729'`, 20 ms throttle),
`makeHands` = GNM tracker. `createMainPeer`, `wireMainConnection`,
`startClockSync`, `startMainCamera` and boot (`js/main.js`) are
byte-identical to Hand. GNM/stereo/calibration/geometry/3D/UI are
unchanged from v2.1.1.

One deliberate non-Hand item: PeerJS/numeric/Three/QRious load from
vendored same-origin files first (same pinned versions Hand loads from
CDN), CDN fallback after. That removes CDN variance; it does not
change connection logic.

## GNM without isolation — the A/B variable
Hand has no COOP/COEP, so neither does v2.2.0, and the page will NOT
be cross-origin isolated. GNM code only warns about that, never
throws. Your PC log showed LiteRT `numThreads:1` + WebGPU fully
delegated, so GNM should load fine without isolation. **If GNM now
fails to load on your PC, that is the A/B result: headers are the
variable** — screenshot the GNM status line and tell me; do not
conclude Camera B is broken from that alone.

## Run locally (Camera A only; phone needs HTTPS)
```
node server.mjs
```
Open exactly: http://localhost:8322/app.html
Build label must read: `Build: v2.2.0 · GNM 729`

## Deploy to Netlify (phone Camera B test)
1. Extract this zip.
2. Netlify → test site → Deploys → drag the extracted folder (the one
   containing `app.html`, `_headers`, `netlify.toml`). No build
   command; `netlify.toml` publishes `.`.
3. Open `https://<your-test-site>/app.html` on the PC. Confirm build
   label `Build: v2.2.0 · GNM 729` before testing — anything else =
   old deploy still live, do not test against it.

## Test sequence (exact, with Hand control)
1. **Control first, same day, same devices, same network:** open the
   Hand 3D app, connect phone as Camera B. Note result. This proves
   the network/devices can do STUN-only PeerJS today.
2. Face PC: open app.html. You may scan the QR and connect Camera B
   **before** starting Camera A, exactly like Hand.
3. Phone: scan QR, tap Start rear camera (or front). Expect:
   Connected, preview on PC, then face landmarks (GNM loads lazily
   after connect; first landmarks can take a few seconds while the
   33 MB model compiles on the phone).
4. PC: Start Camera A, confirm 729 overlay. Log should show
   `Room ready: poseiq-face3d-...`, `Camera B data channel
   connected.`, `Camera B preview connected.`
5. If Face ICE still fails **but Hand connected in step 1 the same
   hour**, screenshot both: Hand connected screen + Face phone status
   + PC log. That isolates GNM/headers as the only remaining delta.
6. To retry after End on the phone, reload the Camera B page (Hand
   behaviour, replicated deliberately).

## Honest limits
- Not tested on a real phone here. Headless/mock tests only (see
  MANIFEST). Camera B is fixed only when your step 3 passes.
- Phone GNM/WebGPU still unproven; a GNM failure now shows as a
  tracking error on the phone and a status message on PC, and does
  **not** close the connection.
- PeerJS cloud signaling (0.peerjs.com), same as Hand/original.
  Landmarks/preview are peer-to-peer, STUN-only, no TURN.
