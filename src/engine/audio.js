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
        this.playNoise(0.16, 3200, 0.28, 'bandpass', 0, 750, 2.2);
        this.playTone(420, 110, 0.12, 'triangle', 0.2);
        break;
      case 'poiseTank':
        // Impacto blindado tipo anime: golpe seco + armadura resonante
        this.playTone(210, 78, 0.1, 'triangle', 0.34);
        this.playTone(880, 520, 0.075, 'sine', 0.2);
        this.playNoise(0.07, 1650, 0.24, 'bandpass', 0, 380, 1.5);
        break;
      case 'poiseBreak':
        // Ruptura anime: sub-bass + crujido + onda expansiva
        this.playTone(170, 36, 0.26, 'sawtooth', 0.42);
        this.playTone(95, 28, 0.28, 'sine', 0.44);
        this.playTone(760, 190, 0.16, 'triangle', 0.28);
        this.playNoise(0.2, 2400, 0.38, 'bandpass', 0, 320, 1.2);
        break;
      case 'hitLight':
        // Golpe rápido tipo anime: látigo de aire + impacto seco + sub-punch
        this.playNoise(0.08, 3400, 0.24, 'highpass', 0, 1200);
        this.playTone(250, 64, 0.1, 'triangle', 0.34);
        this.playTone(120, 42, 0.11, 'sine', 0.28);
        this.playNoise(0.085, 1900, 0.28, 'bandpass', 0.006, 420);
        break;
      case 'hitHeavy':
        // Golpe pesado hiperrealista tipo anime (DBZ/Smash): crack inicial + sub-boom + estela de viento
        this.playNoise(0.05, 4200, 0.36, 'highpass', 0, 1600);
        this.playTone(165, 32, 0.28, 'sawtooth', 0.46);
        this.playTone(96, 26, 0.32, 'sine', 0.5);
        this.playNoise(0.26, 1700, 0.46, 'lowpass', 0.01, 210);
        this.playTone(580, 110, 0.15, 'triangle', 0.26, 0.012);
        break;
      case 'grab':
        // Agarre firme con C
        this.playTone(260, 540, 0.11, 'triangle', 0.28);
        this.playTone(410, 740, 0.09, 'sine', 0.2, 0.02);
        this.playNoise(0.09, 1500, 0.24, 'bandpass', 0, 680, 2.0);
        break;
      case 'grabBreak':
        // Liberación con ← → ← →
        this.playTone(580, 1160, 0.14, 'triangle', 0.28);
        this.playTone(870, 1480, 0.14, 'sine', 0.2, 0.02);
        this.playNoise(0.12, 2600, 0.2, 'highpass');
        break;
      case 'throwHurl':
        // Lanzamiento tipo anime al soltar C
        this.playNoise(0.26, 850, 0.42, 'bandpass', 0, 2800, 1.6);
        this.playTone(280, 54, 0.24, 'sawtooth', 0.38);
        this.playTone(140, 34, 0.28, 'sine', 0.42, 0.015);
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

  // Ruidos / gritos originales característicos de cada Pokémon al golpear o lanzar ataques
  playPokemonCry(lineId, intensity = 'light') {
    this.init();
    if (!this.sfxEnabled || !this.ctx) return;

    const nowMs = performance.now();
    if (this._lastCryMs && nowMs - this._lastCryMs < 115) return;
    this._lastCryMs = nowMs;

    const mult = intensity === 'ult' ? 1.35 : intensity === 'heavy' ? 1.15 : 0.9;
    const v = 0.16 * mult;

    switch (lineId) {
      case 'pikachu':
        // Chispa aguda "Pi-KA!"
        this.playTone(860, 1280, 0.065, 'triangle', v);
        this.playTone(1120, 1540, 0.11, 'sine', v * 1.1, 0.055);
        break;
      case 'charizard':
        // Rugido dracónico ardiente
        this.playTone(155, 78, 0.18, 'sawtooth', v * 1.15);
        this.playTone(230, 115, 0.16, 'triangle', v * 0.85, 0.02, null, -14);
        this.playNoise(0.16, 980, v * 0.9, 'bandpass', 0.01, 420, 1.5);
        break;
      case 'venusaur':
        // Gruñido grave resonante
        this.playTone(125, 168, 0.09, 'sawtooth', v);
        this.playTone(168, 92, 0.14, 'triangle', v * 1.1, 0.07);
        break;
      case 'blastoise':
        // Ladrido hidro-acorazado
        this.playTone(235, 125, 0.14, 'sawtooth', v);
        this.playTone(470, 290, 0.09, 'sine', v * 0.7, 0.02);
        break;
      case 'alakazam':
        // Eco psíquico cristalino
        this.playTone(740, 1480, 0.1, 'sine', v);
        this.playTone(1110, 620, 0.14, 'triangle', v * 0.8, 0.04, null, 12);
        break;
      case 'machamp':
        // Grito marcial "Kiai!"
        this.playTone(195, 295, 0.08, 'sawtooth', v * 1.1);
        this.playTone(295, 135, 0.12, 'triangle', v, 0.055);
        this.playNoise(0.11, 1200, v * 0.65, 'bandpass', 0, 600);
        break;
      case 'gengar':
        // Risita espectral
        this.playTone(520, 690, 0.06, 'sine', v);
        this.playTone(440, 620, 0.08, 'triangle', v, 0.055);
        this.playTone(590, 410, 0.09, 'sine', v * 0.8, 0.11);
        break;
      case 'dragonite':
        // Llamado trompeta dracónico
        this.playTone(330, 495, 0.11, 'triangle', v);
        this.playTone(495, 440, 0.14, 'sine', v * 0.9, 0.08);
        break;
      case 'mewtwo':
        // Rugido telequinético profundo
        this.playTone(170, 340, 0.12, 'sawtooth', v * 1.05, 0, null, -10);
        this.playTone(340, 118, 0.18, 'sine', v * 1.1, 0.07, null, 10);
        break;
      case 'scizor':
        // Chillido metálico cortante
        this.playTone(960, 560, 0.08, 'sawtooth', v * 0.9);
        this.playTone(720, 1180, 0.09, 'triangle', v, 0.04);
        break;
      case 'sceptile':
        // Silbido ágil de selva
        this.playTone(650, 430, 0.07, 'triangle', v);
        this.playTone(520, 880, 0.1, 'sine', v, 0.05);
        break;
      case 'blaziken':
        // Chillido ígneo de halcón
        this.playTone(560, 990, 0.09, 'sawtooth', v * 0.95);
        this.playTone(920, 610, 0.11, 'triangle', v, 0.06);
        break;
      case 'gardevoir':
        // Voz armónica feérica
        this.playTone(587.33, 880, 0.12, 'sine', v);
        this.playTone(880, 1174.66, 0.13, 'triangle', v * 0.75, 0.04);
        break;
      case 'garchomp':
        // Gruñido feroz de tiburón-dragón
        this.playTone(140, 215, 0.08, 'sawtooth', v * 1.15);
        this.playTone(215, 82, 0.14, 'sawtooth', v, 0.06);
        this.playNoise(0.13, 1050, v * 0.85, 'bandpass', 0, 350);
        break;
      case 'lucario':
        // Ladrido aural enfocado
        this.playTone(390, 640, 0.08, 'triangle', v * 1.05);
        this.playTone(640, 430, 0.1, 'sine', v, 0.055);
        break;
      case 'greninja':
      default:
        // Chirrido ninja rápido
        this.playTone(570, 860, 0.065, 'triangle', v);
        this.playTone(720, 490, 0.08, 'sine', v * 0.9, 0.045);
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

  playMusicDrum(kind, vol = 0.2) {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    if (kind === 'kick') {
      this.playTone(135, 38, 0.095, 'sine', vol * 1.25, 0, this.musicGain);
    } else if (kind === 'snare') {
      this.playTone(215, 115, 0.07, 'triangle', vol * 0.75, 0, this.musicGain);
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const flt = this.ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.value = 1850;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(vol * 0.55, now + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
        src.connect(flt);
        flt.connect(g);
        g.connect(this.musicGain);
        src.start(now, Math.random() * 0.3);
        src.stop(now + 0.11);
      }
    } else if (kind === 'hat' && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.value = 6200;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol * 0.26, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.musicGain);
      src.start(now, Math.random() * 0.3);
      src.stop(now + 0.055);
    } else if (kind === 'tom') {
      this.playTone(190, 95, 0.11, 'triangle', vol * 0.9, 0, this.musicGain);
    }
  }

  startBattleMusic() {
    this.init();
    this.stopMusic();
    if (!this.musicEnabled || !this.ctx) return;

    // Arreglo orquestal-rock de 16 compases (4 secciones A -> B -> C -> D) para evitar monotonía
    const chords16 = [
      // Sección A: Em -> C -> D -> B7 (Apertura clásica de Estadio)
      { root: 82.41, notes: [164.81, 196.0, 246.94] },
      { root: 65.41, notes: [130.81, 164.81, 196.0] },
      { root: 73.42, notes: [146.83, 185.0, 220.0] },
      { root: 61.74, notes: [123.47, 155.56, 185.0] },
      // Sección B: Am -> D -> G -> Em (Ascenso heroico)
      { root: 110.0, notes: [220.0, 261.63, 329.63] },
      { root: 73.42, notes: [146.83, 185.0, 220.0] },
      { root: 98.0, notes: [196.0, 246.94, 293.66] },
      { root: 82.41, notes: [164.81, 196.0, 246.94] },
      // Sección C: C -> D -> Bm -> Em (Puente dramático con arpegios)
      { root: 65.41, notes: [130.81, 164.81, 196.0] },
      { root: 73.42, notes: [146.83, 185.0, 220.0] },
      { root: 61.74, notes: [123.47, 146.83, 185.0] },
      { root: 82.41, notes: [164.81, 196.0, 246.94] },
      // Sección D: Em -> G -> D -> B7 (Clímax de Campeón)
      { root: 82.41, notes: [164.81, 246.94, 329.63] },
      { root: 98.0, notes: [196.0, 246.94, 293.66] },
      { root: 73.42, notes: [146.83, 220.0, 293.66] },
      { root: 61.74, notes: [123.47, 185.0, 246.94] },
    ];

    // Melodía de 16 compases (16 corcheas/semicorcheas por compás)
    const melSecA = [
      329.63, 0, 392.0, 493.88, 659.25, 0, 587.33, 493.88, 440.0, 493.88, 523.25, 0, 493.88, 440.0, 392.0, 329.63,
      261.63, 0, 329.63, 392.0, 523.25, 0, 493.88, 440.0, 392.0, 440.0, 493.88, 0, 440.0, 392.0, 329.63, 293.66,
      293.66, 0, 369.99, 440.0, 587.33, 0, 523.25, 493.88, 440.0, 493.88, 587.33, 659.25, 587.33, 523.25, 493.88, 440.0,
      493.88, 0, 440.0, 392.0, 369.99, 0, 440.0, 493.88, 587.33, 0, 659.25, 0, 739.99, 659.25, 587.33, 493.88,
    ];
    const melSecB = [
      440.0, 0, 523.25, 659.25, 880.0, 0, 783.99, 659.25, 587.33, 659.25, 783.99, 0, 659.25, 587.33, 523.25, 440.0,
      587.33, 0, 659.25, 739.99, 880.0, 0, 739.99, 659.25, 587.33, 659.25, 739.99, 880.0, 987.77, 880.0, 739.99, 587.33,
      783.99, 0, 659.25, 587.33, 493.88, 0, 587.33, 659.25, 783.99, 0, 880.0, 783.99, 659.25, 587.33, 493.88, 392.0,
      659.25, 587.33, 493.88, 0, 523.25, 587.33, 659.25, 0, 783.99, 659.25, 587.33, 493.88, 440.0, 392.0, 329.63, 0,
    ];
    const melSecC = [
      523.25, 0, 0, 659.25, 783.99, 0, 659.25, 523.25, 587.33, 0, 659.25, 0, 523.25, 493.88, 440.0, 392.0,
      587.33, 0, 0, 739.99, 880.0, 0, 739.99, 587.33, 659.25, 0, 739.99, 880.0, 783.99, 739.99, 659.25, 587.33,
      493.88, 0, 587.33, 659.25, 739.99, 0, 659.25, 587.33, 493.88, 587.33, 659.25, 739.99, 880.0, 739.99, 659.25, 587.33,
      659.25, 0, 783.99, 0, 987.77, 0, 880.0, 783.99, 659.25, 783.99, 880.0, 987.77, 1046.5, 987.77, 880.0, 783.99,
    ];
    const melSecD = [
      659.25, 587.33, 659.25, 783.99, 987.77, 0, 880.0, 783.99, 659.25, 0, 783.99, 880.0, 783.99, 659.25, 587.33, 493.88,
      783.99, 659.25, 783.99, 987.77, 1174.66, 0, 987.77, 783.99, 659.25, 783.99, 880.0, 987.77, 880.0, 783.99, 659.25, 587.33,
      587.33, 523.25, 587.33, 739.99, 880.0, 0, 783.99, 739.99, 659.25, 739.99, 783.99, 880.0, 987.77, 880.0, 783.99, 659.25,
      739.99, 0, 659.25, 587.33, 659.25, 739.99, 783.99, 880.0, 987.77, 880.0, 783.99, 739.99, 987.77, 0, 783.99, 659.25,
    ];
    const fullMelody = [...melSecA, ...melSecB, ...melSecC, ...melSecD];

    this.musicStep = 0;
    this.musicRunning = true;

    const tick = () => {
      if (!this.musicRunning || !this.musicEnabled) return;
      const lvl = this.battleIntensity;
      const stepMs = lvl === 2 ? 90 : lvl === 1 ? 99 : 112;

      if (this.ctx && this.ctx.state === 'running') {
        const idx256 = this.musicStep % 256;
        const bar = Math.floor(idx256 / 16);
        const s = idx256 % 16;
        const section = Math.floor(bar / 4); // 0=A, 1=B, 2=C, 3=D
        const shift = lvl === 2 ? 1.1892 : lvl === 1 ? 1.12246 : 1.0;

        const ch = chords16[bar];

        // 1. Pads y arpegios dinámicos según sección
        if (section === 2) {
          // Sección C: arpegio cristalino en semicorcheas
          const arpNote = ch.notes[s % ch.notes.length] * (s % 6 >= 3 ? 2 : 1) * shift;
          this.playMusicVoice(arpNote, 0.13, 'sine', 0.11, 0.01);
        }
        if (s === 0 || s === 8 || (section === 3 && (s === 4 || s === 12))) {
          const dur = section === 3 ? 0.36 : 0.72;
          ch.notes.forEach((n) => {
            this.playMusicVoice(n * shift, dur, 'triangle', section === 3 ? 0.09 : 0.072, 0.035, -5);
            this.playMusicVoice(n * shift, dur, 'sine', 0.055, 0.035, 5);
          });
        }

        // 2. Bajo de combate con patrón variable por sección
        const root = ch.root * shift;
        const playBass = section === 2 ? s === 0 || s === 6 || s === 10 : lvl >= 1 || section === 3 || s % 2 === 0;
        if (playBass) {
          const octaveUp = s % 4 === 2 || (section === 3 && s % 2 === 1);
          const bassNote = octaveUp ? root * 2 : root;
          this.playMusicVoice(bassNote, lvl >= 1 ? 0.12 : 0.18, 'triangle', 0.22, 0.008);
          this.playMusicVoice(bassNote * 0.5, 0.15, 'sine', 0.14, 0.008);
        }

        // 3. Melodía principal + contrapunto armónico en sección B y D
        const mel = fullMelody[idx256];
        if (mel > 0) {
          const leadType = section === 3 || lvl >= 1 ? 'sawtooth' : 'triangle';
          const dur = s % 4 === 0 ? 0.23 : 0.14;
          this.playMusicVoice(mel * shift, dur, leadType, leadType === 'sawtooth' ? 0.11 : 0.18, 0.014, 0);
          if (section === 1 || section === 3 || lvl >= 1) {
            this.playMusicVoice(mel * shift * 0.75, dur * 0.85, 'sine', 0.075, 0.018, 6);
          }
        }

        // 4. Batería completa con redobles de transición en compases 3, 7, 11, 15
        const isFillBar = bar % 4 === 3 && s >= 12;
        if (isFillBar) {
          this.playMusicDrum(s % 2 === 0 ? 'snare' : 'tom', 0.22);
        } else {
          if (s === 0 || s === 8 || (section === 3 && s === 10) || (lvl >= 1 && s === 6)) {
            this.playMusicDrum('kick', 0.22);
          }
          if (s === 4 || s === 12) {
            this.playMusicDrum('snare', section === 2 ? 0.14 : 0.22);
          }
          if (s % 2 === 1 || section === 3 || lvl === 2) {
            this.playMusicDrum('hat', s % 4 === 2 ? 0.16 : 0.1);
          }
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
