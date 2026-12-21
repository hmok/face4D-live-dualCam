function updateCalibrationMetrics(){
  const c=computeCoverage(),geom=calibration?.geometryFit||calibration?.quality?.geometry||0,base=calibration?.baselineScore||0,samples=clamp(calPairs.length/40*100,0,100);
  const preGeom=.19*c.x+.16*c.y+.20*c.z+.14*c.grid+.13*c.sync+.10*c.orient+.08*samples;
  const displayScore=calibration?geom:preGeom;
  calMetrics={...c,geom,base,samples,collectionReadiness:preGeom,geometryQuality:calibration?geom:null};
  setBar('covXBar','covXOut',c.x);setBar('covYBar','covYOut',c.y);setBar('covZBar','covZOut',c.z);setBar('orientBar','orientOut',c.orient);setBar('covGridBar','covGridOut',c.grid);setBar('syncBar','syncOut',c.sync);setBar('geomBar','geomOut',geom);
  const q=Math.round(displayScore),strong=!!calibration&&geom>=65&&base>=65;
  const kind=calibration?(strong?'good':geom>=40?'warn':'bad'):(preGeom>=75?'good':preGeom>=50?'warn':'bad');
  const label=calibration?(strong?'GEOMETRY GOOD · candidate 3D ready':calibration.locked?'GEOMETRY LOCKED · inspect 3D':'GEOMETRY WEAK · inspect only'):(preGeom>=75?'COLLECTION READY · geometry not solved':preGeom>=50?'COLLECTION PARTIAL · geometry not solved':'COLLECTION INSUFFICIENT · geometry not solved');
  $('qualityMode').textContent=calibration?'GEOMETRY':'READINESS';$('qualityValue').textContent=q;$('qualityRing').dataset.kind=kind;$('qualityRing').style.background=`conic-gradient(${kind==='good'?'var(--mint)':kind==='warn'?'var(--warn)':'var(--danger)'} ${q*3.6}deg,rgba(255,255,255,.08) 0deg)`;$('qualityLabel').textContent=label;$('qualityLabel').style.color=kind==='good'?'var(--mint)':kind==='warn'?'var(--warn)':'var(--danger)';$('qualityExplain').textContent=calibration?'Geometry quality is based on the solved stereo model.':'Collection readiness only means the captured pairs look diverse enough to try solving.';$('calProgress').style.width=q+'%';
  if(calibrating){
    let cue='Move slowly through the shared camera volume.';
    if(calibration&&Number.isFinite(calibration.rigAngle)&&calibration.rigAngle<30)cue='Move Camera B farther to the side (aim 60-90 degrees from Camera A), keep face visible in both.';
    else if(c.x<60)cue='Move the face farther LEFT and RIGHT.';
    else if(c.y<60)cue='Move the face HIGHER and LOWER.';
    else if(c.z<55)cue='Move the face CLOSER, then FARTHER away.';
    else if(c.orient<55)cue='Rotate and tilt the head out of plane.';
    else if(c.grid<55)cue='Cover more of the shared image area.';
    else if(c.sync<60)cue='Move more slowly while PoseIQ tightens timing.';
    else if(!calibration)cue='Coverage looks good. Keep moving while PoseIQ solves the stereo geometry.';
    else if(geom<55)cue='3D is available; keep moving slowly if you want to improve the fit, or press Finish.';
    else if(base<65)cue='3D is available. Move Camera B farther sideways for stronger depth, or press Finish.';
    else cue='Geometry is good. Hold the face visible for a moment.';
    setCalCue(cue,strong);mainSend({type:'command',command:'calibration-cue',text:cue});
    if(strong){if(!greenSince)greenSince=now();if(now()-greenSince>1300)finishCalibration(true)}else greenSince=0
  }
  updateGateDiagnostics();
}
function startCalibration(){if(!geometryRuntimeReady){runGeometryPreflight(true);if(!geometryRuntimeReady)return}if(!fixedIntrinsics)readFixedIntrinsics();calibrationLocked=false;resetWorldTransform();if(calibrating||!lastA||!lastB||!sourceReadyForCalibration())return;calibration=null;calPairs=[];calRejected=0;calRejectReasons={delta:0,speed:0,scale:0,duplicate:0,rate:0};lastRejectLogAt=0;lastPairRemoteTs=0;lastAcceptedPairAt=0;greenSince=0;calibrating=true;setExperimentControlsLocked(true);calStarted=now();$('calibrateBtn').disabled=true;$('finishCalBtn').classList.remove('hidden');$('resetCalBtn').disabled=true;$('pairCount').textContent='0';$('rejectCount').textContent='0';$('corrCount').textContent='0';$('epiReadout').textContent='--';$('reprojReadout').textContent='--';$('baselineReadout').textContent='--';$('rigAngleReadout').textContent='--';$('refineReadout').textContent='--';$('modelReadout').textContent='--';setPill('calBadge','Calibrating','warn');setCalCue('Move your face slowly LEFT and RIGHT first.');logLine('Calibration started. Broad movement improves workspace coverage, but does not block completion.');mainSend({type:'command',command:'calibration-start'});updateCalibrationMetrics();const watchdog=setInterval(()=>{if(!calibrating)return clearInterval(watchdog);updateCalibrationMetrics();if(now()-calStarted>24000){logLine('Calibration reached 24 s. Evaluating the best stereo geometry collected.');finishCalibration(false)}},500)}

