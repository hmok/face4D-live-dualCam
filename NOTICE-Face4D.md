PoseIQ Face 4D v0.6 — independent PoseIQ research platform.
Google GNM / GLR model weights and head geometry: Copyright Google,
Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0),
downloaded at runtime from Hugging Face (google/glr-v4, google/gnm-v4).
Modifications by PoseIQ are marked in docs/AUDIT.md. No Google or GNM
trademark branding is claimed. Not for clinical diagnosis or biometric
identification. All processing is on-device; no face images are uploaded.

Vendored dependencies (vendor/, same-origin — required because threaded
WASM pthread Workers cannot be constructed from cross-origin CDN scripts):
LiteRT.js 2.6.0 + @litertjs/wasm-utils 2.6.0 (Apache 2.0; one modification:
bare specifier "@litertjs/wasm-utils" rewritten to a relative path so it
resolves without an import map), MediaPipe tasks-vision 0.10.14 +
BlazeFace short-range model (Apache 2.0), TensorFlow.js 4.19.0 +
tfjs-tflite alpha.10 (Apache 2.0), three.js 0.149.0 (MIT), fflate 0.8.2 (MIT).
