import { ensureVideoTools } from '../server/video-tools.mjs';
let previous='';
try{const tools=await ensureVideoTools({bilibili:true,onProgress:(phase,n)=>{const message=`${phase} ${Math.round(n*100)}%`;if(message!==previous){console.log(message);previous=message;}}});console.log('视频组件准备完成。',tools);}catch(error){console.error(error.message);process.exit(1);}
