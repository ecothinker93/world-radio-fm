'use strict';

const path = require('path');
const { app, BrowserWindow, ipcMain, session, shell, nativeImage } = require('electron');
const radioApi = require('./radioApi');
const { RadioStore } = require('./store');

const HEAD_UNIT_WIDTH = 748;
const COLLAPSED_HEIGHT = 236;
const EXPANDED_HEIGHT = 656;

let mainWindow = null;
let store = null;
let libraryOpen = false;

function createAppIcon() {
  const pngPath = path.join(__dirname, '..', 'assets', 'world-radio-fm.png');
  const img = nativeImage.createFromPath(pngPath);
  if (!img.isEmpty()) return img;

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
      <rect width="64" height="64" rx="14" fill="#0d0e11"/>
      <rect x="6" y="16" width="52" height="32" rx="6" fill="#15171b" stroke="#ff8c1a" stroke-width="2.5"/>
      <circle cx="19" cy="36" r="6" fill="#101215" stroke="#ff8c1a" stroke-width="2.5"/>
      <rect x="11" y="21" width="22" height="8" rx="2" fill="#050607"/>
      <rect x="14" y="24" width="16" height="2.5" rx="1" fill="#ff8c1a"/>
      <rect x="37" y="21" width="16" height="5" rx="1.5" fill="#23262c"/>
      <rect x="37" y="29" width="16" height="5" rx="1.5" fill="#23262c"/>
      <rect x="37" y="37" width="16" height="5" rx="1.5" fill="#23262c"/>
    </svg>
  `.trim();
  return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
}

function setupStreamCorsBridge() {
  // Ensure live radio streams and HLS segments allow Web Audio EQ & visualization from file://
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const isMediaOrStream =
      details.resourceType === 'media' ||
      details.resourceType === 'xhr' ||
      details.resourceType === 'fetch';

    if (!isMediaOrStream || details.url.startsWith('file://')) {
      callback({ responseHeaders: details.responseHeaders });
      return;
    }

    const headers = {};
    for (const [k, v] of Object.entries(details.responseHeaders || {})) {
      const lower = k.toLowerCase();
      if (lower === 'access-control-allow-origin' || lower === 'access-control-allow-credentials') {
        continue;
      }
      headers[k] = v;
    }
    headers['Access-Control-Allow-Origin'] = ['*'];
    callback({ responseHeaders: headers });
  });
}

function createWindow() {
  const saved = store.getAll().settings;
  libraryOpen = false;

  mainWindow = new BrowserWindow({
    width: HEAD_UNIT_WIDTH,
    height: COLLAPSED_HEIGHT,
    minWidth: HEAD_UNIT_WIDTH,
    maxWidth: HEAD_UNIT_WIDTH,
    minHeight: COLLAPSED_HEIGHT,
    maxHeight: EXPANDED_HEIGHT,
    frame: false,
    transparent: true,
    resizable: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    icon: createAppIcon(),
    alwaysOnTop: Boolean(saved.alwaysOnTop),
    title: 'World Radio FM',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      autoplayPolicy: 'no-user-gesture-required'
    }
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpc() {
  // Radio Browser directory & stream helpers
  ipcMain.handle('radio:getRegions', () => radioApi.getRegions());
  ipcMain.handle('radio:getCountries', () => radioApi.getCountries());
  ipcMain.handle('radio:getGenres', () => radioApi.getGenres());
  ipcMain.handle('radio:search', (_event, params) => radioApi.searchStations(params));
  ipcMain.handle('radio:resolveStream', (_event, url) => radioApi.resolveStreamUrl(url));
  ipcMain.handle('radio:click', (_event, uuid) => radioApi.registerClick(uuid));

  // Local state store
  ipcMain.handle('store:load', () => store.getAll());
  ipcMain.handle('store:savePresets', (_event, presets) => store.savePresets(presets));
  ipcMain.handle('store:saveFavorites', (_event, favorites) => store.saveFavorites(favorites));
  ipcMain.handle('store:saveRecents', (_event, recents) => store.saveRecents(recents));
  ipcMain.handle('store:saveSettings', (_event, settings) => store.saveSettings(settings));

  // Window controls
  ipcMain.handle('window:minimize', () => {
    if (mainWindow) mainWindow.minimize();
  });
  ipcMain.handle('window:close', () => {
    if (mainWindow) mainWindow.close();
  });
  ipcMain.handle('window:setAlwaysOnTop', (_event, enabled) => {
    if (!mainWindow) return false;
    const flag = Boolean(enabled);
    mainWindow.setAlwaysOnTop(flag, 'floating');
    store.saveSettings({ alwaysOnTop: flag });
    return flag;
  });
  ipcMain.handle('window:setLibraryOpen', (_event, open) => {
    if (!mainWindow) return false;
    libraryOpen = Boolean(open);
    const bounds = mainWindow.getBounds();
    mainWindow.setResizable(true);
    mainWindow.setBounds({
      x: bounds.x,
      y: bounds.y,
      width: HEAD_UNIT_WIDTH,
      height: libraryOpen ? EXPANDED_HEIGHT : COLLAPSED_HEIGHT
    });
    mainWindow.setResizable(false);
    return libraryOpen;
  });
  ipcMain.handle('window:openExternal', (_event, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      return shell.openExternal(url);
    }
    return false;
  });
}

app.whenReady().then(() => {
  store = new RadioStore(app.getPath('userData'));
  setupStreamCorsBridge();
  registerIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
