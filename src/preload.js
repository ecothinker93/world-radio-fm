'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('radioApp', {
  // Radio Browser API
  getRegions: () => ipcRenderer.invoke('radio:getRegions'),
  getCountries: () => ipcRenderer.invoke('radio:getCountries'),
  getGenres: () => ipcRenderer.invoke('radio:getGenres'),
  searchStations: (params) => ipcRenderer.invoke('radio:search', params),
  resolveStream: (url) => ipcRenderer.invoke('radio:resolveStream', url),
  registerClick: (uuid) => ipcRenderer.invoke('radio:click', uuid),

  // Persistence
  loadState: () => ipcRenderer.invoke('store:load'),
  savePresets: (presets) => ipcRenderer.invoke('store:savePresets', presets),
  saveFavorites: (favorites) => ipcRenderer.invoke('store:saveFavorites', favorites),
  saveRecents: (recents) => ipcRenderer.invoke('store:saveRecents', recents),
  saveSettings: (settings) => ipcRenderer.invoke('store:saveSettings', settings),

  // Window controls
  minimize: () => ipcRenderer.invoke('window:minimize'),
  close: () => ipcRenderer.invoke('window:close'),
  setAlwaysOnTop: (enabled) => ipcRenderer.invoke('window:setAlwaysOnTop', enabled),
  setLibraryOpen: (open) => ipcRenderer.invoke('window:setLibraryOpen', open),
  openExternal: (url) => ipcRenderer.invoke('window:openExternal', url)
});
