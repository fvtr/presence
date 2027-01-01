import type { AppData, PresenceConfig, Settings, StatusPayload, LucidView } from '../shared/types';
import { imageKey, isAppId, isHttps, isLink } from '../shared/check';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const el = {
  connDot: $('connDot'),
  connText: $('connText'),
  settingsBtn: $<HTMLButtonElement>('settingsBtn'),
  formSection: $('formSection'),
  settingsSection: $('settingsSection'),

  // preview
  pvTag: $('pvTag'),
  pvName: $('pvName'),
  pvLarge: $<HTMLImageElement>('pvLarge'),
  pvSmall: $<HTMLImageElement>('pvSmall'),
  pvDetails: $('pvDetails'),
  pvState: $('pvState'),
  pvTime: $('pvTime'),
  pvButtons: $('pvButtons'),

  // form
  activityType: $<HTMLSelectElement>('activityType'),
  details: $<HTMLInputElement>('details'),
  state: $<HTMLInputElement>('state'),
  largeImage: $<HTMLInputElement>('largeImage'),
  largeText: $<HTMLInputElement>('largeText'),
  smallImage: $<HTMLInputElement>('smallImage'),
  smallText: $<HTMLInputElement>('smallText'),
  tsMode: $<HTMLSelectElement>('tsMode'),
  elapsedRow: $('elapsedRow'),
  elapsedInfo: $('elapsedInfo'),
  startNow: $<HTMLButtonElement>('startNow'),
  countdownRow: $('countdownRow'),
  tsDuration: $<HTMLInputElement>('tsDuration'),
  partySize: $<HTMLInputElement>('partySize'),
  partyMax: $<HTMLInputElement>('partyMax'),
  btn1label: $<HTMLInputElement>('btn1label'),
  btn1url: $<HTMLInputElement>('btn1url'),
  btn2label: $<HTMLInputElement>('btn2label'),
  btn2url: $<HTMLInputElement>('btn2url'),

  // settings
  clientId: $<HTMLInputElement>('clientId'),
  idHint: $('idHint'),
  portalBtn: $<HTMLButtonElement>('portalBtn'),
  appName: $<HTMLInputElement>('appName'),
  launchAtLogin: $<HTMLInputElement>('launchAtLogin'),
  reconnectBtn: $<HTMLButtonElement>('reconnectBtn'),

  lucidOn: $<HTMLInputElement>('lucidOn'),
  lucidLyrics: $<HTMLInputElement>('lucidLyrics'),
  lucidLyricsRow: $('lucidLyricsRow'),
  lucidText: $('lucidText'),

  // presets
  presetName: $<HTMLInputElement>('presetName'),
  savePreset: $<HTMLButtonElement>('savePreset'),
  presetList: $<HTMLSelectElement>('presetList'),
  deletePreset: $<HTMLButtonElement>('deletePreset'),

  // actions
  applyBtn: $<HTMLButtonElement>('applyBtn'),
  clearBtn: $<HTMLButtonElement>('clearBtn'),
};

const segments = [...document.querySelectorAll<HTMLButtonElement>('.seg button')];

/** The first-run nudge: only on the editor, only while no Application ID is saved. */
function syncSetup(): void {
  $('setupBanner').hidden = !!data.settings.clientId || !el.settingsSection.hidden;
}

/** Saves what is in the Application ID field, or says why it can't be one. */
function saveId(): void {
  const id = el.clientId.value.trim();
  const ok = !id || isAppId(id);
  markId(ok);
  if (ok && id !== data.settings.clientId) void window.api.updateSettings({ clientId: id });
}

function markId(ok: boolean): void {
  el.idHint.hidden = ok;
  el.clientId.setAttribute('aria-invalid', String(!ok));
}

let data: AppData;
let statusAppName = '';
let lucid: LucidView = { text: '', card: null };
let elapsedStart: number | undefined; // explicit "start now" moment
let previewAnchor = Date.now(); // reset when config changes, drives the live timer
let saveTimer: number | undefined;

