/**
 * Follows what lucid is playing through Spotify Soloist's local WebSocket and
 * decides when to tell Discord. Discord has been reported to apply only 2
 * updates per 20 s and silently drop the rest, so every send is paced here.
 */
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import { isHttps } from '../shared/check';
import { Line, Song, fetchLyrics, lyricAt } from './lyrics';

export interface Card {
  uri: string;
  title: string;
  artist: string;
  album: string;
  cover: string;
  lyric: string;
  start: number;
  end: number;
}

export interface LucidStatus {
  text: string;
  card: Card | null;
}

export interface LucidOptions {
  onCard: (card: Card | null) => void;
  onStatus: (s: LucidStatus) => void;
  lyricsOn: () => boolean;
  dataDir?: string;
  lyrics?: (song: Song) => Promise<Line[]>;
  /** shortened in tests */
  windowMs?: number;
  gapMs?: number;
  settleMs?: number;
  tickMs?: number;
}

interface Playing extends Song {
  cover: string;
  start: number;
}

const defaultDataDir = () => {
  if (process.env.SOLOIST_DATA_DIR) return process.env.SOLOIST_DATA_DIR;
  if (!process.env.LOCALAPPDATA) throw new Error('Soloist runs on Windows');
  return path.join(process.env.LOCALAPPDATA, 'soloist', 'data');
};

/** Soloist's address from its two files. This computer only, whatever the files say. */
export function socketUrl(addr: string, port: string): string {
  const host = addr.trim();
  const n = Number(port.trim());
  if (!/^(127(\.\d{1,3}){3}|localhost|\[?::1\]?)$/.test(host) || !Number.isInteger(n) || n < 1 || n > 65535) throw new Error('not a local address');
  return `ws://${host === '::1' ? '[::1]' : host}:${n}`;
}

export function readPlaybackState(msg: any): Playing | null {
  const item = msg?.item;
  const info = item?.decorations;
  const durationMs = info?.playback?.duration_ms;
  if (!info?.identity?.name || !durationMs || item.entity_type === 'ad') return null;
  const covers: { url: string; size: string }[] = info.visual_identity?.cover ?? info.parent?.entity?.decorations?.visual_identity?.cover ?? [];
  const cover = (covers.find((c) => c.size === 'large') ?? covers[0])?.url ?? '';
  const pos = msg.position ?? {};
  return {
    uri: item.uri,
    title: info.identity.name,
    artists: (info.creators ?? []).map((c: any) => c?.entity?.decorations?.identity?.name).filter(Boolean),
    album: info.parent?.entity?.decorations?.identity?.name ?? '',
    durationMs,
    cover: isHttps(cover) ? cover : '',
    start: (pos.timestamp_ms ?? Date.now()) - (pos.position_ms ?? 0) / (pos.speed || 1),
  };
}

export class Lucid {
  private ws: WebSocket | null = null;
  private running = false;
  private song: Playing | null = null;
  private lines: Line[] = [];
  private linesFor = '';
  private sent: Card | null = null;
  private sends: number[] = [];
  private changedAt = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private ask: ReturnType<typeof setTimeout> | null = null;
  private status: LucidStatus = { text: '', card: null };
  private readonly windowMs: number;
  private readonly gapMs: number;
  private readonly settleMs: number;

  constructor(private readonly o: LucidOptions) {
    this.windowMs = o.windowMs ?? 20_500;
    this.gapMs = o.gapMs ?? 10_300;
    this.settleMs = o.settleMs ?? 1_200;
  }

  get lastStatus(): LucidStatus {
    return this.status;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.ticker = setInterval(() => this.tick(), this.o.tickMs ?? 500);
    this.connect();
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    for (const t of [this.retry, this.ask]) if (t) clearTimeout(t);
    if (this.ticker) clearInterval(this.ticker);
    this.retry = this.ticker = this.ask = null;
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    this.song = null;
    this.sent = null;
    this.say('', null);
  }

  private say(text: string, card: Card | null = this.sent): void {
    if (text === this.status.text && card === this.status.card) return;
    this.status = { text, card };
    this.o.onStatus(this.status);
  }

