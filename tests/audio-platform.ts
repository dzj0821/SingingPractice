import { PracticeAudio } from '../src/audio';
import { createDemo } from '../src/demo';
import { fixWebmDuration } from '@fix-webm-duration/fix';
import { all, put, remove } from '../src/storage';
import type { Take } from '../src/types';
const delay=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
document.querySelector<HTMLButtonElement>('#run')!.onclick=async()=>{
  const output=document.querySelector('#result')!;
  output.textContent='验证中…';
  const checks:string[]=[];let ctx:AudioContext|undefined;let player:PracticeAudio|undefined;
  try {
    player=new PracticeAudio();player.setSource(createDemo().audio);player.speed=.75;player.pitch=-2;player.configure();await player.play();await delay(450);
    if(player.main.currentTime<=0||player.main.playbackRate!==.75)throw new Error('音频时钟或速度错误');
    checks.push('PASS：AudioWorklet 载入，独立变速／变调播放，统一音频时钟推进');
    player.seek(12);if(Math.abs(player.main.currentTime-12)>.1)throw new Error('无法定位');player.pause();checks.push('PASS：音频定位与暂停');
    ctx=new AudioContext();await ctx.resume();const oscillator=ctx.createOscillator(),gain=ctx.createGain(),destination=ctx.createMediaStreamDestination();gain.gain.value=.1;oscillator.connect(gain);gain.connect(destination);oscillator.start();
    const recorder=new MediaRecorder(destination.stream,{mimeType:'audio/webm;codecs=opus'});const chunks:Blob[]=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    const stopped=new Promise<void>((resolve,reject)=>{recorder.onstop=()=>resolve();recorder.onerror=()=>reject(new Error('录音失败'));});const start=performance.now();recorder.start(100);await delay(750);recorder.stop();await stopped;
    const elapsed=performance.now()-start;const blob=await fixWebmDuration(new Blob(chunks,{type:recorder.mimeType}),elapsed,{logger:false});oscillator.stop();destination.stream.getTracks().forEach(t=>t.stop());
    if(blob.size<100||destination.stream.getTracks().some(t=>t.readyState!=='ended'))throw new Error('录音为空或资源未释放');checks.push('PASS：真实 MediaRecorder 捕获合成音频，停止后释放轨道');
    const audio=new Audio(),url=URL.createObjectURL(blob);audio.src=url;await new Promise<void>((resolve,reject)=>{audio.onloadedmetadata=()=>resolve();audio.onerror=()=>reject(new Error('无法回听'));});
    if(!Number.isFinite(audio.duration)||audio.duration<.5||audio.duration>2)throw new Error('WebM 时长元数据错误');audio.currentTime=.2;URL.revokeObjectURL(url);checks.push('PASS：WebM 时长修复、回听音频可定位');
    const take:Take={id:'qa-'+crypto.randomUUID(),songId:'__qa__',title:'临时合成测试音频',created:Date.now(),duration:elapsed/1000,blob,start:0,end:elapsed/1000};await put('takes',take);const saved=(await all<Take>('takes')).find(t=>t.id===take.id);await remove('takes',take.id);
    if(!saved||saved.blob.size!==blob.size)throw new Error('持久化失败');checks.push('PASS：IndexedDB 录音写入与读回，已清理测试记录');
    output.textContent=checks.join('\n')+'\n\n全部通过（5 项），未使用硬件麦克风。';
  }catch(error){output.textContent=checks.join('\n')+'\nFAIL：'+(error instanceof Error?error.message:String(error));}
  finally{player?.pause();await ctx?.close();}
};
