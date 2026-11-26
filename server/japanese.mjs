import kuromoji from 'kuromoji';
import { toHiragana, toRomaji } from 'wanakana';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
const require = createRequire(import.meta.url);
let tokenizerPromise;
function tokenizer() {
  return tokenizerPromise ??= new Promise((fulfill, reject) => kuromoji.builder({ dicPath: resolve(dirname(require.resolve('kuromoji/package.json')), 'dict') }).build((error, result) => error ? reject(error) : fulfill(result)));
}
export async function annotate(lines) {
  if (!lines.some(line => /[\u3040-\u30ff]/.test(line.text))) return lines;
  const tok = await tokenizer();
  return lines.map(line => {
    // Chinese lyrics should not receive Japanese readings.
    if (!/[\u3040-\u30ff]/.test(line.text)) return line;
    const words = tok.tokenize(line.text.normalize('NFKC'));
    const tokens = [];
    for (const word of words) {
      const text=word.surface_form;
      // For kanji the ruby is authoritative; for particles use the dictionary's
      // pronunciation (e.g. は -> わ), so kana-only TTS keeps the intended sound.
      const reading=/[\u4e00-\u9fff]/.test(text)&&word.reading?toHiragana(word.reading):'';
      const pronunciation=reading||toHiragana(word.pronunciation||word.reading||text);
      const previous=tokens.at(-1);
      const merge=previous && ((previous.text==='どう' && text==='でも') || (previous.pos==='動詞' && (word.pos==='助動詞'||(word.pos==='助詞'&&word.pos_detail_1==='接続助詞')||(word.pos==='動詞'&&word.pos_detail_1==='非自立'))));
      if(merge){previous.text+=text;previous.pronunciation+=pronunciation;previous.reading=/[\u4e00-\u9fff]/.test(previous.text)?previous.pronunciation:'';previous.roman=toRomaji(previous.pronunciation);}
      else tokens.push({text,reading,pronunciation,roman:toRomaji(pronunciation),base:word.basic_form&&word.basic_form!=='*'?word.basic_form:text,pos:word.pos});
    }
    const roman = line.roman || tokens.map(t=>t.roman).join(' ');
    return { ...line, tokens, roman };
  });
}
