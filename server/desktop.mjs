import express from 'express';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {randomBytes} from 'node:crypto';
import {resolve} from 'node:path';
import {existsSync} from 'node:fs';
const require=createRequire(import.meta.url);
export function validDesktopState(s){
  return !!s&&typeof s.title==='string'&&s.title.length<=1000&&typeof s.songId==='string'&&Number.isFinite(s.time)&&Number.isFinite(s.duration)&&s.duration>=0&&Number.isFinite(s.speed)&&s.speed>=.5&&s.speed<=1&&Number.isFinite(s.at)&&typeof s.playing==='boolean'&&Array.isArray(s.lines)&&s.lines.length<=4&&s.lines.every(l=>typeof l.text==='string'&&Number.isFinite(l.time)&&Number.isFinite(l.end))&&!!s.settings;
}
export function createDesktopRouter(root,{launch}={}){
  const router=express.Router();const clients=new Set();let child=null,owner='',key='',state=null,opening=false;
  const emit=(event,data)=>{for(const res of clients){if(!res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))res.end();}};
  const close=()=>{emit('closed',true);for(const res of clients)res.end();clients.clear();if(child){if(child.connected)child.send('quit',()=>{});else child.kill();}child=null;owner='';key='';state=null;};
  const authorized=req=>key&&req.body?.key===key;
  router.get('/events',(req,res)=>{
    if(!key||req.query.key!==key)return res.status(403).json({error:'连接已失效，请重新打开桌面歌词。'});
    res.set({'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'keep-alive'});res.flushHeaders();clients.add(res);
    if(state)res.write(`event: state\ndata: ${JSON.stringify(state)}\n\n`);
    const heartbeat=setInterval(()=>res.write(': keepalive\n\n'),15000);res.on('close',()=>{clients.delete(res);clearInterval(heartbeat);});
  });
  router.post('/open',async(req,res)=>{
    if(typeof req.body?.owner!=='string'||req.body.owner.length>100)return res.status(400).json({error:'播放器标识无效。'});
    if(opening)return res.status(409).json({error:'桌面歌词正在启动，请稍候。'});
    if(child&&owner===req.body.owner){emit('show',true);return res.json({key});}
    close();opening=true;owner=req.body.owner;key=randomBytes(24).toString('hex');
    try{
      const url=`http://127.0.0.1:${req.socket.localPort}/?desktop=1&key=${key}`;
      if(launch)child=await launch(url);
      else {
        let electron;try{if(process.env.QINGCHANG_ELECTRON_PATH){electron=process.env.QINGCHANG_ELECTRON_PATH;if(!existsSync(electron))throw new Error('missing');}else{if(!existsSync(resolve(root,'node_modules/electron/path.txt')))throw new Error('missing');electron=require('electron');}}catch{throw new Error('桌面歌词组件尚未安装。关闭服务后重新运行 start.cmd，将自动安装。');}
        const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
        child=spawn(electron,[resolve(root,'desktop/main.cjs'),url],{cwd:root,windowsHide:true,env,stdio:['ignore','ignore','ignore','ipc']});
        await new Promise((done,fail)=>{const timer=setTimeout(()=>finish(new Error('桌面歌词启动超时，请检查 Electron 组件。')),20000);const finish=e=>{clearTimeout(timer);child?.off('error',error);child?.off('exit',exit);e?fail(e):done();};const error=e=>finish(e),exit=()=>finish(new Error('桌面歌词未能启动。'));child.once('error',error);child.once('exit',exit);child.once('message',m=>{if(m==='ready')finish();});});
      }
      const launched=child;child.once('exit',()=>{if(child===launched){child=null;emit('closed',true);for(const res of clients)res.end();clients.clear();state=null;key='';owner='';}});res.json({key});
    }catch(e){close();res.status(503).json({error:e.message});}finally{opening=false;}
  });
  router.post('/state',(req,res)=>{
    if(!authorized(req)||req.body.owner!==owner)return res.status(403).json({error:'此页面没有桌面歌词控制权。'});
    if(!validDesktopState(req.body.state))return res.status(400).json({error:'歌词状态无效。'});
    state=req.body.state;emit('state',state);res.json({active:!!child});
  });
  router.post('/command',(req,res)=>{if(!authorized(req))return res.sendStatus(403);if(!['toggle','previous','next'].includes(req.body.command))return res.sendStatus(400);emit('command',req.body.command);res.json({ok:true});});
  router.post('/close',(req,res)=>{if(req.body.owner!==owner)return res.sendStatus(403);close();res.json({ok:true});});
  router.close=close;return router;
}