const VERBS: Record<PresenceConfig['activityType'], string> = {
  playing: 'Playing',
  listening: 'Listening to',
  watching: 'Watching',
  competing: 'Competing in',
};
const num = (v: string): number | undefined => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : undefined;
};

// ---------- form <-> config ----------
function readForm(): PresenceConfig {
  const durMin = num(el.tsDuration.value);
  return {
    activityType: el.activityType.value as PresenceConfig['activityType'],
    details: el.details.value.trim(),
    state: el.state.value.trim(),
    largeImage: el.largeImage.value.trim(),
    largeText: el.largeText.value.trim(),
    smallImage: el.smallImage.value.trim(),
    smallText: el.smallText.value.trim(),
    timestamp: {
      mode: el.tsMode.value as PresenceConfig['timestamp']['mode'],
      start: elapsedStart,
      durationSeconds: durMin && durMin > 0 ? durMin * 60 : undefined,
    },
    party: { size: num(el.partySize.value), max: num(el.partyMax.value) },
    buttons: [
      { label: el.btn1label.value.trim(), url: el.btn1url.value.trim() },
      { label: el.btn2label.value.trim(), url: el.btn2url.value.trim() },
    ].filter((b) => b.label || b.url),
  };
}

function writeForm(cfg: PresenceConfig): void {
  el.activityType.value = cfg.activityType;
  el.details.value = cfg.details;
  el.state.value = cfg.state;
  el.largeImage.value = cfg.largeImage;
  el.largeText.value = cfg.largeText;
  el.smallImage.value = cfg.smallImage;
  el.smallText.value = cfg.smallText;
  elapsedStart = cfg.timestamp.start;
  el.tsMode.value = cfg.timestamp.mode;
  el.tsDuration.value = String(Math.max(1, Math.round((cfg.timestamp.durationSeconds ?? 1800) / 60)));
  el.partySize.value = cfg.party.size ? String(cfg.party.size) : '';
  el.partyMax.value = cfg.party.max ? String(cfg.party.max) : '';
  el.btn1label.value = cfg.buttons[0]?.label ?? '';
  el.btn1url.value = cfg.buttons[0]?.url ?? '';
  el.btn2label.value = cfg.buttons[1]?.label ?? '';
  el.btn2url.value = cfg.buttons[1]?.url ?? '';
  previewAnchor = Date.now();
  syncTimestampRows();
  updatePreview();
}

// ---------- preview ----------
function fmt(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
}

function timeText(cfg: PresenceConfig): string {
  const now = Date.now();
  if (cfg.timestamp.mode === 'elapsed') {
    return `${fmt(now - (cfg.timestamp.start ?? previewAnchor))} elapsed`;
  }
  if (cfg.timestamp.mode === 'countdown' && cfg.timestamp.durationSeconds) {
    const end = previewAnchor + cfg.timestamp.durationSeconds * 1000;
    return `${fmt(end - now)} left`;
  }
  return '';
}

function setImg(img: HTMLImageElement, val: string): void {
  const next = isHttps(val.trim()) ? val.trim() : '';
  if (img.getAttribute('data-src') === next) return;
  img.setAttribute('data-src', next);
  if (next) {
    img.src = next;
    img.classList.remove('placeholder');
  } else {
    img.removeAttribute('src');
    img.classList.add('placeholder');
  }
}

function updatePreview(): void {
  const cfg = readForm();
  $('imageHint').hidden = [cfg.largeImage, cfg.smallImage].every((v) => !v || !!imageKey(v));
  $('linkHint').hidden = cfg.buttons.every((b) => !b.url || isLink(b.url));
  $('pvLyric').textContent = '';
  el.pvTag.textContent = VERBS[cfg.activityType];
  segments.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === cfg.activityType)));
  el.pvName.textContent = el.appName.value.trim() || statusAppName || 'Application';

  setImg(el.pvLarge, cfg.largeImage);
  el.pvLarge.title = cfg.largeText;

  if (cfg.smallImage) {
    setImg(el.pvSmall, cfg.smallImage);
    el.pvSmall.hidden = false;
    el.pvSmall.title = cfg.smallText;
  } else {
    el.pvSmall.hidden = true;
  }

  el.pvDetails.textContent = cfg.details;
  let stateLine = cfg.state;
  if (cfg.party.size) stateLine += ` (${cfg.party.size}${cfg.party.max ? ` of ${cfg.party.max}` : ''})`;
  el.pvState.textContent = stateLine;
  el.pvTime.textContent = timeText(cfg);
  if (el.lucidOn.checked) showSong(cfg);

  el.pvButtons.replaceChildren(
    ...cfg.buttons
      .filter((b) => b.label)
      .slice(0, 2)
      .map((b) => {
        const d = document.createElement('div');
        d.className = 'rp-btn';
        d.textContent = b.label;
        return d;
      })
  );
}

