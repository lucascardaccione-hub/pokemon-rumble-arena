// Sintetizador Web Audio API para SFX de combate frenético y música estilo Arcade

class ArcadeAudio {
  constructor() {
    this.ctx = null;
    this.sfxEnabled = true;
    this.musicEnabled = true;
    this.musicTimer = null;
    this.musicStep = 0;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.isIntense = false; // sube intensidad cuando alguien tiene poca vida o Mega activa
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.7;
    this.masterGain.connect(this.ctx.destination);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.85;
    this.sfxGain.connect(this.masterGain);

    // Filtro cálido para la música (elimina el zumbido estridente 8-bit y suena orquestal/DS)
    this.musicFilter = this.ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 2500;
    this.musicFilter.Q.value = 0.7;

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.1; // Volumen de fondo suave para no tapar los efectos ni molestar
    this.musicGain.connect(this.musicFilter);
    this.musicFilter.connect(this.masterGain);
  }

  toggleMusic() {
    this.init();
    this.musicEnabled = !this.musicEnabled;
    if (!this.musicEnabled) {
      this.stopMusic();
    } else {
      this.startBattleMusic();
    }
    return this.musicEnabled;
  }

  toggleSfx() {
    this.init();
    this.sfxEnabled = !this.sfxEnabled;
    return this.sfxEnabled;
  }

