# Tests

This folder contains lightweight deterministic self-tests for pure geometry and coordinate-system behavior.

Run:

```bat
node tests\runtime-symbol-tests.js
node tests\production-calibration-smoke.js
node tests\tracking-runtime-tests.js
node tests\stereo-self-tests.js
node tests\hartley-essential-tests.js
```

These tests intentionally avoid a framework or build system. They are not browser camera tests; they catch missing production helpers, malformed `index.html` patches, and ordinary stereo math/coordinate mistakes before real-camera experiments.
