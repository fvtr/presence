export type ActivityType = 'playing' | 'listening' | 'watching' | 'competing';
export type TimestampMode = 'none' | 'elapsed' | 'countdown';
export type ConnectionState = 'connected' | 'connecting' | 'disconnected';

export interface PresenceButton {
  label: string;
  url: string;
}

export interface PresenceConfig {
  activityType: ActivityType;
  details: string;
  state: string;
  largeImage: string;
  largeText: string;
  smallImage: string;
  smallText: string;
  timestamp: {
    mode: TimestampMode;
    /** absolute ms for a fixed "elapsed since" start; undefined = now at apply time */
    start?: number;
    /** duration in seconds for a countdown */
    durationSeconds?: number;
  };
  party: {
    size?: number;
    max?: number;
  };
  buttons: PresenceButton[];
}

export interface Settings {
  clientId: string;
  /** shown instead of the application's own name, and in the preview */
  appName: string;
  launchAtLogin: boolean;
  /** show what lucid is playing instead of the written activity */
  lucid: boolean;
  lucidLyrics: boolean;
}

export interface AppData {
  settings: Settings;
  lastConfig: PresenceConfig;
  /** whether a presence is currently applied (restored on restart) */
  active: boolean;
  presets: Record<string, PresenceConfig>;
}

export interface StatusPayload {
  state: ConnectionState;
  userTag?: string;
  /** application name resolved from Discord, if available */
  appName?: string;
  error?: string;
}

export interface LucidView {
  text: string;
  card: { title: string; artist: string; album: string; cover: string; lyric: string; start: number; end: number } | null;
}

export function defaultConfig(): PresenceConfig {
  return {
    activityType: 'playing',
    details: '',
    state: '',
    largeImage: '',
    largeText: '',
    smallImage: '',
    smallText: '',
    timestamp: { mode: 'none' },
    party: {},
    buttons: [],
  };
}

export function defaultSettings(): Settings {
  return { clientId: '', appName: '', launchAtLogin: false, lucid: false, lucidLyrics: false };
}

export function defaultData(): AppData {
  return { settings: defaultSettings(), lastConfig: defaultConfig(), active: false, presets: {} };
}