async function maybeProvisionalSolve(){if(calibrationLocked)return;
  if(provisionalBusy||calPairs.length<12||now()-lastProvisionalAt<900)return;
  const c=computeCoverage();if(c.x<18||c.y<15)return;
  provisionalBusy=true;lastProvisionalAt=now();
  try{
    const candidate=solveCalibration(calPairs);if(!calibration)resetWorldTransform();calibration=candidate;
    updateGeometryReadouts(candidate);
    // Customer-facing calibration stays in one stable presentation state while
    // provisional geometry is being refined. Quality details remain available
    // through the existing diagnostics, but do not switch the product into a
    // separate "demo" or "failed candidate" visual mode.
    setPill('calBadge','Calibrating · keep moving','warn');
    renderCameraRig(candidate);updateCalibrationMetrics();calibrationLocked=!!calibration.locked;$('setScaleBtn').disabled=false;$('scaleStatus').textContent='3D ready · choose two scale points + known distance';updateLive3D(true)
  }catch(e){
    // A provisional solve is only an internal attempt. Keep the current scene
    // and calibration UI stable, continue collecting views, and log the failed
    // attempt for Developer diagnostics instead of exposing a second failure UI.
    lastProvisionalFailure={at:new Date().toISOString(),message:e.message||String(e),ransac:lastRansacSummary};
    setPill('calBadge','Calibrating · keep moving','warn');
    logLine(`Provisional Essential solve failed: ${e.message||e}. Best inliers ${lastRansacSummary?.bestInlierCount||0}/${lastRansacSummary?.rawCount||0}, median ${Number.isFinite(lastRansacSummary?.residuals?.medianPxApprox)?lastRansacSummary.residuals.medianPxApprox.toFixed(1)+' px':'--'}.`);
    updateGateDiagnostics()
  }finally{provisionalBusy=false}
}
function updateV7Lights(cal){if(!cal)return;updateLight('lightIntrinsics',fixedIntrinsics?'good':'bad',fixedIntrinsics?'FIXED':'MISSING');updateLight('lightEpipolar',cal.epipolarPass?'good':cal.medianError<.007?'warn':'bad',cal.epipolarPass?'PASS':`${(cal.inlierRatio||0).toFixed(0)}% · ${cal.medianError.toFixed(4)}`);updateLight('lightReproj',cal.reprojPass?'good':cal.medianReprojPx<6?'warn':'bad',cal.reprojPass?'<3 PX':`${cal.medianReprojPx.toFixed(1)} PX`);updateLight('lightRig',cal.rigSanity?'good':'bad',Number.isFinite(cal.rigAngle)?`${cal.rigAngle.toFixed(0)}°`:'FAIL');updateLight('lightBone',cal.depthPass?'good':'warn',cal.depthPass?'PASS':'INSUFFICIENT')}
function updateGeometryReadouts(cal){updateV7Lights(cal);
  if(!cal)return;
  $('epiReadout').textContent=Number.isFinite(cal.medianError)?cal.medianError.toFixed(4):'--';
  $('reprojReadout').textContent=Number.isFinite(cal.medianReprojBefore)?cal.medianReprojBefore.toFixed(1)+' px':Number.isFinite(cal.medianReprojPx)?cal.medianReprojPx.toFixed(1)+' px':'--';
  $('refineReadout').textContent=Number.isFinite(cal.medianReprojPx)?cal.medianReprojPx.toFixed(1)+' px':'--';
  $('baselineReadout').textContent=Number.isFinite(cal.medianTriAngle)?cal.medianTriAngle.toFixed(1)+'°':'--';
  $('rigAngleReadout').textContent=Number.isFinite(cal.rigAngle)?cal.rigAngle.toFixed(1)+'°':'--';
  $('modelReadout').textContent=cal.highConfidence?'LOCKED ✓':cal.locked?'3D LOCKED':'INSPECT 3D';
  $('rigAngleOverlay').textContent='Rig angle '+(Number.isFinite(cal.rigAngle)?cal.rigAngle.toFixed(1)+'°':'--');
  $('refineStatus').textContent=cal.refined
    ? `Non-linear refinement: ${Number.isFinite(cal.medianReprojBefore)?cal.medianReprojBefore.toFixed(1):'--'} px → ${cal.medianReprojPx.toFixed(1)} px median reprojection. ${cal.highConfidence?'High-confidence <3 px target reached.':cal.locked?'Rig locked for inspection; <3 px remains the target.':'Calibration remains provisional.'}`
    : `Linear solution retained. Median reprojection ${Number.isFinite(cal.medianReprojPx)?cal.medianReprojPx.toFixed(1):'--'} px.`;
}
async function finishCalibration(auto=false){
  if(!calibrating)return;
  if(calPairs.length<12){
    greenSince=0;
    const cue='Keep moving briefly so both cameras collect enough synchronized views.';
    setCalCue(cue);mainSend({type:'command',command:'calibration-cue',text:cue});
    logLine('Finish requested before 12 synchronized views were available; calibration continues.');
    return;
  }
  calibrating=false;setExperimentControlsLocked(false);mainSend({type:'command',command:'calibration-stop'});$('finishCalBtn').classList.add('hidden');
  try{
    if(calPairs.length<12)throw new Error('Too few synchronized face views.');
    calibration=await solveFinalCalibration(calPairs);resetWorldTransform();updateGeometryReadouts(calibration);
    $('resetCalBtn').disabled=false;$('calibrateBtn').disabled=false;renderCameraRig(calibration);updateCalibrationMetrics();
    const strong=calibration.locked;calibrationLocked=!!strong;$('setScaleBtn').disabled=false;
    $('scaleStatus').textContent=strong?'3D ready · choose two scale points + known distance':'3D READY ✓ · provisional geometry is sufficient for this scale experiment';
    setPill('calBadge',calibration.highConfidence?'Calibration locked · <3 px':strong?'Calibration locked':'3D inspection · provisional',calibration.highConfidence?'good':strong?'good':'warn');
    setCalCue(calibration.highConfidence
      ? 'Calibration frozen. Reprojection is below 3 px. Set a known distance below, then test lengths directly in 3D.'
      : strong
        ? '3D is ready. Set a known distance below, then test lengths directly in 3D.'
        : `3D is available. For this experiment you may set metric scale now. Reprojection ${calibration.medianReprojPx.toFixed(1)} px; rig angle ${calibration.rigAngle.toFixed(1)}°. Treat results as experimental while calibration is provisional.`,
      strong);
    logLine(`Calibration ${auto?'auto-finished':'finished'}: geometry ${calibration.geometryFit.toFixed(0)}%, epipolar ${calibration.medianError.toFixed(4)}, reprojection ${Number.isFinite(calibration.medianReprojBefore)?calibration.medianReprojBefore.toFixed(1)+'→':''}${calibration.medianReprojPx.toFixed(1)} px, rig angle ${calibration.rigAngle.toFixed(1)}°, triangulation ${calibration.medianTriAngle.toFixed(1)}°, FOV ${calibration.dfovA}°/${calibration.dfovB}°${calibration.locked?' · LOCKED':' · PROVISIONAL'}.`);
    logLine(`Calibration pairs: accepted ${calPairs.length}, rejected ${calRejected} (delta ${calRejectReasons.delta||0}, speed ${calRejectReasons.speed||0}, scale ${calRejectReasons.scale||0}, duplicate ${calRejectReasons.duplicate||0}, rate ${calRejectReasons.rate||0}).`);
    updateLive3D(true)
  }catch(e){
    lastProvisionalFailure={at:new Date().toISOString(),message:e.message||String(e),ransac:lastRansacSummary};
    calibration=null;$('calibrateBtn').disabled=false;$('resetCalBtn').disabled=false;
    const runtimeBug=/not defined|runtime missing|ReferenceError/i.test(String(e?.message||e));
    setPill('calBadge',runtimeBug?'Software error':'Calibration failed','bad');
    setCalCue((runtimeBug?'Software error: ':'Calibration failed: ')+e.message);
    logLine((runtimeBug?'SOFTWARE ERROR: ':'Calibration failed: ')+e.message);
    if(lastRansacSummary)logLine(`RANSAC diagnostic: best ${lastRansacSummary.bestInlierCount}/${lastRansacSummary.rawCount} (${lastRansacSummary.bestInlierRatio.toFixed(1)}%), threshold ${lastRansacSummary.thresholdPxApprox.toFixed(1)} px approx, median ${lastRansacSummary.residuals.medianPxApprox.toFixed(1)} px approx.`);
    if(runtimeBug)console.error('PoseIQ geometry runtime error',e);
  }
}
function resetCalibration(){calibrating=false;setExperimentControlsLocked(false);calibration=null;calibrationLocked=false;unlockIntrinsics();calPairs=[];calRejected=0;calRejectReasons={delta:0,speed:0,scale:0,duplicate:0,rate:0};lastRejectLogAt=0;greenSince=0;liveSmooth=Array(LANDMARK_COUNT).fill(null);lastStereoPair=null;metricScaleMm=null;lastRaw3D=null;referenceBones=null;resetLengthHistory();oneEuroBank=Array.from({length:LANDMARK_COUNT},()=>[null,null,null]);$('pairCount').textContent='0';$('rejectCount').textContent='0';$('corrCount').textContent='0';$('epiReadout').textContent='--';$('reprojReadout').textContent='--';$('baselineReadout').textContent='--';$('rigAngleReadout').textContent='--';$('refineReadout').textContent='--';$('modelReadout').textContent='--';$('calProgress').style.width='0%';$('finishCalBtn').classList.add('hidden');$('resetCalBtn').disabled=true;$('calibrateBtn').disabled=!sourceReadyForCalibration();updateLight('lightEpipolar','bad','WAITING');updateLight('lightReproj','bad','WAITING');updateLight('lightRig','bad','WAITING');updateLight('lightBone','bad','WAITING');$('scaleStatus').textContent='Step 1: finish calibration';$('metricDistance').textContent='Scale reference: --';$('lengthTestDistance').textContent='Distance: --';$('lengthTestError').textContent='Error: --';$('lengthStats').textContent='Running mean ± SD: --';resetLengthGauge();$('lengthTestCue').textContent='Lock metric scale first.';$('boneStatus').textContent='Stereo point quality: waiting';$('setScaleBtn').disabled=true;setPill('calBadge','Not calibrated','');setCalCue('Calibration reset. Start again and move slowly through a larger shared volume.');clear3D();updateCalibrationMetrics();logLine('Calibration reset.')}