/** While lucid is on, the preview shows the card Discord was last sent. */
function showSong(cfg: PresenceConfig): void {
  const card = lucid.card;
  el.pvTag.textContent = VERBS.listening;
  setImg(el.pvLarge, cfg.largeImage || card?.cover || '');
  el.pvLarge.title = card?.lyric || cfg.largeText;
  el.pvDetails.textContent = card ? card.title : 'No song';
  el.pvState.textContent = card?.artist ?? '';
  el.pvTime.textContent = songTime();
  $('pvLyric').textContent = card ? card.lyric || cfg.largeText : '';
  if (!cfg.smallImage) el.pvSmall.hidden = true;
}

function songTime(): string {
  const card = lucid.card;
  return card ? `${fmt(Math.min(Date.now(), card.end) - card.start)} / ${fmt(card.end - card.start)}` : '';
}

function tickTime(): void {
  el.pvTime.textContent = el.lucidOn.checked ? songTime() : timeText(readForm());
}

function syncTimestampRows(): void {
  const mode = el.tsMode.value;
  el.elapsedRow.hidden = mode !== 'elapsed';
  el.countdownRow.hidden = mode !== 'countdown';
  el.elapsedInfo.textContent = elapsedStart
    ? `since ${new Date(elapsedStart).toLocaleTimeString()}`
    : 'counts up from apply time';
}

// ---------- persistence of editor state ----------
function queueSave(): void {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void window.api.saveLast(readForm()), 400);
}

function onFormInput(): void {
  updatePreview();
  queueSave();
}

// ---------- presets ----------
function refreshPresetList(): void {
  const current = el.presetList.value;
  const names = Object.keys(data.presets).sort();
  el.presetList.replaceChildren(new Option('Load preset…', ''), ...names.map((n) => new Option(n, n)));
  if (names.includes(current)) el.presetList.value = current;
}

// ---------- settings ----------
function writeSettings(s: Settings): void {
  if (document.activeElement !== el.clientId && el.idHint.hidden) el.clientId.value = s.clientId;
  if (document.activeElement !== el.appName) el.appName.value = s.appName;
  el.launchAtLogin.checked = s.launchAtLogin;
  el.lucidOn.checked = s.lucid;
  el.lucidLyrics.checked = s.lucidLyrics;
  el.lucidLyricsRow.hidden = !s.lucid;
  el.formSection.classList.toggle('lucid-on', s.lucid);
  showLucidText();
  updatePreview();
  syncSetup();
}

function showLucidText(): void {
  el.lucidText.textContent = lucid.text;
  el.lucidText.hidden = !el.lucidOn.checked || !lucid.text;
}

// ---------- status ----------
function applyStatus(s: StatusPayload): void {
  if (s.appName) statusAppName = s.appName;
  el.connDot.className = `dot ${s.state}`;
  el.connText.title = s.error ?? '';
  el.connText.textContent =
    s.state === 'connected'
      ? s.error
        ? 'Connected · Discord refused this activity'
        : s.userTag
        ? `Connected · ${s.userTag}`
        : 'Connected'
      : s.state === 'connecting'
        ? 'Connecting…'
        : s.error
          ? `Disconnected · ${s.error}`
          : 'Disconnected';
  updatePreview();
}

