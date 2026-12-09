(function (root) {
  'use strict';

  const HKMJ = (root.HKMJ = root.HKMJ || {});

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.voiceEnabled = true;
    }

    _ensureCtx() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = root.AudioContext || root.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    // Crisp authentic ivory-jade Mahjong tile click!
    playTileClick(pitch = 1.0) {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime;

      // Short percussive click noise burst
      const bufferSize = Math.floor(ctx.sampleRate * 0.032);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const env = Math.exp(-i / (bufferSize * 0.18));
        data[i] = (Math.random() * 2 - 1) * env;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400 * pitch, now);
      filter.Q.setValueAtTime(3.2, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);

      // Subtle resonant ceramic body ping
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980 * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(420 * pitch, now + 0.04);
      oscGain.gain.setValueAtTime(0.14, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.connect(oscGain);
      oscGain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    }

    playSelect() {
      this.playTileClick(1.25);
    }

    playDiscard() {
      this.playTileClick(0.92);
    }

    playCall(type) {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      // Resonant wooden block + bright pentatonic accent
      const freqs = {
        chow: [523.25, 659.25],
        pong: [587.33, 880],
        kong: [440, 659.25, 880],
        flower: [659.25, 783.99, 1046.5],
        riichi: [523.25, 659.25, 783.99, 1046.5],
        skill: [659.25, 880, 1174.66, 1318.5]
      };
      const notes = freqs[type] || [587.33];
      notes.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type === 'riichi' ? 'sawtooth' : 'triangle';
        const t = now + idx * 0.065;
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(type === 'riichi' ? 0.09 : 0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    }

    playDangerPulse() {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      [880, 660, 880].forEach((f, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t = now + i * 0.11;
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.13);
      });
    }

    playWinFanfare() {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      // Joyful Chinese pentatonic celebration arpeggio (C5, D5, E5, G5, A5, C6)
      const notes = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
      notes.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const t = now + idx * 0.075;
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.16, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.48);
      });
    }

    speakCantonese(text) {
      if (this.muted || !this.voiceEnabled) return;
      if (typeof root.speechSynthesis === 'undefined') return;
      try {
        root.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'zh-HK';
        utter.rate = 1.15;
        utter.volume = 0.85;
        const voices = root.speechSynthesis.getVoices();
        const hkVoice =
          voices.find((v) => v.lang && v.lang.toLowerCase().includes('zh-hk')) ||
          voices.find((v) => v.lang && v.lang.toLowerCase().includes('yue')) ||
          voices.find((v) => v.lang && v.lang.toLowerCase().includes('zh'));
        if (hkVoice) utter.voice = hkVoice;
        root.speechSynthesis.speak(utter);
      } catch (_) {}
    }
  }

  HKMJ.audio = new SoundEngine();
})(typeof window !== 'undefined' ? window : globalThis);
