import test from 'node:test';import assert from 'node:assert/strict';import {normalizeQueue,advanceQueue,ALL_SONGS_ID,allSongsPlaylist} from '../src/playlist.mjs';
const queue=()=>normalizeQueue({ids:['a','b','c'],name:'练习'});
test('顺序播放按顺序前进并在最后一首停止',()=>{assert.equal(advanceQueue(queue(),'a','sequence',{automatic:true}).id,'b');assert.equal(advanceQueue(queue(),'c','sequence',{automatic:true}).id,null);});
test('列表循环从最后一首回到第一首',()=>assert.equal(advanceQueue(queue(),'c','list',{automatic:true}).id,'a'));
test('单曲循环仅自动结束时重复，手动下一首仍可切换',()=>{assert.equal(advanceQueue(queue(),'b','single',{automatic:true}).id,'b');assert.equal(advanceQueue(queue(),'b','single').id,'c');});
test('手动上一首和下一首可以跨列表边界',()=>{assert.equal(advanceQueue(queue(),'a','sequence',{direction:-1}).id,'c');assert.equal(advanceQueue(queue(),'c','sequence').id,'a');});
test('随机一轮不重复当前歌曲并保留上一首历史',()=>{let q=queue(),current='a',played=[current];for(let i=0;i<2;i++){const next=advanceQueue(q,current,'shuffle',{random:()=>0});q=next.queue;current=next.id;played.push(current);}assert.equal(new Set(played).size,3);assert.equal(advanceQueue(q,current,'shuffle',{direction:-1}).id,'b');});
test('随机上一首后，下一首可返回刚才的歌曲',()=>{const first=advanceQueue(queue(),'a','shuffle',{random:()=>0});const back=advanceQueue(first.queue,first.id,'shuffle',{direction:-1});assert.equal(back.id,'a');assert.equal(advanceQueue(back.queue,back.id,'shuffle',{random:()=>0}).id,'b');});
test('空队列不切歌；唯一歌曲在循环与随机模式可重复',()=>{assert.equal(advanceQueue(normalizeQueue(null),'a','list').id,null);for(const mode of ['list','single','shuffle'])assert.equal(advanceQueue(normalizeQueue({ids:['a']}),'a',mode,{automatic:true}).id,'a');});
test('无效或删除的歌曲不会出现在随机候选和历史',()=>{const q={...queue(),history:['deleted','a'],remaining:['deleted','b']};const next=advanceQueue(q,'a','shuffle',{random:()=>0});assert.equal(next.id,'b');assert.ok(!next.queue.history.includes('deleted'));});
test('规范化持久化队列，去重并忽略无效项',()=>assert.deepEqual(normalizeQueue({ids:['a','a',8,'b'],name:'日语'}).ids,['a','b']));

test('默认全部歌单动态包含当前曲库，独立于用户歌单存储',()=>{const songs=[{id:'a'},{id:'b'}];const all=allSongsPlaylist(songs);assert.equal(all.id,ALL_SONGS_ID);assert.equal(all.builtin,true);assert.deepEqual(all.songIds,['a','b']);assert.deepEqual(allSongsPlaylist([...songs,{id:'c'}]).songIds,['a','b','c']);assert.deepEqual(allSongsPlaylist(songs.slice(1)).songIds,['b']);assert.deepEqual(allSongsPlaylist([]).songIds,[]);});
