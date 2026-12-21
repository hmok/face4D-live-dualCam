/* Deterministic unit checks for the calibration workspace-completion gate. */
const fs=require('fs');
const vm=require('vm');
const source=fs.readFileSync(require('path').resolve(__dirname,'../js/diagnostics.js'),'utf8');
const start=source.indexOf('const CAL_COVERAGE_REQUIREMENTS=');
const end=source.indexOf('function gate(',start);
if(start<0||end<0)throw new Error('coverage gate block not found');
const block=source.slice(start,end);
const context=vm.createContext({calPairs:[],computeCoverage(){return{};},Number,Object});
vm.runInContext(block,context);
function gate(c,n){return vm.runInContext(`calibrationCoverageGate(${JSON.stringify(c)},${n})`,context)}
function cue(c,n){return vm.runInContext(`calibrationCoverageCue(calibrationCoverageGate(${JSON.stringify(c)},${n}))`,context)}
const full={x:60,y:60,z:55,grid:55,orient:55,sync:60};
if(!gate(full,16).ready)throw new Error('threshold boundary should pass');
for(const key of ['x','y','z','grid','orient','sync']){
  const c={...full,[key]:full[key]-1};
  if(gate(c,16).ready)throw new Error(`${key} below threshold should block completion`);
}
if(gate(full,15).ready)throw new Error('pair count below threshold should block completion');
if(!/LEFT and RIGHT/.test(cue({...full,x:10},16)))throw new Error('x guidance missing');
if(!/HIGHER and LOWER/.test(cue({...full,y:10},16)))throw new Error('y guidance missing');
if(!/CLOSER/.test(cue({...full,z:10},16)))throw new Error('depth guidance missing');
if(!/Tilt and rotate/.test(cue({...full,orient:10},16)))throw new Error('orientation guidance missing');
console.log('PASS calibration workspace coverage gate tests');