  private connect(): void {
    if (!this.running) return;
    let url: string;
    try {
      const dir = this.o.dataDir ?? defaultDataDir();
      url = socketUrl(fs.readFileSync(path.join(dir, 'ws.addr'), 'utf8'), fs.readFileSync(path.join(dir, 'ws.port'), 'utf8'));
    } catch {
      return this.lost();
    }
    const ws = new WebSocket(url, { maxPayload: 16 * 1024 * 1024 });
    this.ws = ws;
    ws.on('open', () => {
      this.say('Connected to lucid');
      this.requestState();
    });
    ws.on('message', (raw) => {
      if (this.ws !== ws) return;
      try {
        this.receive(String(raw));
      } catch (e) {
        console.error('[lucid] message', e);
      }
    });
    ws.on('error', () => {});
    ws.on('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.lost();
    });
  }

  private lost(): void {
    this.hide('Waiting for lucid to open');
    if (this.retry) clearTimeout(this.retry);
    this.retry = setTimeout(() => this.connect(), 5_000);
  }

  private requestState(): void {
    if (this.ask) return;
    this.ask = setTimeout(() => {
      this.ask = null;
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: 'command', command: 'get_state' }));
    }, 100);
  }

  private receive(raw: string): void {
    let msg: any;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    // Partial events only say that something moved; the full state says what.
    if (['track_changed', 'playback_changed', 'position_sync', 'device_changed'].includes(msg.type)) return this.requestState();
    if (msg.type === 'auth_state' && !msg.logged_in) return this.hide('lucid is not signed in');
    if (msg.type !== 'playback_state') return;
    if (msg.status === 'paused') return this.hide('Paused');
    if (msg.status === 'idle') return this.hide('Nothing playing');
    const next = readPlaybackState(msg);
    if (!next) return this.hide('Nothing to show');
    if (msg.status !== 'playing') return; // buffering: keep what is up
    const prev = this.song;
    this.song = next;
    if (!prev || prev.uri !== next.uri) this.changedAt = Date.now();
    if (this.linesFor !== next.uri) void this.load(next);
    this.tick();
  }

  private async load(song: Playing): Promise<void> {
    this.linesFor = song.uri;
    this.lines = [];
    if (!this.o.lyricsOn()) {
      this.linesFor = '';
      return;
    }
    try {
      const lines = await (this.o.lyrics ?? fetchLyrics)(song);
      if (this.linesFor === song.uri) this.lines = lines;
    } catch (e) {
      console.error('[lucid] lyrics', e);
    }
  }

  private hide(why: string): void {
    this.song = null;
    if (this.sent) {
      this.sent = null;
      this.o.onCard(null);
    }
    this.say(why, null);
  }

  private tick(): void {
    const song = this.song;
    if (!song) return;
    const now = Date.now();
    if (this.o.lyricsOn() && this.linesFor !== song.uri) void this.load(song);
    const lines = this.o.lyricsOn() ? this.lines : [];

    const card: Card = {
      uri: song.uri,
      title: song.title,
      artist: song.artists.join(', '),
      album: song.album,
      cover: song.cover,
      lyric: lines.length ? lyricAt(lines, now - song.start, this.gapMs) : '',
      start: Math.round(song.start),
      end: Math.round(song.start + song.durationMs),
    };
    this.say(`Showing ${song.title}`);

    const last = this.sent;
    const newSongOrSeek = !last || last.uri !== card.uri || Math.abs(last.start - card.start) > 2_000;
    if (!newSongOrSeek && last.lyric === card.lyric) return;
    // Let a run of skips settle, and give the lyrics a moment to arrive.
    const settle = lines.length || !this.o.lyricsOn() ? this.settleMs : this.settleMs * 2;
    if (now - this.changedAt < settle) return;

    this.sends = this.sends.filter((t) => now - t < this.windowMs);
    if (this.sends.length >= 2) return;
    if (!newSongOrSeek) {
      // Lyric lines are spaced out, and stop near the end so the next song has a free slot.
      if (now - (this.sends.at(-1) ?? 0) < this.gapMs) return;
      if (card.end - now < this.gapMs) return;
    }
    this.sends.push(now);
    this.sent = card;
    this.o.onCard(card);
    this.say(`Showing ${song.title}`, card);
  }
}
