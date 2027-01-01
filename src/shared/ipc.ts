export const IPC = {
  // renderer -> main (invoke)
  getData: 'get-data',
  apply: 'apply',
  clear: 'clear',
  saveLast: 'save-last',
  savePreset: 'save-preset',
  deletePreset: 'delete-preset',
  loadPreset: 'load-preset',
  updateSettings: 'update-settings',
  hidePanel: 'hide-panel',
  reconnect: 'reconnect',
  openPortal: 'open-portal',
  // main -> renderer (send)
  status: 'status',
  lucid: 'lucid',
  dataChanged: 'data-changed',
  showConfig: 'show-config',
} as const;
