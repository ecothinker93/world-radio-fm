'use strict';

const EQ_PRESETS = {
  FLAT: { low: 0, mid: 0, high: 0 },
  BASS: { low: 7, mid: -1, high: 1.5 },
  POP: { low: 3.5, mid: 2.5, high: 4 },
  ROCK: { low: 5, mid: -2, high: 5 },
  JAZZ: { low: 3, mid: 1.5, high: 3.5 },
  VOCAL: { low: -2, mid: 5.5, high: 2 }
};

class RadioAudioEngine {
  constructor(audioElement, canvasElement, callbacks = {}) {
    this.audio = audioElement;
    this.canvas = canvasElement;
    this.ctx2d = canvasElement ? canvasElement.getContext('2d') : null;
    this.callbacks = callbacks;

    this.hls = null;
    this.audioCtx = null;
    this.analyser = null;
    this.sourceNode = null;
    this.lowFilter = null;
    this.midFilter = null;
    this.highFilter = null;
    this.freqData = null;

    this.volume = 0.78;
    this.muted = false;
    this.staticFxEnabled = true;
    this.eqPreset = 'FLAT';
    this.isPlaying = false;
    this.isBuffering = false;
    this.tuneSequence = 0;

    this.barLevels = new Float32Array(16);
    this.animFrame = null;
    this.phase = 0;

    this.bindAudioEvents();
    this.applyVolume();
    this.startVisualizerLoop();
  }

  bindAudioEvents() {
    const a = this.audio;
    a.addEventListener('playing', () => {
      this.isPlaying = true;
      this.isBuffering = false;
      this.callbacks.onStateChange?.('playing');
    });
    a.addEventListener('waiting', () => {
      this.isBuffering = true;
      this.callbacks.onStateChange?.('buffering');
    });
    a.addEventListener('pause', () => {
      this.isPlaying = false;
      this.isBuffering = false;
      this.callbacks.onStateChange?.('paused');
    });
    a.addEventListener('error', () => {
      this.isPlaying = false;
      this.isBuffering = false;
      this.callbacks.onError?.('Stream unavailable');
    });
  }

