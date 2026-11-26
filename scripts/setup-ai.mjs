import { ensureAiRuntime } from '../server/ai-runtime.mjs';
import {fileURLToPath} from 'node:url';
try{process.loadEnvFile(fileURLToPath(new URL('../.env',import.meta.url)));}catch{/* optional */}
try{
  const config=await ensureAiRuntime({onProgress:phase=>console.log(phase)});
  console.log(`本地 AI 已准备完成：${config.model}（${config.device}）`);
}catch(error){
  console.error(error.message);
  if(error.cause?.stderr||error.stderr)console.error(error.cause?.stderr||error.stderr);
  process.exitCode=1;
}
