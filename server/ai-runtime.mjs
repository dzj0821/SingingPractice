import { existsSync } from 'node:fs';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { resolve,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMedia } from './media-process.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
let preparing;
export function aiConfig(){
  const model=process.env.ALIGN_MODEL||'small';
  if(!['tiny','base','small','medium','large-v3','large-v3-turbo'].includes(model))throw new Error('ALIGN_MODEL 必须是 tiny、base、small、medium、large-v3 或 large-v3-turbo。');
  return {python:process.env.AI_PYTHON||resolve(root,'.venv-align',process.platform==='win32'?'Scripts/python.exe':'bin/python'),model,modelPath:resolve(root,'.models',`whisper-${model}`),device:process.env.ALIGN_DEVICE||'cpu',compute:process.env.ALIGN_COMPUTE_TYPE||(process.env.ALIGN_DEVICE==='cuda'?'float16':'int8')};
}
export const aiEnvironment={PYTHONUTF8:'1',PYTHONUNBUFFERED:'1',HF_HUB_DISABLE_TELEMETRY:'1',HF_HUB_DISABLE_IMPLICIT_TOKEN:'1',HF_HOME:resolve(root,'.cache/ai/huggingface'),NUMBA_CACHE_DIR:resolve(root,'.cache/ai/numba'),PIP_DISABLE_PIP_VERSION_CHECK:'1'};
export async function ensureAiRuntime({signal,onProgress=()=>{}}={}){
  if(preparing){try{await preparing;}catch(error){if(signal?.aborted)throw error;}}
  const config=aiConfig(),marker=resolve(root,'.venv-align/ready.json');
  try{const ready=JSON.parse(await readFile(marker,'utf8'));if(ready.version===1&&ready.python===config.python&&ready.model===config.model&&existsSync(config.python)&&existsSync(resolve(config.modelPath,'model.bin'))&&existsSync(resolve(config.modelPath,'tokenizer.json')))return config;}catch{/* first use */}
  preparing=(async()=>{
    await mkdir(resolve(root,'.cache/pip'),{recursive:true});
    if(!existsSync(config.python)){
      if(process.env.AI_PYTHON)throw new Error('AI_PYTHON 指向的 Python 不存在。');
      onProgress('创建本地 AI 环境',0);
      let created=false;
      for(const command of process.platform==='win32'?['python','python3']:['python3','python']){
        try{await runMedia(command,['-c','import sys; assert (3,10) <= sys.version_info[:2] < (3,14)'],{signal,env:aiEnvironment});await runMedia(command,['-m','venv',resolve(root,'.venv-align')],{signal,env:aiEnvironment,timeout:180000});created=true;break;}catch(error){if(error.name==='AbortError')throw error;}
      }
      if(!created)throw new Error('本地 AI 需要 Python 3.10–3.13，请安装后重试，或通过 AI_PYTHON 指定已有环境。');
    }
    let installed=false;
    try{await runMedia(config.python,['-c','import stable_whisper, faster_whisper, torch, torchaudio; assert stable_whisper.__version__ == "2.19.1"'],{signal,env:aiEnvironment,timeout:60000});installed=true;}catch(error){if(error.name==='AbortError')throw error;}
    if(!installed){
      onProgress('安装本地 AI 对齐组件',.08);
      const cache=['--cache-dir',resolve(root,'.cache/pip')];
      try{
        await runMedia(config.python,['-m','pip','install','--upgrade','pip','setuptools','wheel',...cache],{signal,env:aiEnvironment,timeout:600000});
        await runMedia(config.python,['-m','pip','install','torch==2.8.0','torchaudio==2.8.0','--index-url','https://download.pytorch.org/whl/cpu',...cache],{signal,env:aiEnvironment,timeout:1800000});
        await runMedia(config.python,['-m','pip','install','-r',resolve(root,'scripts/requirements-ai.txt'),...cache],{signal,env:aiEnvironment,timeout:1800000});
      }catch(error){if(error.name==='AbortError')throw error;throw new Error('本地 AI 组件安装失败，请运行 npm run setup:ai 查看详情后重试。',{cause:error});}
    }
    onProgress(`准备本地 AI 模型 ${config.model}`,.3);
    try{await runMedia(config.python,[resolve(root,'scripts/align-lyrics.py'),'--prepare','--model',config.model,'--model-dir',config.modelPath],{cwd:root,signal,env:aiEnvironment,timeout:1800000});}
    catch(error){if(error.name==='AbortError')throw error;throw new Error('本地 AI 模型准备失败，请确认可访问 Hugging Face，或运行 npm run setup:ai 查看详情。',{cause:error});}
    await mkdir(dirname(marker),{recursive:true});await writeFile(marker,JSON.stringify({version:1,python:config.python,model:config.model}));
    return config;
  })();
  try{return await preparing;}finally{preparing=undefined;}
}
