import fs from 'node:fs';
import { cleanData } from '../shared/check';
import { AppData, PresenceConfig, Settings, defaultData } from '../shared/types';

let data: AppData = defaultData();
let filePath = '';

export function initStore(file: string): AppData {
  filePath = file;
  let raw: string | null = null;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch {
    /* first start */
  }
  try {
    data = cleanData(raw === null ? null : JSON.parse(raw));
  } catch {
    // Damaged: keep it next to the new one, somebody may want their presets back.
    try {
      fs.copyFileSync(filePath, filePath.replace(/\.json$/, '.broken.json'));
    } catch (e) {
      console.error('[store] backup failed', e);
    }
    data = cleanData(null);
  }
  if (raw === null) persist();
  return data;
}

/** Written next to the file first, so that a crash can't leave half of it. */
function persist(): void {
  try {
    fs.writeFileSync(`${filePath}.tmp`, JSON.stringify(data, null, 2));
    fs.renameSync(`${filePath}.tmp`, filePath);
  } catch (e) {
    console.error('[store] persist failed', e);
  }
}

export function getData(): AppData {
  return data;
}

export function setLast(cfg: PresenceConfig, active: boolean): void {
  data.lastConfig = cfg;
  data.active = active;
  persist();
}

export function setSettings(patch: Partial<Settings>): Settings {
  data.settings = { ...data.settings, ...patch };
  persist();
  return data.settings;
}

export function savePreset(name: string, cfg: PresenceConfig): void {
  data.presets[name] = cfg;
  persist();
}

export function deletePreset(name: string): void {
  delete data.presets[name];
  persist();
}