  playTone(freq, endFreq, duration, type = 'square', vol = 0.25, delay = 0, targetGain = null) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(targetGain || this.sfxGain);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playNoise(duration, filterFreq = 1200, vol = 0.3, filterType = 'bandpass', delay = 0) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, filterFreq * 0.25), now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    noise.start(now);
    noise.stop(now + duration + 0.02);
  }

  play(name) {
    this.init();
    if (!this.sfxEnabled || !this.ctx) return;

    switch (name) {
      case 'uiHover':
        this.playTone(520, 660, 0.05, 'triangle', 0.12);
        break;
      case 'uiSelect':
        this.playTone(440, 880, 0.11, 'square', 0.18);
        this.playTone(660, 1120, 0.12, 'triangle', 0.15, 0.04);
        break;
      case 'countdown':
        this.playTone(480, 460, 0.16, 'square', 0.24);
        break;
      case 'fightStart':
        this.playTone(523.25, 523.25, 0.1, 'square', 0.25, 0);
        this.playTone(659.25, 659.25, 0.1, 'square', 0.25, 0.08);
        this.playTone(783.99, 1046.5, 0.32, 'sawtooth', 0.3, 0.16);
        break;
      case 'jump':
        this.playTone(190, 460, 0.12, 'sine', 0.2);
        break;
      case 'doubleJump':
        this.playTone(300, 740, 0.14, 'triangle', 0.22);
        this.playNoise(0.08, 1800, 0.12, 'highpass');
        break;
      case 'dash':
        this.playNoise(0.14, 2200, 0.25, 'bandpass');
        this.playTone(320, 140, 0.12, 'sawtooth', 0.18);
        break;
      case 'hitLight':
        this.playTone(210, 75, 0.09, 'triangle', 0.32);
        this.playNoise(0.07, 1500, 0.26, 'lowpass');
        break;
      case 'hitHeavy':
        this.playTone(165, 42, 0.2, 'sawtooth', 0.42);
        this.playNoise(0.18, 950, 0.42, 'lowpass');
        this.playTone(420, 110, 0.14, 'square', 0.22);
        break;
      case 'wallBounce':
        this.playTone(130, 36, 0.26, 'sawtooth', 0.48);
        this.playNoise(0.22, 600, 0.45, 'lowpass');
        break;
      case 'shield':
        this.playTone(780, 520, 0.1, 'sine', 0.22);
        break;
      case 'parry':
        this.playTone(950, 1680, 0.18, 'triangle', 0.35);
        this.playTone(1260, 2100, 0.22, 'sine', 0.28, 0.03);
        break;
      case 'electric':
        this.playTone(920, 280, 0.14, 'sawtooth', 0.25);
        this.playTone(1350, 480, 0.12, 'square', 0.2, 0.04);
        this.playNoise(0.14, 3400, 0.22, 'highpass');
        break;
      case 'fire':
        this.playNoise(0.26, 750, 0.36, 'lowpass');
        this.playTone(180, 80, 0.22, 'sawtooth', 0.22);
        break;
      case 'water':
        this.playNoise(0.16, 2100, 0.24, 'bandpass');
        this.playTone(540, 880, 0.12, 'sine', 0.2);
        break;
      case 'psychic':
        this.playTone(620, 980, 0.22, 'sine', 0.24);
        this.playTone(930, 460, 0.24, 'triangle', 0.18, 0.04);
        break;
      case 'ghost':
        this.playTone(280, 190, 0.26, 'sawtooth', 0.22);
        this.playTone(410, 590, 0.22, 'sine', 0.2, 0.05);
        break;
      case 'aura':
        this.playTone(340, 860, 0.22, 'sawtooth', 0.28);
        this.playNoise(0.18, 1600, 0.22, 'bandpass');
        break;
      case 'pickup':
        this.playTone(587.33, 587.33, 0.08, 'triangle', 0.24, 0);
        this.playTone(880, 1174.66, 0.18, 'triangle', 0.26, 0.07);
        break;
      case 'mega':
        [261.6, 329.6, 392.0, 523.25, 659.25, 783.99].forEach((n, idx) => {
          this.playTone(n, n * 1.03, 0.22, 'sawtooth', 0.24, idx * 0.05);
        });
        this.playNoise(0.42, 1800, 0.3, 'bandpass', 0.05);
        break;
      case 'ultimate':
        this.playTone(150, 620, 0.35, 'sawtooth', 0.38);
        this.playTone(300, 1240, 0.38, 'square', 0.28, 0.06);
        this.playNoise(0.45, 1100, 0.4, 'lowpass', 0.08);
        break;
      case 'ko':
        this.playNoise(0.55, 620, 0.5, 'lowpass');
        this.playTone(220, 40, 0.55, 'sawtooth', 0.45);
        this.playTone(160, 32, 0.6, 'square', 0.35, 0.05);
        break;
      case 'victory':
        [523.25, 659.25, 783.99, 1046.5].forEach((n, idx) => {
          this.playTone(n, n, idx === 3 ? 0.45 : 0.14, 'square', 0.24, idx * 0.12);
        });
        break;
    }
  }

  playMusicVoice(freq, duration, type = 'triangle', vol = 0.16, attack = 0.015, detuneCents = 0) {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(25, freq), now);
    if (detuneCents) osc.detune.setValueAtTime(detuneCents, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.musicGain);

    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  startBattleMusic() {
    this.init();
    this.stopMusic();
    if (!this.musicEnabled || !this.ctx) return;

    // Tema épico estilo Combate Pokémon Clásico (DS / Orquestal cálido en Mi menor, 142 BPM)
    // 64 pasos (4 compases completos) con melodía heroica, acordes de cuerdas/metales y bajo firme
    const stepMs = 105;

    // Progresión clásica de batalla Pokémon: Em -> C -> D -> B7/Em
    const barRoots = [82.41, 65.41, 73.42, 61.74]; // E2, C2, D2, B1
    const barChords = [
      [164.81, 196.0, 246.94], // Em
      [130.81, 164.81, 196.0], // C
      [146.83, 185.0, 220.0], // D
      [123.47, 155.56, 185.0], // B
    ];

    // Melodía de 64 semicorcheas (estilo duelo de Entrenador / Campeón)
    const melody64 = [
      // Compás 1 (Em)
      329.63, 0, 392.0, 493.88, 659.25, 0, 587.33, 493.88,
      440.0, 493.88, 523.25, 0, 493.88, 440.0, 392.0, 329.63,
      // Compás 2 (C)
      261.63, 0, 329.63, 392.0, 523.25, 0, 493.88, 440.0,
      392.0, 440.0, 493.88, 0, 440.0, 392.0, 329.63, 293.66,
      // Compás 3 (D)
      293.66, 0, 369.99, 440.0, 587.33, 0, 523.25, 493.88,
      440.0, 493.88, 587.33, 659.25, 587.33, 523.25, 493.88, 440.0,
      // Compás 4 (B7 -> resolución épica)
      493.88, 0, 440.0, 392.0, 369.99, 0, 440.0, 493.88,
      587.33, 0, 659.25, 0, 739.99, 659.25, 587.33, 493.88,
    ];

    this.musicStep = 0;
    this.musicTimer = setInterval(() => {
      if (!this.musicEnabled || !this.ctx || this.ctx.state !== 'running') return;

      const idx64 = this.musicStep % 64;
      const s = idx64 % 16;
      const bar = Math.floor(idx64 / 16);
      const shift = this.isIntense ? 1.05946 : 1.0; // Sube medio tono en momentos críticos

      // 1. Pad armónico de cuerdas/metales al inicio y mitad de cada compás
      if (s === 0 || s === 8) {
        const chord = barChords[bar];
        chord.forEach((n) => {
          this.playMusicVoice(n * shift, 0.78, 'triangle', 0.085, 0.06, -4);
          this.playMusicVoice(n * shift, 0.78, 'sine', 0.065, 0.06, 4);
        });
      }

      // 2. Bajo orquestal cálido (octavas suaves sin estridencia)
      const root = barRoots[bar] * shift;
      if (s % 2 === 0) {
        const bassNote = s % 4 === 2 ? root * 2 : root;
        this.playMusicVoice(bassNote, 0.17, 'triangle', 0.24, 0.01);
        this.playMusicVoice(bassNote * 0.5, 0.17, 'sine', 0.16, 0.01);
      }

      // 3. Melodía principal (sintetizador cálido DS con armónico de flauta/metal)
      const mel = melody64[idx64];
      if (mel > 0) {
        const dur = s % 4 === 0 ? 0.24 : 0.16;
        this.playMusicVoice(mel * shift, dur, 'triangle', 0.2, 0.015, 0);
        this.playMusicVoice(mel * shift * 2, dur * 0.85, 'sine', 0.055, 0.02, 5);
      }

      // 4. Percusión suave (bombo profundo y platillo sutil)
      if (s === 0 || s === 6 || s === 8) {
        this.playTone(115, 42, 0.09, 'sine', 0.26, 0, this.musicGain);
      } else if (s === 4 || s === 12) {
        this.playTone(190, 95, 0.05, 'triangle', 0.12, 0, this.musicGain);
      }

      this.musicStep++;
    }, stepMs);
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const audio = new ArcadeAudio();
