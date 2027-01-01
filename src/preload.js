const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('titleBarAPI', {
  minimize: () => ipcRenderer.invoke('window:minimize'),
  maximize: () => ipcRenderer.invoke('window:maximize'),
  isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  onMaximizedChange: (callback) => {
    const listener = (_event, state) => callback(Boolean(state));
    ipcRenderer.on('window:maximizedChanged', listener);
    return () => ipcRenderer.removeListener('window:maximizedChanged', listener);
  },
  close: () => ipcRenderer.invoke('window:close'),
});

contextBridge.exposeInMainWorld('analytics', {
  trackEvent: () => Promise.resolve(false),
});

contextBridge.exposeInMainWorld('winApi', {
  openLink: (link) => ipcRenderer.invoke('winApi:openLink', link),
  showScreenshotFolder: (filePath) => ipcRenderer.invoke('winApi:showScreenshotFolder', filePath),
});

contextBridge.exposeInMainWorld('playerTools', {
  saveScreenshot: (payload) => ipcRenderer.invoke('player:saveScreenshot', payload),
  captureFrame: (payload) => ipcRenderer.invoke('player:captureFrame', payload),
  fetchImageDataUrl: (url) => ipcRenderer.invoke('player:fetchImageDataUrl', url),
  getSkipTimes: (payload) => ipcRenderer.invoke('player:getSkipTimes', payload),
});

contextBridge.exposeInMainWorld('appearance', {
  pickBackground: () => ipcRenderer.invoke('appearance:pickBackground'),
  loadBackground: () => ipcRenderer.invoke('appearance:loadBackground'),
  clearBackground: () => ipcRenderer.invoke('appearance:clearBackground'),
});

contextBridge.exposeInMainWorld('profileTools', {
  pickAvatarFile: () => ipcRenderer.invoke('profile:pickAvatarFile'),
  uploadAvatarData: (host, token, payload) => ipcRenderer.invoke('profile:uploadAvatarData', host, token, payload),
  deleteAvatar: (host, token) => ipcRenderer.invoke('profile:deleteAvatar', host, token),
});

contextBridge.exposeInMainWorld('updater', {
  getInfo: () => ipcRenderer.invoke('updater:getInfo'),
  check: () => ipcRenderer.invoke('updater:check'),
  downloadAndInstall: (url) => ipcRenderer.invoke('updater:downloadAndInstall', url),
  openReleases: () => ipcRenderer.invoke('updater:openReleases'),
  onProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('updater:progress', listener);
    return () => ipcRenderer.removeListener('updater:progress', listener);
  },
});

contextBridge.exposeInMainWorld('mobileSync', {
  getStatus: () => ipcRenderer.invoke('mobileSync:getStatus'),
  start: (port) => ipcRenderer.invoke('mobileSync:start', port),
  stop: () => ipcRenderer.invoke('mobileSync:stop'),
  setPositions: (positions) => ipcRenderer.invoke('mobileSync:setPositions', positions),
  onPositionsUpdated: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('mobileSync:positionsUpdated', listener);
    return () => ipcRenderer.removeListener('mobileSync:positionsUpdated', listener);
  },
});

contextBridge.exposeInMainWorld('mediaParser', {
  kodik: (url) => ipcRenderer.invoke('mediaParser:kodik', url),
  sibnet: (url) => ipcRenderer.invoke('mediaParser:sibnet', url),
  libria: (url) => ipcRenderer.invoke('mediaParser:libria', url),
});

contextBridge.exposeInMainWorld('libria', {
  catalog: (options) => ipcRenderer.invoke('libria:catalog', options),
  getRelease: (id) => ipcRenderer.invoke('libria:getRelease', id),
});

contextBridge.exposeInMainWorld('listImport', {
  fetchProfile: (source, input) => ipcRenderer.invoke('listImport:fetchProfile', source, input),
  pickFile: (defaultStatus) => ipcRenderer.invoke('listImport:pickFile', defaultStatus),
  parseText: (rawText, defaultStatus, fileName) => ipcRenderer.invoke('listImport:parseText', rawText, defaultStatus, fileName),
  saveReport: (lines) => ipcRenderer.invoke('listImport:saveReport', lines),
  enrichLib: (slug, libKind) => ipcRenderer.invoke('listImport:enrichLib', slug, libKind),
});

