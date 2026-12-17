'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_STATE = {
  presets: [null, null, null, null, null, null],
  favorites: [],
  recents: [],
  settings: {
    volume: 0.78,
    muted: false,
    alwaysOnTop: false,
    staticFx: true,
    eqPreset: 'FLAT',
    displayMode: 0,
    lastStation: null
  }
};

class RadioStore {
  constructor(userDataDir) {
    this.filePath = path.join(userDataDir, 'world-radio-fm-state.json');
    this.state = this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw);
        const presets = Array.isArray(parsed.presets)
          ? parsed.presets.slice(0, 6)
          : [...DEFAULT_STATE.presets];
        while (presets.length < 6) presets.push(null);

        return {
          presets,
          favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
          recents: Array.isArray(parsed.recents) ? parsed.recents.slice(0, 30) : [],
          settings: {
            ...DEFAULT_STATE.settings,
            ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {})
          }
        };
      }
    } catch {
      // Fall back to default state
    }
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  persist() {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf-8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      // Ignore write failures cleanly
    }
  }

  getAll() {
    return this.state;
  }

  savePresets(presets) {
    if (!Array.isArray(presets)) return this.state.presets;
    const clean = presets.slice(0, 6);
    while (clean.length < 6) clean.push(null);
    this.state.presets = clean;
    this.persist();
    return this.state.presets;
  }

  saveFavorites(favorites) {
    if (!Array.isArray(favorites)) return this.state.favorites;
    this.state.favorites = favorites.slice(0, 200);
    this.persist();
    return this.state.favorites;
  }

  saveRecents(recents) {
    if (!Array.isArray(recents)) return this.state.recents;
    this.state.recents = recents.slice(0, 30);
    this.persist();
    return this.state.recents;
  }

  saveSettings(partial) {
    if (partial && typeof partial === 'object') {
      this.state.settings = {
        ...this.state.settings,
        ...partial
      };
      this.persist();
    }
    return this.state.settings;
  }
}

module.exports = { RadioStore };
