/* PoseIQ Hand 3D presentation state layer.
   READ-ONLY with respect to the working engine.
   This module may inspect DOM status and change visibility/layout classes only.
   It does NOT call camera, PeerJS, PoseIQ tracking, calibration, geometry, metric,
   recording, timing, or reconstruction functions. */
(function poseiqPresentationState(){
  'use strict';

  const byId = (id)=>document.getElementById(id);
  const safe = (fn)=>{try{return fn()}catch(_){return undefined}};
  const el = (tag, cls, text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
  const txt = (id)=>((byId(id)?.textContent)||'').trim();
  const lower = (id)=>txt(id).toLowerCase();
  const percent = (id)=>{const m=txt(id).match(/([\d.]+)/);return m?Number(m[1]):0};

  function engineStatus(){
    const a=lower('mainCamBadge');
    const b=lower('peerBadge');
    const handA=txt('handAStatus');
    const handB=txt('handBStatus');
    const cal=lower('calBadge');
    const scale=lower('scaleStatus');
    const cameraAReady=(a.includes('camera on')||a.includes('camera a running')||a.includes('front camera on')||a.includes('rear camera on')||a.includes('video a ready'));
    const cameraBReady=(b.includes('connected')||b.includes('video b ready'));
    // v2.5.0: readiness from actual landmark freshness, not badge text.
    // Main-tracked B badge previously had no checkmark, so UI falsely
    // reported face lost while B overlay was on the face.
    const fresh=(lm,at)=>{try{return !!(lm&&lm.length&&at&&Date.now()-at<=1500)}catch(_){return false}};
    const handAReady=fresh(safe(()=>lastA),safe(()=>lastAAt));
    const handBReady=fresh(safe(()=>lastB),Math.max(safe(()=>lastBPacketAt)||0,safe(()=>lastBAt)||0));
    const calibrating=cal.includes('calibrating');
    const calibrationReady=(cal.includes('calibration locked')||cal.includes('3d inspection')||cal.includes('3d demo')) && !cal.includes('not calibrated');
    const calibrationBad=cal.includes('failed')||cal.includes('system error')||cal.includes('software error');
    const scaleReady=(scale.includes('scale locked')||scale.includes('mm per world')||scale.includes('metric')||(!scale.includes('step 1')&&!scale.includes('choose two scale')&&!scale.includes('waiting')&&!scale.includes('finish calibration')&&!scale.includes('--')));
    return {cameraAReady,cameraBReady,handAReady,handBReady,calibrating,calibrationReady,calibrationBad,scaleReady,a,b,cal,scale};
  }

  function init(){
    const app=byId('mainApp');
    if(!app || byId('uxStateBar')) return;

    app.classList.add('ux-state-machine','ux-mode-connect');
    app.dataset.uxMode='connect';

    const oldWorkflow=app.querySelector('.ux-workflow');
    if(oldWorkflow) oldWorkflow.setAttribute('aria-hidden','true');

    const stateBar=el('div','ux-state-bar'); stateBar.id='uxStateBar';
    const nav=el('nav','ux-mode-nav'); nav.setAttribute('aria-label','PoseIQ workspace');
    const modeDefs=[
      ['connect','1','Connect','Cameras'],
      ['calibrate','2','Calibrate','Geometry'],
      ['measure','3','Measure','3D workspace']
    ];
    const buttons={};
    modeDefs.forEach(([mode,num,name,sub])=>{
      const b=el('button','ux-mode-tab'); b.type='button'; b.dataset.mode=mode;
      b.append(el('span','ux-mode-num',num));
      const copy=el('span','ux-mode-copy');copy.append(el('b','',name),el('small','',sub));b.append(copy);
      b.addEventListener('click',()=>requestMode(mode));
      buttons[mode]=b; nav.append(b);
    });
    stateBar.append(nav);

    const health=el('div','ux-health'); health.id='uxHealth';
    const healthItems={};
    ['tracking','calibration','scale'].forEach(name=>{
      const item=el('div','ux-health-pill'); item.dataset.health=name;
      item.append(el('i','ux-health-dot'),el('span','',name[0].toUpperCase()+name.slice(1)),el('b','','Checking'));
      healthItems[name]=item;health.append(item);
    });
    stateBar.append(health);

    const header=app.querySelector('.top');
    if(header) header.append(stateBar);
    else app.prepend(stateBar);

    // Layout only: reuse the existing resize listeners when the reserved viewport
    // changes size (including opening Advanced), without touching scene code.
    const viewport=byId('threeWrap');
    if(viewport){
      let resizeFrame=0;
      const layoutObserver=new ResizeObserver(()=>{
        cancelAnimationFrame(resizeFrame);
        resizeFrame=requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));
      });
      layoutObserver.observe(viewport);
    }

    const guidance=el('div','ux-guidance');guidance.id='uxGuidance';
    guidance.append(el('span','ux-guidance-kicker','Calibration guide'),el('b','ux-guidance-main','Connect both cameras to begin.'),el('small','ux-guidance-detail','PoseIQ reads the existing calibration telemetry and suggests the next useful movement.'));
    const controls=app.querySelector('.controls');
    if(controls) controls.prepend(guidance);

    const continueWrap=el('div','ux-continue-wrap');continueWrap.id='uxContinueWrap';
    const continueBtn=el('button','btn primary ux-continue-btn','Calibration Ready · Continue to Measure →');continueBtn.type='button';continueBtn.disabled=true;
    continueBtn.addEventListener('click',()=>{if(engineStatus().calibrationReady)setMode('measure')});
    continueWrap.append(continueBtn);
    if(controls) controls.append(continueWrap);

    const recovery=el('div','ux-recovery');recovery.id='uxRecovery';recovery.hidden=true;
    recovery.append(el('span','ux-recovery-icon','!'),el('div','ux-recovery-copy'));
    app.append(recovery);

    function setMode(mode){
      if(!['connect','calibrate','measure'].includes(mode)) return;
      app.classList.remove('ux-mode-connect','ux-mode-calibrate','ux-mode-measure');
      app.classList.add('ux-mode-'+mode);app.dataset.uxMode=mode;
      Object.entries(buttons).forEach(([key,b])=>{
        const active=key===mode;b.classList.toggle('active',active);b.setAttribute('aria-current',active?'step':'false');
      });
      // The 3D panel is hidden in Connect. Once Calibrate/Measure reveals it,
      // let the existing app resize listeners size the already-created renderer
      // to the visible viewport instead of CSS-stretching its hidden-state canvas.
      if(mode!=='connect') requestAnimationFrame(()=>requestAnimationFrame(()=>window.dispatchEvent(new Event('resize'))));
    }

    function requestMode(mode){
      const s=engineStatus();
      if(mode==='measure'&&!s.calibrationReady){
        showRecovery('Measure becomes available after calibration is ready.','info');
        return;
      }
      setMode(mode);
    }

    function showRecovery(message,kind='warn'){
      const copy=recovery.querySelector('.ux-recovery-copy');
      recovery.dataset.kind=kind;copy.textContent=message;recovery.hidden=false;
    }
    function clearRecovery(){recovery.hidden=true;recovery.querySelector('.ux-recovery-copy').textContent=''}

    // Existing buttons keep their existing handlers. These listeners only change presentation mode.
    byId('calibrateBtn')?.addEventListener('click',()=>setTimeout(()=>setMode('calibrate'),0));
    byId('resetCalBtn')?.addEventListener('click',()=>setTimeout(()=>setMode('calibrate'),0));

    function setHealth(item,state,label){
      item.dataset.state=state; const b=item.querySelector('b'); if(b)b.textContent=label;
    }

    function updateGuidance(s){
      const main=guidance.querySelector('.ux-guidance-main');
      const detail=guidance.querySelector('.ux-guidance-detail');
      if(!s.cameraAReady){main.textContent='Start Camera A.';detail.textContent='Front camera is the default on phones. Switch to Rear only when your setup needs it.';return}
      if(!s.cameraBReady){main.textContent='Connect Camera B.';detail.textContent='Scan the QR on the second device and start its camera.';return}
      if(!s.handAReady||!s.handBReady){main.textContent='Move one face into both camera views.';detail.textContent='Calibration starts only when the same face is visible to both cameras.';return}
      if(!s.calibrating&&!s.calibrationReady){main.textContent='Ready to calibrate.';detail.textContent='Keep both cameras fixed, then press Start calibration.';return}
      if(s.calibrating){
        const candidates=[
          [percent('covXOut'),'Move farther left and right.','Spread the face motion across more of the shared horizontal view.'],
          [percent('covYOut'),'Now add up and down movement.','Use more of the shared vertical view while keeping the face visible.'],
          [percent('covZOut'),'Move closer and farther from the cameras.','Add depth variation slowly without moving either camera.'],
          [percent('orientOut'),'Tilt and rotate the open palm.','Add out-of-plane orientation diversity while moving slowly.']
        ];
        candidates.sort((a,b)=>a[0]-b[0]);
        const next=candidates[0];
        if(next[0]<58){main.textContent=next[1];detail.textContent=next[2]}
        else {main.textContent='Good coverage. Keep moving slowly.';detail.textContent='PoseIQ is checking geometry consistency before the calibration finishes.'}
        return;
      }
      if(s.calibrationReady){main.textContent='Calibration ready.';detail.textContent='Continue to Measure when you are satisfied that you covered the working volume.';return}
      main.textContent='Check calibration status.';detail.textContent='Use Advanced for detailed diagnostics if needed.';
    }

    function refresh(){
      safe(()=>{
        const s=engineStatus();
        buttons.calibrate.disabled=!((s.cameraAReady&&s.cameraBReady&&s.handAReady&&s.handBReady)||s.calibrationReady||s.calibrating);
        buttons.measure.disabled=!s.calibrationReady;

        const tracking=s.handAReady&&s.handBReady;
        setHealth(healthItems.tracking,tracking?'good':(s.cameraAReady&&s.cameraBReady?'warn':'idle'),tracking?'Ready':(s.cameraAReady&&s.cameraBReady?'Needs face':'Waiting'));
        if(s.calibrationBad)setHealth(healthItems.calibration,'bad','Check');
        else if(s.calibrationReady)setHealth(healthItems.calibration,'good','Ready');
        else if(s.calibrating)setHealth(healthItems.calibration,'warn','Working');
        else setHealth(healthItems.calibration,'idle','Not set');
        setHealth(healthItems.scale,s.scaleReady?'good':'idle',s.scaleReady?'Ready':'Not set');

        healthItems.scale.hidden=app.dataset.uxMode!=='measure';
        continueBtn.disabled=!s.calibrationReady;
        continueWrap.classList.toggle('ready',s.calibrationReady);
        updateGuidance(s);

        const mode=app.dataset.uxMode;
        if(!s.cameraBReady && s.cameraAReady){showRecovery('Camera B disconnected or not connected. Reconnect using the same QR link.','warn')}
        else if((mode==='calibrate'||mode==='measure') && (!s.handAReady||!s.handBReady)){showRecovery('Face lost. Move one face back into both camera views.','warn')}
        else if(mode==='measure'&&!s.scaleReady){showRecovery('3D is available. Set a known distance when you want measurements in millimetres.','info')}
        else clearRecovery();
      });
    }

    setMode('connect');
    refresh();
    setInterval(refresh,500);
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>safe(init),{once:true});
  else safe(init);
})();