contextBridge.exposeInMainWorld('screenshotSearch', {
  pickFile: () => ipcRenderer.invoke('screenshotSearch:pickFile'),
  searchDataUrl: (dataUrl) => ipcRenderer.invoke('screenshotSearch:searchDataUrl', dataUrl),
  searchUrl: (url) => ipcRenderer.invoke('screenshotSearch:searchUrl', url),
});

contextBridge.exposeInMainWorld('elecWindow', {
  getSize: () => ipcRenderer.invoke('window:getSize'),
  exitFullscreen: () => ipcRenderer.invoke('window:leaveFullScreen'),
  enterFullscreen: () => ipcRenderer.invoke('window:enterFullScreen'),
  isFullscreen: () => ipcRenderer.invoke('window:isFullScreen'),
  setZoomFactor: (factor) => ipcRenderer.invoke('window:setZoomFactor', factor),
  onFullscreenChange: (callback) => {
    const listener = (_event, state) => callback(Boolean(state));
    ipcRenderer.on('window:fullscreenChanged', listener);
    return () => ipcRenderer.removeListener('window:fullscreenChanged', listener);
  },
});

contextBridge.exposeInMainWorld('anixartBridge', {
  logRequests: process.argv.includes('--anidesk-log-api'),
  request: (host, token, group, method, args) =>
    ipcRenderer.invoke('anixart:request', host, token, group, method, args),
});

contextBridge.exposeInMainWorld('prc', {
  getVersions: () => ipcRenderer.invoke('prc:getVersions'),
});

contextBridge.exposeInMainWorld('discordRPC', {
  setActivity: (activity) => ipcRenderer.invoke('discordRPC:setActivity', activity),
});

contextBridge.exposeInMainWorld('settings', {
  getAll: () => ipcRenderer.invoke('settings:getAll'),
  get: (key) => ipcRenderer.invoke('settings:get', key),
  set: (key, value) => ipcRenderer.invoke('settings:set', key, value),
});

contextBridge.exposeInMainWorld('watchTogether', {
  getState: () => ipcRenderer.invoke('wt:getState'),
  getAddresses: () => ipcRenderer.invoke('wt:getAddresses'),
  consumePendingInvite: () => ipcRenderer.invoke('wt:consumePendingInvite'),
  hostRoom: (options) => ipcRenderer.invoke('wt:hostRoom', options),
  joinRoom: (options) => ipcRenderer.invoke('wt:joinRoom', options),
  leaveRoom: () => ipcRenderer.invoke('wt:leaveRoom'),
  startTunnel: () => ipcRenderer.invoke('wt:startTunnel'),
  stopTunnel: () => ipcRenderer.invoke('wt:stopTunnel'),
  sendChat: (text) => ipcRenderer.invoke('wt:sendChat', text),
  updateProfile: (patch) => ipcRenderer.invoke('wt:updateProfile', patch),
  sendReaction: (emoji) => ipcRenderer.invoke('wt:sendReaction', emoji),
  sendControl: (payload) => ipcRenderer.invoke('wt:sendControl', payload),
  sendMedia: (payload) => ipcRenderer.invoke('wt:sendMedia', payload),
  sendHeartbeat: (payload) => ipcRenderer.invoke('wt:sendHeartbeat', payload),
  sendBuffering: (flag) => ipcRenderer.invoke('wt:sendBuffering', flag),
  addSuggestion: (suggestion) => ipcRenderer.invoke('wt:addSuggestion', suggestion),
  voteSuggestion: (id) => ipcRenderer.invoke('wt:voteSuggestion', id),
  removeSuggestion: (id) => ipcRenderer.invoke('wt:removeSuggestion', id),
  requestSync: (snapshot) => ipcRenderer.invoke('wt:requestSync', snapshot),
  onEvent: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('wt:event', listener);
    return () => ipcRenderer.removeListener('wt:event', listener);
  },
});
