'use strict';

(() => {
  const api = window.radioApp;

  const SLEEP_STEPS = [0, 15, 30, 60, 90];
  const EQ_NAMES = window.EQ_PRESET_NAMES || ['FLAT', 'BASS', 'POP', 'ROCK', 'JAZZ', 'VOCAL'];
  const PAGE_SIZE = 50;

  const state = {
    poweredOn: true,
    libraryOpen: false,
    activeTab: 'discover',
    discoverStations: [],
    favorites: [],
    recents: [],
    presets: [null, null, null, null, null, null],
    regions: [],
    countries: [],
    genres: { curated: [], all: [] },
    genresExpanded: false,

    filters: {
      query: '',
      region: 'all',
      countrycode: '',
      tag: '',
      sort: 'clickcount'
    },
    offset: 0,
    hasMore: false,
    isLoadingList: false,

    currentStation: null,
    playbackState: 'idle',
    memArmed: false,
    scanning: false,
    scanTimer: null,
    flashText: '',
    flashTimer: null,

    sleepStepIdx: 0,
    sleepEndTime: 0,
    sleepInterval: null,

    settings: {
      volume: 0.78,
      muted: false,
      alwaysOnTop: false,
      staticFx: true,
      eqPreset: 'FLAT',
      displayMode: 0, // 0: FM Freq, 1: Station Name, 2: Clock
      lastStation: null
    }
  };

  const el = {
    appShell: document.getElementById('appShell'),
    libraryPanel: document.getElementById('libraryPanel'),

    // LCD Display
    statusBadge: document.getElementById('statusBadge'),
    stereoBadge: document.getElementById('stereoBadge'),
    eqBadge: document.getElementById('eqBadge'),
    sleepBadge: document.getElementById('sleepBadge'),
    volLcdFlag: document.getElementById('volLcdFlag'),
    codecBadge: document.getElementById('codecBadge'),
    lcdPrimary: document.getElementById('lcdPrimary'),
    lcdStationLine: document.getElementById('lcdStationLine'),
    oledClock: document.getElementById('oledClock'),
    spectrumCanvas: document.getElementById('spectrumCanvas'),

    // Top Deck Controls
    dispBtn: document.getElementById('dispBtn'),
    favCurrentBtn: document.getElementById('favCurrentBtn'),
    memBtn: document.getElementById('memBtn'),
    staticBtn: document.getElementById('staticBtn'),
    pinBtn: document.getElementById('pinBtn'),
    minBtn: document.getElementById('minBtn'),
    closeBtn: document.getElementById('closeBtn'),
    tuneUpBtn: document.getElementById('tuneUpBtn'),
    tuneDownBtn: document.getElementById('tuneDownBtn'),

    // Bottom Deck Controls
    volumeKnob: document.getElementById('volumeKnob'),
    dialDome: document.getElementById('dialDome'),
    knobSubLabel: document.getElementById('knobSubLabel'),
    powerBtn: document.getElementById('powerBtn'),
    playBtn: document.getElementById('playBtn'),
    playIcon: document.getElementById('playIcon'),
    pauseIcon: document.getElementById('pauseIcon'),
    playSubLabel: document.getElementById('playSubLabel'),

    scanBtn: document.getElementById('scanBtn'),
    eqBtn: document.getElementById('eqBtn'),
    eqKeyLabel: document.getElementById('eqKeyLabel'),
    prevBtn: document.getElementById('prevBtn'),
    nextBtn: document.getElementById('nextBtn'),
    presetSlots: document.getElementById('presetSlots'),
    libraryBtn: document.getElementById('libraryBtn'),
    sleepBtn: document.getElementById('sleepBtn'),
    sleepKeyLabel: document.getElementById('sleepKeyLabel'),

    // Library Panel Controls
    collapseLibBtn: document.getElementById('collapseLibBtn'),
    tabButtons: document.querySelectorAll('.tab-btn'),
    favCount: document.getElementById('favCount'),
    muteBtn: document.getElementById('muteBtn'),
    volOnIcon: document.getElementById('volOnIcon'),
    volOffIcon: document.getElementById('volOffIcon'),
    volumeSlider: document.getElementById('volumeSlider'),
    refreshBtn: document.getElementById('refreshBtn'),

    filtersPanel: document.getElementById('filtersPanel'),
    searchInput: document.getElementById('searchInput'),
    clearSearchBtn: document.getElementById('clearSearchBtn'),
    regionSelect: document.getElementById('regionSelect'),
    countrySelect: document.getElementById('countrySelect'),
    genreSelect: document.getElementById('genreSelect'),
    sortSelect: document.getElementById('sortSelect'),
    genrePills: document.getElementById('genrePills'),

    resultsSummary: document.getElementById('resultsSummary'),
    resetFiltersBtn: document.getElementById('resetFiltersBtn'),
    stationList: document.getElementById('stationList'),
    loadMoreBtn: document.getElementById('loadMoreBtn'),
    liveAnnouncer: document.getElementById('liveAnnouncer'),
    audio: document.getElementById('radioAudio')
  };

  const engine = new window.RadioAudioEngine(el.audio, el.spectrumCanvas, {
    onStateChange: (newState) => {
      state.playbackState = newState;
      updateDisplayAndControls();
      renderStationListHighlight();
    },
    onError: (msg) => {
      state.playbackState = 'error';
      updateDisplayAndControls(msg);
      announce(msg);
      if (state.scanning) {
        scheduleNextScanStep(1400);
      }
    }
  });

  function announce(message) {
    if (!el.liveAnnouncer) return;
    el.liveAnnouncer.textContent = '';
    requestAnimationFrame(() => {
      el.liveAnnouncer.textContent = message;
    });
  }

  function flashLcd(text, ms = 1400) {
    state.flashText = text;
    clearTimeout(state.flashTimer);
    updateDisplayAndControls();
    state.flashTimer = setTimeout(() => {
      state.flashText = '';
      updateDisplayAndControls();
    }, ms);
  }

  function getActiveStationList() {
    if (state.activeTab === 'favorites') return state.favorites;
    if (state.activeTab === 'recents') return state.recents;
    return state.discoverStations;
  }

  function isFavorite(stationId) {
    return state.favorites.some(s => s.id === stationId);
  }

  function formatStationMeta(station) {
    if (!station) return 'Press LIB to browse regions & genres';
    const parts = [];
    if (station.country) parts.push(station.country);
    if (station.tags && station.tags.length > 0) {
      parts.push(station.tags.slice(0, 2).join(' • '));
    }
    return parts.join(' — ') || 'Live FM Stream';
  }

  function getClockString() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  function updateClock() {
    el.oledClock.textContent = getClockString();
    if (state.settings.displayMode === 2 && !state.flashText) {
      updateDisplayAndControls();
    }
  }

  function updateVolumeVisual() {
    const pct = Math.round(state.settings.volume * 100);
    el.volumeSlider.value = String(pct);
    el.volumeSlider.style.background =
      `linear-gradient(90deg, var(--amber) 0%, var(--amber) ${pct}%, #2b303a ${pct}%)`;

    // Map 0..100% volume to rotary dial rotation (-135deg .. +135deg)
    const angle = -135 + (pct / 100) * 270;
    el.dialDome.style.transform = `rotate(${angle}deg)`;
    el.volumeKnob.classList.toggle('muted', state.settings.muted);
    el.knobSubLabel.textContent = state.settings.muted ? 'MUTE' : 'VOL';
    el.volLcdFlag.textContent = state.settings.muted ? 'MUTE' : `VOL ${pct}`;

    el.muteBtn.classList.toggle('muted', state.settings.muted);
    el.muteBtn.setAttribute('aria-pressed', String(state.settings.muted));
    el.volOnIcon.classList.toggle('hidden', state.settings.muted);
    el.volOffIcon.classList.toggle('hidden', !state.settings.muted);
  }

  function updateDisplayAndControls(errorText = '') {
    el.appShell.classList.toggle('standby', !state.poweredOn);
    el.powerBtn.classList.toggle('active', state.poweredOn);
    el.powerBtn.setAttribute('aria-pressed', String(state.poweredOn));

    const st = state.currentStation;
    const playing = state.poweredOn && state.playbackState === 'playing';
    const buffering = state.poweredOn && state.playbackState === 'buffering';
    const hasError = state.poweredOn && state.playbackState === 'error';

    // Top LCD Flags
    el.statusBadge.className = 'lcd-flag';
    if (!state.poweredOn) {
      el.statusBadge.textContent = 'STANDBY';
      el.statusBadge.classList.add('dim');
    } else if (state.scanning) {
      el.statusBadge.textContent = 'SCAN';
      el.statusBadge.classList.add('lit');
    } else if (playing) {
      el.statusBadge.textContent = 'LIVE';
      el.statusBadge.classList.add('lit');
    } else if (buffering) {
      el.statusBadge.textContent = 'TUNING';
    } else if (hasError) {
      el.statusBadge.textContent = 'NO SIG';
      el.statusBadge.classList.add('error');
    } else {
      el.statusBadge.textContent = st ? 'PAUSE' : 'READY';
    }

    el.stereoBadge.classList.toggle('lit', playing);
    el.stereoBadge.classList.toggle('dim', !playing);

    el.eqBadge.textContent = `EQ:${state.settings.eqPreset}`;
    el.eqBadge.classList.toggle('lit', state.settings.eqPreset !== 'FLAT');
    el.eqBadge.classList.toggle('dim', state.settings.eqPreset === 'FLAT');
    el.eqBtn.classList.toggle('active', state.settings.eqPreset !== 'FLAT');
    el.eqKeyLabel.textContent = state.settings.eqPreset === 'FLAT' ? 'EQ' : state.settings.eqPreset;

    if (!state.poweredOn || !st) {
      el.codecBadge.textContent = 'FM';
    } else if (st.bitrate > 0) {
      el.codecBadge.textContent = `${st.bitrate}K`;
    } else {
      el.codecBadge.textContent = st.hls ? 'HLS' : (st.codec || 'FM');
    }

    // Center LCD Primary Readout
    el.lcdPrimary.classList.remove('text-mode');
    if (state.flashText) {
      el.lcdPrimary.textContent = state.flashText;
    } else if (!state.poweredOn) {
      el.lcdPrimary.textContent = getClockString();
      el.lcdStationLine.textContent = 'STANDBY — Press PWR or PLAY';
    } else {
      const freqText = st ? `FM: ${st.freq.toFixed(2)}` : 'FM: 97.50';
      if (state.settings.displayMode === 0) {
        el.lcdPrimary.textContent = freqText;
        el.lcdStationLine.textContent = hasError && errorText
          ? `${errorText} — try next station`
          : st
            ? `${st.name} • ${formatStationMeta(st)}`
            : 'Press LIB to search by region & genre';
      } else if (state.settings.displayMode === 1) {
        el.lcdPrimary.classList.add('text-mode');
        el.lcdPrimary.textContent = st ? st.name : 'WORLD RADIO FM';
        el.lcdStationLine.textContent = st
          ? `${freqText} MHz — ${formatStationMeta(st)}`
          : 'Press LIB to search by region & genre';
      } else {
        el.lcdPrimary.textContent = getClockString();
        el.lcdStationLine.textContent = st
          ? `${freqText} • ${st.name}`
          : 'WORLD RADIO FM • READY';
      }
    }

    // Play / Pause round halo button
    const activePlayback = playing || buffering;
    el.playIcon.classList.toggle('hidden', activePlayback);
    el.pauseIcon.classList.toggle('hidden', !activePlayback);
    el.playBtn.classList.toggle('active', activePlayback);
    el.playBtn.setAttribute('aria-pressed', String(activePlayback));
    el.playSubLabel.textContent = activePlayback ? 'PAUSE' : 'PLAY';

    // Favorite, Scan, Library button highlights
    const fav = st ? isFavorite(st.id) : false;
    el.favCurrentBtn.classList.toggle('fav-active', fav);
    el.favCurrentBtn.setAttribute('aria-pressed', String(fav));

    el.scanBtn.classList.toggle('active', state.scanning);
    el.scanBtn.setAttribute('aria-pressed', String(state.scanning));

    el.libraryBtn.classList.toggle('active', state.libraryOpen);
    el.libraryBtn.setAttribute('aria-expanded', String(state.libraryOpen));

    renderPresets();
  }

  function renderPresets() {
    const buttons = el.presetSlots.querySelectorAll('.preset-btn');
    buttons.forEach((btn, idx) => {
      const preset = state.presets[idx];
      const tagEl = btn.querySelector('.preset-tag');
      const isCurrent = Boolean(preset && state.currentStation && preset.id === state.currentStation.id);
      btn.classList.toggle('filled', Boolean(preset));
      btn.classList.toggle('active', isCurrent);
      if (preset) {
        tagEl.textContent = preset.name.slice(0, 8).toUpperCase();
        btn.title = `Preset ${idx + 1}: ${preset.name} (${preset.freq.toFixed(1)} MHz) — Right-click to overwrite`;
      } else {
        tagEl.textContent = 'EMPTY';
        btn.title = `Preset ${idx + 1}: Empty — Click MEM then ${idx + 1} (or right-click) to store current station`;
      }
    });
    el.memBtn.classList.toggle('armed', state.memArmed);
    el.memBtn.setAttribute('aria-pressed', String(state.memArmed));
  }

  async function setLibraryOpen(open) {
    state.libraryOpen = Boolean(open);
    el.libraryPanel.classList.toggle('hidden', !state.libraryOpen);
    await api.setLibraryOpen(state.libraryOpen);
    updateDisplayAndControls();
    if (state.libraryOpen) {
      announce('Station library opened');
    } else {
      announce('Station library collapsed');
    }
  }

  async function tuneStation(station, { fromScan = false } = {}) {
    if (!station) return;
    if (!fromScan && state.scanning) stopScan();
    if (!state.poweredOn) state.poweredOn = true;

    state.currentStation = station;
    state.settings.lastStation = station;
    api.saveSettings({ lastStation: station });

    state.recents = [station, ...state.recents.filter(s => s.id !== station.id)].slice(0, 30);
    api.saveRecents(state.recents);
    if (state.activeTab === 'recents') renderStationList();

    updateDisplayAndControls();
    renderStationListHighlight();
    announce(`Tuning to ${station.name}`);

    api.registerClick(station.id);
    await engine.tune(station);
  }

  function stepStation(delta) {
    const list = getActiveStationList();
    if (list.length === 0) return;

    let idx = state.currentStation
      ? list.findIndex(s => s.id === state.currentStation.id)
      : -1;

    if (idx === -1) {
      idx = delta > 0 ? 0 : list.length - 1;
    } else {
      idx = (idx + delta + list.length) % list.length;
    }

    tuneStation(list[idx]);
  }

  function togglePlayPause() {
    if (!state.poweredOn) {
      state.poweredOn = true;
      updateDisplayAndControls();
    }

    if (state.playbackState === 'playing' || state.playbackState === 'buffering') {
      stopScan();
      engine.pause();
      announce('Radio paused');
      return;
    }

    if (state.currentStation) {
      tuneStation(state.currentStation);
    } else {
      const list = getActiveStationList();
      if (list.length > 0) {
        tuneStation(list[0]);
      }
    }
  }

  function togglePower() {
    state.poweredOn = !state.poweredOn;
    if (!state.poweredOn) {
      stopScan();
      engine.stop();
      state.playbackState = 'idle';
      announce('Receiver switched to standby');
    } else {
      announce('Receiver powered on');
      if (state.currentStation) {
        tuneStation(state.currentStation);
      }
    }
    updateDisplayAndControls();
  }

  function scheduleNextScanStep(delayMs = 4500) {
    clearTimeout(state.scanTimer);
    if (!state.scanning) return;
    state.scanTimer = setTimeout(() => {
      if (!state.scanning) return;
      const list = getActiveStationList();
      if (list.length === 0) {
        stopScan();
        return;
      }
      const idx = state.currentStation
        ? list.findIndex(s => s.id === state.currentStation.id)
        : -1;
      tuneStation(list[(idx + 1) % list.length], { fromScan: true });
      scheduleNextScanStep(4500);
    }, delayMs);
  }

  function toggleScan() {
    if (state.scanning) {
      stopScan();
      flashLcd('SCAN OFF', 900);
      announce('Auto scan stopped');
    } else {
      const list = getActiveStationList();
      if (list.length === 0) return;
      state.scanning = true;
      state.poweredOn = true;
      updateDisplayAndControls();
      announce('Auto scanning stations');
      const idx = state.currentStation
        ? list.findIndex(s => s.id === state.currentStation.id)
        : -1;
      tuneStation(list[(idx + 1) % list.length], { fromScan: true });
      scheduleNextScanStep(4500);
    }
  }

  function stopScan() {
    state.scanning = false;
    clearTimeout(state.scanTimer);
    state.scanTimer = null;
    updateDisplayAndControls();
  }

  function cycleEqPreset() {
    const idx = EQ_NAMES.indexOf(state.settings.eqPreset);
    const next = EQ_NAMES[(idx + 1) % EQ_NAMES.length];
    state.settings.eqPreset = next;
    engine.setEqPreset(next);
    api.saveSettings({ eqPreset: next });
    flashLcd(`EQ: ${next}`, 1100);
    announce(`Equalizer set to ${next}`);
  }

  function cycleDisplayMode() {
    state.settings.displayMode = (state.settings.displayMode + 1) % 3;
    api.saveSettings({ displayMode: state.settings.displayMode });
    updateDisplayAndControls();
  }

  function setVolume(vol, showFlash = true) {
    const clamped = Math.max(0, Math.min(1, Number(vol) || 0));
    state.settings.volume = clamped;
    if (state.settings.muted && clamped > 0) {
      state.settings.muted = false;
      engine.setMuted(false);
    }
    engine.setVolume(clamped);
    updateVolumeVisual();
    if (showFlash) {
      flashLcd(`VOL: ${Math.round(clamped * 100)}%`, 900);
    }
  }

  function toggleMute() {
    state.settings.muted = !state.settings.muted;
    engine.setMuted(state.settings.muted);
    api.saveSettings({ muted: state.settings.muted });
    updateVolumeVisual();
    flashLcd(state.settings.muted ? 'MUTE ON' : `VOL: ${Math.round(state.settings.volume * 100)}%`, 900);
  }

  function toggleFavorite(station) {
    if (!station) return;
    const exists = isFavorite(station.id);
    if (exists) {
      state.favorites = state.favorites.filter(s => s.id !== station.id);
      flashLcd('UNSAVED', 900);
      announce(`Removed ${station.name} from favorites`);
    } else {
      state.favorites = [station, ...state.favorites];
      flashLcd('FAV SAVED', 900);
      announce(`Saved ${station.name} to favorites`);
    }
    api.saveFavorites(state.favorites);
    el.favCount.textContent = String(state.favorites.length);
    updateDisplayAndControls();
    renderStationList();
  }

  function cycleSleepTimer() {
    state.sleepStepIdx = (state.sleepStepIdx + 1) % SLEEP_STEPS.length;
    const minutes = SLEEP_STEPS[state.sleepStepIdx];
    clearInterval(state.sleepInterval);

    if (minutes === 0) {
      state.sleepEndTime = 0;
      el.sleepBadge.classList.add('hidden');
      el.sleepBtn.classList.remove('active');
      el.sleepBtn.setAttribute('aria-pressed', 'false');
      el.sleepKeyLabel.textContent = 'CLK';
      engine.setVolume(state.settings.volume);
      flashLcd('SLEEP OFF', 1000);
      announce('Sleep timer off');
      return;
    }

    state.sleepEndTime = Date.now() + minutes * 60 * 1000;
    el.sleepBadge.classList.remove('hidden');
    el.sleepBtn.classList.add('active');
    el.sleepBtn.setAttribute('aria-pressed', 'true');
    el.sleepKeyLabel.textContent = `${minutes}M`;
    flashLcd(`SLEEP ${minutes}M`, 1100);
    announce(`Sleep timer set for ${minutes} minutes`);

    const tick = () => {
      const remainingMs = state.sleepEndTime - Date.now();
      if (remainingMs <= 0) {
        clearInterval(state.sleepInterval);
        state.sleepStepIdx = 0;
        state.sleepEndTime = 0;
        el.sleepBadge.classList.add('hidden');
        el.sleepBtn.classList.remove('active');
        el.sleepBtn.setAttribute('aria-pressed', 'false');
        el.sleepKeyLabel.textContent = 'CLK';
        engine.setVolume(state.settings.volume);
        if (state.poweredOn) togglePower();
        return;
      }

      if (remainingMs < 10000) {
        const factor = Math.max(0.05, remainingMs / 10000);
        engine.setVolume(state.settings.volume * factor);
      }

      const totalSec = Math.ceil(remainingMs / 1000);
      const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
      const secs = String(totalSec % 60).padStart(2, '0');
      el.sleepBadge.textContent = `SLP ${mins}:${secs}`;
    };

    tick();
    state.sleepInterval = setInterval(tick, 1000);
  }

  function handlePresetAction(slotIndex, forceSave = false) {
    if (state.memArmed || forceSave) {
      if (!state.currentStation) {
        state.memArmed = false;
        renderPresets();
        return;
      }
      state.presets[slotIndex] = state.currentStation;
      state.memArmed = false;
      api.savePresets(state.presets);
      renderPresets();
      flashLcd(`MEM CH ${slotIndex + 1}`, 1100);
      announce(`Saved ${state.currentStation.name} to preset ${slotIndex + 1}`);
      return;
    }

    const preset = state.presets[slotIndex];
    if (preset) {
      tuneStation(preset);
    } else if (state.currentStation) {
      state.presets[slotIndex] = state.currentStation;
      api.savePresets(state.presets);
      renderPresets();
      flashLcd(`MEM CH ${slotIndex + 1}`, 1100);
      announce(`Saved ${state.currentStation.name} to preset ${slotIndex + 1}`);
    }
  }

  // Filter & Directory Population
  function populateRegions() {
    el.regionSelect.textContent = '';
    for (const r of state.regions) {
      const opt = document.createElement('option');
      opt.value = r.id;
      opt.textContent = r.label;
      el.regionSelect.appendChild(opt);
    }
    el.regionSelect.value = state.filters.region;
  }

  function populateCountries() {
    const activeRegion = state.regions.find(r => r.id === state.filters.region);
    const allowedCodes = activeRegion && activeRegion.codes ? new Set(activeRegion.codes) : null;

    const filtered = allowedCodes
      ? state.countries.filter(c => allowedCodes.has(c.code))
      : state.countries;

    const prevValue = state.filters.countrycode;
    el.countrySelect.textContent = '';

    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = allowedCodes ? `All in ${activeRegion.label}` : 'All Countries';
    el.countrySelect.appendChild(allOpt);

    for (const c of filtered) {
      const opt = document.createElement('option');
      opt.value = c.code;
      opt.textContent = `${c.name} (${c.stationcount})`;
      el.countrySelect.appendChild(opt);
    }

    if (prevValue && filtered.some(c => c.code === prevValue)) {
      el.countrySelect.value = prevValue;
    } else {
      state.filters.countrycode = '';
      el.countrySelect.value = '';
    }
  }

  function renderGenrePills() {
    el.genrePills.textContent = '';
    const allCurated = state.genres.curated.slice(0, 18);
    const primaryCount = 9;
    const visibleTags = state.genresExpanded ? allCurated : allCurated.slice(0, primaryCount);
    const quickList = ['', ...visibleTags];

    // If user picked an extra tag while collapsed, include it so it stays visible
    if (
      !state.genresExpanded &&
      state.filters.tag &&
      !quickList.includes(state.filters.tag)
    ) {
      quickList.push(state.filters.tag);
    }

    for (const tag of quickList) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'genre-pill';
      btn.dataset.tag = tag;
      btn.textContent = tag || 'All';
      btn.classList.toggle('active', state.filters.tag === tag);
      btn.addEventListener('click', () => {
        state.filters.tag = tag;
        el.genreSelect.value = tag;
        renderGenrePills();
        fetchStations(true);
      });
      el.genrePills.appendChild(btn);
    }

    if (allCurated.length > primaryCount) {
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'genre-pill genre-pill-toggle';
      toggleBtn.setAttribute('aria-expanded', String(state.genresExpanded));
      toggleBtn.textContent = state.genresExpanded ? 'Less' : `+${allCurated.length - primaryCount} More`;
      toggleBtn.addEventListener('click', () => {
        state.genresExpanded = !state.genresExpanded;
        renderGenrePills();
      });
      el.genrePills.appendChild(toggleBtn);
    }
  }

  function populateGenres() {
    el.genreSelect.textContent = '';
    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = 'All Genres';
    el.genreSelect.appendChild(allOpt);

    for (const g of state.genres.all) {
      const opt = document.createElement('option');
      opt.value = g.name;
      opt.textContent = `${g.name.replace(/\b\w/g, ch => ch.toUpperCase())} (${g.stationcount})`;
      el.genreSelect.appendChild(opt);
    }

    renderGenrePills();
  }

  function syncGenrePills() {
    renderGenrePills();
  }

  function hasActiveFilters() {
    const f = state.filters;
    return Boolean(f.query.trim() || f.region !== 'all' || f.countrycode || f.tag);
  }

  async function fetchStations(reset = true) {
    if (state.isLoadingList) return;
    state.isLoadingList = true;
    if (reset) {
      state.offset = 0;
      el.resultsSummary.textContent = 'Scanning global directory…';
    } else {
      el.loadMoreBtn.textContent = 'Loading…';
      el.loadMoreBtn.disabled = true;
    }

    try {
      const batch = await api.searchStations({
        query: state.filters.query,
        region: state.filters.region,
        countrycode: state.filters.countrycode,
        tag: state.filters.tag,
        sort: state.filters.sort,
        limit: PAGE_SIZE,
        offset: state.offset
      });

      if (reset) {
        state.discoverStations = batch;
      } else {
        const existing = new Set(state.discoverStations.map(s => s.id));
        state.discoverStations.push(...batch.filter(s => !existing.has(s.id)));
      }

      state.offset += PAGE_SIZE;
      state.hasMore = batch.length >= PAGE_SIZE;
      renderStationList();
    } catch {
      el.resultsSummary.textContent = 'Network issue — click Refresh to retry';
    } finally {
      state.isLoadingList = false;
      el.loadMoreBtn.textContent = 'Load More Stations';
      el.loadMoreBtn.disabled = false;
    }
  }

  function createMonogram(name) {
    const words = (name || 'FM').replace(/[^a-zA-Z0-9\s]/g, '').trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return (words[0] || 'FM').slice(0, 2).toUpperCase();
  }

  function createHeartSvg() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z');
    svg.appendChild(path);
    return svg;
  }

  function renderStationListHighlight() {
    const currentId = state.currentStation ? state.currentStation.id : null;
    el.stationList.querySelectorAll('.station-item').forEach(li => {
      li.classList.toggle('playing', li.dataset.id === currentId);
    });
  }

  function renderStationList() {
    const list = getActiveStationList();
    el.stationList.textContent = '';

    const showFilters = state.activeTab === 'discover';
    el.filtersPanel.classList.toggle('hidden', !showFilters);
    el.resetFiltersBtn.classList.toggle('hidden', !showFilters || !hasActiveFilters());
    el.loadMoreBtn.classList.toggle('hidden', !showFilters || !state.hasMore || list.length === 0);

    if (state.activeTab === 'discover') {
      el.resultsSummary.textContent = `${list.length} station${list.length === 1 ? '' : 's'} found`;
    } else if (state.activeTab === 'favorites') {
      el.resultsSummary.textContent = `${list.length} favorite station${list.length === 1 ? '' : 's'}`;
    } else {
      el.resultsSummary.textContent = `${list.length} recently tuned`;
    }

    if (list.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'empty-state';
      if (state.activeTab === 'favorites') {
        empty.textContent = 'No favorite stations yet. Click the heart icon on any station to save it.';
      } else if (state.activeTab === 'recents') {
        empty.textContent = 'No recently played stations yet. Tune to any station to build your history.';
      } else {
        empty.textContent = 'No stations matched your filters. Try another region, genre, or keyword.';
      }
      el.stationList.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    const currentId = state.currentStation ? state.currentStation.id : null;

    for (const station of list) {
      const li = document.createElement('li');
      li.className = 'station-item';
      li.dataset.id = station.id;
      if (station.id === currentId) li.classList.add('playing');

      const tuneBtn = document.createElement('button');
      tuneBtn.type = 'button';
      tuneBtn.className = 'station-tune-btn';
      tuneBtn.addEventListener('click', () => tuneStation(station));

      const avatar = document.createElement('div');
      avatar.className = 'station-avatar';
      const fallbackText = createMonogram(station.name);
      avatar.textContent = fallbackText;
      if (station.favicon && /^https?:\/\//i.test(station.favicon)) {
        const img = document.createElement('img');
        img.src = station.favicon;
        img.alt = '';
        img.loading = 'lazy';
        img.addEventListener('error', () => {
          img.remove();
          avatar.textContent = fallbackText;
        });
        avatar.textContent = '';
        avatar.appendChild(img);
      }

      const info = document.createElement('div');
      info.className = 'station-info';

      const topRow = document.createElement('div');
      topRow.className = 'station-row-top';

      const freqChip = document.createElement('span');
      freqChip.className = 'station-freq-chip';
      freqChip.textContent = station.freq.toFixed(1);

      const title = document.createElement('span');
      title.className = 'station-title';
      title.textContent = station.name;

      topRow.append(freqChip, title);

      const sub = document.createElement('div');
      sub.className = 'station-sub';
      sub.textContent = formatStationMeta(station);

      info.append(topRow, sub);

      const codecChip = document.createElement('span');
      codecChip.className = 'codec-chip';
      codecChip.textContent = station.bitrate > 0
        ? `${station.bitrate}k`
        : (station.hls ? 'HLS' : (station.codec || 'FM'));

      tuneBtn.append(avatar, info, codecChip);

      const favBtn = document.createElement('button');
      favBtn.type = 'button';
      favBtn.className = 'row-fav-btn';
      const fav = isFavorite(station.id);
      favBtn.classList.toggle('active', fav);
      favBtn.setAttribute('aria-pressed', String(fav));
      favBtn.setAttribute('aria-label', `${fav ? 'Remove' : 'Add'} ${station.name} ${fav ? 'from' : 'to'} favorites`);
      favBtn.appendChild(createHeartSvg());
      favBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFavorite(station);
      });

      li.append(tuneBtn, favBtn);
      fragment.appendChild(li);
    }

    el.stationList.appendChild(fragment);
  }

  function bindEvents() {
    // Window controls
    el.minBtn.addEventListener('click', () => api.minimize());
    el.closeBtn.addEventListener('click', () => api.close());

    el.pinBtn.addEventListener('click', async () => {
      const next = !state.settings.alwaysOnTop;
      state.settings.alwaysOnTop = await api.setAlwaysOnTop(next);
      el.pinBtn.classList.toggle('active', state.settings.alwaysOnTop);
      el.pinBtn.setAttribute('aria-pressed', String(state.settings.alwaysOnTop));
      flashLcd(state.settings.alwaysOnTop ? 'PINNED' : 'UNPINNED', 900);
    });

    // Separate Library Toggle & Collapse
    el.libraryBtn.addEventListener('click', () => setLibraryOpen(!state.libraryOpen));
    el.collapseLibBtn.addEventListener('click', () => setLibraryOpen(false));

    // Top Deck buttons
    el.dispBtn.addEventListener('click', cycleDisplayMode);
    el.favCurrentBtn.addEventListener('click', () => toggleFavorite(state.currentStation));
    el.tuneUpBtn.addEventListener('click', () => stepStation(1));
    el.tuneDownBtn.addEventListener('click', () => stepStation(-1));

    el.staticBtn.addEventListener('click', () => {
      state.settings.staticFx = !state.settings.staticFx;
      engine.setStaticFx(state.settings.staticFx);
      el.staticBtn.classList.toggle('active', state.settings.staticFx);
      el.staticBtn.setAttribute('aria-pressed', String(state.settings.staticFx));
      api.saveSettings({ staticFx: state.settings.staticFx });
      flashLcd(state.settings.staticFx ? 'FX: ON' : 'FX: OFF', 900);
    });

    // Bottom Deck buttons
    el.powerBtn.addEventListener('click', togglePower);
    el.playBtn.addEventListener('click', togglePlayPause);
    el.scanBtn.addEventListener('click', toggleScan);
    el.eqBtn.addEventListener('click', cycleEqPreset);
    el.prevBtn.addEventListener('click', () => stepStation(-1));
    el.nextBtn.addEventListener('click', () => stepStation(1));
    el.sleepBtn.addEventListener('click', cycleSleepTimer);

    // Rotary Volume Knob (scroll wheel, vertical drag, or click to mute)
    let knobDragging = false;
    let knobMoved = false;
    let knobStartY = 0;
    let knobStartVol = 0.78;

    el.volumeKnob.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.05 : -0.05;
      setVolume(state.settings.volume + delta, true);
      api.saveSettings({ volume: state.settings.volume, muted: state.settings.muted });
    }, { passive: false });

    el.volumeKnob.addEventListener('pointerdown', (e) => {
      knobDragging = true;
      knobMoved = false;
      knobStartY = e.clientY;
      knobStartVol = state.settings.volume;
      el.volumeKnob.setPointerCapture(e.pointerId);
    });

    el.volumeKnob.addEventListener('pointermove', (e) => {
      if (!knobDragging) return;
      const dy = knobStartY - e.clientY;
      if (Math.abs(dy) > 4) knobMoved = true;
      if (knobMoved) {
        setVolume(knobStartVol + dy / 140, true);
      }
    });

    el.volumeKnob.addEventListener('pointerup', (e) => {
      if (!knobDragging) return;
      knobDragging = false;
      el.volumeKnob.releasePointerCapture(e.pointerId);
      if (knobMoved) {
        api.saveSettings({ volume: state.settings.volume, muted: state.settings.muted });
      } else {
        toggleMute();
      }
    });

    // Mini Volume Slider inside Library Header
    el.volumeSlider.addEventListener('input', () => {
      setVolume(Number(el.volumeSlider.value) / 100, false);
    });
    el.volumeSlider.addEventListener('change', () => {
      api.saveSettings({ volume: state.settings.volume, muted: state.settings.muted });
    });
    el.muteBtn.addEventListener('click', toggleMute);

    // Memory & Presets 1-6
    el.memBtn.addEventListener('click', () => {
      state.memArmed = !state.memArmed;
      renderPresets();
      if (state.memArmed) {
        flashLcd('SELECT 1-6', 1800);
        announce('Memory armed. Choose preset 1 to 6 to save current station.');
      }
    });

    el.presetSlots.querySelectorAll('.preset-btn').forEach((btn, idx) => {
      btn.addEventListener('click', () => handlePresetAction(idx, false));
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        handlePresetAction(idx, true);
      });
    });

    // Directory Tabs
    el.tabButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.dataset.tab;
        el.tabButtons.forEach(b => {
          const active = b.dataset.tab === state.activeTab;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
        renderStationList();
      });
    });

    el.refreshBtn.addEventListener('click', () => fetchStations(true));

    // Search & Filters
    let searchTimer = null;
    el.searchInput.addEventListener('input', () => {
      const val = el.searchInput.value;
      state.filters.query = val;
      el.clearSearchBtn.classList.toggle('hidden', !val);
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => fetchStations(true), 320);
    });

    el.clearSearchBtn.addEventListener('click', () => {
      el.searchInput.value = '';
      state.filters.query = '';
      el.clearSearchBtn.classList.add('hidden');
      el.searchInput.focus();
      fetchStations(true);
    });

    el.regionSelect.addEventListener('change', () => {
      state.filters.region = el.regionSelect.value;
      populateCountries();
      fetchStations(true);
    });

    el.countrySelect.addEventListener('change', () => {
      state.filters.countrycode = el.countrySelect.value;
      fetchStations(true);
    });

    el.genreSelect.addEventListener('change', () => {
      state.filters.tag = el.genreSelect.value;
      syncGenrePills();
      fetchStations(true);
    });

    el.sortSelect.addEventListener('change', () => {
      state.filters.sort = el.sortSelect.value;
      fetchStations(true);
    });

    el.resetFiltersBtn.addEventListener('click', () => {
      state.filters = {
        query: '',
        region: 'all',
        countrycode: '',
        tag: '',
        sort: 'clickcount'
      };
      el.searchInput.value = '';
      el.clearSearchBtn.classList.add('hidden');
      el.regionSelect.value = 'all';
      populateCountries();
      el.genreSelect.value = '';
      el.sortSelect.value = 'clickcount';
      syncGenrePills();
      fetchStations(true);
    });

    el.loadMoreBtn.addEventListener('click', () => fetchStations(false));

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape' && state.libraryOpen) {
          setLibraryOpen(false);
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepStation(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepStation(-1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setVolume(state.settings.volume + 0.05, true);
        api.saveSettings({ volume: state.settings.volume });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setVolume(state.settings.volume - 0.05, true);
        api.saveSettings({ volume: state.settings.volume });
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        toggleFavorite(state.currentStation);
      } else if (e.key.toLowerCase() === 'p') {
        togglePower();
      } else if (e.key.toLowerCase() === 'l') {
        setLibraryOpen(!state.libraryOpen);
      } else if (e.key.toLowerCase() === 'd') {
        cycleDisplayMode();
      } else if (e.key.toLowerCase() === 'e') {
        cycleEqPreset();
      } else if (e.key === 'Escape' && state.libraryOpen) {
        setLibraryOpen(false);
      } else if (/^[1-6]$/.test(e.key)) {
        handlePresetAction(Number(e.key) - 1, e.shiftKey);
      }
    });
  }

  async function init() {
    updateClock();
    setInterval(updateClock, 15000);
    bindEvents();

    const saved = await api.loadState();
    state.presets = saved.presets;
    state.favorites = saved.favorites;
    state.recents = saved.recents;
    state.settings = { ...state.settings, ...saved.settings };
    state.currentStation = saved.settings.lastStation || null;

    engine.setVolume(state.settings.volume);
    engine.setMuted(state.settings.muted);
    engine.setStaticFx(state.settings.staticFx);
    engine.setEqPreset(state.settings.eqPreset || 'FLAT');

    el.pinBtn.classList.toggle('active', state.settings.alwaysOnTop);
    el.pinBtn.setAttribute('aria-pressed', String(state.settings.alwaysOnTop));
    el.staticBtn.classList.toggle('active', state.settings.staticFx);
    el.staticBtn.setAttribute('aria-pressed', String(state.settings.staticFx));
    el.favCount.textContent = String(state.favorites.length);

    updateVolumeVisual();
    updateDisplayAndControls();

    try {
      const [regions, countries, genres] = await Promise.all([
        api.getRegions(),
        api.getCountries(),
        api.getGenres()
      ]);
      state.regions = regions;
      state.countries = countries;
      state.genres = genres;
      populateRegions();
      populateCountries();
      populateGenres();
    } catch {
      el.resultsSummary.textContent = 'Could not load directory metadata';
    }

    await fetchStations(true);
  }

  init();
})();
