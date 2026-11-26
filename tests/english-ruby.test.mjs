import test from 'node:test';
import assert from 'node:assert/strict';
import {displayRubyParts,englishFor,englishCandidates,normalizeEnglish} from '../src/english-ruby.mjs';
import {rubyForLine,speechFor,romanForLine,wordKey} from '../src/pronunciation.ts';
import {extractEnglishDictionary} from '../scripts/english-dictionary.mjs';
import {validateKtvOptions,layoutKtvLine,buildKtvAss} from '../server/ktv-subtitles.mjs';

test('English annotations appear over katakana independently of the kanji reading switch',()=>{
  assert.deepEqual(displayRubyParts('メモリー','',{showKana:false}),[{text:'メモリー',reading:'memory'}]);
  assert.equal(englishFor('ﾒﾛﾃﾞｨｰ'), 'melody');
  assert.deepEqual(displayRubyParts('認めて','みとめて',{showEnglish:true}),[{text:'認',reading:'みと'},{text:'めて',reading:''}]);
  assert.deepEqual(displayRubyParts('メロディー','',{showEnglish:false}),[{text:'メロディー',reading:''}]);
  assert.deepEqual(displayRubyParts('夜のメモリー','よるのめもりー').map(part=>part.text).join(''),'夜のメモリー');
});

test('dictionary offers alternate English spellings while native and explicitly non-English words remain unguessed',()=>{
  assert.ok(englishCandidates('ライト').includes('light'));assert.ok(englishCandidates('ライト').includes('right'));
  for(const text of ['キミ','ボク','ホント','サヨナラ','ニコニコ','ピエロ','まったく未知の語'])assert.equal(englishFor(text),'');
  assert.equal(englishFor('ゼゼゼゼ','my word'),'my word');
  assert.equal(englishFor('ライト','right'),'right');assert.equal(englishFor('ライト',''),'');assert.equal(englishFor('ライト',undefined),'light');
  assert.equal(normalizeEnglish(" Rock ’n’ roll "),"Rock 'n' roll");assert.equal(normalizeEnglish('中文'),null);assert.equal(normalizeEnglish('{\\pos(0,0)}'),null);
});

test('manual English survives export serialization without changing Japanese TTS, romanization or word positions',()=>{
  const line={id:'one',time:2,end:4,text:'ライト',roman:'raito',tokens:[{text:'ライト',reading:'',pronunciation:'らいと'}],words:[{text:'ライト',time:2,duration:2}]};
  const key=wordKey(line,0),tokens=rubyForLine(line,{}, {[key]:'right'});
  assert.equal(tokens[0].english,'right');assert.equal(speechFor(line),'らいと');assert.equal(romanForLine(line),'raito');
  const options=validateKtvOptions({lines:[{...line,tokens}],showKana:false,showEnglish:true});
  const layout=layoutKtvLine(options.lines[0],{width:1280,height:720,fontSize:56,showKana:false,showEnglish:true,slot:0});
  assert.equal(layout.glyphs.filter(g=>g.ruby).map(g=>g.text).join(''),'right');
  assert.equal(layout.glyphs.filter(g=>g.ruby).length,1);
  assert.equal(layout.glyphs.filter(g=>!g.ruby).map(g=>g.text).join(''),'ライト');
  assert.equal(layout.glyphs.filter(g=>!g.ruby).map(g=>g.offset).join(','),'0,1,2');
  assert.match(buildKtvAss(options,{width:1280,height:720,duration:5}).ass,/line-0-ruby/);
  options.showEnglish=false;assert.doesNotMatch(buildKtvAss(options,{width:1280,height:720,duration:5}).ass,/line-0-ruby/);
  options.showEnglish=true;options.lines[0].tokens[0].english='';assert.doesNotMatch(buildKtvAss(options,{width:1280,height:720,duration:5}).ass,/line-0-ruby/);
});

test('dictionary extraction prioritizes real English origins and respects reading restrictions',()=>{
  const xml='<entry><r_ele><reb>ミス</reb></r_ele><sense><lsource xml:lang="eng">miss</lsource><gloss>mistake</gloss></sense></entry>'+
    '<entry><r_ele><reb>ピエロ</reb></r_ele><sense><lsource xml:lang="fre">pierrot</lsource><gloss>clown</gloss></sense></entry>'+
    '<entry><r_ele><reb>サヨナラ</reb></r_ele><r_ele><reb>さよなら</reb></r_ele><sense><gloss>goodbye</gloss></sense></entry>'+
    '<entry><r_ele><reb>アンド</reb></r_ele><r_ele><reb>エンド</reb></r_ele><sense><stagr>アンド</stagr><gloss>and</gloss></sense></entry>';
  const data=extractEnglishDictionary(xml);assert.deepEqual(data['ミス'],['miss']);assert.equal(data['ピエロ'],undefined);assert.equal(data['サヨナラ'],undefined);assert.equal(data['エンド'],undefined);
});

test('long English annotations reserve centered space and fit both subtitle slots',()=>{
  for(const slot of [0,1]){
    const result=layoutKtvLine({text:'PC',tokens:[{text:'PC',english:'personal computer'}]},{width:640,height:360,fontSize:72,showKana:false,showEnglish:true,slot});
    // Latin lyrics are never re-labelled as Japanese loanwords.
    assert.equal(result.glyphs.some(g=>g.ruby),false);
    const annotated=layoutKtvLine({text:'パソコン',tokens:[{text:'パソコン',english:'personal computer'}]},{width:640,height:360,fontSize:72,showKana:false,showEnglish:true,countIn:true,slot});
    assert.equal(annotated.glyphs.filter(g=>g.ruby).map(g=>g.text).join(''),'personal computer');
    assert.ok(annotated.left>=640*.079);assert.ok(annotated.right<=640*.921);assert.equal(annotated.dots.length,3);
    const bases=annotated.glyphs.filter(g=>!g.ruby),rubies=annotated.glyphs.filter(g=>g.ruby);
    assert.ok(Math.abs((bases[0].left+bases.at(-1).right)/2-(rubies[0].left+rubies.at(-1).right)/2)<.01);
  }
});