// ---------- wiring ----------
function wire(): void {
  const inputs = [
    el.details,
    el.state,
    el.largeImage,
    el.largeText,
    el.smallImage,
    el.smallText,
    el.tsDuration,
    el.partySize,
    el.partyMax,
    el.btn1label,
    el.btn1url,
    el.btn2label,
    el.btn2url,
  ];
  inputs.forEach((i) => i.addEventListener('input', onFormInput));

  el.activityType.addEventListener('change', onFormInput);
  el.tsMode.addEventListener('change', () => {
    syncTimestampRows();
    previewAnchor = Date.now();
    onFormInput();
  });
  el.startNow.addEventListener('click', () => {
    elapsedStart = Date.now();
    syncTimestampRows();
    onFormInput();
  });

  const showSettings = (on: boolean) => {
    el.settingsSection.hidden = !on;
    el.formSection.hidden = on;
    el.settingsBtn.setAttribute('aria-pressed', String(on));
    syncSetup();
    el.settingsBtn.title = on ? 'Back' : 'Settings';
  };
  const askForId = () => {
    showSettings(true);
    el.clientId.focus();
  };
  el.settingsBtn.addEventListener('click', () => showSettings(el.settingsSection.hidden));
  $('setupBanner').addEventListener('click', askForId);
  segments.forEach((b) =>
    b.addEventListener('click', () => {
      el.activityType.value = b.dataset.type ?? 'playing';
      onFormInput();
    })
  );

  el.clientId.addEventListener('change', saveId);
  el.clientId.addEventListener('input', (e) => {
    const id = el.clientId.value.trim();
    // A pasted id counts at once. A typed one is checked when the field is left or with Enter.
    if ((e as InputEvent).inputType === 'insertFromPaste') saveId();
    else if (!id || isAppId(id)) markId(true);
  });
  el.portalBtn.addEventListener('click', () => {
    void window.api.openPortal();
    el.clientId.focus();
  });
  el.appName.addEventListener('input', () => {
    updatePreview();
    void window.api.updateSettings({ appName: el.appName.value.trim() });
  });
  el.launchAtLogin.addEventListener('change', () =>
    void window.api.updateSettings({ launchAtLogin: el.launchAtLogin.checked })
  );
  el.lucidOn.addEventListener('change', () => void window.api.updateSettings({ lucid: el.lucidOn.checked }));
  el.lucidLyrics.addEventListener('change', () => void window.api.updateSettings({ lucidLyrics: el.lucidLyrics.checked }));
  el.reconnectBtn.addEventListener('click', () => void window.api.reconnect());

  el.applyBtn.addEventListener('click', () => {
    void window.api.apply(readForm());
    if (!data.settings.clientId) askForId();
  });
  el.clearBtn.addEventListener('click', () => void window.api.clear());

  el.savePreset.addEventListener('click', () => {
    const name = el.presetName.value.trim();
    if (!name) return;
    void window.api.savePreset(name, readForm());
    el.presetName.value = '';
  });
  el.presetList.addEventListener('change', async () => {
    const name = el.presetList.value;
    if (!name) return;
    const cfg = await window.api.loadPreset(name);
    if (cfg) {
      writeForm(cfg);
      queueSave();
    }
  });
  el.deletePreset.addEventListener('click', () => {
    const name = el.presetList.value;
    if (name) void window.api.deletePreset(name);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') void window.api.hidePanel();
  });
}

async function init(): Promise<void> {
  const { data: d, status, lucid: l } = await window.api.getData();
  data = d;
  lucid = l;
  writeForm(d.lastConfig);
  writeSettings(d.settings);
  refreshPresetList();
  applyStatus(status);
  wire();

  window.api.onStatus(applyStatus);
  window.api.onLucid((l2) => {
    lucid = l2;
    showLucidText();
    updatePreview();
  });
  window.api.onDataChanged((d2) => {
    data = d2;
    refreshPresetList();
    writeSettings(d2.settings);
  });

  // A preset picked in the tray menu
  window.api.onShowConfig((cfg) => {
    window.clearTimeout(saveTimer);
    writeForm(cfg);
  });

  window.setInterval(tickTime, 1000);
}

void init();
