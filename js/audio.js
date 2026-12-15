(function (root) {
  'use strict';

  const HKMJ = (root.HKMJ = root.HKMJ || {});

  // Pre-recorded authentic voice clips:
  // - HK Cantonese: uses exact Tone 3 (陰去, 33) for 「上」(soeng3) & 「糊 / 食糊」(wu3 / sik6 wu3)
  // - Japanese: authentic Tokyo Japanese callouts (チー / ポン / カン / リーチ / ダブルリーチ / ロン / ツモ)
  const VOICE_CLIPS = {
    hk: {
      chow: 'assets/audio/hk_chow.m4a',
      pong: 'assets/audio/hk_pong.m4a',
      kong: 'assets/audio/hk_kong.m4a',
      riichi: 'assets/audio/hk_riichi.m4a',
      double_riichi: 'assets/audio/hk_riichi.m4a',
      hu: 'assets/audio/hk_hu.m4a',
      hu_short: 'assets/audio/hk_hu_short.m4a',
      ron: 'assets/audio/hk_hu.m4a',
      tsumo: 'assets/audio/hk_tsumo.m4a',
      flower: 'assets/audio/hk_flower.m4a'
    },
    jp: {
      chow: 'assets/audio/jp_chow.m4a',
      pong: 'assets/audio/jp_pong.m4a',
      kong: 'assets/audio/jp_kong.m4a',
      riichi: 'assets/audio/jp_riichi.m4a',
      double_riichi: 'assets/audio/jp_double_riichi.m4a',
      hu: 'assets/audio/jp_ron.m4a',
      ron: 'assets/audio/jp_ron.m4a',
      tsumo: 'assets/audio/jp_tsumo.m4a'
    }
  };

  // Fallback TTS strings if <audio> fails to play
  // HK uses Tone-3 phonetic homophones (相=soeng3, 食護=sik6 wu3) so browser TTS preserves Tone 3
  const VOICE_TTS_FALLBACK = {
    hk: {
      lang: 'zh-HK',
      map: {
        chow: '相',
        pong: '碰',
        kong: '槓',
        riichi: '立直',
        double_riichi: '雙立直',
        hu: '食護',
        hu_short: '護',
        ron: '食護',
        tsumo: '自摸',
        flower: '補花'
      }
    },
    jp: {
      lang: 'ja-JP',
      map: {
        chow: 'チー',
        pong: 'ポン',
        kong: 'カン',
        riichi: 'リーチ',
        double_riichi: 'ダブルリーチ',
        hu: 'ロン',
        ron: 'ロン',
        tsumo: 'ツモ'
      }
    }
  };

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.voiceEnabled = true;
      this._clipCache = {};
      this._activeVoiceEl = null;
      this._preloadVoices();
    }

    _preloadVoices() {
      if (typeof root.Audio === 'undefined') return;
      for (const ruleset of Object.keys(VOICE_CLIPS)) {
        this._clipCache[ruleset] = {};
        for (const [key, src] of Object.entries(VOICE_CLIPS[ruleset])) {
          try {
            const el = new root.Audio(src);
            el.preload = 'auto';
            el.volume = 0.92;
            this._clipCache[ruleset][key] = el;
          } catch (_) {}
        }
      }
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
    playTileClick(pitch = 1.0, volume = 0.32) {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime;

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
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);

      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980 * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(420 * pitch, now + 0.04);
      oscGain.gain.setValueAtTime(volume * 0.44, now);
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

    // Sequential crisp tile-flip click for 開牌 reveal wave
    playTileFlip(index = 0) {
      const pitch = 0.94 + Math.min(index, 14) * 0.032;
      this.playTileClick(pitch, 0.22);
    }

    // Heavy dramatic tile slam when the winning tile hits the felt!
    playTileSlam(tier = 1) {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const intensity = Math.min(Math.max(tier, 1), 4);

      // Sharp ivory snap
      this.playTileClick(0.76, 0.44 + intensity * 0.04);

      // Deep wooden table thud
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(140 + intensity * 12, now);
      sub.frequency.exponentialRampToValueAtTime(38, now + 0.24 + intensity * 0.05);
      subGain.gain.setValueAtTime(0.28 + intensity * 0.06, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28 + intensity * 0.06);
      sub.connect(subGain);
      subGain.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.36 + intensity * 0.06);

      // High metallic sparkle for Tier 3 & 4
      if (intensity >= 3) {
        [1046.5, 1318.5, 1567.98, 2093].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          const t = now + 0.02 + i * 0.035;
          osc.frequency.setValueAtTime(freq, t);
          g.gain.setValueAtTime(0.09, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.48);
        });
      }
    }

    playCall(type) {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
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

    // Tiered Win Fanfare (tier 1: Standard, 2: High/Mangan, 3: Limit/Baiman, 4: Yakuman/Supernova)
    playWinFanfare(tier = 1) {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const tLevel = Math.min(Math.max(Number(tier) || 1, 1), 4);

      if (tLevel === 1) {
        // Tier 1: Crisp joyful pentatonic arpeggio
        const notes = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
        notes.forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          const t = now + idx * 0.072;
          osc.frequency.setValueAtTime(f, t);
          gain.gain.setValueAtTime(0.15, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.48);
        });
        return;
      }

      if (tLevel === 2) {
        // Tier 2 (大牌 / 滿貫): Bold brassy harmonic sweep + warm bass hit
        const bass = ctx.createOscillator();
        const bassG = ctx.createGain();
        bass.type = 'sine';
        bass.frequency.setValueAtTime(130.81, now);
        bassG.gain.setValueAtTime(0.24, now);
        bassG.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
        bass.connect(bassG);
        bassG.connect(ctx.destination);
        bass.start(now);
        bass.stop(now + 0.75);

        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        notes.forEach((f, idx) => {
          ['triangle', 'sawtooth'].forEach((wave, wIdx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = wave;
            const t = now + idx * 0.07;
            osc.frequency.setValueAtTime(f, t);
            gain.gain.setValueAtTime(wIdx === 0 ? 0.14 : 0.045, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t);
            osc.stop(t + 0.66);
          });
        });
        return;
      }

      if (tLevel === 3) {
        // Tier 3 (滿糊 / 倍滿～三倍滿): Dramatic taiko punch + radiant orchestral cascade
        [110, 164.81].forEach((f, i) => {
          const b = ctx.createOscillator();
          const bg = ctx.createGain();
          b.type = 'sine';
          const t = now + i * 0.12;
          b.frequency.setValueAtTime(f, t);
          b.frequency.exponentialRampToValueAtTime(48, t + 0.35);
          bg.gain.setValueAtTime(0.28, t);
          bg.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
          b.connect(bg);
          bg.connect(ctx.destination);
          b.start(t);
          b.stop(t + 0.6);
        });

        const sweep = [392, 523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
        sweep.forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
          const t = now + idx * 0.062;
          osc.frequency.setValueAtTime(f, t);
          gain.gain.setValueAtTime(idx % 2 === 0 ? 0.065 : 0.14, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.9);
        });
        return;
      }

      // Tier 4 (例牌 / 役滿): Celestial supernova gong + blazing glissando + majestic chord!
      const gong = ctx.createOscillator();
      const gongGain = ctx.createGain();
      gong.type = 'sine';
      gong.frequency.setValueAtTime(98, now);
      gong.frequency.exponentialRampToValueAtTime(42, now + 0.9);
      gongGain.gain.setValueAtTime(0.36, now);
      gongGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
      gong.connect(gongGain);
      gongGain.connect(ctx.destination);
      gong.start(now);
      gong.stop(now + 1.3);

      const gliss = [261.63, 329.63, 392, 523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5, 1567.98, 2093];
      gliss.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx > 6 ? 'triangle' : 'sawtooth';
        const t = now + idx * 0.048;
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(idx > 6 ? 0.13 : 0.06, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 1.0);
      });

      // Sustained celestial final chord
      [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98].forEach((f) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const t = now + 0.45;
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.075, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 1.3);
      });
    }

    // Play authentic ruleset-matched voice callout (HK Cantonese Tone-3 or Tokyo Japanese)
    playVoiceCall(callType, ruleset = 'hk') {
      if (this.muted || !this.voiceEnabled) return null;
      const rs = ruleset === 'jp' ? 'jp' : 'hk';
      const clipSrc = VOICE_CLIPS[rs] && VOICE_CLIPS[rs][callType];
      if (!clipSrc) return null;

      // Stop any currently playing voice call so callouts don't clash
      if (this._activeVoiceEl) {
        try {
          this._activeVoiceEl.pause();
          this._activeVoiceEl.currentTime = 0;
        } catch (_) {}
      }

      if (typeof root.Audio !== 'undefined') {
        try {
          const cached = this._clipCache[rs] && this._clipCache[rs][callType];
          const el = cached ? cached.cloneNode(true) : new root.Audio(clipSrc);
          el.volume = 0.95;
          this._activeVoiceEl = el;
          const p = el.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => this._speakFallback(callType, rs));
          }
          return clipSrc;
        } catch (_) {
          this._speakFallback(callType, rs);
          return clipSrc;
        }
      }

      this._speakFallback(callType, rs);
      return clipSrc;
    }

    _speakFallback(callType, ruleset) {
      const cfg = VOICE_TTS_FALLBACK[ruleset];
      if (!cfg) return;
      const text = cfg.map[callType];
      if (!text) return;
      this._speakTTS(text, cfg.lang);
    }

    _speakTTS(text, lang) {
      if (this.muted || !this.voiceEnabled) return;
      if (typeof root.speechSynthesis === 'undefined') return;
      try {
        root.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = lang;
        utter.rate = lang === 'ja-JP' ? 1.12 : 1.08;
        utter.volume = 0.9;
        const voices = root.speechSynthesis.getVoices();
        const langLower = lang.toLowerCase();
        const matched =
          voices.find((v) => v.lang && v.lang.toLowerCase().includes(langLower)) ||
          (lang === 'zh-HK'
            ? voices.find((v) => v.lang && (v.lang.toLowerCase().includes('yue') || v.lang.toLowerCase().includes('zh')))
            : voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('ja')));
        if (matched) utter.voice = matched;
        root.speechSynthesis.speak(utter);
      } catch (_) {}
    }

    speakCantonese(text) {
      this._speakTTS(text, 'zh-HK');
    }

    speakJapanese(text) {
      this._speakTTS(text, 'ja-JP');
    }

    getVoiceClipMap() {
      return VOICE_CLIPS;
    }
  }

  HKMJ.audio = new SoundEngine();
})(typeof window !== 'undefined' ? window : globalThis);
