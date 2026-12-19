// Motor de Audio Web Audio API de alta definición para Poke-BattleArena:
// - SFX multicapa detallados (golpes, super-armadura de 3 golpes, ruptura, agarre/revoleo, elementos y despertar de pasiva)
// - Música de batalla Pokémon dinámica en 3 fases que cambia de melodía, armonía y ritmo cuando se activan las Pasivas (50% HP) y Ultimates (25% HP).

class ArcadeAudio {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.sfxEnabled = true;
    this.musicEnabled = true;
    this.musicRunning = false;
    this.musicTimeout = null;
    this.musicStep = 0;
    this.masterGain = null;
    this.musicGain = null;
    this.musicFilter = null;
    this.sfxGain = null;
    this.battleIntensity = 0; // 0: Normal | 1: Pasiva Activa (<=50% HP) | 2: Clímax Ultimate / 15s finales
    this.isIntense = false;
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

    // Buffer de ruido reutilizable (evita crear buffers en cada golpe)
    const len = Math.floor(this.ctx.sampleRate * 1.0);
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // Mezcla balanceada de ruido blanco + rosa cálido para impactos con cuerpo
      lastOut = (lastOut + 0.08 * white) / 1.08;
      data[i] = white * 0.65 + lastOut * 1.4;
    }

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.72;
    this.masterGain.connect(this.ctx.destination);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.88;
    this.sfxGain.connect(this.masterGain);

    this.musicFilter = this.ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 2500;
    this.musicFilter.Q.value = 0.75;

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.1; // Volumen de fondo agradable y discreto
    this.musicGain.connect(this.musicFilter);
    this.musicFilter.connect(this.masterGain);
  }

  setBattleIntensity(level = 0) {
    const clamped = Math.max(0, Math.min(2, level));
    if (this.battleIntensity === clamped) return;
    this.battleIntensity = clamped;
    if (this.ctx && this.musicFilter) {
      const targetCutoff = clamped === 2 ? 3400 : clamped === 1 ? 2950 : 2450;
      this.musicFilter.frequency.setTargetAtTime(targetCutoff, this.ctx.currentTime, 0.25);
    }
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

  playTone(freq, endFreq, duration, type = 'triangle', vol = 0.24, delay = 0, targetGain = null, detune = 0) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (detune) osc.detune.setValueAtTime(detune, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(targetGain || this.sfxGain);

    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  playNoise(duration, filterFreq = 1200, vol = 0.28, filterType = 'bandpass', delay = 0, endFreq = null, q = 1.2) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(60, filterFreq), now);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(60, endFreq !== null ? endFreq : filterFreq * 0.28),
      now + duration
    );

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    noise.start(now, Math.random() * 0.4);
    noise.stop(now + duration + 0.025);
  }

  play(name) {
    this.init();
    if (!this.sfxEnabled || !this.ctx) return;

    switch (name) {
      case 'uiHover':
        this.playTone(560, 720, 0.045, 'sine', 0.09);
        break;
      case 'uiSelect':
        this.playTone(523.25, 783.99, 0.09, 'triangle', 0.16);
        this.playTone(783.99, 1046.5, 0.11, 'sine', 0.14, 0.035);
        break;
      case 'countdown':
        this.playTone(523.25, 493.88, 0.14, 'triangle', 0.2);
        this.playTone(261.63, 246.94, 0.14, 'sine', 0.14);
        break;
      case 'fightStart':
        this.playTone(523.25, 523.25, 0.09, 'triangle', 0.22, 0);
        this.playTone(659.25, 659.25, 0.09, 'triangle', 0.22, 0.07);
        this.playTone(783.99, 1046.5, 0.28, 'sawtooth', 0.22, 0.14);
        this.playNoise(0.18, 2200, 0.16, 'bandpass', 0.14, 900);
        break;
      case 'jump':
        this.playTone(185, 470, 0.11, 'sine', 0.18);
        this.playNoise(0.06, 1600, 0.08, 'highpass', 0, 2600);
        break;
      case 'doubleJump':
        this.playTone(310, 760, 0.13, 'triangle', 0.2);
        this.playTone(465, 980, 0.11, 'sine', 0.12, 0.02);
        this.playNoise(0.09, 2400, 0.12, 'bandpass', 0, 1200);
        break;
      case 'dash':
        this.playNoise(0.14, 2400, 0.24, 'bandpass', 0, 700, 1.8);
        this.playTone(340, 130, 0.11, 'triangle', 0.16);
        break;
      case 'poiseTank':
        // Golpe absorbido por la tolerancia de 3 golpes: impacto blindado firme sin retroceso
        this.playTone(230, 95, 0.09, 'triangle', 0.3);
        this.playTone(740, 520, 0.065, 'sine', 0.16);
        this.playNoise(0.06, 1100, 0.2, 'lowpass', 0, 420);
        break;
      case 'poiseBreak':
        // 4.º golpe o ataque cargado que rompe la tolerancia y empuja al rival
        this.playTone(180, 44, 0.2, 'sawtooth', 0.36);
        this.playTone(620, 180, 0.14, 'triangle', 0.24);
        this.playNoise(0.16, 1850, 0.34, 'bandpass', 0, 380, 1.1);
        break;
      case 'hitLight':
        this.playTone(220, 72, 0.095, 'triangle', 0.3);
        this.playNoise(0.075, 1650, 0.25, 'bandpass', 0, 500);
        break;
      case 'hitHeavy':
        this.playTone(155, 36, 0.24, 'sawtooth', 0.42);
        this.playTone(95, 30, 0.26, 'sine', 0.45);
        this.playNoise(0.21, 1350, 0.42, 'lowpass', 0, 260);
        this.playTone(480, 115, 0.13, 'triangle', 0.22, 0.01);
        break;
      case 'grab':
        // Agarre firme con B
        this.playTone(240, 510, 0.1, 'triangle', 0.26);
        this.playTone(360, 680, 0.09, 'sine', 0.18, 0.025);
        this.playNoise(0.08, 1300, 0.22, 'bandpass', 0, 700, 2.0);
        break;
      case 'grabBreak':
        // Liberación con ← → ← →
        this.playTone(580, 1160, 0.14, 'triangle', 0.28);
        this.playTone(870, 1480, 0.14, 'sine', 0.2, 0.02);
        this.playNoise(0.12, 2600, 0.2, 'highpass');
        break;
      case 'throwHurl':
        // Revoleo potente al soltar B con dirección
        this.playNoise(0.24, 650, 0.38, 'bandpass', 0, 2200, 1.5);
        this.playTone(260, 58, 0.22, 'sawtooth', 0.36);
        this.playTone(130, 38, 0.24, 'sine', 0.38, 0.02);
        break;
      case 'wallBounce':
        this.playTone(125, 34, 0.26, 'sawtooth', 0.44);
        this.playNoise(0.22, 680, 0.42, 'lowpass', 0, 180);
        break;
      case 'shield':
        this.playTone(840, 560, 0.1, 'sine', 0.22);
        this.playTone(1260, 880, 0.08, 'triangle', 0.12, 0.01);
        break;
      case 'parry':
        this.playTone(950, 1680, 0.18, 'triangle', 0.32);
        this.playTone(1260, 2100, 0.22, 'sine', 0.26, 0.03);
        break;
      case 'passiveAwaken':
        // Despertar de Pasiva a 50% HP: acorde cristalino ascendente + aura energética
        [329.63, 415.3, 493.88, 659.25].forEach((n, idx) => {
          this.playTone(n, n * 1.02, 0.26, 'triangle', 0.2, idx * 0.045);
          this.playTone(n * 2, n * 2.02, 0.22, 'sine', 0.1, idx * 0.045);
        });
        this.playNoise(0.32, 900, 0.24, 'bandpass', 0.02, 2600, 1.6);
        break;
      case 'electric':
        this.playTone(1150, 310, 0.13, 'sawtooth', 0.24);
        this.playTone(1580, 520, 0.11, 'triangle', 0.2, 0.03, null, 14);
        this.playNoise(0.14, 3800, 0.24, 'bandpass', 0, 1600, 2.2);
        break;
      case 'fire':
        this.playNoise(0.28, 920, 0.38, 'lowpass', 0, 280, 1.4);
        this.playNoise(0.2, 1800, 0.2, 'bandpass', 0.02, 600, 1.8);
        this.playTone(195, 72, 0.22, 'sawtooth', 0.22);
        break;
      case 'water':
        this.playNoise(0.18, 2200, 0.25, 'bandpass', 0, 950, 2.4);
        this.playTone(480, 920, 0.13, 'sine', 0.22);
        this.playTone(680, 1240, 0.1, 'triangle', 0.14, 0.035);
        break;
      case 'psychic':
        this.playTone(620, 1040, 0.22, 'sine', 0.24);
        this.playTone(930, 490, 0.24, 'triangle', 0.18, 0.035, null, 10);
        break;
      case 'ghost':
        this.playTone(290, 185, 0.28, 'sawtooth', 0.2, 0, null, -12);
        this.playTone(435, 620, 0.24, 'sine', 0.2, 0.04, null, 12);
        this.playNoise(0.22, 1100, 0.14, 'bandpass', 0, 450, 2.0);
        break;
      case 'aura':
        this.playTone(320, 880, 0.22, 'sawtooth', 0.24);
        this.playTone(480, 1180, 0.2, 'triangle', 0.18, 0.02);
        this.playNoise(0.18, 1750, 0.22, 'bandpass', 0, 900, 1.8);
        break;
      case 'pickup':
        this.playTone(587.33, 587.33, 0.08, 'triangle', 0.22, 0);
        this.playTone(880, 1174.66, 0.18, 'sine', 0.24, 0.065);
        break;
      case 'mega':
      case 'ultReadySurge':
        // El Pokémon se llena de poder elemental al tener disponible la Ultimate (1/4 HP)
        [293.66, 369.99, 440.0, 587.33, 739.99, 880.0].forEach((n, idx) => {
          this.playTone(n, n * 1.04, 0.2, 'triangle', 0.22, idx * 0.036);
          this.playTone(n * 2, n * 2.02, 0.16, 'sine', 0.1, idx * 0.036);
        });
        this.playNoise(0.34, 850, 0.28, 'bandpass', 0.02, 2800, 1.8);
        break;
      case 'ultimate':
        // Lanzamiento inicial del golpe o proyectil de Ultimate
        this.playTone(180, 680, 0.24, 'sawtooth', 0.32);
        this.playTone(360, 1280, 0.24, 'triangle', 0.24, 0.03);
        this.playNoise(0.24, 1500, 0.3, 'bandpass', 0.02, 700, 1.6);
        break;
      case 'ultCinematicHit':
        // Cinemática en primer plano al embocar la Ultimate: carga + descarga devastadora
        this.playTone(130, 520, 0.26, 'sawtooth', 0.34, 0);
        this.playTone(260, 1040, 0.26, 'triangle', 0.26, 0.02);
        this.playNoise(0.25, 900, 0.28, 'bandpass', 0, 2900, 1.8);
        // Estallido en el clímax (~0.27s)
        this.playTone(210, 42, 0.42, 'sawtooth', 0.46, 0.26);
        this.playTone(110, 32, 0.44, 'sine', 0.46, 0.26);
        this.playTone(880, 220, 0.32, 'triangle', 0.28, 0.27);
        this.playNoise(0.42, 1650, 0.45, 'lowpass', 0.26, 220, 1.3);
        break;
      case 'ko':
        this.playNoise(0.55, 720, 0.48, 'lowpass', 0, 120);
        this.playTone(210, 38, 0.55, 'sawtooth', 0.44);
        this.playTone(105, 28, 0.6, 'sine', 0.42, 0.04);
        break;
      case 'victory':
        [523.25, 659.25, 783.99, 1046.5].forEach((n, idx) => {
          this.playTone(n, n, idx === 3 ? 0.48 : 0.14, 'triangle', 0.24, idx * 0.12);
          this.playTone(n * 0.5, n * 0.5, idx === 3 ? 0.48 : 0.14, 'sine', 0.14, idx * 0.12);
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

    // Fase 0 (Apertura): Em -> C -> D -> B
    const barRoots = [82.41, 65.41, 73.42, 61.74];
    const barChords = [
      [164.81, 196.0, 246.94],
      [130.81, 164.81, 196.0],
      [146.83, 185.0, 220.0],
      [123.47, 155.56, 185.0],
    ];

    const melodyOpening = [
      329.63, 0, 392.0, 493.88, 659.25, 0, 587.33, 493.88,
      440.0, 493.88, 523.25, 0, 493.88, 440.0, 392.0, 329.63,
      261.63, 0, 329.63, 392.0, 523.25, 0, 493.88, 440.0,
      392.0, 440.0, 493.88, 0, 440.0, 392.0, 329.63, 293.66,
      293.66, 0, 369.99, 440.0, 587.33, 0, 523.25, 493.88,
      440.0, 493.88, 587.33, 659.25, 587.33, 523.25, 493.88, 440.0,
      493.88, 0, 440.0, 392.0, 369.99, 0, 440.0, 493.88,
      587.33, 0, 659.25, 0, 739.99, 659.25, 587.33, 493.88,
    ];

    // Fase 1 y 2 (Pasivas Activas <=50% HP / Clímax): melodía heroica urgente de Líder/Campeón
    const melodyAwakened = [
      659.25, 587.33, 659.25, 783.99, 987.77, 0, 880.0, 783.99,
      659.25, 0, 783.99, 880.0, 783.99, 659.25, 587.33, 493.88,
      523.25, 493.88, 523.25, 659.25, 783.99, 0, 659.25, 587.33,
      523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33,
      587.33, 523.25, 587.33, 739.99, 880.0, 0, 783.99, 739.99,
      659.25, 739.99, 783.99, 880.0, 987.77, 880.0, 783.99, 659.25,
      739.99, 0, 659.25, 587.33, 659.25, 739.99, 783.99, 880.0,
      987.77, 880.0, 783.99, 739.99, 987.77, 0, 783.99, 659.25,
    ];

    this.musicStep = 0;
    this.musicRunning = true;

    const tick = () => {
      if (!this.musicRunning || !this.musicEnabled) return;
      const lvl = this.battleIntensity;
      // El tempo acelera automáticamente cuando se activa una pasiva (lvl 1) o Ultimate/15s (lvl 2)
      const stepMs = lvl === 2 ? 86 : lvl === 1 ? 95 : 108;

      if (this.ctx && this.ctx.state === 'running') {
        const idx64 = this.musicStep % 64;
        const s = idx64 % 16;
        const bar = Math.floor(idx64 / 16);
        // Modulación tonal: Em (1.0) -> F#m (1.12246) al despertar pasiva -> Gm (1.1892) en clímax final
        const shift = lvl === 2 ? 1.1892 : lvl === 1 ? 1.12246 : 1.0;

        // 1. Acordes armónicos
        if (s === 0 || s === 8 || (lvl >= 1 && (s === 4 || s === 12))) {
          const chord = barChords[bar];
          const dur = lvl >= 1 ? 0.38 : 0.76;
          chord.forEach((n) => {
            this.playMusicVoice(n * shift, dur, 'triangle', lvl >= 1 ? 0.095 : 0.08, 0.04, -5);
            this.playMusicVoice(n * shift, dur, 'sine', 0.06, 0.04, 5);
          });
        }

        // 2. Bajo de combate (en Fase 1/2 hace galope de semicorcheas octavado)
        const root = barRoots[bar] * shift;
        if (lvl >= 1 || s % 2 === 0) {
          const octaveUp = lvl >= 1 ? s % 2 === 1 : s % 4 === 2;
          const bassNote = octaveUp ? root * 2 : root;
          this.playMusicVoice(bassNote, lvl >= 1 ? 0.11 : 0.17, 'triangle', 0.24, 0.008);
          this.playMusicVoice(bassNote * 0.5, 0.14, 'sine', 0.15, 0.008);
        }

        // 3. Melodía principal + segunda voz armónica en clímax
        const melArr = lvl >= 1 ? melodyAwakened : melodyOpening;
        const mel = melArr[idx64];
        if (mel > 0) {
          const dur = s % 4 === 0 ? 0.22 : 0.14;
          this.playMusicVoice(mel * shift, dur, 'triangle', 0.2, 0.012, 0);
          this.playMusicVoice(mel * shift * (lvl === 2 ? 2 : 1.5), dur * 0.8, 'sine', lvl >= 1 ? 0.075 : 0.045, 0.018, 6);
        }

        // 4. Percusión dinámica acorde a la intensidad
        if (s === 0 || s === 8 || (lvl >= 1 && (s === 6 || s === 14))) {
          this.playTone(118, 40, 0.085, 'sine', 0.28, 0, this.musicGain);
        }
        if (s === 4 || s === 12 || (lvl === 2 && s % 2 === 1)) {
          this.playTone(lvl >= 1 ? 230 : 190, 90, 0.045, 'triangle', lvl === 2 ? 0.11 : 0.14, 0, this.musicGain);
        }
      }

      this.musicStep++;
      this.musicTimeout = setTimeout(tick, stepMs);
    };

    tick();
  }

  stopMusic() {
    this.musicRunning = false;
    if (this.musicTimeout) {
      clearTimeout(this.musicTimeout);
      this.musicTimeout = null;
    }
  }
}

export const audio = new ArcadeAudio();
