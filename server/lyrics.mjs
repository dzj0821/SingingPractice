/** LRC: multiple timestamps, mm:ss / hh:mm:ss, offsets, metadata. */
export function parseLrc(input = '') {
  const offset = Number(input.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0) / 1000;
  const lines = [];
  for (const row of input.split(/\r?\n/)) {
    const matches = [...row.matchAll(/\[(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)\]/g)];
    const text = row.replace(/\[[^\]]*\]/g, '').trim();
    if (!text) continue;
    for (const match of matches) {
      const time = Math.max(0, Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) + offset);
      lines.push({ time, text });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}
/** YRC word times are absolute milliseconds. */
export function parseYrc(input = '') {
  const lines = [];
  for (const row of input.split(/\r?\n/)) {
    const header = row.match(/^\[(\d+),(\d+)\]/);
    if (!header) continue;
    const words = [...row.matchAll(/\((\d+),(\d+),\d+\)([^()]*)/g)].map(m => ({ time: Number(m[1]) / 1000, duration: Number(m[2]) / 1000, text: m[3] }));
    if (words.length) lines.push({ time: Number(header[1]) / 1000, end: (Number(header[1]) + Number(header[2])) / 1000, text: words.map(w => w.text).join(''), words });
  }
  return lines.sort((a, b) => a.time - b.time);
}
export function alignLyrics(base, translation = [], roman = [], duration = 0) {
  const near = (items, time) => {
    const found = items.reduce((best, item) => !best || Math.abs(item.time - time) < Math.abs(best.time - time) ? item : best, null);
    return found && Math.abs(found.time - time) <= 0.6 ? found.text : '';
  };
  return base.map((line, i) => ({ ...line, id: `line-${i}`, end: Math.max(line.time + 0.1, line.end ?? base[i + 1]?.time ?? (duration > line.time ? duration : line.time + 5)), translation: near(translation, line.time), roman: near(roman, line.time) }));
}
export function extractSongId(input) {
  const text = String(input || '').trim();
  if (/^\d{1,20}$/.test(text)) return text;
  const urlMatch = text.match(/https?:\/\/[^\s]+/);
  if (!urlMatch) return null;
  try {
    const url = new URL(urlMatch[0]);
    if (!['music.163.com', 'y.music.163.com', 'm.music.163.com'].includes(url.hostname)) return null;
    if (!/song/.test(url.pathname + url.hash)) return null;
    const id = url.searchParams.get('id') || new URLSearchParams(url.hash.split('?')[1] || '').get('id') || url.pathname.match(/\/song\/(\d+)/)?.[1];
    return id && /^\d{1,20}$/.test(id) ? id : null;
  } catch { return null; }
}
