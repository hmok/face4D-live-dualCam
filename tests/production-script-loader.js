const fs = require('fs');
const path = require('path');

function productionScriptSource(root) {
  const html = fs.readFileSync(path.join(root, 'app.html'), 'utf8');
  // v2.1.0: app.html has small inline boot scripts plus cache-busted
  // external scripts (src="js/x.js?v=2.1.0"). Load the external files.
  const scripts = [...html.matchAll(/<script\s+src="([^"?]+)(?:\?[^"]*)?"><\/script>/g)].map((m) => m[1]);
  if (!scripts.length) throw new Error('Could not find production scripts in app.html');
  return scripts.map((src) => fs.readFileSync(path.join(root, src), 'utf8')).join('');
}

module.exports = { productionScriptSource };
