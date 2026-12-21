/* Static regression checks for the v7.6 UX/source additions. */
const fs=require('fs'),path=require('path'),crypto=require('crypto'),cp=require('child_process');
const root=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const html=read('app.html'), state=read('js/state.js'), source=read('js/video-source.js'), timing=read('js/timing.js'), metric=read('js/metric.js'), three=read('js/three-view.js');
function ok(x,m){if(!x)throw new Error(m)}
for(const id of ['liveModeBtn','videoModeBtn','videoAFile','videoBFile','videoPlayPauseBtn','lengthGauge','lengthGaugeMeasured','lengthStats'])ok(html.includes(`id="${id}"`),`missing ${id}`);
ok(state.includes("trailEnabled:false"),'trail does not default hidden');
ok(three.includes("if(!three.trailEnabled||three.trailFrozen"),'trajectory append is not gated by trail visibility');
ok(html.includes('id="freezeTrailBtn">Show trail</button>'),'initial trail button is not Show trail');
ok(source.includes("videoHandsA=makeHands")&&source.includes("videoHandsB=makeHands"),'uploaded videos do not use shared MediaPipe constructor');
ok(source.includes("await warmVideoHand('A'")&&source.includes("await warmVideoHand('B'"),'uploaded MediaPipe instances are not initialized serially');
ok(source.includes('videoProcessingPair=true')&&source.includes('await videoHandsA.send')&&source.includes('await videoHandsB.send'),'uploaded A/B inference is not serialized');
ok(source.includes('snapshotUploadedPair()')&&source.includes('drawImage(a')&&source.includes('drawImage(b'),'uploaded A/B frames are not snapshotted before inference');
ok(source.includes('ingestStereoPair(a,b,delta'),'uploaded videos do not use shared stereo ingestion');
ok(timing.includes('function ingestStereoPair(')&&timing.includes('if(calibration)updateLive3D()'),'shared stereo ingestion does not reach existing live 3D path');
ok(metric.includes('triangulateNorm(a,b,calibration.P1,calibration.P2)'),'existing triangulation call missing');
ok(metric.includes('Running mean ± SD'),'running mean/SD display missing');
ok(source.includes("a.paused||b.paused"),'paused uploaded videos would continue sampling');
ok(source.includes("addEventListener('ended'"),'video loop behavior missing');
ok(source.includes("e.code==='Space'"),'spacebar play/pause missing');
new Function(source); new Function(timing); new Function(metric); new Function(three);
console.log('PASS v7.6 feature regression');
