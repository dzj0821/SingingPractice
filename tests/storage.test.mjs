import test from 'node:test';import assert from 'node:assert/strict';import {indexedDB} from 'fake-indexeddb';import {readFile} from 'node:fs/promises';import ts from 'typescript';
test('v1 曲库迁移到 v2 后原歌曲及录音保留，歌单可持久化更新',async()=>{
 globalThis.indexedDB=indexedDB;
 const old=await new Promise((r,j)=>{const req=indexedDB.open('qingchang-practice',1);req.onupgradeneeded=()=>{req.result.createObjectStore('songs',{keyPath:'id'});req.result.createObjectStore('takes',{keyPath:'id'});};req.onsuccess=()=>r(req.result);req.onerror=()=>j(req.error);});
 await new Promise((r,j)=>{const tx=old.transaction(['songs','takes'],'readwrite');tx.objectStore('songs').put({id:'song',title:'原歌曲',audio:new Blob(['audio'])});tx.objectStore('takes').put({id:'take',title:'原录音',blob:new Blob(['recording'])});tx.oncomplete=r;tx.onerror=j;});old.close();
 const source=ts.transpileModule(await readFile(new URL('../src/storage.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2023,module:ts.ModuleKind.ESNext}}).outputText;
 const storage=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 assert.equal((await storage.all('songs'))[0].title,'原歌曲');assert.equal(await (await storage.all('takes'))[0].blob.text(),'recording');
 await storage.put('playlists',{id:'p',name:'练习',songIds:['song'],created:1,updated:1});assert.deepEqual((await storage.all('playlists'))[0].songIds,['song']);
 await storage.put('playlists',{id:'p',name:'改名',songIds:[],created:1,updated:2});assert.equal((await storage.all('playlists'))[0].name,'改名');await storage.remove('playlists','p');assert.equal((await storage.all('playlists')).length,0);assert.equal((await storage.all('songs')).length,1);await storage.put('playlists',{id:'cleanup',name:'清理',songIds:['song','other'],created:1,updated:1});await storage.removeSongWithPlaylists('song');assert.equal((await storage.all('songs')).length,0);assert.deepEqual((await storage.all('playlists'))[0].songIds,['other']);assert.equal((await storage.all('takes')).length,1);
});
