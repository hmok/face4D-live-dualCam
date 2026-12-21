const fs=require('fs');
const ui=fs.readFileSync(require('path').resolve(__dirname,'../js/ui.js'),'utf8');
const diag=fs.readFileSync(require('path').resolve(__dirname,'../js/diagnostics.js'),'utf8');
function ok(v,m){if(!v)throw new Error(m)}
// Coverage diagnostics remain available for guidance/developer inspection.
ok(diag.includes('CAL_COVERAGE_REQUIREMENTS'),'coverage diagnostics missing');
// But completion must NOT depend on the coverage gate.
ok(!ui.includes('const completionReady=strong&&coverageGate.ready'),'auto-finish still hard-gated by workspace coverage');
ok(!ui.includes('if(!coverageGate.ready){'),'Finish now still hard-gated by workspace coverage');
ok(!ui.includes("if(now()-calStarted>24000){const gate=calibrationCoverageGate()"),'24 s watchdog still hard-gated by workspace coverage');
// Restore the original fast geometry-driven auto-finish path.
ok(ui.includes('if(strong){if(!greenSince)greenSince=now();if(now()-greenSince>1300)finishCalibration(true)}else greenSince=0'),'fast geometry-driven auto-finish missing');
// Manual finish only waits for the minimum number of synchronized views, not broad workspace coverage.
ok(ui.includes('if(calPairs.length<12){'),'minimum-pair guard missing');
ok(ui.includes('Finish requested before 12 synchronized views were available; calibration continues.'),'minimum-pair guard should keep calibration alive');
ok(ui.includes("if(now()-calStarted>24000){logLine('Calibration reached 24 s. Evaluating the best stereo geometry collected.');finishCalibration(false)}"),'watchdog fallback missing');
console.log('PASS calibration completion isolation tests');
