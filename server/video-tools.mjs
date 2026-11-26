import { existsSync, createWriteStream, createReadStream } from 'node:fs';
import { mkdir, rename, rm, chmod, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
const require=createRequire(import.meta.url);
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const folder=resolve(root,'.tools');
let installPromise;
async function download(url,target,{gzip=false,onProgress=()=>{}}={}){
  const response=await fetch(url,{signal:AbortSignal.timeout(240000)});
  if(!response.ok)throw new Error(`视频组件下载失败（HTTP ${response.status}），请检查 GitHub 网络连接后重试。`);
  const total=Number(response.headers.get('content-length'));let received=0,expanded=0;
  const progress=new Transform({transform(chunk,_,done){received+=chunk.length;onProgress(total?received/total:0);done(null,chunk);}});
  const limiter=new Transform({transform(chunk,_,done){expanded+=chunk.length;if(expanded>300*1024*1024)done(new Error('视频组件下载体积异常。'));else done(null,chunk);}});
  try{await pipeline(Readable.fromWeb(response.body),progress,...(gzip?[createGunzip()]:[]),limiter,createWriteStream(target+'.partial'));await rename(target+'.partial',target);await chmod(target,0o755);}catch(error){await rm(target+'.partial',{force:true});throw error;}
}
async function sha256(path){const hash=createHash('sha256');for await(const chunk of createReadStream(path))hash.update(chunk);return hash.digest('hex');}
export function toolPaths(){return {
  ffmpeg:process.env.FFMPEG_PATH||(ffmpegStatic&&existsSync(ffmpegStatic)?ffmpegStatic:resolve(folder,process.platform==='win32'?'ffmpeg.exe':'ffmpeg')),
  ffprobe:process.env.FFPROBE_PATH||ffprobeStatic.path,
  ytdlp:process.env.YTDLP_PATH||resolve(folder,process.platform==='win32'?'yt-dlp.exe':'yt-dlp')
};}
export async function ensureVideoTools({bilibili=false,onProgress=()=>{}}={}){
  await mkdir(folder,{recursive:true});
  if(installPromise)await installPromise;
  const paths=toolPaths();
  if(!existsSync(paths.ffmpeg)||!existsSync(paths.ffprobe)||(bilibili&&!existsSync(paths.ytdlp))){
    installPromise=(async()=>{
      if(!existsSync(paths.ffmpeg)){
        if(process.env.FFMPEG_PATH)throw new Error('FFMPEG_PATH 指向的程序不存在。');
        const meta=require('ffmpeg-static/package.json')['ffmpeg-static'];
        const base=`https://github.com/eugeneware/ffmpeg-static/releases/download/${meta['binary-release-tag']}`;
        onProgress('准备 FFmpeg 视频合成组件',0);
        await download(`${base}/ffmpeg-${process.platform}-${process.arch}.gz`,paths.ffmpeg,{gzip:true,onProgress:n=>onProgress('下载 FFmpeg 视频合成组件',n)});
        for(const suffix of ['LICENSE','README']){try{const r=await fetch(`${base}/${process.platform}-${process.arch}.${suffix}`,{signal:AbortSignal.timeout(15000)});if(r.ok)await writeFile(paths.ffmpeg+'.'+suffix,await r.text());}catch{/* binary remains usable */}}
      }
      if(!existsSync(paths.ffprobe))throw new Error('缺少 ffprobe，请重新安装项目依赖。');
      if(bilibili&&!existsSync(paths.ytdlp)){
        if(process.env.YTDLP_PATH)throw new Error('YTDLP_PATH 指向的程序不存在。');
        let asset=process.platform==='win32'?'yt-dlp.exe':process.platform==='darwin'?'yt-dlp_macos':process.platform==='linux'&&process.arch==='arm64'?'yt-dlp_linux_aarch64':'yt-dlp_linux';
        if(!['win32','darwin','linux'].includes(process.platform))throw new Error('此系统请手动配置 YTDLP_PATH。');
        const base='https://github.com/yt-dlp/yt-dlp/releases/latest/download';
        onProgress('准备 Bilibili 视频下载组件',0);
        await download(`${base}/${asset}`,paths.ytdlp,{onProgress:n=>onProgress('下载 Bilibili 视频下载组件',n)});
        try{
          const response=await fetch(`${base}/SHA2-256SUMS`,{signal:AbortSignal.timeout(20000)});
          if(!response.ok)throw new Error('校验文件下载失败');
          const line=(await response.text()).split('\n').find(row=>row.trim().endsWith(` ${asset}`));
          if(!line||line.trim().split(/\s+/)[0]!==await sha256(paths.ytdlp))throw new Error('校验不匹配');
        }catch{await rm(paths.ytdlp,{force:true});throw new Error('Bilibili 下载组件校验失败，请重试。');}
      }
      return paths;
    })();
    try{return await installPromise;}finally{installPromise=undefined;}
  }
  return paths;
}
