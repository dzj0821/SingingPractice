import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLrc, parseYrc, alignLyrics, extractSongId } from '../server/lyrics.mjs';
test('LRC supports repeated timestamps, metadata, hour format, offsets and sorting',()=>{
  const lines=parseLrc('[ar:test]\n[offset:-250]\n[00:10.500][00:20.50]hello\n[00:02]early\n[01:02:03.4]late');
  assert.deepEqual(lines.map(l=>l.time),[1.75,10.25,20.25,3723.15]);
  assert.equal(lines[2].text,'hello');
  assert.deepEqual(parseLrc('[00:00] \n[ti:song]'),[]);
});
test('YRC preserves absolute word timing and line duration',()=>{
  const line=parseYrc('[12000,1800](12000,600,0)你好(12600,1200,0)世界')[0];
  assert.equal(line.text,'你好世界');assert.equal(line.time,12);assert.equal(line.end,13.8);assert.equal(line.words[1].time,12.6);
});
test('translation alignment tolerates rounding but never attaches a distant line',()=>{
  const result=alignLyrics(parseLrc('[00:01.00]one\n[00:05.00]two'),parseLrc('[00:01.10]一\n[00:08.00]太晚'),[],9);
  assert.equal(result[0].translation,'一');assert.equal(result[0].end,5);assert.equal(result[1].translation,'');assert.equal(result[1].end,9);
});
test('only NetEase song URLs and numeric IDs are accepted',()=>{
  assert.equal(extractSongId('123456'),'123456');assert.equal(extractSongId('https://music.163.com/#/song?id=123456'),'123456');
  assert.equal(extractSongId('分享歌曲 https://y.music.163.com/m/song?id=123456&userid=5'),'123456');
  assert.equal(extractSongId('https://music.163.com/playlist?id=123456'),null);assert.equal(extractSongId('https://example.com/song?id=123456'),null);
  assert.equal(extractSongId('hello'),null);
});
