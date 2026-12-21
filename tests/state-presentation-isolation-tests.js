const fs=require('fs'),path=require('path'),crypto=require('crypto');
const ROOT=path.resolve(__dirname,'..');
const BASE='/mnt/data/poseiq_phone_base';
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const assert=(x,m)=>{if(!x)throw new Error(m)};

const baseJs=fs.readdirSync(path.join(BASE,'js')).filter(f=>f.endsWith('.js')).sort();
for(const f of baseJs){
  assert(fs.existsSync(path.join(ROOT,'js',f)),`missing frozen JS: ${f}`);
  assert(sha(path.join(BASE,'js',f))===sha(path.join(ROOT,'js',f)),`frozen runtime changed: ${f}`);
}
assert(sha(path.join(BASE,'css','app.css'))===sha(path.join(ROOT,'css','app.css')),'app.css changed');
assert(sha(path.join(BASE,'css','product-ui.css'))===sha(path.join(ROOT,'css','product-ui.css')),'product-ui.css changed');

const baseHtml=fs.readFileSync(path.join(BASE,'index.html'),'utf8');
const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
const ids=s=>[...s.matchAll(/id="([^"]+)"/g)].map(m=>m[1]);
const missing=ids(baseHtml).filter(id=>!ids(html).includes(id));
assert(missing.length===0,'original DOM IDs missing: '+missing.join(','));
const scripts=s=>[...s.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m=>m[1]);
const bs=scripts(baseHtml),ns=scripts(html);
assert(JSON.stringify(ns.slice(0,bs.length))===JSON.stringify(bs),'frozen script order changed');
assert(ns[ns.length-1]==='js/ui-state.js','ui-state.js must load last');
assert(html.includes('css/state-ui.css'),'state-ui.css missing');

const ui=fs.readFileSync(path.join(ROOT,'js','ui-state.js'),'utf8');
for(const forbiddenFragment of ['new Peer(','Peer(','mainSend(','remoteSend(','startMainCamera(','startRemote(','startCalibration(','finishCalibration(','makeHands(','openCamera(','triangulate','metricScaleMm=','calPairs.push']){
  assert(!ui.includes(forbiddenFragment),'presentation state module contains forbidden engine fragment: '+forbiddenFragment);
}
assert(!/\.onclick\s*=/.test(ui),'presentation state must not replace onclick handlers');
assert(ui.includes("ux-mode-connect")&&ui.includes("ux-mode-calibrate")&&ui.includes("ux-mode-measure"),'three modes missing');
console.log(`PASS state presentation isolation: ${baseJs.length} existing JS files byte-identical; only additive state UI loaded last`);