  ensureAudioContext() {
    if (this.audioCtx) {
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.audioCtx = new AudioCtx();
      this.lowFilter = this.audioCtx.createBiquadFilter();
      this.lowFilter.type = 'lowshelf';
      this.lowFilter.frequency.value = 180;

      this.midFilter = this.audioCtx.createBiquadFilter();
      this.midFilter.type = 'peaking';
      this.midFilter.frequency.value = 1200;
      this.midFilter.Q.value = 1.0;

      this.highFilter = this.audioCtx.createBiquadFilter();
      this.highFilter.type = 'highshelf';
      this.highFilter.frequency.value = 5200;

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.76;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

      this.sourceNode = this.audioCtx.createMediaElementSource(this.audio);
      this.sourceNode.connect(this.lowFilter);
      this.lowFilter.connect(this.midFilter);
      this.midFilter.connect(this.highFilter);
      this.highFilter.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);

      this.applyEqGains();
    } catch {
      this.analyser = null;
    }
  }

  setEqPreset(name) {
    if (!EQ_PRESETS[name]) return;
    this.eqPreset = name;
    this.applyEqGains();
  }

  applyEqGains() {
    if (!this.audioCtx || !this.lowFilter || !this.midFilter || !this.highFilter) return;
    const preset = EQ_PRESETS[this.eqPreset] || EQ_PRESETS.FLAT;
    const now = this.audioCtx.currentTime;
    this.lowFilter.gain.setTargetAtTime(preset.low, now, 0.04);
    this.midFilter.gain.setTargetAtTime(preset.mid, now, 0.04);
    this.highFilter.gain.setTargetAtTime(preset.high, now, 0.04);
  }

  playStaticBurst(durationSec = 0.22) {
    if (!this.staticFxEnabled || this.muted || this.volume <= 0.02) return;
    this.ensureAudioContext();
    if (!this.audioCtx) return;

    try {
      const sampleRate = this.audioCtx.sampleRate;
      const frameCount = Math.floor(sampleRate * durationSec);
      const buffer = this.audioCtx.createBuffer(1, frameCount, sampleRate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < frameCount; i++) {
        channel[i] = (Math.random() * 2 - 1) * 0.4;
      }

      const noise = this.audioCtx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1850;
      filter.Q.value = 0.7;

      const gain = this.audioCtx.createGain();
      const peak = Math.min(0.11, this.volume * 0.13);
      const now = this.audioCtx.currentTime;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(peak, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.audioCtx.destination);
      noise.start(now);
      noise.stop(now + durationSec + 0.02);
    } catch {
      // Ignore audio FX errors
    }
  }

  destroyHls() {
    if (this.hls) {
      try {
        this.hls.destroy();
      } catch {
        // Ignore teardown errors
      }
      this.hls = null;
    }
  }

  async tune(station) {
    const seq = ++this.tuneSequence;
    this.destroyHls();
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();

    this.isPlaying = false;
    this.isBuffering = true;
    this.callbacks.onStateChange?.('buffering');
    this.playStaticBurst(0.2);

    this.ensureAudioContext();

    let resolved = { url: station.url, isHls: Boolean(station.hls) };
    try {
      resolved = await window.radioApp.resolveStream(station.url);
    } catch {
      // Use direct URL
    }

    if (seq !== this.tuneSequence) return;

    const streamUrl = resolved.url || station.url;
    const useHls = resolved.isHls || /\.m3u8(\?|$)/i.test(streamUrl);

    try {
      if (useHls && typeof window.Hls !== 'undefined' && window.Hls.isSupported()) {
        this.hls = new window.Hls({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 15
        });
        this.hls.on(window.Hls.Events.ERROR, (_evt, data) => {
          if (data.fatal && seq === this.tuneSequence) {
            this.destroyHls();
            this.tryDirectFallback(station, seq);
          }
        });
        this.hls.loadSource(streamUrl);
        this.hls.attachMedia(this.audio);
        await this.audio.play();
      } else {
        this.audio.crossOrigin = 'anonymous';
        this.audio.src = streamUrl;
        await this.audio.play();
      }
    } catch {
      if (seq === this.tuneSequence) {
        await this.tryDirectFallback(station, seq);
      }
    }
  }

  async tryDirectFallback(station, seq) {
    if (seq !== this.tuneSequence) return;
    const altUrl = station.fallbackUrl || station.url;
    try {
      this.audio.crossOrigin = 'anonymous';
      this.audio.src = altUrl;
      await this.audio.play();
    } catch {
      if (seq === this.tuneSequence) {
        this.isBuffering = false;
        this.isPlaying = false;
        this.callbacks.onError?.('Could not play stream');
      }
    }
  }

  pause() {
    this.tuneSequence++;
    this.destroyHls();
    this.audio.pause();
    this.isPlaying = false;
    this.isBuffering = false;
    this.callbacks.onStateChange?.('paused');
  }

  stop() {
    this.tuneSequence++;
    this.destroyHls();
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.isPlaying = false;
    this.isBuffering = false;
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val) || 0));
    this.applyVolume();
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this.applyVolume();
  }

  setStaticFx(enabled) {
    this.staticFxEnabled = Boolean(enabled);
  }

  applyVolume() {
    this.audio.muted = this.muted;
    this.audio.volume = this.muted ? 0 : this.volume;
  }

  startVisualizerLoop() {
    if (!this.ctx2d || !this.canvas) return;
    const ctx = this.ctx2d;
    const barCount = this.barLevels.length;

    const render = () => {
      this.animFrame = requestAnimationFrame(render);
      const w = this.canvas.width;
      const h = this.canvas.height;
      ctx.clearRect(0, 0, w, h);

      let hasLiveFft = false;
      if (this.isPlaying && this.analyser && this.freqData) {
        this.analyser.getByteFrequencyData(this.freqData);
        let energy = 0;
        for (let i = 0; i < 32; i++) energy += this.freqData[i];
        hasLiveFft = energy > 12;
      }

      this.phase += 0.085;
      const gap = 2;
      const barW = Math.max(3, Math.floor((w - gap * (barCount - 1)) / barCount));

      for (let i = 0; i < barCount; i++) {
        let target = 0.08;
        if (this.isPlaying && !this.muted && this.volume > 0.01) {
          if (hasLiveFft) {
            const bin = Math.min(this.freqData.length - 1, Math.floor(i * 2.1) + 1);
            target = Math.max(0.1, (this.freqData[bin] / 255) * 0.98);
          } else {
            const waveA = Math.sin(this.phase + i * 0.55) * 0.5 + 0.5;
            const waveB = Math.cos(this.phase * 1.4 - i * 0.35) * 0.5 + 0.5;
            const envelope = 1 - Math.abs(i / (barCount - 1) - 0.42);
            target = Math.max(0.12, (waveA * 0.55 + waveB * 0.45) * envelope * 0.85);
          }
        } else if (this.isBuffering) {
          const pulse = Math.sin(this.phase * 1.8 - i * 0.4) * 0.5 + 0.5;
          target = 0.1 + pulse * 0.3;
        }

        const prev = this.barLevels[i];
        this.barLevels[i] = target > prev ? prev + (target - prev) * 0.48 : prev + (target - prev) * 0.2;

        // Segmented amber LED bars matching the Single-DIN dot-matrix display
        const segCount = 6;
        const litSegs = Math.max(1, Math.round(this.barLevels[i] * segCount));
        const segH = Math.floor((h - (segCount - 1) * 2) / segCount);
        const x = i * (barW + gap);

        for (let s = 0; s < segCount; s++) {
          const y = h - (s + 1) * segH - s * 2;
          if (s < litSegs) {
            ctx.fillStyle = s >= 4 ? '#ffb85c' : '#ff8c1a';
          } else {
            ctx.fillStyle = 'rgba(255, 140, 26, 0.11)';
          }
          ctx.fillRect(x, y, barW, segH);
        }
      }
    };

    render();
  }
}

window.EQ_PRESET_NAMES = Object.keys(EQ_PRESETS);
window.RadioAudioEngine = RadioAudioEngine;
