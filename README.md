# World Radio FM (`RT-108`)

A compact desktop FM radio receiver built with Electron, inspired by a Single-DIN amber-backlit hi-fi car stereo head unit and powered by the open [Radio Browser API](https://www.radio-browser.info/).

## Features

- **Single-DIN Amber-Backlit Interface**: Compact matte-black head unit (`748 × 236`) styled in Roboto with an inset amber LCD readout, segmented LED spectrum visualizer, and glowing rotary volume knob.
- **Separate Collapsible Station Library**: Launches compact as just the radio faceplate; click **`LIB`** (or press `L`) to open or collapse the separate floating Station Library panel.
- **Global Search by Region, Country & Genre**: Browse 40,000+ live stations worldwide by World Region, Country, Genre dropdown, expandable quick genre tags, or keyword search.
- **Full Working Radio Controls**:
  - **Rotary Volume Knob** (drag/scroll for volume, click to mute)
  - **Power / Standby** (`P`), **Play / Pause** (`Space`), **Seek Prev / Next** (`←` / `→` or top-right `▲` / `▼`), **Auto-Scan (`SCAN`)**
  - **3-Band Web Audio Equalizer (`EQ`)**: `FLAT`, `BASS`, `POP`, `ROCK`, `JAZZ`, `VOCAL`
  - **Display Modes (`DISP`)**: Cycle Frequency + Station, Full Station Info, or Clock
  - **6 Hardware Presets (`1`–`6`) + `MEM`**: Save and recall favorite stations instantly
  - **Sleep Timer (`CLK`)**: `15m / 30m / 60m / 90m` countdown with gentle fade-out
  - **FM Tuning Static FX (`FX`)**, **Favorites (`FAV`)**, **Recent History**, and **Always-on-Top (`PIN`)**
- **Broad Stream Support**: Native MP3/AAC/OGG/FLAC playback, `.pls`/`.m3u` playlist resolution, and HLS (`.m3u8`) via `hls.js`.

## Getting Started

```bash
npm install
npm start
```

### Build Standalone Windows Installer (`.exe`)

```bash
npm run dist:win
```

Creates `dist/World Radio FM Setup 1.0.0.exe` (x64 NSIS installer with Desktop & Start Menu shortcuts and uninstaller).

> **Note (npm 11+):** If npm blocks Electron's postinstall script, run `node node_modules/electron/install.js` once before `npm start`.

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / Pause |
| `←` / `→` | Previous / Next Station |
| `↑` / `↓` | Volume Up / Down |
| `M` | Mute / Unmute |
| `P` | Power / Standby |
| `L` | Toggle Station Library |
| `D` | Cycle LCD Display Mode |
| `E` | Cycle Equalizer Preset |
| `F` | Toggle Favorite |
| `1` – `6` | Tune Preset `1` – `6` (`Shift+1..6` to save) |
| `Esc` | Collapse Station Library |
