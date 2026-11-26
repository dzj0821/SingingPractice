import type { Song } from './types';
// Original exercise, generated locally. No copyrighted song audio is bundled.
const text = [
  ['朝の光 窓を開けて', 'あさ の ひかり まど を あけて', '打开窗，让晨光照进来', [['朝','あさ'],['の',''],['光','ひかり'],[' ',''],['窓','まど'],['を',''],['開けて','あけて']]],
  ['小さな夢 声にして', 'chiisana yume koe ni shite', '把小小的梦想，轻轻唱出来', [['小さな','ちいさな'],[' ',''],['夢','ゆめ'],[' ',''],['声','こえ'],['にして','']]],
  ['昨日の雨 忘れても', 'kinou no ame wasurete mo', '即使忘记昨日的雨', [['昨日','きのう'],['の',''],['雨','あめ'],[' ',''],['忘れて','わすれて'],['も','']]],
  ['心の音 ここにある', 'kokoro no oto koko ni aru', '心中的旋律，始终在这里', [['心','こころ'],['の',''],['音','おと'],[' ',''],['ここにある','']]],
  ['ゆっくりと 歩いて行こう', 'yukkuri to aruite yukou', '慢慢地，一起向前走吧', [['ゆっくりと',''],[' ',''],['歩いて','あるいて'],['行こう','いこう']]],
  ['君の歌 聞かせてよ', 'kimi no uta kikasete yo', '让我听听，你的歌声', [['君','きみ'],['の',''],['歌','うた'],[' ',''],['聞かせて','きかせて'],['よ','']]],
  ['新しい 空の下', 'atarashii sora no shita', '在崭新的天空之下', [['新しい','あたらしい'],[' ',''],['空','そら'],['の',''],['下','した']]],
  ['また明日 笑い合おう', 'mata ashita warai aou', '明天，再一起微笑吧', [['また',''],['明日','あした'],[' ',''],['笑い','わらい'],['合おう','あおう']]],
] as const;
export function createDemo(): Song {
  const sampleRate = 22050, duration = 48;
  const data = new ArrayBuffer(44 + sampleRate * duration * 4); const view = new DataView(data);
  const str = (offset: number, value: string) => [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  str(0,'RIFF'); view.setUint32(4,data.byteLength-8,true); str(8,'WAVE'); str(12,'fmt '); view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,2,true); view.setUint32(24,sampleRate,true); view.setUint32(28,sampleRate*4,true); view.setUint16(32,4,true); view.setUint16(34,16,true); str(36,'data'); view.setUint32(40,data.byteLength-44,true);
  const notes = [261.63,293.66,329.63,392,329.63,293.66,261.63,220];
  for (let i=0;i<sampleRate*duration;i++) {
    const t=i/sampleRate, beat=t%0.75, f=notes[Math.floor(t/0.75)%8];
    const melody=(Math.sin(t*f*Math.PI*2)+0.3*Math.sin(t*f*Math.PI*4))*Math.exp(-beat*4)*0.15*Math.min(1,beat*70);
    const chord=[130.81,164.81,196][Math.floor(t/6)%3];
    const left=Math.sin(t*chord*Math.PI*2)*0.04+melody, right=Math.sin(t*chord*1.5*Math.PI*2)*0.04+melody;
    const fade=Math.min(1,t*3,(duration-t)*3);
    view.setInt16(44+i*4,left*fade*32767,true); view.setInt16(46+i*4,right*fade*32767,true);
  }
  return { id:'demo', title:'小さな一歩', artist:'轻唱 · 原创练习旋律', duration, audio:new Blob([data],{type:'audio/wav'}), lines:text.map((line,i)=>({id:`demo-${i}`, time:i*6,end:(i+1)*6,text:line[0],roman:i===0?'asa no hikari mado wo akete':line[1],translation:line[2],tokens:line[3].map(t=>({text:t[0],reading:t[1]}))})) };
}
