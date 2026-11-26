import express from 'express';
import {createDesktopRouter} from './desktop.mjs';
import { createServer as createViteServer } from 'vite';
import netease from '@neteasecloudmusicapienhanced/api';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLrc, parseYrc, alignLyrics, extractSongId } from './lyrics.mjs';
import { annotate } from './japanese.mjs';
import { translateWord } from './translation.mjs';
import { createKtvRouter } from './ktv.mjs';
import { createWordLyricsRouter } from './word-jobs.mjs';
import { kanjiReadings } from './readings.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
try { process.loadEnvFile(resolve(root, '.env')); } catch { /* optional */ }
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
// Only the local browser is allowed to use this service, including requests with Cookie.
app.use('/api', (req, res, next) => {
  const origin = req.get('origin');
  const site = req.get('sec-fetch-site');
  if ((origin && origin !== `http://${req.get('host')}`) || site === 'cross-site') return res.status(403).json({ error: '仅允许从本地练习室访问。' });
  next();
});
const timeout = (promise, ms = 20000) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('网易云请求超时，请稍后重试。')), ms);
  promise.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
});
async function playableUrl(id, cookie) {
  // Some environments lack the newer xeapi key. The standard player endpoint
  // still enforces the same account/region/copyright permissions.
  try {
    const result = await timeout(netease.song_url_v1({ id, level: 'standard', cookie, unblock: false }));
    if (result.body.data?.[0]?.url) return result;
  } catch { /* use the standard endpoint */ }
  return timeout(netease.song_url({ id, br: 128000, cookie }));
}
app.get('/api/health', (_, res) => res.json({ ok: true, name: '轻唱' }));
app.post('/api/readings',async(req,res)=>{
  if(typeof req.body.text!=='string'||!req.body.text.trim()||req.body.text.length>100)return res.status(400).json({error:'请选择有效词语，最多 100 个字符。'});
  try{res.json(await kanjiReadings(req.body.text));}catch{res.status(500).json({error:'本地读音字典暂时不可用，请检查 server/data 或运行 npm run update:readings。'});}
});
app.post('/api/annotate',async(req,res)=>{
  const lines=req.body.lines;
  if(!Array.isArray(lines)||lines.length>1000||lines.some(l=>!l||typeof l.text!=='string'||l.text.length>2000||typeof l.id!=='string'||!Number.isFinite(l.time)||!Number.isFinite(l.end)))return res.status(400).json({error:'歌词数据格式不正确。'});
  try{res.json({lines:await annotate(lines)});}catch{res.status(500).json({error:'分词处理失败，请稍后重试。'});}
});
app.post('/api/word',async(req,res)=>{
  if(typeof req.body.text!=='string'||!req.body.text.trim()||req.body.text.length>100)return res.status(400).json({error:'请选择有效的词语。'});
  const reading=typeof req.body.reading==='string'?req.body.reading.slice(0,200):'';
  const base=typeof req.body.base==='string'?req.body.base.slice(0,100):'';
  try{res.json(await translateWord(req.body.text,req.body.language,{reading,base}));}catch(error){res.status(502).json({error:error.name==='TimeoutError'?'词义查询超时，请重试。':error.message||'词义查询失败。'});}
});
app.post('/api/search', async (req, res) => {
  const keywords = String(req.body.keywords || '').trim().slice(0, 100);
  if (!keywords) return res.status(400).json({ error: '请输入歌名或歌手。' });
  try {
    const result = await timeout(netease.cloudsearch({ keywords, type: 1, limit: 15, cookie: req.body.cookie || process.env.NETEASE_COOKIE || '' }));
    res.json({ songs: (result.body.result?.songs || []).map(s => ({ id: String(s.id), title: s.name, artist: (s.ar || []).map(a => a.name).join(' / '), album: s.al?.name, duration: s.dt / 1000 })) });
  } catch { res.status(502).json({ error: '网易云搜索暂不可用。可尝试歌曲链接或本地导入。' }); }
});
app.post('/api/import', async (req, res) => {
  const id = extractSongId(req.body.input);
  if (!id) return res.status(400).json({ error: '请输入网易云歌曲 ID 或歌曲分享链接（不支持歌单链接）。' });
  try {
    const cookie = req.body.cookie || process.env.NETEASE_COOKIE || '';
    const [detail, lyrics, audio] = await Promise.allSettled([
      timeout(netease.song_detail({ ids: id, cookie })),
      timeout(netease.lyric_new({ id, cookie })),
      playableUrl(id, cookie)
    ]);
    if (detail.status !== 'fulfilled' || !detail.value.body.songs?.[0]) throw new Error('无法读取歌曲，请检查 ID 或网络。');
    const song = detail.value.body.songs[0];
    const l = lyrics.status === 'fulfilled' ? lyrics.value.body : {};
    const track = audio.status === 'fulfilled' ? audio.value.body.data?.[0] : null;
    let lines = parseYrc(l.yrc?.lyric);
    if (!lines.length) lines = parseLrc(l.lrc?.lyric);
    lines = await annotate(alignLyrics(lines, parseLrc(l.ytlrc?.lyric || l.tlyric?.lyric), parseLrc(l.yromalrc?.lyric || l.romalrc?.lyric), song.dt / 1000));
    let audioPath = null;
    if (track?.url) {
      const url = new URL(track.url);
      if (!/^(?:[\w-]+\.)*(?:music\.126\.net|music\.163\.com|126\.net|163\.com)$/.test(url.hostname)) throw new Error('网易云返回了未支持的音源地址。');
      url.protocol = 'https:';
      const key = crypto.randomUUID();
      audioSources.set(key, { url: url.href, expires: Date.now() + 30 * 60000 });
      audioPath = `/api/audio/${key}`;
    }
    res.json({ id: `netease-${id}`, neteaseId: id, title: song.name, artist: (song.ar || []).map(a => a.name).join(' / '), duration: song.dt / 1000, lines, audioPath, audioStart: Number(track?.freeTrialInfo?.start || 0), preview: !!track?.freeTrialInfo, warning: !audioPath ? '歌曲音源不可用。歌词已导入，可添加你有权限使用的本地音频。' : track?.freeTrialInfo ? '网易云仅返回试听音源，练习范围以音频实际长度为准。' : !lines.length ? '该歌曲暂无时间轴歌词，可在歌词设置中导入 LRC。' : '' });
  } catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : '网易云导入失败。' }); }
});
const audioSources = new Map();
setInterval(() => { for (const [key, entry] of audioSources) if (entry.expires < Date.now()) audioSources.delete(key); }, 60000).unref();
app.get('/api/audio/:key', async (req, res) => {
  const entry = audioSources.get(req.params.key);
  if (!entry || entry.expires < Date.now()) return res.status(410).json({ error: '音源链接已过期，请重新导入。' });
  try {
    const response = await fetch(entry.url, { signal: AbortSignal.timeout(45000), redirect: 'error', headers: { Referer: 'https://music.163.com/' } });
    if (!response.ok) throw new Error('音源下载失败');
    const maxBytes = 150 * 1024 * 1024;
    if (Number(response.headers.get('content-length')) > maxBytes) throw new Error('音频文件过大');
    const reader = response.body.getReader();
    const chunks = []; let size = 0;
    for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > maxBytes) { await reader.cancel(); throw new Error('音频文件过大'); } chunks.push(Buffer.from(value)); }
    res.set('Content-Type', response.headers.get('content-type') || 'audio/mpeg');
    res.set('Cache-Control', 'no-store');
    res.send(Buffer.concat(chunks));
  } catch { res.status(502).json({ error: '无法下载歌曲音源，请添加本地音频或稍后重试。' }); }
});
app.post('/api/lyrics', async (req, res) => {
  try {
    const lines = parseLrc(String(req.body.lrc || ''));
    if (!lines.length) return res.status(400).json({ error: '未找到有效时间轴，请使用 [00:12.34]歌词 格式。' });
    res.json({ lines: await annotate(alignLyrics(lines, parseLrc(req.body.translation), parseLrc(req.body.roman), Number(req.body.duration || 0))) });
  } catch { res.status(500).json({ error: '歌词处理失败，请检查文件格式。' }); }
});
const desktopRouter=createDesktopRouter(root);app.use('/api/desktop',desktopRouter);
process.on('exit',()=>desktopRouter.close());
app.use('/api/ktv',await createKtvRouter(root));
app.use('/api/word-lyrics',await createWordLyricsRouter(root));
if (process.argv.includes('--production')) {
  app.use(express.static(resolve(root, 'dist')));
  app.get('/{*path}', (_, res) => res.sendFile(resolve(root, 'dist/index.html')));
} else {
  const vite = await createViteServer({ root, server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}
const port = Number(process.env.PORT || 4318);
const server = app.listen(port, '127.0.0.1', () => console.log(`\n  轻唱 · 唱歌练习室\n  Local: http://127.0.0.1:${port}\n`));
server.on('error', error => { console.error(error.code === 'EADDRINUSE' ? `端口 ${port} 已被占用，可修改 .env 的 PORT。` : error.message); process.exit(1); });
