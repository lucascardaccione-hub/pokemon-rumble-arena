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
    this.musicFilter.frequency.value = 2700;
    this.musicFilter.Q.value = 0.75;

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.11; // Volumen de fondo agradable y con cuerpo
    this.musicGain.connect(this.musicFilter);
    this.musicFilter.connect(this.masterGain);

    // Eco/Reverb espacial de estadio para dar profundidad a los instrumentos musicales
    this.musicEcho = this.ctx.createDelay(0.5);
    this.musicEcho.delayTime.value = 0.19;
    this.musicEchoFeedback = this.ctx.createGain();
    this.musicEchoFeedback.gain.value = 0.24;
    this.musicEchoWet = this.ctx.createGain();
    this.musicEchoWet.gain.value = 0.22;
    this.musicEcho.connect(this.musicEchoFeedback);
    this.musicEchoFeedback.connect(this.musicEcho);
    this.musicEcho.connect(this.musicEchoWet);
    this.musicEchoWet.connect(this.musicFilter);
    this.musicGain.connect(this.musicEcho);
    this.trackIndex = 0;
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
        // Rayo anime: chispazo inicial + ráfaga crepitante de alto voltaje + trueno seco
        this.playNoise(0.06, 5200, 0.34, 'highpass', 0, 2200);
        [0, 0.045, 0.095].forEach((d, i) => {
          this.playTone(1450 - i * 180, 420 + i * 90, 0.065, 'sawtooth', 0.24, d, null, (i - 1) * 18);
          this.playNoise(0.055, 4400, 0.26, 'bandpass', d, 1900, 2.8);
        });
        this.playTone(185, 58, 0.16, 'triangle', 0.22, 0.03);
        break;
      case 'fire':
        // Lanzallamas / Bola de fuego anime: ignición explosiva + chorro rugiente de llamas
        this.playTone(240, 62, 0.16, 'sawtooth', 0.28);
        this.playNoise(0.32, 980, 0.42, 'lowpass', 0, 240, 1.5);
        this.playNoise(0.24, 2100, 0.26, 'bandpass', 0.025, 580, 1.9);
        this.playNoise(0.14, 3400, 0.16, 'highpass', 0.04, 1200);
        break;
      case 'water':
        // Chorros de agua / Hidrobomba anime: presión acuática + estallido de burbujas
        this.playNoise(0.24, 2500, 0.32, 'bandpass', 0, 780, 2.6);
        this.playTone(460, 980, 0.12, 'sine', 0.24);
        this.playTone(720, 1380, 0.09, 'triangle', 0.16, 0.04);
        this.playNoise(0.12, 4200, 0.18, 'highpass', 0.05, 1600);
        break;
      case 'grass':
      case 'leaf':
        // Hoja Afilada / Látigo Cepa: cortes velozes de aire + chasquido vegetal
        this.playNoise(0.11, 3600, 0.28, 'bandpass', 0, 1300, 2.5);
        this.playTone(980, 420, 0.08, 'triangle', 0.2);
        this.playNoise(0.09, 4100, 0.22, 'highpass', 0.055, 1800);
        break;
      case 'slash':
        // Tajo metálico / Garra anime: filo cortando el viento + timbre agudo
        this.playNoise(0.14, 3900, 0.32, 'bandpass', 0, 950, 2.6);
        this.playTone(1320, 560, 0.09, 'triangle', 0.22);
        this.playTone(1960, 880, 0.07, 'sine', 0.14, 0.015);
        break;
      case 'punchSwing':
        // Viento de puñetazo rápido anime
        this.playNoise(0.1, 2200, 0.26, 'bandpass', 0, 520, 1.8);
        this.playTone(290, 95, 0.08, 'triangle', 0.18);
        break;
      case 'psychic':
        // Onda Psíquica anime: modulación resonante etérea
        this.playTone(640, 1180, 0.22, 'sine', 0.26);
        this.playTone(960, 480, 0.24, 'triangle', 0.2, 0.03, null, 14);
        this.playTone(1280, 840, 0.18, 'sine', 0.14, 0.06, null, -12);
        break;
      case 'ghost':
        // Bola Sombra: vibración espectral oscura + eco hueco
        this.playTone(260, 155, 0.28, 'sawtooth', 0.24, 0, null, -14);
        this.playTone(390, 620, 0.24, 'sine', 0.22, 0.04, null, 14);
        this.playNoise(0.24, 980, 0.18, 'bandpass', 0, 380, 2.2);
        break;
      case 'aura':
        // Esfera Aural / Energía Ki: carga resonante + disparo concentrado
        this.playTone(280, 880, 0.22, 'sawtooth', 0.26);
        this.playTone(560, 1320, 0.2, 'triangle', 0.2, 0.02);
        this.playNoise(0.2, 1950, 0.26, 'bandpass', 0, 850, 2.0);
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

  // Capa elemental al impactar un ataque según su tipo (fuego, rayo, agua, planta, psíquico, etc.)
  playElementalHit(type, isHeavy = false) {
    this.init();
    if (!this.sfxEnabled || !this.ctx) return;
    const m = isHeavy ? 1.25 : 0.9;
    if (type === 'electric') {
      this.playTone(1380, 380, 0.09, 'sawtooth', 0.2 * m);
      this.playNoise(0.08, 4600, 0.22 * m, 'highpass', 0, 1800);
    } else if (type === 'fire' || type === 'dragon') {
      this.playNoise(0.16, 1100, 0.28 * m, 'lowpass', 0, 260);
      this.playTone(180, 55, 0.14, 'sawtooth', 0.2 * m);
    } else if (type === 'water') {
      this.playNoise(0.14, 2400, 0.22 * m, 'bandpass', 0, 750, 2.2);
      this.playTone(540, 240, 0.1, 'sine', 0.18 * m);
    } else if (type === 'grass' || type === 'bug') {
      this.playNoise(0.1, 3600, 0.22 * m, 'bandpass', 0, 1400, 2.4);
    } else if (type === 'psychic' || type === 'fairy') {
      this.playTone(880, 1480, 0.12, 'sine', 0.18 * m);
    } else if (type === 'ghost') {
      this.playTone(320, 140, 0.16, 'sawtooth', 0.18 * m, 0, null, -12);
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

  playBellAccent(freq, duration = 0.25, vol = 0.11) {
    if (!this.ctx || !this.musicGain) return;
    this.playMusicVoice(freq, duration, 'sine', vol, 0.004, 0);
    this.playMusicVoice(freq * 2, duration * 0.65, 'triangle', vol * 0.45, 0.003, 7);
  }

  playFilteredLead(freq, duration, vol = 0.16, slideFrom = 0) {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;

    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.Q.value = 2.4;
    flt.frequency.setValueAtTime(Math.min(5800, freq * 6.0), now);
    flt.frequency.exponentialRampToValueAtTime(Math.max(460, freq * 2.3), now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.setValueAtTime(vol * 0.85, now + duration * 0.68);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    flt.connect(gain);
    gain.connect(this.musicGain);

    // LFO de vibrato sutil en notas sostenidas para mayor expresividad de instrumento real
    let lfo = null;
    let lfoGain = null;
    if (duration >= 0.24) {
      lfo = this.ctx.createOscillator();
      lfo.frequency.value = 5.8;
      lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 14;
      lfo.connect(lfoGain);
      lfo.start(now);
      lfo.stop(now + duration + 0.03);
    }

    [
      { type: 'sawtooth', detune: -8, mul: 1 },
      { type: 'sawtooth', detune: 8, mul: 1 },
      { type: 'triangle', detune: 0, mul: 0.5 },
    ].forEach((cfg) => {
      const osc = this.ctx.createOscillator();
      osc.type = cfg.type;
      osc.detune.setValueAtTime(cfg.detune, now);
      if (lfoGain) lfoGain.connect(osc.detune);
      if (slideFrom > 0) {
        osc.frequency.setValueAtTime(Math.max(30, slideFrom * cfg.mul), now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * cfg.mul), now + 0.045);
      } else {
        osc.frequency.setValueAtTime(Math.max(30, freq * cfg.mul), now);
      }
      osc.connect(flt);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    });
  }

  playPowerChord(rootFreq, duration, vol = 0.09) {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(2200, now);
    flt.frequency.exponentialRampToValueAtTime(680, now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    flt.connect(gain);
    gain.connect(this.musicGain);

    [1, 1.498, 2].forEach((ratio) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(Math.max(30, rootFreq * ratio), now);
      osc.connect(flt);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    });
  }

  playMusicDrum(kind, vol = 0.2) {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    if (kind === 'kick') {
      this.playTone(145, 36, 0.1, 'sine', vol * 1.35, 0, this.musicGain);
      this.playTone(90, 40, 0.05, 'triangle', vol * 0.55, 0, this.musicGain);
    } else if (kind === 'snare') {
      this.playTone(230, 110, 0.075, 'triangle', vol * 0.8, 0, this.musicGain);
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const flt = this.ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.value = 2100;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(vol * 0.65, now + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
        src.connect(flt);
        flt.connect(g);
        g.connect(this.musicGain);
        src.start(now, Math.random() * 0.3);
        src.stop(now + 0.12);
      }
    } else if (kind === 'crash' && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.value = 3400;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol * 0.48, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.musicGain);
      src.start(now, Math.random() * 0.25);
      src.stop(now + 0.45);
    } else if (kind === 'hat' && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.value = 6400;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol * 0.24, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.musicGain);
      src.start(now, Math.random() * 0.3);
      src.stop(now + 0.055);
    } else if (kind === 'tom') {
      this.playTone(220, 88, 0.12, 'triangle', vol * 0.95, 0, this.musicGain);
    }
  }

  startBattleMusic(forceTrack = null) {
    this.init();
    this.stopMusic();
    if (!this.musicEnabled || !this.ctx) return;

    // Alternar entre 3 Soundtracks distintos para que cada combate tenga identidad musical propia
    const selectedTrack = forceTrack !== null ? forceTrack % 3 : this.trackIndex % 3;
    this.trackIndex = (selectedTrack + 1) % 3;
    // Transposición y tempo propios por Soundtrack:
    // Track 0: Em (Torneo Liga) | Track 1: Dm rápido (Duelo Rival) | Track 2: F#m épico (Campeón Astral)
    const trackKeyScale = selectedTrack === 1 ? 0.8909 : selectedTrack === 2 ? 1.12246 : 1.0;
    const trackBaseMs = selectedTrack === 1 ? 100 : selectedTrack === 2 ? 106 : 112;

    // 24 compases con groove sincopado, guitarra/brass filtrado, cortes y estribillo explosivo
    const prog24 = [
      // Intro (0-3): Em -> G -> D -> B7
      { root: 82.41, chord: [164.81, 246.94, 329.63], sec: 'intro' },
      { root: 98.0, chord: [196.0, 246.94, 293.66], sec: 'intro' },
      { root: 73.42, chord: [146.83, 220.0, 293.66], sec: 'intro' },
      { root: 61.74, chord: [123.47, 185.0, 246.94], sec: 'intro' },
      // Verso A (4-11): Groove sincopado con pausas rítmicas
      { root: 82.41, chord: [164.81, 196.0, 246.94], sec: 'verse' },
      { root: 65.41, chord: [130.81, 164.81, 196.0], sec: 'verse' },
      { root: 73.42, chord: [146.83, 185.0, 220.0], sec: 'verse' },
      { root: 82.41, chord: [164.81, 196.0, 246.94], sec: 'verse' },
      { root: 110.0, chord: [220.0, 261.63, 329.63], sec: 'verse' },
      { root: 98.0, chord: [196.0, 246.94, 293.66], sec: 'verse' },
      { root: 73.42, chord: [146.83, 185.0, 220.0], sec: 'verse' },
      { root: 61.74, chord: [123.47, 155.56, 185.0], sec: 'verse' },
      // Pre-Estribillo (12-15): Tensión ascendente con arpegios
      { root: 65.41, chord: [130.81, 164.81, 196.0], sec: 'pre' },
      { root: 73.42, chord: [146.83, 185.0, 220.0], sec: 'pre' },
      { root: 82.41, chord: [164.81, 196.0, 246.94], sec: 'pre' },
      { root: 92.5, chord: [185.0, 220.0, 277.18], sec: 'pre' },
      // Estribillo Clímax (16-23): Melodía heroica a dos voces + batería rock
      { root: 82.41, chord: [164.81, 246.94, 329.63], sec: 'chorus' },
      { root: 98.0, chord: [196.0, 246.94, 293.66], sec: 'chorus' },
      { root: 73.42, chord: [146.83, 220.0, 293.66], sec: 'chorus' },
      { root: 65.41, chord: [130.81, 196.0, 261.63], sec: 'chorus' },
      { root: 110.0, chord: [220.0, 261.63, 329.63], sec: 'chorus' },
      { root: 98.0, chord: [196.0, 246.94, 293.66], sec: 'chorus' },
      { root: 73.42, chord: [146.83, 185.0, 220.0], sec: 'chorus' },
      { root: 61.74, chord: [123.47, 155.56, 185.0], sec: 'chorus' },
    ];

    // Fraseo por compás con silencios expresivos, síncopas y notas largas (no corcheas planas)
    const introMel = [
      [329.63, 0, 0, 493.88, 0, 0, 659.25, 0, 587.33, 0, 493.88, 0, 440.0, 0, 392.0, 0],
      [392.0, 0, 0, 587.33, 0, 0, 783.99, 0, 659.25, 0, 587.33, 0, 493.88, 0, 0, 0],
      [293.66, 0, 440.0, 0, 587.33, 0, 659.25, 0, 739.99, 0, 659.25, 587.33, 440.0, 0, 0, 0],
      [493.88, 0, 0, 587.33, 0, 0, 739.99, 0, 987.77, 0, 0, 0, 0, 0, 0, 0],
    ];
    const verseMel = [
      [329.63, 0, 392.0, 0, 493.88, 0, 0, 440.0, 392.0, 0, 0, 329.63, 0, 0, 0, 0],
      [261.63, 0, 329.63, 0, 392.0, 0, 0, 523.25, 493.88, 0, 440.0, 0, 392.0, 0, 0, 0],
      [293.66, 0, 369.99, 0, 440.0, 0, 587.33, 0, 523.25, 0, 493.88, 0, 440.0, 0, 369.99, 0],
      [329.63, 0, 0, 0, 493.88, 0, 659.25, 0, 587.33, 0, 493.88, 0, 392.0, 0, 0, 0],
      [440.0, 0, 523.25, 0, 659.25, 0, 0, 783.99, 659.25, 0, 587.33, 0, 523.25, 0, 0, 0],
      [392.0, 0, 493.88, 0, 587.33, 0, 0, 783.99, 659.25, 0, 587.33, 0, 493.88, 0, 0, 0],
      [587.33, 0, 0, 659.25, 739.99, 0, 880.0, 0, 739.99, 0, 659.25, 0, 587.33, 0, 0, 0],
      [493.88, 0, 0, 587.33, 739.99, 0, 0, 659.25, 587.33, 0, 493.88, 0, 0, 0, 0, 0],
    ];
    const preMel = [
      [523.25, 0, 0, 659.25, 0, 0, 783.99, 0, 0, 0, 659.25, 0, 523.25, 0, 0, 0],
      [587.33, 0, 0, 739.99, 0, 0, 880.0, 0, 0, 0, 739.99, 0, 587.33, 0, 0, 0],
      [659.25, 0, 0, 783.99, 0, 0, 987.77, 0, 0, 0, 880.0, 0, 783.99, 0, 0, 0],
      [739.99, 0, 880.0, 0, 987.77, 0, 1108.73, 0, 1174.66, 0, 0, 0, 0, 0, 0, 0],
    ];
    const chorusMel = [
      [659.25, 0, 0, 783.99, 987.77, 0, 0, 880.0, 783.99, 0, 659.25, 0, 783.99, 0, 0, 0],
      [783.99, 0, 0, 987.77, 1174.66, 0, 0, 987.77, 880.0, 0, 783.99, 0, 659.25, 0, 0, 0],
      [587.33, 0, 659.25, 0, 739.99, 0, 880.0, 0, 783.99, 0, 739.99, 0, 659.25, 0, 587.33, 0],
      [523.25, 0, 0, 659.25, 783.99, 0, 1046.5, 0, 987.77, 0, 880.0, 0, 783.99, 0, 0, 0],
      [880.0, 0, 0, 783.99, 659.25, 0, 783.99, 0, 880.0, 0, 1046.5, 0, 987.77, 0, 0, 0],
      [783.99, 0, 0, 659.25, 587.33, 0, 659.25, 0, 783.99, 0, 987.77, 0, 880.0, 0, 0, 0],
      [739.99, 0, 587.33, 0, 659.25, 0, 739.99, 0, 880.0, 0, 739.99, 0, 659.25, 0, 587.33, 0],
      [493.88, 0, 587.33, 0, 739.99, 0, 987.77, 0, 880.0, 0, 739.99, 0, 659.25, 0, 0, 0],
    ];
    const allBarsMel = [...introMel, ...verseMel, ...preMel, ...chorusMel];

    this.musicStep = 0;
    this.musicRunning = true;

    const tick = () => {
      if (!this.musicRunning || !this.musicEnabled) return;
      const lvl = this.battleIntensity;
      const stepMs = lvl === 2 ? trackBaseMs - 18 : lvl === 1 ? trackBaseMs - 10 : trackBaseMs;

      if (this.ctx && this.ctx.state === 'running') {
        const totalSteps = 24 * 16;
        const idx = this.musicStep % totalSteps;
        const bar = Math.floor(idx / 16);
        const s = idx % 16;
        const info = prog24[bar];
        const sec = info.sec;
        const shift = trackKeyScale * (lvl === 2 ? 1.12246 : lvl === 1 ? 1.05946 : 1.0);

        if (selectedTrack === 2 && (s === 0 || s === 6 || s === 12)) {
          this.playBellAccent(info.chord[s % info.chord.length] * 2 * shift, 0.24, 0.085);
        }

        // 1. Power chords sincopados (guitarra/synth rock)
        const hitChord =
          sec === 'pre'
            ? s === 0 || s === 6 || s === 12
            : sec === 'chorus'
              ? s === 0 || s === 3 || s === 6 || s === 10
              : s === 0 || s === 6 || s === 10;
        if (hitChord) {
          this.playPowerChord(info.root * 2 * shift, sec === 'pre' ? 0.28 : 0.22, sec === 'chorus' ? 0.1 : 0.075);
        }

        // 2. Arpegio brillante en Pre-Estribillo y Estribillo
        if (sec === 'pre' || (sec === 'chorus' && lvl >= 1)) {
          const arp = info.chord[s % info.chord.length] * (s % 4 === 3 ? 2 : 1) * shift;
          this.playMusicVoice(arp, 0.11, 'triangle', 0.085, 0.008);
        }

        // 3. Bajo con groove rock (síncopa en tiempos 0, 3, 6, 8, 10, 14)
        const bassMask =
          sec === 'pre'
            ? s % 2 === 0
            : s === 0 || s === 3 || s === 6 || s === 8 || s === 10 || s === 14;
        if (bassMask) {
          const oct = s === 6 || s === 14 ? 2 : 1;
          const bFreq = info.root * oct * shift;
          this.playMusicVoice(bFreq, 0.16, 'triangle', 0.22, 0.008);
          this.playMusicVoice(bFreq * 0.5, 0.14, 'sine', 0.14, 0.008);
        }

        // 4. Melodía expresiva con filtro y slide
        const melNote = allBarsMel[bar][s];
        if (melNote > 0) {
          const isLong = s + 2 < 16 && allBarsMel[bar][s + 1] === 0 && allBarsMel[bar][s + 2] === 0;
          const dur = isLong ? 0.34 : 0.17;
          const slide = s % 8 === 0 ? melNote * shift * 0.94 : 0;
          this.playFilteredLead(melNote * shift, dur, sec === 'chorus' ? 0.16 : 0.13, slide);
          if (sec === 'chorus' || lvl >= 1) {
            this.playMusicVoice(melNote * shift * 0.75, dur * 0.85, 'sine', 0.065, 0.015, 6);
          }
        }

        // 5. Batería dinámica + Platillos Crash en inicios de sección + Redobles
        if (s === 0 && (bar === 0 || bar === 4 || bar === 12 || bar === 16 || bar === 20)) {
          this.playMusicDrum('crash', 0.24);
        }
        const isFill = (bar === 3 || bar === 11 || bar === 15 || bar === 23) && s >= 12;
        if (isFill) {
          this.playMusicDrum(s % 2 === 0 ? 'snare' : 'tom', 0.24);
        } else {
          if (s === 0 || s === 6 || s === 10 || (sec === 'chorus' && s === 8)) {
            this.playMusicDrum('kick', 0.24);
          }
          if (s === 4 || s === 12) {
            this.playMusicDrum('snare', sec === 'chorus' ? 0.24 : 0.2);
          }
          if (s % 2 === 1 || sec === 'chorus') {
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
