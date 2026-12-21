async function loadDependencies(){
  try{
    // Hand-exact order: PeerJS awaited hard (not optional). Vendored copy is
    // the same pinned 1.5.4 bytes, tried first to avoid CDN variance, then
    // Hand's CDN order (unpkg, jsDelivr).
    await loadScript(['vendor/peerjs.min.js','https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js','https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'],'PeerJS');
    if(ROLE==='main'){
      await loadScript(['vendor/numeric.js'],'numeric.js');
      await loadScript(['vendor/three.min.js'],'Three.js');
      try{await loadScript(['vendor/qrious.min.js','https://cdn.jsdelivr.net/npm/qrious@4.0.2/dist/qrious.min.js','https://unpkg.com/qrious@4.0.2/dist/qrious.min.js'],'QRious')}catch(e){depErrors.push(e.message)}
    }
    depsReady=true;
  }catch(e){depErrors.push(e.message);throw e}
}
