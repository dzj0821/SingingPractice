import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const [major,minor]=process.versions.node.split('.').map(Number);
if (major<22||(major===22&&minor<12)) { console.error('请安装 Node.js 22.12 或以上版本。'); process.exit(1); }
try { process.loadEnvFile(resolve(root,'.env')); } catch { /* optional */ }
const port = Number(process.env.PORT || 4318);
const url = `http://127.0.0.1:${port}`;
async function isReady() { try { const r = await fetch(url+'/api/health',{signal:AbortSignal.timeout(1000)}); const data=await r.json(); return data.ok&&data.name==='轻唱'; } catch { return false; } }
function openBrowser() {
  if(process.platform==='win32') spawn('powershell.exe',['-NoProfile','-NonInteractive','-WindowStyle','Hidden','-Command',`Start-Process '${url}'`],{windowsHide:true,stdio:'ignore'}).unref();
  else if(process.platform==='darwin') spawn('open',[url],{stdio:'ignore'}).unref();
  else spawn('xdg-open',[url],{stdio:'ignore'}).unref();
}
if(await isReady()) {console.log(`轻唱已启动：${url}`);openBrowser();process.exit(0);}
const npmCli = resolve(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
function npm(args) {
  if(!existsSync(npmCli)){console.error('找不到 Node.js 随附的 npm。请重新安装 Node.js，或手动运行 npm install 与 npm run build。');process.exit(1);}
  const result=spawnSync(process.execPath,[npmCli,...args],{cwd:root,stdio:'inherit',windowsHide:true});
  if(result.status!==0)process.exit(result.status||1);
}
if(['react','multer','ffmpeg-static','ffprobe-static','electron'].some(name=>!existsSync(resolve(root,`node_modules/${name}/package.json`)))){console.log('正在安装或更新依赖…');npm(['ci','--no-audit','--no-fund','--cache',resolve(root,'.cache/npm')]);}
if(!existsSync(resolve(root,'node_modules/electron/path.txt'))){console.log('正在准备桌面歌词组件…');const installed=spawnSync(process.execPath,['node_modules/electron/install.js'],{cwd:root,stdio:'inherit',windowsHide:true});if(installed.status!==0)console.warn('桌面组件下载失败，仍可使用网页播放器；稍后重新运行 start.cmd 重试。');}
if(!existsSync(resolve(root,'dist/index.html')))npm(['run','build']);
const child=spawn(process.execPath,['server/index.mjs','--production'],{cwd:root,stdio:'inherit',windowsHide:true});
child.on('exit',code=>process.exit(code||0));
process.on('SIGINT',()=>child.kill('SIGINT'));
for(let n=0;n<60;n++){if(await isReady()){console.log('关闭此窗口即可停止服务。');openBrowser();break;}await delay(500);}
