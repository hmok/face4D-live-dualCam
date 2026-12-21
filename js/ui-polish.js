/* PoseIQ product UI polish.
   Presentation only: creates Help / Advanced controls and reads existing status.
   It never sends PeerJS messages, starts cameras, changes calibration state,
   changes reconstruction data, or replaces existing event handlers. */
(function poseiqUiPolish(){
  'use strict';
  function byId(id){return document.getElementById(id)}
  function safe(fn){try{fn()}catch(e){/* UI polish must never affect the core app. */}}
  function create(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el}

  function init(){
    const app=byId('mainApp');
    const header=app && app.querySelector('.top');
    if(!app || !header || byId('uxAdvancedBtn')) return;

    safe(()=>{
      document.title='PoseIQ Face 3D';
      const brand=header.querySelector('.brand');
      const sub=header.querySelector('.sub');
      if(brand) brand.textContent='PoseIQ · Face 3D';
      if(sub) sub.textContent='Two cameras · guided calibration · live metric 3D';
    });

    const actions=create('div','ux-header-actions');
    const helpBtn=create('button','ux-icon-btn','Help');
    helpBtn.type='button';helpBtn.id='uxHelpBtn';
    const advancedBtn=create('button','ux-icon-btn','Advanced');
    advancedBtn.type='button';advancedBtn.id='uxAdvancedBtn';advancedBtn.setAttribute('aria-pressed','false');
    const developerBtn=create('button','ux-icon-btn ux-developer-toggle','Developer diagnostics');
    developerBtn.type='button';developerBtn.id='uxDeveloperBtn';developerBtn.setAttribute('aria-pressed','false');
    actions.append(helpBtn,advancedBtn,developerBtn);header.append(actions);

    const workflow=create('div','ux-workflow');
    workflow.setAttribute('aria-label','PoseIQ workflow');
    const defs=[['1','Connect','Start A + scan B'],['2','Calibrate','Move one face'],['3','Measure','Live 3D + record']];
    defs.forEach((d,i)=>{
      if(i){workflow.append(create('span','ux-step-line'))}
      const step=create('div','ux-step');step.dataset.step=String(i+1);
      step.append(create('span','ux-step-num',d[0]));
      const copy=create('span','ux-step-copy');copy.append(create('b','',d[1]),create('small','',d[2]));step.append(copy);workflow.append(step);
    });
    header.insertAdjacentElement('afterend',workflow);

    const help=create('div','ux-help-backdrop');help.id='uxHelp';help.hidden=true;
    const card=create('div','ux-help-card');
    const head=create('div','ux-help-head');
    const intro=create('div');const h=create('h2','', 'From cameras to 3D');const p=create('p','', 'The live workflow is the recommended PoseIQ path.');intro.append(h,p);
    const close=create('button','ux-icon-btn','Close');close.type='button';head.append(intro,close);card.append(head);
    const grid=create('div','ux-help-grid');
    [
      ['1 · Place','Fix both cameras so the same face is visible in both views. A useful starting angle is roughly 60°–100°.'],
      ['2 · Connect','Start Camera A, then scan the QR with Camera B and start its rear camera. Keep both devices fixed.'],
      ['3 · Calibrate','Show your face and sweep the shared workspace you plan to use: left/right, high/low, closer/farther, then tilt and rotate your face. Calibration finishes only after broad shared coverage and stable geometry are both ready.'],
      ['4 · Scale','Once 3D appears, choose two landmarks held at a known real-world distance and set the metric scale.'],
      ['5 · Measure','Choose the two landmarks you want to measure. The live distance, target error and running stability update continuously.'],
      ['3D coordinate system','Camera A defines the reconstruction reference frame. Its optical centre is the world origin (0, 0, 0). Camera B position and orientation are calibrated relative to Camera A. Reconstructed face landmarks are expressed in this shared 3D frame. The Three.js display may visually rotate, centre, scale, or remap the scene for presentation, but this does not alter the underlying calibrated geometry.'],
      ['Recalibrate when','Recalibrate whenever either camera moves, rotates, zooms, changes lens/resolution, or the physical rig is disturbed.']
    ].forEach(([title,body])=>{const item=create('div','ux-help-item');item.append(create('b','',title),create('p','',body));grid.append(item)});
    card.append(grid);
    const note=create('div','ux-help-note','PoseIQ reports camera-based measurements. Validation and suitability remain task-specific.');card.append(note);help.append(card);app.append(help);


    /* Advanced is customer-facing health/status. Keep raw engineering telemetry available,
       but only behind Developer diagnostics. IDs and source nodes remain untouched so the
       core runtime can continue writing to them exactly as before. */
    safe(()=>{
      const relabel=(id,label)=>{const el=byId(id);const card=el?.closest('.diag');const span=card?.querySelector('span');if(span)span.textContent=label};
      relabel('pairCount','CALIBRATION SAMPLES');
      relabel('pairDelta','CAMERA SYNC');
      relabel('reprojReadout','3D FIT');
      relabel('baselineReadout','DEPTH GEOMETRY');
      relabel('rigAngleReadout','CAMERA RIG ANGLE');
      relabel('modelReadout','3D STATUS');
      relabel('trackAReadout','CAMERA A TRACKING');
      relabel('trackBReadout','CAMERA B TRACKING');
      relabel('stereoHzReadout','STEREO TRACKING');

      ['rejectCount','corrCount','syncReadout','latencyMode','epiReadout','refineReadout'].forEach(id=>byId(id)?.closest('.diag')?.classList.add('ux-developer-only'));
      app.querySelector('.v7-grid')?.classList.add('ux-developer-only');
      byId('intrinsicsBanner')?.classList.add('ux-developer-only');
      app.querySelector('.gate-panel')?.classList.add('ux-developer-only');
      byId('refineStatus')?.classList.add('ux-developer-only');
      byId('log')?.classList.add('ux-developer-only');
      byId('debugExportBtn')?.classList.add('ux-developer-only');

      const firstDiag=byId('pairCount')?.closest('.diag-grid');
      if(firstDiag && !byId('uxAdvancedSummary')){
        const summary=create('div','ux-advanced-summary');summary.id='uxAdvancedSummary';
        summary.append(create('b','', 'System health'),create('span','', 'Tracking, sync and 3D geometry status. Raw solver telemetry is available under Developer diagnostics.'));
        firstDiag.insertAdjacentElement('beforebegin',summary);
      }
    });

    function setHelp(open){help.hidden=!open;helpBtn.setAttribute('aria-pressed',open?'true':'false')}
    helpBtn.addEventListener('click',()=>setHelp(help.hidden));close.addEventListener('click',()=>setHelp(false));
    help.addEventListener('click',e=>{if(e.target===help)setHelp(false)});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')setHelp(false)});

    advancedBtn.addEventListener('click',()=>{
      const open=!app.classList.contains('ux-advanced-open');
      app.classList.toggle('ux-advanced-open',open);
      advancedBtn.setAttribute('aria-pressed',open?'true':'false');
      advancedBtn.textContent=open?'Hide advanced':'Advanced';
      if(!open){app.classList.remove('ux-developer-open');developerBtn.setAttribute('aria-pressed','false');developerBtn.textContent='Developer diagnostics'}
    });
    developerBtn.addEventListener('click',()=>{
      if(!app.classList.contains('ux-advanced-open')) return;
      const open=!app.classList.contains('ux-developer-open');
      app.classList.toggle('ux-developer-open',open);
      developerBtn.setAttribute('aria-pressed',open?'true':'false');
      developerBtn.textContent=open?'Hide developer diagnostics':'Developer diagnostics';
    });

    function refreshWorkflow(){
      safe(()=>{
        const a=(byId('mainCamBadge')?.textContent||'').toLowerCase();
        const b=(byId('peerBadge')?.textContent||'').toLowerCase();
        const c=(byId('calBadge')?.textContent||'').toLowerCase();
        const connected=(a.includes('on')||a.includes('running')) && b.includes('connected');
        const calibrated=c.includes('calibrated') && !c.includes('not calibrated');
        const steps=[...workflow.querySelectorAll('.ux-step')];
        steps.forEach(s=>s.classList.remove('active','done'));
        if(!connected){steps[0]?.classList.add('active')}
        else {steps[0]?.classList.add('done'); if(!calibrated)steps[1]?.classList.add('active'); else {steps[1]?.classList.add('done');steps[2]?.classList.add('active')}}
      });
    }
    refreshWorkflow();setInterval(refreshWorkflow,750);
  }

  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',()=>safe(init),{once:true});
  else safe(init);
})();
