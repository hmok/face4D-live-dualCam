// PoseIQ Face3D GNM729 v2.1.0 — zero-dependency local server.
// Run:  node server.mjs
// Open: http://localhost:8322/app.html
// Serves COOP/COEP/CORP isolation headers (required for threaded WASM /
// crossOriginIsolated) and correct .wasm/.mjs MIME types, matching _headers.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT || 8322);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.tflite': 'application/octet-stream',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};
const HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Cache-Control': 'no-cache',
};

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let path = decodeURIComponent(url.pathname);
    if (path === '/') path = '/index.html';
    const file = join(root, normalize(path).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(root)) { res.writeHead(403, HEADERS); return res.end('Forbidden'); }
    const info = await stat(file).catch(() => null);
    if (!info || !info.isFile()) { res.writeHead(404, HEADERS); return res.end('Not found: ' + path); }
    const headers = { ...HEADERS, 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Content-Length': info.size };
    if (req.method === 'HEAD') { res.writeHead(200, headers); return res.end(); }
    res.writeHead(200, headers);
    res.end(await readFile(file));
  } catch (e) {
    res.writeHead(500, HEADERS); res.end('Server error: ' + e.message);
  }
}).listen(port, () => {
  console.log('PoseIQ Face3D GNM729 v2.1.0');
  console.log('Open: http://localhost:' + port + '/app.html');
  console.log('Camera B phone test needs the HTTPS Netlify deploy (QR link), not localhost.');
});
