async function loadDependencies(){
  try{
    // Video pair mode is fully local. PeerJS is optional and required only for phone pairing.
    try{await loadScript(['vendor/peerjs.min.js','https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js','https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'],'PeerJS',12000)}catch(e){depErrors.push(e.message)}
    if(ROLE==='main'){
      await loadScript(['vendor/numeric.js'],'numeric.js');
      await loadScript(['vendor/three.min.js'],'Three.js');
      try{await loadScript(['vendor/qrious.min.js','https://cdn.jsdelivr.net/npm/qrious@4.0.2/dist/qrious.min.js','https://unpkg.com/qrious@4.0.2/dist/qrious.min.js'],'QRious',12000)}catch(e){depErrors.push(e.message)}
    }
    depsReady=true;
  }catch(e){depErrors.push(e.message);throw e}
}
