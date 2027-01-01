import { Tray, Menu, nativeImage, Rectangle } from 'electron';
import path from 'node:path';
import { getData } from './store';

export interface TrayHandlers {
  onToggle: () => void;
  onClear: () => void;
  onToggleLucid: (on: boolean) => void;
  onApplyPreset: (name: string) => void;
  onQuit: () => void;
}

let tray: Tray | null = null;
let handlers: TrayHandlers;

const iconPath = (name: string) => path.join(__dirname, 'assets', name);

function makeIcon(active: boolean): Electron.NativeImage {
  const img = nativeImage.createFromPath(iconPath(active ? 'tray-active.png' : 'tray-idle.png'));
  img.setTemplateImage(false); // keep our own colours (grey vs blurple) on every platform
  return img;
}

export function createTray(h: TrayHandlers): void {
  handlers = h;
  tray = new Tray(makeIcon(false));
  tray.setToolTip('Presence');
  tray.on('click', () => handlers.onToggle());
  tray.on('right-click', () => showMenu());
}

function showMenu(): void {
  if (!tray) return;
  const data = getData();
  const names = Object.keys(data.presets);
  const presetItems: Electron.MenuItemConstructorOptions[] = names.length
    ? names.map((name) => ({ label: name.replace(/&/g, '&&'), click: () => handlers.onApplyPreset(name) }))
    : [{ label: 'No presets saved', enabled: false }];

  const menu = Menu.buildFromTemplate([
    { label: data.active || data.settings.lucid ? '●  Activity active' : '○  No activity', enabled: false },
    { label: 'Show lucid', type: 'checkbox', checked: data.settings.lucid, click: (item) => handlers.onToggleLucid(item.checked) },
    { type: 'separator' },
    { label: 'Presets', submenu: presetItems },
    { label: 'Clear Activity', click: () => handlers.onClear() },
    { type: 'separator' },
    { label: 'Open Editor', click: () => handlers.onToggle() },
    { label: 'Quit', click: () => handlers.onQuit() },
  ]);
  tray.popUpContextMenu(menu);
}

export function updateTrayState(active: boolean): void {
  tray?.setImage(makeIcon(active));
}

export function getTrayBounds(): Rectangle | undefined {
  return tray?.getBounds();
}
