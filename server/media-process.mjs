import { spawn } from 'node:child_process';
function aborted(){const error=new Error('已取消视频合成。');error.name='AbortError';return error;}
export function runMedia(command,args,{cwd,signal,env,onStdout=()=>{},onStderr=()=>{},timeout=120000}={}){
  return new Promise((fulfill,reject)=>{
    if(signal?.aborted){reject(aborted());return;}
    const child=spawn(command,args,{cwd,env:env?{...process.env,...env}:process.env,windowsHide:true,stdio:['ignore','pipe','pipe']});let stdout='',stderr='',finished=false,terminationError;
    const stop=()=>{if(child.exitCode!==null)return;if(process.platform==='win32'&&child.pid)spawn('taskkill',['/pid',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'}).on('error',()=>child.kill());else child.kill('SIGTERM');};
    const timer=setTimeout(()=>{terminationError=new Error('视频处理超时，请换用更短的视频重试。');stop();},timeout);
    const abort=()=>{terminationError=aborted();stop();};
    function done(error){if(finished)return;finished=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);error?reject(error):fulfill({stdout,stderr});}
    signal?.addEventListener('abort',abort,{once:true});
    child.stdout.on('data',chunk=>{const value=chunk.toString();stdout=(stdout+value).slice(-4*1024*1024);onStdout(value);});
    child.stderr.on('data',chunk=>{const value=chunk.toString();stderr=(stderr+value).slice(-16000);onStderr(value);});
    child.on('error',error=>done(new Error(error.code==='ENOENT'?'找不到视频处理程序，请重新准备视频组件。':error.message)));
    child.on('close',code=>{if(terminationError)done(terminationError);else if(code===0)done();else{const error=new Error('视频处理程序未能完成操作。');error.stderr=stderr;done(error);}});
  });
}
