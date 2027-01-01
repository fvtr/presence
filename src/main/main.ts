import { app, ipcMain, Menu, session, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { IPC } from '../shared/ipc';
import { PORTAL_URL, cleanConfig, cleanName, cleanSettings } from '../shared/check';
import { PresenceConfig, Settings, StatusPayload } from '../shared/types';
import {
  initStore,
  getData,
  setLast,
  setSettings,
  savePreset as storeSavePreset,
  deletePreset as storeDeletePreset,
} from './store';
import { NO_ID, initRpc, setClientId, setActivity, clearActivity, restart } from './rpc';
import { buildActivity, songActivity } from './activity';
import { createTray, updateTrayState } from './tray';
import { Lucid } from './lucid';
import { createPanel, togglePanel, showPanel, hidePanel, holdPanel, getPanel } from './panel';

/** Starts with empty settings, shows nothing and quits by itself. */
const SMOKE = !!process.env.SMOKE_TEST;
if (SMOKE) app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'presence-smoke-')));

let lastStatus: StatusPayload = { state: 'disconnected' };

const written = () => buildActivity(getData().lastConfig, getData().settings.appName);

const lucid = new Lucid({
  lyricsOn: () => getData().settings.lucidLyrics,
  onCard: (card) => {
    void (card ? setActivity(songActivity(card, getData().lastConfig, getData().settings.appName)) : clearActivity());
    updateTrayState(!!card);
  },
  onStatus: (s) => getPanel()?.webContents.send(IPC.lucid, s),
});

/** Switches between the song card and the written activity. */
async function setLucid(on: boolean): Promise<void> {
  if (on) {
    await clearActivity();
    updateTrayState(false);
    lucid.start();
    return;
  }
  lucid.stop();
  if (getData().active) await setActivity(written());
  else await clearActivity();
  updateTrayState(getData().active);
}

function sendStatus(): void {
  getPanel()?.webContents.send(IPC.status, lastStatus);
}

function sendDataChanged(): void {
  getPanel()?.webContents.send(IPC.dataChanged, getData());
}

async function applyConfig(cfg: PresenceConfig): Promise<void> {
  setLast(cfg, true);
  // While lucid is on, Apply saves the buttons and small image for the song card.
  if (!getData().settings.lucid) {
    await setActivity(written());
    updateTrayState(true);
  }
  sendDataChanged();
}

async function clearAll(): Promise<void> {
  setLast(getData().lastConfig, false);
  if (getData().settings.lucid) {
    setSettings({ lucid: false });
    lucid.stop();
  }
  await clearActivity();
  updateTrayState(false);
  sendDataChanged();
}

function applyLoginItem(enabled: boolean): void {
  // Run from source this would register the bare Electron program.
  if (!app.isPackaged || SMOKE) return;
  try {
    app.setLoginItemSettings({ openAtLogin: enabled });
  } catch (e) {
    console.error('[main] login item', e);
  }
}

async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const prev = getData().settings;
  const next = setSettings(patch);
  if (next.clientId !== prev.clientId) {
    holdPanel(false);
    setClientId(next.clientId);
  }
  if (next.launchAtLogin !== prev.launchAtLogin) applyLoginItem(next.launchAtLogin);
  if (next.lucid !== prev.lucid) await setLucid(next.lucid);
  sendDataChanged();
  return next;
}

/** Answers the app's own page only, and never trusts the shape of what it sends. */
function handle(channel: string, fn: (...args: unknown[]) => unknown): void {
  ipcMain.handle(channel, (e, ...args: unknown[]) => {
    const own = e.sender === getPanel()?.webContents && e.senderFrame?.parent === null && e.senderFrame.url.startsWith('file:');
    if (!own) throw new Error('not allowed');
    return fn(...args);
  });
}

function registerIpc(): void {
  handle(IPC.getData, () => ({ data: getData(), status: lastStatus, lucid: lucid.lastStatus }));
  handle(IPC.apply, (cfg) => applyConfig(cleanConfig(cfg)));
  handle(IPC.clear, () => clearAll());
  handle(IPC.saveLast, (cfg) => setLast(cleanConfig(cfg), getData().active));
  handle(IPC.savePreset, (rawName, cfg) => {
    const name = cleanName(rawName);
    if (!name) return;
    storeSavePreset(name, cleanConfig(cfg));
    sendDataChanged();
  });
  handle(IPC.deletePreset, (name) => {
    storeDeletePreset(String(name));
    sendDataChanged();
  });
  handle(IPC.loadPreset, (name) => getData().presets[String(name)] ?? null);
  handle(IPC.updateSettings, (patch) => updateSettings(cleanSettings(patch)));
  handle(IPC.hidePanel, () => hidePanel());
  handle(IPC.reconnect, () => restart());
  handle(IPC.openPortal, () => {
    holdPanel(true);
    return shell.openExternal(PORTAL_URL);
  });
}

/** The page is the app's own file. It goes nowhere else, opens nothing and gets no permissions. */
function lockDown(): void {
  app.on('web-contents-created', (_e, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (e) => e.preventDefault());
    contents.on('will-frame-navigate', (e) => e.preventDefault());
    contents.on('will-attach-webview', (e) => e.preventDefault());
  });
  const s = session.defaultSession;
  s.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  s.setPermissionCheckHandler(() => false);
  s.setSpellCheckerEnabled(false);
  s.on('will-download', (e) => e.preventDefault());
  // No reload, zoom or developer tools by shortcut. macOS needs a menu for copy and paste.
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null);
}

app.enableSandbox();

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showPanel());

  app.whenReady().then(async () => {
    if (process.platform === 'darwin') app.dock?.hide();
    lockDown();

    const data = initStore(path.join(app.getPath('userData'), 'presence-data.json'));
    lastStatus = { state: 'disconnected', error: data.settings.clientId ? undefined : NO_ID };

    initRpc((s) => {
      lastStatus = s;
      sendStatus();
    });

    createTray({
      onToggle: () => togglePanel(),
      onClear: () => void clearAll(),
      onToggleLucid: (on) => {
        setSettings({ lucid: on });
        void setLucid(on).then(sendDataChanged);
      },
      onApplyPreset: (name) => {
        const p = getData().presets[name];
        if (!p) return;
        void applyConfig(p);
        getPanel()?.webContents.send(IPC.showConfig, p);
      },
      onQuit: () => app.quit(),
    });
    registerIpc();
    const panel = createPanel();
    // Nothing works without an Application ID, so the first start doesn't hide in the tray.
    if (!data.settings.clientId && !SMOKE) panel.webContents.once('did-finish-load', () => showPanel());

    applyLoginItem(data.settings.launchAtLogin);

    if (data.settings.clientId) setClientId(data.settings.clientId);

    if (data.settings.lucid) {
      updateTrayState(false);
      lucid.start();
    } else if (data.active && data.settings.clientId) {
      // queued in rpc; applied as soon as the client reports ready
      await setActivity(written());
      updateTrayState(true);
    } else {
      updateTrayState(false);
    }

    if (SMOKE) setTimeout(() => app.quit(), 2500);
  });
}

// Stay resident in the tray; never quit just because the panel is hidden.
app.on('window-all-closed', () => {
  /* no-op */
});
