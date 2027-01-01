/** Timed lyrics from lrclib.net, and picking what to show between two updates. */
import { version } from '../../package.json';

export const USER_AGENT = `Presence/${version} (https://github.com/fvtr/presence)`;

export interface Line {
  ms: number;
  text: string;
}

export interface Song {
  uri: string;
  title: string;
  artists: string[];
  album: string;
  durationMs: number;
}

export function parseLrc(lrc: string): Line[] {
  const out: Line[] = [];
  for (const row of lrc.split(/\r?\n/)) {
    const stamps = [...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!stamps.length) continue;
    const text = row.replace(/\[[^\]]*\]/g, '').trim();
    for (const s of stamps) out.push({ ms: Math.round((Number(s[1]) * 60 + Number(s[2])) * 1000), text });
  }
  return out.sort((a, b) => a.ms - b.ms);
}

/**
 * The line being sung at `fromMs` plus every line starting in the next `spanMs`,
 * whole lines only, so one update covers the time until the next one.
 */
export function lyricAt(lines: Line[], fromMs: number, spanMs: number, max = 128): string {
  let i = 0;
  while (i + 1 < lines.length && lines[i + 1].ms <= fromMs) i++;
  let text = '';
  for (; i < lines.length && lines[i].ms < fromMs + spanMs; i++) {
    const t = lines[i].text;
    if (!t) continue;
    if (!text) text = t.length > max ? `${t.slice(0, max - 1)}…` : t;
    else if (text.length + 3 + t.length <= max) text += ` / ${t}`;
    else break;
  }
  return text || '♪ ♪';
}

interface Found {
  duration?: number;
  syncedLyrics?: string | null;
}

/** "Song (feat. X) - Remastered 2011" is usually filed as "Song". */
const plainTitle = (t: string) => t.replace(/\s*[([](feat|ft|with)\b[^)\]]*[)\]]/gi, '').replace(/\s+-\s+.*(remaster|version|edit|mix).*$/i, '').trim();

export async function fetchLyrics(song: Song, base = 'https://lrclib.net'): Promise<Line[]> {
  const seconds = Math.round(song.durationMs / 1000);
  const get = async (path: string, query: Record<string, string>): Promise<unknown> => {
    const res = await fetch(`${base}${path}?${new URLSearchParams(query)}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`lrclib ${res.status}`);
    return res.json();
  };
  const artist = song.artists[0] ?? '';
  if (!song.title || !artist) return [];

  const exact = (await get('/api/get', {
    track_name: song.title,
    artist_name: artist,
    album_name: song.album,
    duration: String(seconds),
  })) as Found | null;
  if (exact?.syncedLyrics) return parseLrc(exact.syncedLyrics);

  const list = (await get('/api/search', { track_name: plainTitle(song.title), artist_name: artist })) as Found[] | null;
  // A different cut of the song would drift, so only accept a matching length.
  const off = (f: Found) => Math.abs((f.duration ?? 0) - seconds);
  const best = (list ?? []).filter((f) => f.syncedLyrics && off(f) <= 3).sort((a, b) => off(a) - off(b))[0];
  return best?.syncedLyrics ? parseLrc(best.syncedLyrics) : [];
}
