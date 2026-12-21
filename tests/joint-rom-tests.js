const assert=require('assert');
const {segmentFlexionDeg,computeAngles,buildCsv}=require('../js/joint-rom.js');

function near(actual,expected,tol=1e-8){assert.ok(Math.abs(actual-expected)<=tol,`${actual} != ${expected}`)}
near(segmentFlexionDeg([0,0,0],[1,0,0],[2,0,0]),0);
near(segmentFlexionDeg([0,0,0],[1,0,0],[1,1,0]),90);
near(segmentFlexionDeg([0,0,0],[1,0,0],[1+Math.SQRT1_2,Math.SQRT1_2,0]),45);
near(segmentFlexionDeg([0,0,0],[1,0,0],[0,0,0]),180);
assert.strictEqual(segmentFlexionDeg(null,[1,0,0],[2,0,0]),null);

const pts=Array.from({length:21},()=>null);
pts[1]=[0,0,0];pts[2]=[1,0,0];pts[3]=[1,1,0];pts[4]=[1,2,0];
const angles=computeAngles(pts);
near(angles['thumb-mcp'],90);
near(angles['thumb-ip'],0);

const csv=buildCsv([{id:1,timestamp:'2026-10-08T06:00:00.000Z','thumb-mcp':12.345,'thumb-ip':20}]);
assert.ok(csv.startsWith('snapshot,timestamp_iso,thumb_mcp_deg,thumb_ip_deg,'));
assert.ok(csv.includes('1,2026-10-08T06:00:00.000Z,12.345,20,'));
console.log('PASS joint ROM angle + CSV tests');
