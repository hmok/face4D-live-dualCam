
(async function boot(){
  if(ROLE==='main')$('mainApp').classList.remove('hidden');else initCameraUI();
  try{await loadDependencies();if(ROLE==='main'){initMainUI();geometryRuntimeReady=runGeometryPreflight(true)}else if(ROOM){if(!window.Peer)throw Error('PeerJS unavailable. Check your internet connection and reload Camera B.');remoteStartupStatus('Ready. Tap Start rear camera or Use front camera.');$('startError').classList.add('hidden');$('startRemoteBtn').disabled=$('startRemoteFrontBtn').disabled=false}}catch(e){if(ROLE==='main'){logLine('Dependency load failed: '+e.message);setPill('mainCamBadge','Libraries failed','bad')}else{$('startError').textContent='Required library failed to load: '+e.message;$('startError').classList.remove('hidden')}}
})();
addEventListener('beforeunload',()=>{try{streamA?.getTracks().forEach(t=>t.stop());rStream?.getTracks().forEach(t=>t.stop());peer?.destroy();rPeer?.destroy()}catch(e){}});
