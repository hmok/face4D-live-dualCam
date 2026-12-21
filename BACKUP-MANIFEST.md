# Backup manifest — PoseIQ Face 4D Live Dual-Camera

Repo: hmok/face4D-live-dualCam (private). Date: 2026-12-21.

## In git (this repo)

Text source history, one commit per version, v2.6.0 at root:
v2.1.0, v2.1.1, v2.2.0, v2.3.0, v2.4.0, v2.5.0, v2.5.1, v2.6.0.
78 text files per version (JS/CSS/HTML/MD/TOML, incl. vendor JS).
File lists identical across versions; no deletions.

## NOT in git (binaries, in Release bundle only)

Per version, excluded from git:
- vendor/models/glr_adjx_fixed.tflite (GNM model, ~32 MB)
- vendor/mediapipe/blaze_face_short_range.tflite (face detector)
- vendor/litert/wasm/litert_wasm_jspi_internal.wasm
- vendor/litert/wasm/litert_wasm_threaded_internal.wasm
- vendor/mediapipe/wasm/vision_wasm_internal.wasm

Repo alone is not deployable. Complete packages are the ZIPs below.

## Release bundle (to attach to Release v2.6.0)

File: face4d-live-dualCam-release-bundle.zip
SHA-256: 31b3c5e6ebfc1b40ebdb77c44ace84b104f870eec04da47b790b2328ac4378be

Contains complete deployable ZIPs (binaries included), working milestones only:
- PoseIQ-Face3D-GNM729-v2.2.0.zip
  sha256 607d41f2c87e2c7bc576075743e87a38d86217fc4cc6166ba842eb9623c43caa
- PoseIQ-Face3D-GNM729-v2.4.0.zip
  sha256 70d66b2bcffea021677ade79ea0881af4b97825f1987879d9c023d23a7d8bc0b
- PoseIQ-Face3D-GNM729-v2.5.1.zip
  sha256 f92cffc05c90c7fdce9773cb98e6a982d4ff730b3bc1f8da766d75062cb90ca2
- PoseIQ-Face3D-GNM729-v2.6.0.zip (LATEST)
  sha256 1069e472c40196b5abba39aaf527ae67ce413372c031484c5af7ac383969587e

Failed/superseded versions (v2.1.0, v2.1.1, v2.3.0, v2.5.0) are documented
in git history; their binaries are intentionally not bundled. Do not use them.

## Status

PENDING: Hossein attaches face4d-live-dualCam-release-bundle.zip to
Release v2.6.0. Backup is NOT complete, and local ZIPs are NOT safe to
delete, until the Release asset is verified against the hash above.
