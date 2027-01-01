import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/ipc';
import type { AppData, PresenceConfig, Settings, StatusPayload, LucidView } from '../shared/types';

const api = {
  getData: (): Promise<{ data: AppData; status: StatusPayload; lucid: LucidView }> => ipcRenderer.invoke(IPC.getData),
  apply: (cfg: PresenceConfig): Promise<void> => ipcRenderer.invoke(IPC.apply, cfg),
  clear: (): Promise<void> => ipcRenderer.invoke(IPC.clear),
  saveLast: (cfg: PresenceConfig): Promise<void> => ipcRenderer.invoke(IPC.saveLast, cfg),
  savePreset: (name: string, cfg: PresenceConfig): Promise<void> => ipcRenderer.invoke(IPC.savePreset, name, cfg),
  deletePreset: (name: string): Promise<void> => ipcRenderer.invoke(IPC.deletePreset, name),
  loadPreset: (name: string): Promise<PresenceConfig | null> => ipcRenderer.invoke(IPC.loadPreset, name),
  updateSettings: (patch: Partial<Settings>): Promise<Settings> => ipcRenderer.invoke(IPC.updateSettings, patch),
  hidePanel: (): Promise<void> => ipcRenderer.invoke(IPC.hidePanel),
  reconnect: (): Promise<void> => ipcRenderer.invoke(IPC.reconnect),
  openPortal: (): Promise<void> => ipcRenderer.invoke(IPC.openPortal),
  onStatus: (cb: (s: StatusPayload) => void): (() => void) => {
    const listener = (_e: unknown, s: StatusPayload) => cb(s);
    ipcRenderer.on(IPC.status, listener);
    return () => ipcRenderer.removeListener(IPC.status, listener);
  },
  onLucid: (cb: (l: LucidView) => void): (() => void) => {
    const listener = (_e: unknown, l: LucidView) => cb(l);
    ipcRenderer.on(IPC.lucid, listener);
    return () => ipcRenderer.removeListener(IPC.lucid, listener);
  },
  onDataChanged: (cb: (d: AppData) => void): (() => void) => {
    const listener = (_e: unknown, d: AppData) => cb(d);
    ipcRenderer.on(IPC.dataChanged, listener);
    return () => ipcRenderer.removeListener(IPC.dataChanged, listener);
  },
  onShowConfig: (cb: (c: PresenceConfig) => void): (() => void) => {
    const listener = (_e: unknown, c: PresenceConfig) => cb(c);
    ipcRenderer.on(IPC.showConfig, listener);
    return () => ipcRenderer.removeListener(IPC.showConfig, listener);
  },
};

contextBridge.exposeInMainWorld('api', api);

export type Api = typeof api;
