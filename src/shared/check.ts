/** What the app accepts from the window, from the settings file and from other programs. */
import { ActivityType, AppData, PresenceConfig, Settings, TimestampMode, defaultConfig, defaultData } from './types';

export const PORTAL_URL = 'https://discord.com/developers/applications';

export const isAppId = (v: string): boolean => /^\d{17,20}$/.test(v);

function address(v: string, schemes: string[]): boolean {
  try {
    const u = new URL(v);
    return schemes.includes(u.protocol) && !!u.hostname;
  } catch {
    return false;
  }
}
export const isHttps = (v: string): boolean => /^https:\/\//i.test(v) && address(v, ['https:']);
/** Link buttons: Discord refuses the whole activity when one of them isn't a real address. */
export const isLink = (v: string): boolean => /^https?:\/\//i.test(v) && v.length <= 512 && address(v, ['https:', 'http:']);

/** An asset key, one of Discord's own prefixes or an https address. Any other address gives ''. */
export function imageKey(v: string): string {
  const key = v.trim();
  const scheme = /^([a-z][a-z\d+.-]*):/i.exec(key)?.[1].toLowerCase();
  if (!scheme || ['mp', 'spotify', 'twitch', 'youtube'].includes(scheme)) return key;
  return isHttps(key) ? key : '';
}

const TYPES: ActivityType[] = ['playing', 'listening', 'watching', 'competing'];
const MODES: TimestampMode[] = ['none', 'elapsed', 'countdown'];
const TEN_YEARS = 315_360_000;

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const whole = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= min ? Math.min(Math.floor(v), max) : undefined;

export function cleanConfig(input: unknown): PresenceConfig {
  const c = obj(input);
  const t = obj(c.timestamp);
  const p = obj(c.party);
  const base = defaultConfig();
  return {
    activityType: TYPES.find((x) => x === c.activityType) ?? base.activityType,
    details: text(c.details, 128),
    state: text(c.state, 128),
    largeImage: text(c.largeImage, 2048),
    largeText: text(c.largeText, 128),
    smallImage: text(c.smallImage, 2048),
    smallText: text(c.smallText, 128),
    timestamp: {
      mode: MODES.find((x) => x === t.mode) ?? base.timestamp.mode,
      start: whole(t.start, 0, 8.64e15),
      durationSeconds: whole(t.durationSeconds, 1, TEN_YEARS),
    },
    party: { size: whole(p.size, 0, 2 ** 31 - 1), max: whole(p.max, 0, 2 ** 31 - 1) },
    buttons: (Array.isArray(c.buttons) ? c.buttons : []).slice(0, 2).map((b) => ({ label: text(obj(b).label, 32), url: text(obj(b).url, 2048) })),
  };
}

/** Only known settings of the right kind. An Application ID that can't be one is left out. */
export function cleanSettings(input: unknown): Partial<Settings> {
  const s = obj(input);
  const out: Partial<Settings> = {};
  if (typeof s.clientId === 'string') {
    const id = s.clientId.trim();
    if (!id || isAppId(id)) out.clientId = id;
  }
  if (typeof s.appName === 'string') out.appName = s.appName.slice(0, 128);
  for (const k of ['launchAtLogin', 'lucid', 'lucidLyrics'] as const) {
    const v = s[k];
    if (typeof v === 'boolean') out[k] = v;
  }
  return out;
}

export const cleanName = (v: unknown): string => text(v, 200).trim();

/** The settings file of any version so far. */
export function cleanData(input: unknown): AppData {
  const d = obj(input);
  const base = defaultData();
  // No prototype, so that a preset can have any name.
  const presets: AppData['presets'] = Object.create(null);
  for (const [name, cfg] of Object.entries(obj(d.presets))) presets[name] = cleanConfig(cfg);
  return {
    settings: { ...base.settings, ...cleanSettings(d.settings) },
    lastConfig: cleanConfig(d.lastConfig),
    active: d.active === true,
    presets,
  };
}
