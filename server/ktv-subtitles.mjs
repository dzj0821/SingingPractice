import { rubyParts } from '../src/ruby.mjs';
import {displayRubyParts,normalizeEnglish} from '../src/english-ruby.mjs';
import { mapWordTimes,isSungLine } from '../src/word-timing.mjs';
export { rubyParts } from '../src/ruby.mjs';

export function bilibiliUrl(input){
  const match=String(input||'').trim().match(/https?:\/\/[^\s]+/);
  if(!match)throw new Error('请输入 Bilibili 视频链接。');
  let url;try{url=new URL(match[0]);}catch{throw new Error('视频链接格式不正确。');}
  if(url.username||url.password||url.port)throw new Error('不支持带账号或端口的视频链接。');
  if(url.hostname==='b23.tv'&&/^\/[\w-]+\/?$/.test(url.pathname)){url.protocol='https:';return url.href;}
  if(!['bilibili.com','www.bilibili.com','m.bilibili.com'].includes(url.hostname)||!/^\/video\/(BV[0-9A-Za-z]+|av\d+)\/?$/.test(url.pathname))throw new Error('仅支持 Bilibili 单个视频的 BV／av 链接或 b23.tv 分享链接。');
  const normalized=new URL(`https://www.bilibili.com${url.pathname}`);
  const page=url.searchParams.get('p');if(page&&/^\d{1,4}$/.test(page))normalized.searchParams.set('p',page);
  return normalized.href;
}
const number=(value,fallback,min,max)=>{const n=Number(value??fallback);if(!Number.isFinite(n)||n<min||n>max)throw new Error('视频选项超出有效范围。');return n;};
export function validateKtvOptions(input){
  if(!input||!Array.isArray(input.lines)||!input.lines.length||input.lines.length>1000)throw new Error('请先为当前歌曲导入有效的时间轴歌词。');
  const lines=input.lines.map(line=>{
    if(!line||typeof line.text!=='string'||!line.text.trim()||line.text.length>2000)throw new Error('歌词数据无效。');
    const time=number(line.time,0,0,86400),end=number(line.end,time+5,0,86400);
    if(end<=time)throw new Error('歌词结束时间必须晚于开始时间。');
    const text=(value)=>typeof value==='string'?value.slice(0,2000):'';
    const words=Array.isArray(line.words)?line.words.slice(0,1000).map(word=>({text:text(word.text),time:number(word.time,0,0,86400),duration:number(word.duration,0,0,3600)})):undefined;
    let tokens=Array.isArray(line.tokens)?line.tokens.slice(0,2000).map(token=>({text:text(token?.text),reading:text(token?.reading),...(typeof token?.english==='string'&&normalizeEnglish(token.english)!==null?{english:normalizeEnglish(token.english)}:{})})):undefined;
    if(tokens?.map(token=>token.text).join('').normalize('NFKC')!==line.text.normalize('NFKC'))tokens=undefined;
    return {time,end,text:line.text,translation:text(line.translation).trim(),words,tokens};
  }).sort((a,b)=>a.time-b.time);
  const source=input.source==='bilibili'?'bilibili':'local';
  const audioMode=['video','song','accompaniment'].includes(input.audioMode)?input.audioMode:'video';
  const color=/^#[\da-f]{6}$/i.test(input.color||'')?input.color:'#25D5DA';
  return {title:String(input.title||'我的练习').slice(0,100),source,url:source==='bilibili'?bilibiliUrl(input.url):'',audioMode,lines,neteaseId:/^\d{1,20}$/.test(String(input.neteaseId||''))?String(input.neteaseId):'',syncMode:input.syncMode==='line'?'line':'word',language:['ja','zh','en','ko'].includes(input.language)?input.language:'auto',
    resolution:input.resolution===1080?1080:720,videoStart:number(input.videoStart,0,0,7200),lyricBase:number(input.lyricBase,0,0,7200),
    subtitleDelay:number(input.subtitleDelay,0,-300,300),fontSize:number(input.fontSize,56,20,72),color,
    showKana:!!input.showKana,showEnglish:!!input.showEnglish,showTranslation:input.showTranslation===true,countIn:!!input.countIn,countInInterval:number(input.countInInterval,.5,.2,2)};
}
export function assTime(seconds){const cs=Math.max(0,Math.round(seconds*100));return `${Math.floor(cs/360000)}:${Math.floor(cs/6000)%60}`.replace(/:(\d)$/ ,':0$1')+`:${String(Math.floor(cs/100)%60).padStart(2,'0')}.${String(cs%100).padStart(2,'0')}`;}
export function escapeAss(text){return String(text||'').replaceAll('\\','＼').replaceAll('{','｛').replaceAll('}','｝').replace(/\r?\n/g,'\\N').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'');}
export function outputDimensions(width,height,resolution=720){const scale=Math.min(1,resolution/height,(resolution===1080?1920:1280)/width);return {width:Math.max(2,Math.floor(width*scale/2)*2),height:Math.max(2,Math.floor(height*scale/2)*2)};}
const assColor=hex=>`&H00${hex.slice(5,7)}${hex.slice(3,5)}${hex.slice(1,3)}`;
const segmenter=new Intl.Segmenter('ja',{granularity:'grapheme'});
const characters=text=>Array.from(segmenter.segment(text),part=>part.segment);
const normalized=text=>text.normalize('NFKC').replace(/[\r\n]/g,' ');
// Explicit glyph cells keep the main text and ruby on the same coordinates,
// independent of ASS shaping or font fallback. Long readings reserve extra space.
// libass sizes this font by its ascender/descender height; the visible CJK em
// occupies about 82% of that height. Match its cells instead of letter-spacing it.
const advance=char=>(/^\s$/u.test(char)?.4:/^[ilI.,!:'|]$/.test(char)?.32:/^[MW@]$/.test(char)?.9:/^[\x20-\x7e]$/.test(char)?.62:1)*.82;
const units=text=>characters(text).reduce((sum,char)=>sum+advance(char),0);

export function planKtvLines(options,duration){
  const shift=options.subtitleDelay-options.lyricBase;
  // Adjacent singers can overlap briefly; only the next lyric in the same slot
  // can replace this one. Do not speed up the last glyph to reach the other row.
  const ends=options.lines.map((line,index)=>Math.min(line.end,options.lines[index+2]?.time??line.end)+shift);
  return options.lines.map((line,index)=>({
    index,slot:index%2,line,activeStart:line.time+shift,activeEnd:ends[index],
    // First two lines are ready together. Thereafter replace only the finished slot.
    from:Math.max(0,index<2?Math.min(0,line.time+shift):Math.min(ends[index-2],line.time+shift)),
    to:Math.min(duration,ends[index]),
  })).filter(item=>item.to>item.from);
}

export function layoutKtvLine(line,{width,height,fontSize,showKana,showEnglish=false,countIn=false,slot}){
  const tokens=line.tokens?.length?line.tokens:[{text:line.text,reading:''}];
  const parts=tokens.flatMap(token=>displayRubyParts(token.text,token.reading,{showKana,showEnglish,englishOverride:token.english}));
  let size=fontSize*height/720;
  const lead=countIn?1.8:0;
  const total=lead+parts.reduce((sum,part)=>sum+Math.max(units(part.text),part.reading?units(part.reading)*.43+.12:0),0);
  size=Math.min(size,width*.84/Math.max(total,1));
  const rubySize=size*.43,span=total*size;
  let x=slot===0?width*.08:width*.92-span;
  const y=height*(slot===0?.785:.925),glyphs=[];let offset=0;
  const dots=countIn?[0,1,2].map(index=>({text:'●',x:x+size*(.2+index*.55),y,size:size*.36})):[];
  x+=lead*size;
  for(const part of parts){
    const baseWidth=units(part.text)*size,rubyWidth=units(part.reading)*rubySize;
    const cellWidth=Math.max(baseWidth,part.reading?rubyWidth+size*.12:0);
    let baseX=x+(cellWidth-baseWidth)/2;
    const begin=offset;
    for(const char of characters(part.text)){
      const cell=advance(char)*size;
      glyphs.push({text:char,x:baseX+cell/2,y,size,left:baseX,right:baseX+cell,offset,end:offset+char.length,ruby:false});
      baseX+=cell;offset+=char.length;
    }
    let rubyX=x+(cellWidth-rubyWidth)/2;
    if(/\p{Script=Latin}/u.test(part.reading)){
      // Let libass shape English as a word: fixed Japanese cells break Latin kerning.
      glyphs.push({text:part.reading,x:x+cellWidth/2,y:y-size*.7,size:rubySize,left:rubyX,right:rubyX+rubyWidth,offset:begin,end:offset,ruby:true});
    }else for(const char of characters(part.reading)){
        const cell=advance(char)*rubySize;
        glyphs.push({text:char,x:rubyX+cell/2,y:y-size*.7,size:rubySize,left:rubyX,right:rubyX+cell,offset:begin,end:offset,ruby:true});
        rubyX+=cell;
      }
    x+=cellWidth;
  }
  return {glyphs,dots,size,text:parts.map(part=>part.text).join(''),left:slot===0?width*.08:width*.92-span,right:x};
}

export function timedCharacters(line,text){
  const words=mapWordTimes(text,line.words);
  if(!words){
    if(line.timingMode!=='line')return [];
    // Sentence mode and explicitly failed phrases use the original sweep.
    // Keep its boundaries; it is never labelled as AI word timing.
    const length=Math.max(.01,units(text)),result=[];let offset=0,progress=0;
    for(const char of characters(text)){
      const next=progress+advance(char);
      result.push({offset,end:offset+char.length,from:line.time+(line.end-line.time)*progress/length,to:line.time+(line.end-line.time)*next/length});
      offset+=char.length;progress=next;
    }
    return result;
  }
  const result=[];let offset=0;
  for(const word of words){
    const value=normalized(word.text),length=Math.max(.01,units(value));let progress=0;
    for(const char of characters(value)){
      const next=progress+advance(char);
      result.push({offset,end:offset+char.length,from:word.time+word.duration*progress/length,to:word.time+word.duration*next/length});
      offset+=char.length;progress=next;
    }
  }
  return result;
}

/** Decide from the whole lyric sequence, before video cropping filters any lines. */
export function countInPhrases(lines){
  const result=new Set();let previous,knownEnd=-Infinity;
  lines.forEach((line,index)=>{
    if(!isSungLine(line))return;
    const mapped=mapWordTimes(line.text,line.words)?.filter(word=>/[\p{L}\p{N}]/u.test(word.text));
    const words=mapped?.filter(word=>word.duration>0);
    const start=Math.max(line.time,mapped?.[0]?.time??line.time);
    // Plain LRC often sets end equal to the following start. It has no real
    // vocal end; only then fall back to the distance between sentence starts.
    if(previous?.preciseEnd===undefined&&previous?.end>start+1e-6)knownEnd=Math.max(knownEnd,previous.end);
    const reference=previous?(previous.preciseEnd??(Math.abs(previous.end-line.time)<=1e-6?previous.start:previous.end)):-Infinity;
    if(!previous||start-Math.max(reference,knownEnd)>10+1e-6)result.add(index);
    const preciseEnd=words?.length?Math.max(...words.map(word=>word.time+word.duration)):undefined;
    if(preciseEnd!==undefined)knownEnd=Math.max(knownEnd,preciseEnd);
    previous={start,end:line.end,preciseEnd};
  });
  return result;
}

export function buildKtvAss(options,{width,height,duration}){
  const plans=planKtvLines(options,duration);
  const countInIndexes=options.countIn?countInPhrases(options.lines):new Set();
  if(!plans.some(item=>item.activeStart<duration&&item.activeEnd>0))throw new Error('歌词时间没有落在输出视频范围内，请调整视频起点或歌词偏移。');
  const style=(name,primary,{size=40,alignment=5,margin=0,top=0}={})=>`Style: ${name},Microsoft YaHei,${size},${primary},${primary},&H00101924,&H80000000,0,0,0,0,100,100,0,0,1,1.6,0.7,${alignment},${margin},${margin},${top},1`;
  const translationStyle=options.showTranslation?'\n'+style('Translation','&H00FFFFFF',{size:Math.round(options.fontSize*.62*height/720*100)/100,alignment:8,margin:Math.round(width*.08),top:Math.round(height*.06)}):'';
  const header=`[Script Info]\nTitle: Qingchang alternating KTV\nScriptType: v4.00+\nPlayResX: ${width}\nPlayResY: ${height}\nWrapStyle: 2\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n${style('Base','&H00FFFFFF')}\n${style('Sung',assColor(options.color))}${translationStyle}\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;
  const events=[],rounded=n=>Math.round(n*100)/100;
  const add=(start,end,style,name,glyph,tags='')=>{
    if(end-start<.005||!glyph.text.trim())return;
    const border=Math.max(.65,glyph.size*.04),shadow=Math.max(.3,glyph.size*.018);
    events.push(`Dialogue: ${style==='Base'?0:1},${assTime(start)},${assTime(end)},${style},${name},0,0,0,,{\\an5\\pos(${rounded(glyph.x)},${rounded(glyph.y)})\\fs${rounded(glyph.size)}\\bord${rounded(border)}\\shad${rounded(shadow)}${tags}}${escapeAss(glyph.text)}`);
  };
  for(const plan of plans){
    if(options.showTranslation&&plan.line.translation?.trim()){
      // Translate only the active sentence, never the two preloaded lyric slots.
      // A missing next translation must still end the previous sentence.
      const next=options.lines[plan.index+1];
      const start=Math.max(0,plan.activeStart),end=Math.min(duration,plan.activeEnd,next?next.time+options.subtitleDelay-options.lyricBase:Infinity);
      if(end-start>=.005)events.push(`Dialogue: 2,${assTime(start)},${assTime(end)},Translation,line-${plan.index}-translation,0,0,0,,{\\q0}${escapeAss(plan.line.translation)}`);
    }
    const shift=options.subtitleDelay-options.lyricBase,body=normalized(plan.line.text);
    const times=timedCharacters(plan.line,body);
    const first=times.find(part=>/[\p{L}\p{N}]/u.test(body.slice(part.offset,part.end)));
    const cueStart=Math.max(plan.activeStart,first?first.from+shift:plan.activeStart);
    const countIn=countInIndexes.has(plan.index)&&cueStart>plan.from+.005&&cueStart<plan.to;
    const layout=layoutKtvLine(plan.line,{width,height,fontSize:options.fontSize,showKana:options.showKana,showEnglish:options.showEnglish,countIn,slot:plan.slot});
    if(countIn){
      const interval=options.countInInterval??.5,start=plan.from,end=Math.min(plan.to,cueStart);
      layout.dots.forEach((dot,index)=>{
        const name=`line-${plan.index}-count-in-${index+1}`;
        add(start,end,'Base',name,dot);
        // Crop to the real visible window without restarting or accelerating the beat.
        add(Math.max(start,cueStart-(3-index)*interval),end,'Sung',name,dot);
      });
    }
    for(const glyph of layout.glyphs){
      const name=`line-${plan.index}-${glyph.ruby?'ruby':'main'}`;
      add(plan.from,plan.to,'Base',name,glyph);
      if(glyph.ruby)continue; // Annotation stays white above its corresponding base.
      const timing=times.find(part=>part.offset===glyph.offset);
      if(!timing)continue;
      const begin=Math.max(plan.activeStart,timing.from+shift),until=Math.min(plan.activeEnd,timing.to+shift);
      const start=Math.max(plan.from,0,begin);
      if(start>=plan.to)continue;
      const left=Math.floor(glyph.left),right=Math.ceil(glyph.right);
      const top=Math.floor(glyph.y-glyph.size),bottom=Math.ceil(glyph.y+glyph.size);
      const clip=x=>`\\clip(${left},${top},${x},${bottom})`;
      // Clip transforms support a partially sung glyph at a trimmed video's start.
      const initial=until<=begin?1:Math.max(0,Math.min(1,(start-begin)/(until-begin)));
      const edge=Math.round(left+(right-left)*initial),ms=Math.max(0,Math.round((until-start)*1000));
      const tags=ms>0?`${clip(edge)}\\t(0,${ms},${clip(right)})`:'';
      add(start,plan.to,'Sung',name,glyph,tags);
    }
  }
  return {ass:header+events.join('\n')+'\n',eventCount:events.length};
}
