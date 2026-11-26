"""Phrase failure policy tests, without installing or downloading AI models."""
import importlib.util
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location('align_lyrics', Path(__file__).parents[1] / 'scripts' / 'align-lyrics.py')
aligner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(aligner)


class Audio:
    def __len__(self):
        return 32000

    def __getitem__(self, key):
        return self

    def __abs__(self):
        return self

    def max(self):
        return .2


def result(probability):
    word = SimpleNamespace(word='歌', start=.1, end=1.1, probability=probability)
    return SimpleNamespace(segments=[SimpleNamespace(words=[word])])


class FallbackPolicy(unittest.TestCase):
    @patch.object(aligner, 'emit')
    def test_low_confidence_32_does_not_abort_33(self, emit):
        model = Mock()
        model.align_words.side_effect = [result(.001), result(.9)]
        lines = [dict(index=index, text='歌', start=.5, end=1.5) for index in (31, 32)]
        output = aligner.align_lines(model, None, Audio(), 'ja', lines)
        self.assertEqual(output['fallbackLines'], [32])
        self.assertIn('对齐可信度不足', output['lines'][0]['reason'])
        self.assertTrue(output['lines'][0]['fallback'])
        self.assertEqual(output['lines'][1]['words'][0]['duration'], 1)
        self.assertEqual(model.align_words.call_count, 2)
        self.assertEqual(emit.call_args.kwargs['completed'], 2)

    @patch.object(aligner, 'emit')
    def test_phrase_exception_does_not_hide_later_success(self, emit):
        model = Mock()
        model.align_words.side_effect = [RuntimeError('DTW failed'), result(.9)]
        lines = [dict(index=index, text='歌', start=.5, end=1.5) for index in (0, 1)]
        output = aligner.align_lines(model, None, Audio(), 'ja', lines)
        self.assertEqual(output['fallbackLines'], [1])
        self.assertEqual(output['lines'][0]['reason'], 'DTW failed')
        self.assertIn('words', output['lines'][1])

    def test_interrupt_is_not_swallowed_as_a_phrase_fallback(self):
        model = Mock()
        model.align_words.side_effect = KeyboardInterrupt()
        with self.assertRaises(KeyboardInterrupt):
            aligner.align_lines(model, None, Audio(), 'ja', [dict(index=0, text='歌', start=.5, end=1.5)])


if __name__ == '__main__':
    unittest.main()
