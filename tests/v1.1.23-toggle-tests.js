const fs=require('fs'),vm=require('vm'),assert=require('assert');
const src=fs.readFileSync('js/experiment-options.js','utf8');
const sent=[];let log=[];
const els={
  filteredCalibrationToggle:{checked:false,disabled:false},cameraBPreviewToggle:{checked:false,disabled:false},
  joinLink:{textContent:''},qr:{src:''},videoB:{srcObject:{fake:true}}
};
const ctx={URL,console,mainRoom:'room-test',mediaCall:null,
  $:id=>els[id]||null,cloneLm:x=>JSON.parse(JSON.stringify(x)),
  joinUrl:r=>`https://example.test/app.html?role=camera&room=${r}`,
  qrUrl:u=>'qr:'+u,mainSend:d=>sent.push(d),logLine:s=>log.push(s)};
vm.createContext(ctx);vm.runInContext(src,ctx);
vm.runInContext('initExperimentOptions()',ctx);
assert.strictEqual(els.filteredCalibrationToggle.checked,false,'GNM729: filtered calibration must default OFF (raw landmarks)');
assert.strictEqual(els.cameraBPreviewToggle.checked,true,'Camera B preview must default ON');
assert.ok(!els.joinLink.textContent.includes('preview=0'),'default join URL must preserve preview behavior');
const packet={landmarks:[{x:1,y:1}],calLandmarks:[{x:2,y:2}]};
ctx.packet=packet;
assert.strictEqual(vm.runInContext('calibrationPacketForExperiment(packet).landmarks[0].x',ctx),1,'GNM729 default calibration must use raw landmarks');
vm.runInContext('filteredCalibrationEnabled=true',ctx);
assert.strictEqual(vm.runInContext('calibrationPacketForExperiment(packet).landmarks[0].x',ctx),2,'filtered mode must use filtered landmarks');
vm.runInContext('filteredCalibrationEnabled=false',ctx);
assert.strictEqual(vm.runInContext('calibrationPacketForExperiment(packet).landmarks[0].x',ctx),1,'raw mode must use raw landmarks');
vm.runInContext('cameraBPreviewEnabled=false;refreshCameraBJoinLink()',ctx);
assert.ok(els.joinLink.textContent.includes('preview=0'),'landmarks-only link must suppress preview at Camera B startup');
vm.runInContext('setExperimentControlsLocked(true)',ctx);
assert.strictEqual(els.filteredCalibrationToggle.disabled,true);assert.strictEqual(els.cameraBPreviewToggle.disabled,true);
console.log('PASS toggle defaults and routing (GNM729 raw default)');
