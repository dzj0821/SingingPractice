import test from 'node:test';import assert from 'node:assert/strict';import express from 'express';import {EventEmitter} from 'node:events';import {createDesktopRouter,validDesktopState} from '../server/desktop.mjs';
const state={songId:'demo',title:'练习',time:1,duration:8,playing:true,speed:.75,at:Date.now(),settings:{ruby:true},lines:[{id:'a',text:'認めて',time:0,end:8}]};
test('桌面状态拒绝无效时钟、加速与整首超量歌词',()=>{assert.ok(validDesktopState(state));for(const invalid of [{time:NaN},{speed:2},{lines:new Array(5).fill(state.lines[0])},{lines:[{text:'a',time:'x',end:2}]}])assert.equal(validDesktopState({...state,...invalid}),false);});
test('桌面桥接隔离控制页面并清理窗口生命周期',async()=>{
 const app=express();app.use(express.json());let launches=0;const router=createDesktopRouter('.', {launch:async()=>{launches++;const child=new EventEmitter();child.kill=()=>child.emit('exit');return child;}});app.use('/api/desktop',router);
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}/api/desktop/`;
 const post=async(path,body)=>{const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:r.headers.get('content-type')?.includes('json')?await r.json():null};};
 try{
 const open=await post('open',{owner:'tab-a'});assert.equal(open.status,200);const key=open.data.key;assert.ok(key.length>=40);
 assert.equal((await post('open',{owner:'tab-a'})).data.key,key);assert.equal(launches,1);
 assert.equal((await fetch(base+'events?key=wrong')).status,403);
 assert.equal((await post('state',{owner:'tab-b',key,state})).status,403);
 assert.equal((await post('state',{owner:'tab-a',key,state:{}})).status,400);
 assert.equal((await post('state',{owner:'tab-a',key,state})).data.active,true);
 const abort=new AbortController();const feed=await fetch(base+'events?key='+key,{signal:abort.signal});const reader=feed.body.getReader();const text=new TextDecoder().decode((await reader.read()).value);assert.match(text,/event: state/);assert.match(text,/認めて/);abort.abort();
 assert.equal((await post('command',{key,command:'execute'})).status,400);assert.equal((await post('command',{key,command:'next'})).status,200);
 assert.equal((await post('close',{owner:'tab-b'})).status,403);assert.equal((await post('close',{owner:'tab-a'})).status,200);
 assert.equal((await post('state',{owner:'tab-a',key,state})).status,403);
 }finally{router.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
});
