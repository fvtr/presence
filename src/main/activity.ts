/** Turns what was typed, or the song lucid plays, into what Discord gets. */
import { imageKey, isLink } from '../shared/check';
import type { PresenceConfig } from '../shared/types';
import type { Card } from './lucid';

type Activity = Record<string, unknown>;

const TYPE_MAP: Record<PresenceConfig['activityType'], number> = {
  playing: 0,
  listening: 2,
  watching: 3,
  competing: 5,
};

/** Discord rejects one-character lines and anything over 128. */
export const fit = (s: string): string =>
  s.length > 128 ? `${s.slice(0, 127).replace(/[\uD800-\uDBFF]$/, '')}…` : s.padEnd(2, '\u2800');

export function buildActivity(cfg: PresenceConfig, appName: string, now = Date.now()): Activity {
  const a: Activity = { type: TYPE_MAP[cfg.activityType] ?? 0 };
  const name = appName.trim();
  if (name) a.name = name;
  if (cfg.details) a.details = fit(cfg.details);
  if (cfg.state) a.state = fit(cfg.state);
  const large = imageKey(cfg.largeImage);
  const small = imageKey(cfg.smallImage);
  if (large) a.largeImageKey = large;
  if (cfg.largeText) a.largeImageText = fit(cfg.largeText);
  if (small) a.smallImageKey = small;
  if (cfg.smallText) a.smallImageText = fit(cfg.smallText);

  if (cfg.timestamp.mode === 'elapsed') {
    a.startTimestamp = new Date(cfg.timestamp.start ?? now);
  } else if (cfg.timestamp.mode === 'countdown' && cfg.timestamp.durationSeconds) {
    a.startTimestamp = new Date(now);
    a.endTimestamp = new Date(now + cfg.timestamp.durationSeconds * 1000);
  }

  if (cfg.party.size && cfg.party.size > 0) {
    a.partySize = cfg.party.size;
    a.partyMax = cfg.party.max && cfg.party.max >= cfg.party.size ? cfg.party.max : cfg.party.size;
  }

  const buttons = cfg.buttons.filter((b) => b.label.trim() && isLink(b.url)).slice(0, 2);
  if (buttons.length) a.buttons = buttons;

  return a;
}

/** The song card. Images, the third line and buttons still come from the editor. */
export function songActivity(card: Card, own: PresenceConfig, appName: string): Activity {
  const a = buildActivity(own, appName);
  for (const k of ['state', 'largeImageText', 'startTimestamp', 'endTimestamp', 'partySize', 'partyMax']) delete a[k];
  a.type = TYPE_MAP.listening;
  a.details = fit(card.title);
  if (card.artist) a.state = fit(card.artist);
  // Your own picture wins over the album cover.
  if (!a.largeImageKey && card.cover) a.largeImageKey = card.cover;
  const third = card.lyric || own.largeText;
  if (third) a.largeImageText = fit(third);
  a.startTimestamp = new Date(card.start);
  a.endTimestamp = new Date(card.end);
  return a;
}
