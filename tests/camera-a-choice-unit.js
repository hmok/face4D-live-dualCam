const fs=require('fs'),vm=require('vm'),path=require('path');
const code=fs.readFileSync(path.join(__dirname,'../js/camera-a-choice.js'),'utf8');
const assert=(x,m)=>{if(!x)throw new Error(m)};
function ctx(role){
  const calls=[];
  const c={ROLE:role,window:{},console,
    openCamera:async(video,facing)=>{calls.push([video.id,facing]);return {getTracks:()=>[]}},
    document:{readyState:'complete',getElementById:()=>null,addEventListener:()=>{}},
  };
  vm.createContext(c);vm.runInContext(code,c);
  return {c,calls};
}
(async()=>{
  let {c,calls}=ctx('main');
  await c.openCamera({id:'videoA'},'environment');
  assert(calls[0][1]==='user','Camera A legacy rear request was not translated to front by default');
  c.window.POSEIQ_MAIN_FACING='environment';
  await c.openCamera({id:'videoA'},'environment');
  assert(calls[1][1]==='environment','Camera A rear selection was not respected');
  await c.openCamera({id:'videoRemote'},'environment');
  assert(calls[2][1]==='environment','Non-Camera-A request was altered');
  ({c,calls}=ctx('camera'));
  await c.openCamera({id:'videoRemote'},'environment');
  assert(calls[0][1]==='environment','Camera B role was altered');
  console.log('PASS Camera A choice unit: front default, rear selection, and Camera B isolation');
})().catch(e=>{console.error(e);process.exit(1)});
