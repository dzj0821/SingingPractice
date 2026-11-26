"""Local, supplied-text forced alignment. No audio or lyrics are uploaded."""
import argparse
import json
import os
import sys
import unicodedata
import wave
from pathlib import Path

os.environ.setdefault('HF_HUB_DISABLE_TELEMETRY', '1')
os.environ.setdefault('HF_HUB_DISABLE_IMPLICIT_TOKEN', '1')


def emit(**data):
    print(json.dumps(data, ensure_ascii=False), flush=True)


class CharacterTokenizer:
    """Keep CJK character boundaries in the supplied token sequence for DTW."""
    def __init__(self, base, character_level):
        self.base = base
        self.character_level = character_level

    def __getattr__(self, name):
        return getattr(self.base, name)

    def encode(self, text):
        if not self.character_level:
            return self.base.encode(text)
        return [token for char in text for token in self.base.encode(char)]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--prepare', action='store_true')
    parser.add_argument('--model', default='small')
    parser.add_argument('--model-dir', required=True)
    parser.add_argument('--input')
    parser.add_argument('--output')
    parser.add_argument('--device', default='cpu')
    parser.add_argument('--compute', default='int8')
    args = parser.parse_args()
    import numpy as np
    import torch
    import stable_whisper
    from faster_whisper.utils import _MODELS
    from huggingface_hub import snapshot_download
    from stable_whisper.whisper_compatibility import get_tokenizer
    torch.set_num_threads(min(8, os.cpu_count() or 4))
    directory = Path(args.model_dir)
    if args.model not in _MODELS:
        raise ValueError('不支持的本地 AI 模型。')
    if args.prepare and not all((directory / filename).is_file() for filename in ('model.bin', 'tokenizer.json', 'config.json')):
        emit(phase='下载本地 AI 模型', model=args.model)
        directory.mkdir(parents=True, exist_ok=True)
        snapshot_download(_MODELS[args.model], local_dir=str(directory), token=False,
                          allow_patterns=['config.json', 'preprocessor_config.json', 'model.bin', 'tokenizer.json', 'vocabulary.*'])
    model = stable_whisper.load_faster_whisper(str(directory), device=args.device, compute_type=args.compute,
                                              cpu_threads=min(8, os.cpu_count() or 4), local_files_only=True)
    if args.prepare:
        emit(ready=True, model=args.model)
        return
    config = json.loads(Path(args.input).read_text(encoding='utf-8'))
    language = config['language']
    base_tokenizer = get_tokenizer(model, is_faster_model=True, language=language, task='transcribe')
    tokenizer = CharacterTokenizer(base_tokenizer, language in ('ja', 'zh'))
    with wave.open(config['audio'], 'rb') as stream:
        if stream.getframerate() != 16000 or stream.getnchannels() != 1 or stream.getsampwidth() != 2:
            raise ValueError('AI 音轨必须为 16kHz 单声道 PCM。')
        audio = np.frombuffer(stream.readframes(stream.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    result = align_lines(model, tokenizer, audio, language, config['lines'])
    result['model'] = args.model
    Path(args.output).write_text(json.dumps(result, ensure_ascii=False), encoding='utf-8')
    emit(done=True)


def align_lines(model, tokenizer, audio, language, lines):
    results = []
    warnings = []
    fallbacks = []
    for position, line in enumerate(lines):
        try:
            result, uncertain = align_line(model, tokenizer, audio, language, line)
            results.append(result)
            if uncertain:
                warnings.append(line['index'] + 1)
        except Exception as error:
            # A phrase can be silent, truncated, mismatched, or fail DTW. Keep
            # its original sentence window and continue aligning later phrases.
            results.append(dict(index=line['index'], fallback=True, reason=str(error)[:400]))
            fallbacks.append(line['index'] + 1)
        emit(phase='本地 AI 正在逐字对齐', completed=position+1, total=len(lines))
    return dict(lines=results, uncertainLines=warnings, fallbackLines=fallbacks)


def align_line(model, tokenizer, audio, language, line):
    text = unicodedata.normalize('NFKC', line['text']).replace('\n', ' ')
    if len(text) > 240:
        raise ValueError(f'第 {line["index"] + 1} 句过长，请拆分该句后再合成。')
    start = max(0, float(line['start']) - .45)
    end = min(len(audio) / 16000, max(start + .1, float(line['end']) + .45), start + 29.5)
    clip = audio[round(start * 16000):round(end * 16000)]
    if len(clip) < 800 or float(abs(clip).max()) < .001:
        raise ValueError(f'第 {line["index"] + 1} 句没有可对齐的声音，请检查音源和歌词时间。')
    aligned = model.align_words(clip, [dict(start=0, end=len(clip)/16000, text=text)], language=language,
                                tokenizer=tokenizer, normalize_text=False, regroup=False, verbose=None,
                                suppress_silence=True, vad=False, min_word_dur=.02,
                                prepend_punctuations='', append_punctuations='')
    words = [word for segment in aligned.segments for word in segment.words]
    speech_words = [word for word in words if any(char.isalnum() for char in word.word)]
    if not speech_words:
        raise ValueError(f'第 {line["index"] + 1} 句没有取得逐字时间。')
    zero = sum(word.end - word.start < .015 for word in speech_words) / len(speech_words)
    cropped = line.get('cropped', False)
    probabilities = [word.probability for word in speech_words if word.probability is not None and (not cropped or word.end-word.start >= .015)]
    confidence = sum(probabilities) / len(probabilities) if probabilities else 0
    # Trimmed phrases can legitimately have instantaneous words outside the clip.
    if (zero > (.98 if cropped else .4)) or confidence < .015:
        raise ValueError(f'第 {line["index"] + 1} 句对齐可信度不足，请检查是否为相同歌曲版本或选择含人声的音轨。')
    uncertain = zero > .1 or confidence < .15
    values = []
    previous = start
    for word in words:
        begin = max(previous, start + word.start)
        until = max(begin, min(end, start + word.end))
        values.append(dict(text=word.word, time=round(begin, 4), duration=round(until-begin, 4)))
        previous = until
    return dict(index=line['index'], words=values, confidence=round(confidence, 4)), uncertain


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        emit(error=str(error))
        sys.exit(1)
