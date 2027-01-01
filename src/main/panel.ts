import { BrowserWindow, screen, app } from 'electron';
import path from 'node:path';
import { getTrayBounds } from './tray';

const WIDTH = 380;
const MAX_HEIGHT = 660;
const GAP = 6;

let win: BrowserWindow | null = null;
let quitting = false;
/** Set while the user fetches the Application ID in the browser, so that the field to paste it into stays. */
let hold = false;

app.on('before-quit', () => {
  quitting = true;
});

export function createPanel(): BrowserWindow {
  win = new BrowserWindow({
    width: WIDTH,
    height: MAX_HEIGHT,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    transparent: true,
    hasShadow: true,
    skipTaskbar: true,
    fullscreenable: false,
    maximizable: false,
    minimizable: false,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false, // would download dictionaries
    },
  });

  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, 'index.html'));

  win.on('blur', () => {
    // Small delay so opening a native <select> popup (which can transiently
    // blur) doesn't slam the panel shut mid-interaction.
    setTimeout(() => {
      if (win && !hold && !win.isDestroyed() && !win.isFocused() && !win.webContents.isDevToolsFocused()) {
        win.hide();
      }
    }, 120);
  });

  // Ctrl+W and Alt+F4 hide the panel. Only Quit in the tray menu ends the app.
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    hidePanel();
  });

  return win;
}

function reposition(): void {
  if (!win) return;
  const bounds = getTrayBounds();
  const display = bounds && bounds.width ? screen.getDisplayMatching(bounds) : screen.getPrimaryDisplay();
  const wa = display.workArea;
  const [w, h] = win.getSize();

  let x: number;
  let y: number;
  if (bounds && bounds.width) {
    x = Math.round(bounds.x + bounds.width / 2 - w / 2);
    // Below the icon on a top menu bar (macOS), above it on a bottom taskbar (Windows).
    const trayIsBottom = bounds.y > wa.y + wa.height / 2;
    y = trayIsBottom ? Math.round(bounds.y - h - GAP) : Math.round(bounds.y + bounds.height + GAP);
  } else {
    x = wa.x + wa.width - w - 12;
    y = wa.y + 12;
  }

  x = Math.max(wa.x + 8, Math.min(x, wa.x + wa.width - w - 8));
  y = Math.max(wa.y + 8, Math.min(y, wa.y + wa.height - h - 8));
  win.setPosition(x, y, false);
}

export function showPanel(): void {
  if (!win) return;
  const bounds = getTrayBounds();
  const display = bounds && bounds.width ? screen.getDisplayMatching(bounds) : screen.getPrimaryDisplay();
  const height = Math.min(MAX_HEIGHT, display.workArea.height - 24);
  win.setSize(WIDTH, height, false);
  reposition();
  win.show();
  win.focus();
  if (process.platform === 'darwin') app.focus({ steal: true });
}

export function holdPanel(on: boolean): void {
  hold = on;
}

export function hidePanel(): void {
  hold = false;
  win?.hide();
}

export function togglePanel(): void {
  if (!win) return;
  if (win.isVisible()) hidePanel();
  else showPanel();
}

export function getPanel(): BrowserWindow | null {
  return win;
}
