// Motor de Audio Estudio Web Audio API de Alta Fidelidad para Poke-BattleArena:
// - Cadena Master con Compresor Dinámico, Saturación Analógica Suave y Reverb Estéreo Real (Convolver IR de Estadio)
// - Gritos oficiales de cada Pokémon (44 formas vía PokéAPI Cries + sintetizador vocal formante instantáneo de respaldo)
// - SFX Anime Multicapa con paneo estéreo y escalado progresivo en combos físicos de 4 golpes
// - Secuenciador Musical Lookahead con precisión de sub-muestra (0 jitter) y 4 Soundtracks Orquestales/Rock dinámicos.

import { getPokemonById } from '../data/pokemon.js';

function createSoftClipCurve(amount = 1.6) {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * amount);
  }
  return curve;
}

class ArcadeAudio {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.pinkBuffer = null;
    this.driveCurve = createSoftClipCurve(1.85);
    this.sfxEnabled = true;
    this.musicEnabled = true;
    this.musicRunning = false;
    this.musicTimer = null;
    this.musicStep = 0;
    this.nextNoteTime = 0;

    this.masterComp = null;
    this.masterGain = null;
    this.reverbConvolver = null;
    this.sfxGain = null;
    this.sfxReverbSend = null;
    this.musicGain = null;
    this.musicFilter = null;
    this.musicReverbSend = null;

    this.battleIntensity = 0; // 0: Normal | 1: Pasiva Activa (<=50% HP) | 2: Clímax Ultimate / 15s finales
    this.isIntense = false;
    this.trackIndex = 0;
    this.cryBufferCache = new Map();
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    const sr = this.ctx.sampleRate;

    // 1. Buffers de ruido blanco y rosa cálido reutilizables de alta resolución
    const len = Math.floor(sr * 1.5);
    this.noiseBuffer = this.ctx.createBuffer(1, len, sr);
    this.pinkBuffer = this.ctx.createBuffer(1, len, sr);
    const whiteData = this.noiseBuffer.getChannelData(0);
    const pinkData = this.pinkBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      whiteData[i] = w;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pinkData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.14;
      b6 = w * 0.115926;
    }

    // 2. Bus Master de Estudio: Compresor Dinámico + Limitador suave
    this.masterComp = this.ctx.createDynamicsCompressor();
    this.masterComp.threshold.value = -15;
    this.masterComp.knee.value = 12;
    this.masterComp.ratio.value = 3.8;
    this.masterComp.attack.value = 0.003;
    this.masterComp.release.value = 0.18;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.78;
    this.masterComp.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    // 3. Reverb Estéreo Algorítmica de Estadio (Impulse Response de 2 canales)
    const irLen = Math.floor(sr * 1.25);
    const irBuf = this.ctx.createBuffer(2, irLen, sr);
    for (let ch = 0; ch < 2; ch++) {
      const chData = irBuf.getChannelData(ch);
      for (let i = 0; i < irLen; i++) {
        const t = i / irLen;
        const early = i < sr * 0.045 && i % Math.floor(sr * 0.011) < 24 ? 0.42 : 0;
        const env = Math.pow(1 - t, 3.1);
        chData[i] = ((Math.random() * 2 - 1) * env * 0.55 + early * (Math.random() * 2 - 1)) * 0.65;
      }
    }
    this.reverbConvolver = this.ctx.createConvolver();
    this.reverbConvolver.buffer = irBuf;
    const reverbTone = this.ctx.createBiquadFilter();
    reverbTone.type = 'lowpass';
    reverbTone.frequency.value = 3600;
    this.reverbConvolver.connect(reverbTone);
    reverbTone.connect(this.masterComp);

    // 4. Buses de SFX (seco + envío espacial a reverb)
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.9;
    this.sfxGain.connect(this.masterComp);

    this.sfxReverbSend = this.ctx.createGain();
    this.sfxReverbSend.gain.value = 0.22;
    this.sfxReverbSend.connect(this.reverbConvolver);

    // 5. Buses de Música (filtro cálido + envío espacial estéreo)
    this.musicFilter = this.ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 3600;
    this.musicFilter.Q.value = 0.7;

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.135;
    this.musicGain.connect(this.musicFilter);
    this.musicFilter.connect(this.masterComp);

    this.musicReverbSend = this.ctx.createGain();
    this.musicReverbSend.gain.value = 0.28;
    this.musicFilter.connect(this.musicReverbSend);
    this.musicReverbSend.connect(this.reverbConvolver);
  }

  setBattleIntensity(level = 0) {
    const clamped = Math.max(0, Math.min(2, level));
    if (this.battleIntensity === clamped) return;
    this.battleIntensity = clamped;
    if (this.ctx && this.musicFilter) {
      const targetCutoff = clamped === 2 ? 4800 : clamped === 1 ? 4100 : 3500;
      this.musicFilter.frequency.setTargetAtTime(targetCutoff, this.ctx.currentTime, 0.28);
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

  // Precarga asíncrona de los gritos oficiales (OGG) de los Pokémon presentes en el combate
  preloadCries(fighters = []) {
    this.init();
    if (!this.ctx) return;
    for (const f of fighters) {
      const pokeId = f?.data?.id || f?.id;
      if (pokeId) this._ensureCryBuffer(pokeId);
    }
  }

  _ensureCryBuffer(idOrLineId) {
    if (!this.ctx) return null;
    const poke = getPokemonById(idOrLineId);
    const dexNum = Number(String(poke?.dex || '').replace(/\D/g, '')) || 0;
    if (!dexNum) return null;

    if (this.cryBufferCache.has(dexNum)) {
      const entry = this.cryBufferCache.get(dexNum);
      return entry.buffer || null;
    }

    const entry = { buffer: null, failed: false };
    this.cryBufferCache.set(dexNum, entry);
    const url = `https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest/${dexNum}.ogg`;
    fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('404'))))
      .then((ab) => this.ctx.decodeAudioData(ab))
      .then((audioBuf) => {
        entry.buffer = audioBuf;
      })
      .catch(() => {
        entry.failed = true;
      });
    return null;
  }

  _routeSfx(node, pan = 0, reverbAmt = 0.18, when = 0) {
    if (!this.ctx) return;
    let outNode = node;
    if (this.ctx.createStereoPanner && pan !== 0) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, pan)), when || this.ctx.currentTime);
      node.connect(panner);
      outNode = panner;
    }
    outNode.connect(this.sfxGain);
    if (reverbAmt > 0 && this.sfxReverbSend) {
      const send = this.ctx.createGain();
      send.gain.value = reverbAmt;
      outNode.connect(send);
      send.connect(this.sfxReverbSend);
    }
  }

  // Sintetizador tonal con saturación opcional, paneo estéreo y envío a reverb
  playTone(freq, endFreq, duration, type = 'triangle', vol = 0.24, delay = 0, opts = {}) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (opts.detune) osc.detune.setValueAtTime(opts.detune, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    const atk = opts.attack || 0.005;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    if (opts.drive) {
      const shaper = this.ctx.createWaveShaper();
      shaper.curve = this.driveCurve;
      osc.connect(shaper);
      shaper.connect(gain);
    } else {
      osc.connect(gain);
    }

    if (opts.targetGain) {
      gain.connect(opts.targetGain);
    } else {
      this._routeSfx(gain, opts.pan || 0, opts.reverb ?? 0.16, now);
    }

    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  // Impacto FM (Modulación de Frecuencia) para timbres metálicos, energía anime, rayos y campanas
  playFM(carrierFreq, endCarrier, modRatio, modIndex, duration, vol = 0.22, delay = 0, opts = {}) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const carrier = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const outGain = this.ctx.createGain();

    carrier.type = opts.carrierType || 'sine';
    mod.type = opts.modType || 'sine';

    carrier.frequency.setValueAtTime(Math.max(25, carrierFreq), now);
    if (endCarrier && endCarrier !== carrierFreq) {
      carrier.frequency.exponentialRampToValueAtTime(Math.max(25, endCarrier), now + duration);
    }

    mod.frequency.setValueAtTime(Math.max(20, carrierFreq * modRatio), now);
    if (endCarrier && endCarrier !== carrierFreq) {
      mod.frequency.exponentialRampToValueAtTime(Math.max(20, endCarrier * modRatio), now + duration);
    }

    modGain.gain.setValueAtTime(carrierFreq * modIndex, now);
    modGain.gain.exponentialRampToValueAtTime(1, now + duration * 0.9);

    outGain.gain.setValueAtTime(0.0001, now);
    outGain.gain.linearRampToValueAtTime(vol, now + (opts.attack || 0.004));
    outGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(outGain);

    if (opts.targetGain) {
      outGain.connect(opts.targetGain);
    } else {
      this._routeSfx(outGain, opts.pan || 0, opts.reverb ?? 0.2, now);
    }

    mod.start(now);
    carrier.start(now);
    mod.stop(now + duration + 0.03);
    carrier.stop(now + duration + 0.03);
  }

  playNoise(duration, filterFreq = 1200, vol = 0.28, filterType = 'bandpass', delay = 0, endFreq = null, q = 1.3, opts = {}) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const noise = this.ctx.createBufferSource();
    noise.buffer = opts.pink ? this.pinkBuffer : this.noiseBuffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(55, filterFreq), now);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(55, endFreq !== null ? endFreq : filterFreq * 0.28),
      now + duration
    );

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + (opts.attack || 0.004));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    noise.connect(filter);
    filter.connect(gain);

    if (opts.targetGain) {
      gain.connect(opts.targetGain);
    } else {
      this._routeSfx(gain, opts.pan || 0, opts.reverb ?? 0.18, now);
    }

    noise.start(now, Math.random() * 0.6);
    noise.stop(now + duration + 0.03);
  }

  // SFX escalonado para el nuevo sistema de Combos Físicos de 4 Golpes (1 -> 2 -> 3 -> 4 Finisher)
  playComboSwing(step = 1, isSlash = false, isCharged = false) {
    this.init();
    if (!this.sfxEnabled || !this.ctx) return;

    const pitchScale = step === 4 || isCharged ? 1.32 : 1 + (step - 1) * 0.14;
    if (step === 4 || isCharged) {
      // Golpe 4 (Remate Devastador): silbido sónico + filo energético FM + sub-impacto
      this.playNoise(0.18, 3800, 0.36, 'bandpass', 0, 720, 2.2, { pink: true, reverb: 0.26 });
      this.playFM(520 * pitchScale, 140, 2.5, 2.4, 0.18, 0.26, 0, { reverb: 0.25 });
      this.playTone(175, 46, 0.16, 'sawtooth', 0.28, 0.01, { drive: true });
      return;
    }

    if (step === 3) {
      // Golpe 3 (Giro Doble / Ráfaga): doble tajo rápido en estéreo izquierda -> derecha
      [0, 0.062].forEach((d, idx) => {
        const pan = idx === 0 ? -0.35 : 0.35;
        if (isSlash) {
          this.playNoise(0.11, 4100, 0.28, 'bandpass', d, 1100, 2.6, { pan });
          this.playFM(1180 + idx * 240, 480, 1.5, 1.8, 0.09, 0.19, d, { pan });
        } else {
          this.playNoise(0.1, 2600, 0.27, 'bandpass', d, 580, 1.9, { pink: true, pan });
          this.playTone(320 + idx * 70, 95, 0.085, 'triangle', 0.21, d, { drive: true, pan });
        }
      });
      return;
    }

    // Golpes 1 y 2: progresión ascendente limpia y contundente
    if (isSlash) {
      this.playNoise(0.12, 3700 * pitchScale, 0.29, 'bandpass', 0, 920, 2.5);
      this.playFM(1080 * pitchScale, 460 * pitchScale, 1.41, 1.6, 0.095, 0.2);
    } else {
      this.playNoise(0.095, 2200 * pitchScale, 0.26, 'bandpass', 0, 520, 1.8, { pink: true });
      this.playTone(270 * pitchScale, 88, 0.085, 'triangle', 0.2, 0, { drive: true });
    }
  }

  play(name) {
    this.init();
    if (!this.sfxEnabled || !this.ctx) return;

    switch (name) {
      case 'countdown':
        this.playFM(523.25, 515, 2.0, 1.2, 0.16, 0.2, 0, { reverb: 0.28 });
        this.playTone(261.63, 255, 0.15, 'triangle', 0.16);
        break;
      case 'doubleJump':
        // Trampolines y plataformas elásticas del estadio
        this.playFM(320, 840, 1.5, 1.4, 0.15, 0.22, 0, { reverb: 0.24 });
        this.playNoise(0.1, 2600, 0.15, 'bandpass', 0, 1200);
        break;
      case 'poiseTank':
        // Golpe absorbido por Super-Armadura (1..3): timbre metálico blindado + punch seco
        this.playFM(640, 410, 2.76, 2.6, 0.095, 0.24, 0, { reverb: 0.2 });
        this.playTone(195, 68, 0.1, 'triangle', 0.34, 0, { drive: true });
        this.playNoise(0.075, 1900, 0.25, 'bandpass', 0, 440, 1.7, { pink: true });
        break;
      case 'poiseBreak':
        // Ruptura de tolerancia (4.º golpe): crack agudo + caída sub-grave saturada + onda de aire
        this.playNoise(0.045, 4800, 0.34, 'highpass', 0, 1800);
        this.playFM(480, 95, 1.8, 3.2, 0.22, 0.3, 0, { reverb: 0.28 });
        this.playTone(155, 34, 0.26, 'sawtooth', 0.4, 0.005, { drive: true });
        this.playTone(88, 26, 0.28, 'sine', 0.44, 0.005);
        this.playNoise(0.22, 2200, 0.34, 'bandpass', 0.01, 280, 1.2, { pink: true, reverb: 0.26 });
        break;
      case 'hitLight':
        this.playNoise(0.075, 3600, 0.24, 'highpass', 0, 1200);
        this.playTone(240, 62, 0.1, 'triangle', 0.32, 0, { drive: true });
        this.playNoise(0.085, 1850, 0.26, 'bandpass', 0.005, 420, 1.5, { pink: true });
        break;
      case 'hitHeavy':
        // Impacto pesado anime (DBZ / Smash): snap transiente + explosión sub-grave cálida + resonancia de estadio
        this.playNoise(0.045, 4600, 0.38, 'highpass', 0, 1700);
        this.playFM(360, 58, 2.2, 3.8, 0.25, 0.32, 0, { reverb: 0.32 });
        this.playTone(158, 30, 0.3, 'sawtooth', 0.44, 0.006, { drive: true });
        this.playTone(92, 25, 0.34, 'sine', 0.5, 0.006);
        this.playNoise(0.28, 1600, 0.42, 'lowpass', 0.012, 190, 1.1, { pink: true, reverb: 0.32 });
        break;
      case 'wallBounce':
        this.playTone(135, 32, 0.28, 'sawtooth', 0.42, 0, { drive: true });
        this.playNoise(0.24, 760, 0.4, 'lowpass', 0, 160, 1.1, { pink: true, reverb: 0.3 });
        break;
      case 'passiveAwaken':
        // Despertar de Pasiva a 50% HP: arpegio armónico FM brillante + barrido de aura
        [329.63, 415.3, 493.88, 659.25, 830.61].forEach((n, idx) => {
          const pan = (idx - 2) * 0.22;
          this.playFM(n, n * 1.015, 2.0, 1.5, 0.3, 0.17, idx * 0.042, { pan, reverb: 0.38 });
        });
        this.playNoise(0.36, 950, 0.24, 'bandpass', 0.02, 3200, 1.8, { pink: true, reverb: 0.35 });
        break;
      case 'electric':
        // Rayo anime de alto voltaje: chispazos FM en estéreo + trueno resonante
        this.playNoise(0.055, 5600, 0.32, 'highpass', 0, 2400);
        [0, 0.038, 0.078, 0.12].forEach((d, i) => {
          const pan = i % 2 === 0 ? -0.35 : 0.35;
          this.playFM(1680 - i * 210, 420 + i * 80, 3.14, 3.5, 0.068, 0.22, d, { pan, reverb: 0.24 });
          this.playNoise(0.055, 4800, 0.24, 'bandpass', d, 2000, 3.0, { pan });
        });
        this.playTone(175, 52, 0.2, 'sawtooth', 0.25, 0.025, { drive: true, reverb: 0.28 });
        break;
      case 'fire':
        // Ignición explosiva + rugido turbulento de llamas cálidas
        this.playTone(230, 56, 0.18, 'sawtooth', 0.3, 0, { drive: true });
        this.playNoise(0.34, 1100, 0.44, 'lowpass', 0, 230, 1.4, { pink: true, reverb: 0.28 });
        this.playNoise(0.25, 2300, 0.26, 'bandpass', 0.025, 560, 1.8, { reverb: 0.22 });
        this.playFM(340, 120, 1.7, 2.2, 0.18, 0.16, 0.01);
        break;
      case 'water':
        // Chorro hidro-presurizado + burbujeo cristalino FM
        this.playNoise(0.26, 2600, 0.32, 'bandpass', 0, 740, 2.4, { pink: true, reverb: 0.28 });
        [0, 0.045, 0.09].forEach((d, i) => {
          this.playFM(520 + i * 210, 980 + i * 190, 2.0, 1.3, 0.09, 0.16, d, {
            pan: (i - 1) * 0.3,
            reverb: 0.26,
          });
        });
        break;
      case 'grass':
      case 'leaf':
        // Ráfaga cortante de hojas navaja en estéreo
        this.playNoise(0.11, 3900, 0.28, 'bandpass', 0, 1400, 2.6, { pan: -0.25 });
        this.playFM(1140, 480, 1.5, 1.7, 0.085, 0.19, 0, { pan: -0.2 });
        this.playNoise(0.095, 4400, 0.24, 'highpass', 0.05, 1900, 1.4, { pan: 0.25 });
        break;
      case 'slash':
        this.playNoise(0.13, 4100, 0.31, 'bandpass', 0, 960, 2.6);
        this.playFM(1380, 540, 2.4, 2.1, 0.1, 0.22, 0, { reverb: 0.24 });
        break;
      case 'punchSwing':
        this.playNoise(0.1, 2250, 0.27, 'bandpass', 0, 500, 1.8, { pink: true });
        this.playTone(285, 90, 0.085, 'triangle', 0.2, 0, { drive: true });
        break;
      case 'psychic':
        // Resonancia psíquica espacial FM en estéreo
        this.playFM(660, 1240, 1.5, 1.8, 0.24, 0.22, 0, { pan: -0.3, reverb: 0.38 });
        this.playFM(990, 495, 2.0, 1.5, 0.26, 0.18, 0.035, { pan: 0.3, reverb: 0.38 });
        break;
      case 'ghost':
        // Vibración espectral abismal con armónicos oscuros
        this.playFM(240, 138, 1.41, 2.8, 0.3, 0.24, 0, { reverb: 0.42 });
        this.playTone(365, 590, 0.26, 'sine', 0.18, 0.045, { detune: 14, reverb: 0.4 });
        this.playNoise(0.26, 920, 0.18, 'bandpass', 0, 340, 2.2, { pink: true, reverb: 0.35 });
        break;
      case 'aura':
        // Pulso de Aura Ki concentrada
        this.playFM(290, 920, 2.0, 2.4, 0.22, 0.24, 0, { reverb: 0.3 });
        this.playTone(145, 360, 0.2, 'triangle', 0.22, 0, { drive: true });
        this.playNoise(0.2, 2100, 0.24, 'bandpass', 0, 860, 2.0, { pink: true });
        break;
      case 'mega':
      case 'ultReadySurge':
        [293.66, 369.99, 440.0, 587.33, 739.99, 880.0].forEach((n, idx) => {
          const pan = (idx - 2.5) * 0.2;
          this.playFM(n, n * 1.03, 2.0, 1.6, 0.24, 0.19, idx * 0.035, { pan, reverb: 0.38 });
        });
        this.playNoise(0.36, 850, 0.28, 'bandpass', 0.02, 3100, 1.8, { pink: true, reverb: 0.35 });
        break;
      case 'ultimate':
        this.playFM(190, 760, 2.0, 2.8, 0.26, 0.28, 0, { reverb: 0.34 });
        this.playTone(120, 420, 0.24, 'sawtooth', 0.26, 0.02, { drive: true });
        this.playNoise(0.25, 1600, 0.28, 'bandpass', 0.02, 720, 1.6, { pink: true });
        break;
      case 'ultCinematicHit':
        // Acto I: Carga ascendente cinematográfica -> Acto III: Detonación colosal sincronizada
        this.playFM(140, 620, 2.0, 3.0, 0.28, 0.3, 0, { reverb: 0.36 });
        this.playNoise(0.26, 900, 0.28, 'bandpass', 0, 3200, 1.8, { pink: true });
        // Estallido climático
        this.playNoise(0.05, 5200, 0.4, 'highpass', 0.27, 1800);
        this.playFM(420, 48, 2.1, 4.2, 0.44, 0.36, 0.27, { reverb: 0.42 });
        this.playTone(195, 36, 0.46, 'sawtooth', 0.46, 0.27, { drive: true });
        this.playTone(98, 26, 0.5, 'sine', 0.5, 0.27);
        this.playNoise(0.48, 1700, 0.44, 'lowpass', 0.28, 190, 1.2, { pink: true, reverb: 0.42 });
        break;
    }
  }

  playElementalHit(type, isHeavy = false) {
    this.init();
    if (!this.sfxEnabled || !this.ctx) return;
    const m = isHeavy ? 1.25 : 0.92;
    if (type === 'electric') {
      this.playFM(1480, 360, 3.1, 3.2, 0.1, 0.2 * m, 0, { reverb: 0.22 });
      this.playNoise(0.08, 4800, 0.22 * m, 'highpass', 0, 1900);
    } else if (type === 'fire' || type === 'dragon') {
      this.playNoise(0.18, 1200, 0.3 * m, 'lowpass', 0, 240, 1.3, { pink: true });
      this.playTone(185, 52, 0.15, 'sawtooth', 0.22 * m, 0, { drive: true });
    } else if (type === 'water') {
      this.playNoise(0.15, 2500, 0.24 * m, 'bandpass', 0, 740, 2.3, { pink: true });
      this.playFM(620, 280, 2.0, 1.4, 0.11, 0.18 * m);
    } else if (type === 'grass' || type === 'bug') {
      this.playNoise(0.11, 3800, 0.24 * m, 'bandpass', 0, 1450, 2.5);
    } else if (type === 'psychic' || type === 'fairy') {
      this.playFM(880, 1520, 1.5, 1.6, 0.13, 0.18 * m, 0, { reverb: 0.3 });
    } else if (type === 'ghost') {
      this.playFM(310, 135, 1.41, 2.5, 0.17, 0.19 * m, 0, { reverb: 0.32 });
    }
  }

  // Reproduce el grito oficial real del Pokémon (si ya decodificó desde PokéAPI) o su voz formante mejorada
  playPokemonCry(idOrLineId, intensity = 'light') {
    this.init();
    if (!this.sfxEnabled || !this.ctx) return;

    const nowMs = performance.now();
    const minGap = intensity === 'ult' ? 40 : 125;
    if (this._lastCryMs && nowMs - this._lastCryMs < minGap) return;
    this._lastCryMs = nowMs;

    const poke = getPokemonById(idOrLineId);
    const lineId = poke?.lineId || idOrLineId;
    const cryBuf = this._ensureCryBuffer(poke?.id || idOrLineId);

    if (cryBuf) {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = cryBuf;

      // En ataques rápidos reproducir un ladrido/grito ágil; en Intro/Pesados/Ult reproducir el grito completo épico
      const isFull = intensity === 'ult' || intensity === 'heavy';
      src.playbackRate.value = intensity === 'ult' ? 0.96 : intensity === 'heavy' ? 1.0 : 1.12;

      const flt = this.ctx.createBiquadFilter();
      flt.type = 'peaking';
      flt.frequency.value = 1800;
      flt.gain.value = 2.5;

      const gain = this.ctx.createGain();
      const peakVol = intensity === 'ult' ? 0.46 : intensity === 'heavy' ? 0.36 : 0.24;
      const maxDur = isFull ? Math.min(1.15, cryBuf.duration / src.playbackRate.value) : Math.min(0.32, cryBuf.duration * 0.55);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakVol, now + 0.012);
      gain.gain.setValueAtTime(peakVol * 0.9, now + Math.max(0.02, maxDur - 0.08));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + maxDur);

      src.connect(flt);
      flt.connect(gain);
      this._routeSfx(gain, 0, isFull ? 0.28 : 0.16, now);

      src.start(now);
      src.stop(now + maxDur + 0.03);
      return;
    }

    // Respaldo instantáneo FM vocal si el archivo OGG aún está descargándose en el primer golpe
    const mult = intensity === 'ult' ? 1.35 : intensity === 'heavy' ? 1.15 : 0.9;
    const v = 0.16 * mult;
    switch (lineId) {
      case 'pikachu':
        this.playFM(880, 1320, 2.0, 1.1, 0.07, v);
        this.playFM(1140, 1580, 2.0, 0.9, 0.11, v * 1.1, 0.055);
        break;
      case 'charizard':
        this.playTone(155, 76, 0.2, 'sawtooth', v * 1.15, 0, { drive: true, reverb: 0.28 });
        this.playNoise(0.18, 980, v * 0.9, 'bandpass', 0.01, 420, 1.5, { pink: true });
        break;
      case 'venusaur':
        this.playTone(125, 170, 0.09, 'sawtooth', v, 0, { drive: true });
        this.playTone(170, 90, 0.15, 'triangle', v * 1.1, 0.07);
        break;
      case 'blastoise':
        this.playTone(235, 122, 0.15, 'sawtooth', v, 0, { drive: true });
        this.playFM(460, 280, 1.5, 1.3, 0.1, v * 0.75, 0.02);
        break;
      case 'alakazam':
      case 'gardevoir':
        this.playFM(720, 1440, 1.5, 1.4, 0.13, v, 0, { reverb: 0.3 });
        break;
      case 'machamp':
        this.playTone(195, 300, 0.08, 'sawtooth', v * 1.1, 0, { drive: true });
        this.playTone(300, 135, 0.12, 'triangle', v, 0.055);
        break;
      case 'gengar':
        this.playFM(520, 700, 1.41, 1.8, 0.07, v);
        this.playFM(450, 630, 1.41, 1.8, 0.09, v, 0.06);
        break;
      case 'mewtwo':
        this.playFM(175, 350, 1.5, 2.0, 0.14, v, 0, { reverb: 0.32 });
        this.playTone(340, 118, 0.18, 'sine', v * 1.05, 0.07);
        break;
      default:
        this.playFM(540, 840, 1.5, 1.3, 0.08, v);
        this.playTone(680, 440, 0.09, 'triangle', v * 0.9, 0.05);
        break;
    }
  }

  // ============================================================================
  // INSTRUMENTOS DE ESTUDIO CON PRECISIÓN DE SUB-MUESTRA (when = AudioContext time)
  // ============================================================================

  _connectMusicNode(node, pan = 0, when = 0) {
    if (!this.ctx || !this.musicGain) return;
    if (this.ctx.createStereoPanner && pan !== 0) {
      const p = this.ctx.createStereoPanner();
      p.pan.setValueAtTime(pan, when);
      node.connect(p);
      p.connect(this.musicGain);
    } else {
      node.connect(this.musicGain);
    }
  }

  // Cuerdas / Synth Pad Estéreo cálido para llenar la base armónica de estadio
  schedWarmPad(when, chordFreqs, duration, vol = 0.065) {
    if (!this.ctx || !this.musicGain) return;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(1400, when);
    flt.frequency.linearRampToValueAtTime(2200, when + duration * 0.5);
    flt.frequency.exponentialRampToValueAtTime(900, when + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(vol, when + Math.min(0.08, duration * 0.25));
    gain.gain.setValueAtTime(vol * 0.85, when + duration * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    flt.connect(gain);
    this._connectMusicNode(gain, -0.18, when);

    for (const f of chordFreqs) {
      [-7, 7].forEach((det) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(Math.max(40, f), when);
        osc.detune.setValueAtTime(det, when);
        osc.connect(flt);
        osc.start(when);
        osc.stop(when + duration + 0.04);
      });
    }
  }

  // Bajo Eléctrico FM Slap/Pick con ataque definido y sub-grave profundo
  schedFMBass(when, freq, duration, vol = 0.24) {
    if (!this.ctx || !this.musicGain) return;
    const carrier = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const outGain = this.ctx.createGain();

    carrier.type = 'triangle';
    sub.type = 'sine';
    mod.type = 'sine';

    carrier.frequency.setValueAtTime(Math.max(28, freq), when);
    sub.frequency.setValueAtTime(Math.max(24, freq * 0.5), when);
    mod.frequency.setValueAtTime(Math.max(28, freq * 2.0), when);

    modGain.gain.setValueAtTime(freq * 2.4, when);
    modGain.gain.exponentialRampToValueAtTime(8, when + Math.min(0.09, duration * 0.65));

    outGain.gain.setValueAtTime(0.0001, when);
    outGain.gain.linearRampToValueAtTime(vol, when + 0.006);
    outGain.gain.setValueAtTime(vol * 0.78, when + duration * 0.65);
    outGain.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.52;

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(outGain);
    sub.connect(subGain);
    subGain.connect(outGain);

    this._connectMusicNode(outGain, 0, when);

    mod.start(when);
    carrier.start(when);
    sub.start(when);
    mod.stop(when + duration + 0.03);
    carrier.stop(when + duration + 0.03);
    sub.stop(when + duration + 0.03);
  }

  // Power Chord Rock / Brass con saturación suave cálida
  schedPowerChord(when, rootFreq, duration, vol = 0.085) {
    if (!this.ctx || !this.musicGain) return;
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.driveCurve;

    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(2600, when);
    flt.frequency.exponentialRampToValueAtTime(820, when + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(vol, when + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    shaper.connect(flt);
    flt.connect(gain);
    this._connectMusicNode(gain, 0.22, when);

    [1, 1.4983, 2].forEach((ratio, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = i === 2 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(Math.max(35, rootFreq * ratio), when);
      osc.detune.setValueAtTime((i - 1) * 5, when);
      osc.connect(shaper);
      osc.start(when);
      osc.stop(when + duration + 0.03);
    });
  }

  // Lead Heroico de Combate Pokémon (Brass/Synth expresivo con vibrato y slide)
  schedHeroLead(when, freq, duration, vol = 0.155, slideFrom = 0, pan = 0.08) {
    if (!this.ctx || !this.musicGain) return;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.Q.value = 1.9;
    flt.frequency.setValueAtTime(Math.min(6200, freq * 6.2), when);
    flt.frequency.exponentialRampToValueAtTime(Math.max(580, freq * 2.5), when + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(vol, when + 0.01);
    gain.gain.setValueAtTime(vol * 0.86, when + duration * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    flt.connect(gain);
    this._connectMusicNode(gain, pan, when);

    let lfoGain = null;
    if (duration >= 0.22) {
      const lfo = this.ctx.createOscillator();
      lfo.frequency.setValueAtTime(5.8, when);
      lfoGain = this.ctx.createGain();
      lfoGain.gain.setValueAtTime(0.1, when);
      lfoGain.gain.linearRampToValueAtTime(13, when + 0.11);
      lfo.connect(lfoGain);
      lfo.start(when);
      lfo.stop(when + duration + 0.03);
    }

    [
      { type: 'sawtooth', detune: -7, mul: 1 },
      { type: 'sawtooth', detune: 7, mul: 1 },
      { type: 'triangle', detune: 0, mul: 0.5 },
    ].forEach((cfg) => {
      const osc = this.ctx.createOscillator();
      osc.type = cfg.type;
      osc.detune.setValueAtTime(cfg.detune, when);
      if (lfoGain) lfoGain.connect(osc.detune);
      if (slideFrom > 0) {
        osc.frequency.setValueAtTime(Math.max(30, slideFrom * cfg.mul), when);
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * cfg.mul), when + 0.038);
      } else {
        osc.frequency.setValueAtTime(Math.max(30, freq * cfg.mul), when);
      }
      osc.connect(flt);
      osc.start(when);
      osc.stop(when + duration + 0.03);
    });
  }

  // Campana / Arpegio Cristalino FM
  schedCrystalArp(when, freq, duration = 0.14, vol = 0.08, pan = -0.22) {
    if (!this.ctx || !this.musicGain) return;
    const carrier = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    carrier.type = 'sine';
    mod.type = 'sine';
    carrier.frequency.setValueAtTime(freq, when);
    mod.frequency.setValueAtTime(freq * 3.0, when);

    modGain.gain.setValueAtTime(freq * 1.1, when);
    modGain.gain.exponentialRampToValueAtTime(1, when + duration);

    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(vol, when + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(gain);
    this._connectMusicNode(gain, pan, when);

    mod.start(when);
    carrier.start(when);
    mod.stop(when + duration + 0.02);
    carrier.stop(when + duration + 0.02);
  }

  // Batería Acústica/Estudio Multicapa (Kick con click, Snare con bordona, Hi-Hat metálico, Tom y Crash)
  schedStudioDrum(when, kind, vol = 0.22) {
    if (!this.ctx || !this.musicGain) return;
    if (kind === 'kick') {
      // Sub-cuerpo + click de maza definido
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(155, when);
      osc.frequency.exponentialRampToValueAtTime(42, when + 0.055);
      osc.frequency.exponentialRampToValueAtTime(32, when + 0.13);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(vol * 1.45, when + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.14);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(when);
      osc.stop(when + 0.16);

      const click = this.ctx.createOscillator();
      const cg = this.ctx.createGain();
      click.type = 'triangle';
      click.frequency.setValueAtTime(620, when);
      click.frequency.exponentialRampToValueAtTime(90, when + 0.018);
      cg.gain.setValueAtTime(vol * 0.45, when);
      cg.gain.exponentialRampToValueAtTime(0.0001, when + 0.02);
      click.connect(cg);
      cg.connect(this.musicGain);
      click.start(when);
      click.stop(when + 0.025);
    } else if (kind === 'snare') {
      const body = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(240, when);
      body.frequency.exponentialRampToValueAtTime(125, when + 0.075);
      bg.gain.setValueAtTime(vol * 0.85, when);
      bg.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);
      body.connect(bg);
      bg.connect(this.musicGain);
      body.start(when);
      body.stop(when + 0.1);

      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const flt = this.ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(2600, when);
        flt.Q.value = 0.9;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(vol * 0.78, when + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, when + 0.13);
        src.connect(flt);
        flt.connect(g);
        g.connect(this.musicGain);
        src.start(when, 0.1);
        src.stop(when + 0.14);
      }
    } else if (kind === 'hat' && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.setValueAtTime(7200, when);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(vol * 0.24, when + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.042);
      src.connect(flt);
      flt.connect(g);
      this._connectMusicNode(g, 0.16, when);
      src.start(when, 0.2);
      src.stop(when + 0.05);
    } else if (kind === 'crash' && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.setValueAtTime(3800, when);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(vol * 0.48, when + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.52);
      src.connect(flt);
      flt.connect(g);
      this._connectMusicNode(g, -0.22, when);
      src.start(when, 0.05);
      src.stop(when + 0.55);
    } else if (kind === 'tom') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(215, when);
      osc.frequency.exponentialRampToValueAtTime(84, when + 0.12);
      g.gain.setValueAtTime(vol * 0.95, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.13);
      osc.connect(g);
      this._connectMusicNode(g, 0.2, when);
      osc.start(when);
      osc.stop(when + 0.14);
    }
  }

  startBattleMusic(forceTrack = null) {
    this.init();
    this.stopMusic();
    if (!this.musicEnabled || !this.ctx) return;

    // 4 Soundtracks distintos de alta energía estilo Torneo Liga Pokémon
    const selectedTrack = forceTrack !== null ? forceTrack % 4 : this.trackIndex % 4;
    this.trackIndex = (selectedTrack + 1) % 4;

    // Tonalidades y tempos distintos para variedad genuina:
    // 0: Em (Coliseo Liga Añil) | 1: Cm (Duelo de Rivales) | 2: F#m (Leyenda Celestial) | 3: Dm (Furia Dimensional)
    const keyScales = [1.0, 0.7937, 1.12246, 0.8909];
    const baseStepSecList = [0.112, 0.106, 0.11, 0.104];
    const trackKeyScale = keyScales[selectedTrack];
    const trackBaseStepSec = baseStepSecList[selectedTrack];

    const prog24 = [
      // Intro (0-3)
      { root: 82.41, chord: [164.81, 246.94, 329.63], sec: 'intro' },
      { root: 98.0, chord: [196.0, 246.94, 293.66], sec: 'intro' },
      { root: 73.42, chord: [146.83, 220.0, 293.66], sec: 'intro' },
      { root: 61.74, chord: [123.47, 185.0, 246.94], sec: 'intro' },
      // Verso A (4-11)
      { root: 82.41, chord: [164.81, 196.0, 246.94], sec: 'verse' },
      { root: 65.41, chord: [130.81, 164.81, 196.0], sec: 'verse' },
      { root: 73.42, chord: [146.83, 185.0, 220.0], sec: 'verse' },
      { root: 82.41, chord: [164.81, 196.0, 246.94], sec: 'verse' },
      { root: 110.0, chord: [220.0, 261.63, 329.63], sec: 'verse' },
      { root: 98.0, chord: [196.0, 246.94, 293.66], sec: 'verse' },
      { root: 73.42, chord: [146.83, 185.0, 220.0], sec: 'verse' },
      { root: 61.74, chord: [123.47, 155.56, 185.0], sec: 'verse' },
      // Pre-Estribillo (12-15)
      { root: 65.41, chord: [130.81, 164.81, 196.0], sec: 'pre' },
      { root: 73.42, chord: [146.83, 185.0, 220.0], sec: 'pre' },
      { root: 82.41, chord: [164.81, 196.0, 246.94], sec: 'pre' },
      { root: 92.5, chord: [185.0, 220.0, 277.18], sec: 'pre' },
      // Estribillo Clímax (16-23)
      { root: 82.41, chord: [164.81, 246.94, 329.63], sec: 'chorus' },
      { root: 98.0, chord: [196.0, 246.94, 293.66], sec: 'chorus' },
      { root: 73.42, chord: [146.83, 220.0, 293.66], sec: 'chorus' },
      { root: 65.41, chord: [130.81, 196.0, 261.63], sec: 'chorus' },
      { root: 110.0, chord: [220.0, 261.63, 329.63], sec: 'chorus' },
      { root: 98.0, chord: [196.0, 246.94, 293.66], sec: 'chorus' },
      { root: 73.42, chord: [146.83, 185.0, 220.0], sec: 'chorus' },
      { root: 61.74, chord: [123.47, 155.56, 185.0], sec: 'chorus' },
    ];

    const introMel = [
      [329.63, 0, 0, 493.88, 0, 0, 659.25, 0, 587.33, 0, 493.88, 0, 440.0, 0, 392.0, 0],
      [392.0, 0, 0, 587.33, 0, 0, 783.99, 0, 659.25, 0, 587.33, 0, 493.88, 0, 0, 0],
      [293.66, 0, 440.0, 0, 587.33, 0, 659.25, 0, 739.99, 0, 659.25, 587.33, 440.0, 0, 0, 0],
      [493.88, 0, 0, 587.33, 0, 0, 739.99, 0, 987.77, 0, 0, 0, 0, 0, 0, 0],
    ];
    const verseMelA = [
      [329.63, 0, 392.0, 0, 493.88, 0, 0, 440.0, 392.0, 0, 0, 329.63, 0, 0, 0, 0],
      [261.63, 0, 329.63, 0, 392.0, 0, 0, 523.25, 493.88, 0, 440.0, 0, 392.0, 0, 0, 0],
      [293.66, 0, 369.99, 0, 440.0, 0, 587.33, 0, 523.25, 0, 493.88, 0, 440.0, 0, 369.99, 0],
      [329.63, 0, 0, 0, 493.88, 0, 659.25, 0, 587.33, 0, 493.88, 0, 392.0, 0, 0, 0],
      [440.0, 0, 523.25, 0, 659.25, 0, 0, 783.99, 659.25, 0, 587.33, 0, 523.25, 0, 0, 0],
      [392.0, 0, 493.88, 0, 587.33, 0, 0, 783.99, 659.25, 0, 587.33, 0, 493.88, 0, 0, 0],
      [587.33, 0, 0, 659.25, 739.99, 0, 880.0, 0, 739.99, 0, 659.25, 0, 587.33, 0, 0, 0],
      [493.88, 0, 0, 587.33, 739.99, 0, 0, 659.25, 587.33, 0, 493.88, 0, 0, 0, 0, 0],
    ];
    // Variación melódica alternativa para los Soundtracks impares (1 y 3)
    const verseMelB = [
      [659.25, 0, 587.33, 0, 493.88, 0, 392.0, 0, 440.0, 0, 493.88, 0, 329.63, 0, 0, 0],
      [523.25, 0, 493.88, 0, 392.0, 0, 329.63, 0, 392.0, 0, 523.25, 0, 493.88, 0, 0, 0],
      [587.33, 0, 440.0, 0, 587.33, 0, 659.25, 0, 739.99, 0, 659.25, 0, 587.33, 0, 440.0, 0],
      [659.25, 0, 0, 783.99, 659.25, 0, 493.88, 0, 392.0, 0, 329.63, 0, 0, 0, 0, 0],
      [880.0, 0, 783.99, 0, 659.25, 0, 523.25, 0, 587.33, 0, 659.25, 0, 523.25, 0, 0, 0],
      [783.99, 0, 659.25, 0, 587.33, 0, 493.88, 0, 587.33, 0, 783.99, 0, 659.25, 0, 0, 0],
      [739.99, 0, 880.0, 0, 987.77, 0, 880.0, 0, 739.99, 0, 659.25, 0, 587.33, 0, 0, 0],
      [659.25, 0, 739.99, 0, 987.77, 0, 0, 880.0, 739.99, 0, 659.25, 0, 0, 0, 0, 0],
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
    const allBarsMel = [...introMel, ...(selectedTrack % 2 === 1 ? verseMelB : verseMelA), ...preMel, ...chorusMel];

    this.musicStep = 0;
    this.musicRunning = true;
    this.nextNoteTime = this.ctx.currentTime + 0.05;

    const scheduleStep = (stepIndex, when, stepSec) => {
      const lvl = this.battleIntensity;
      const totalSteps = 24 * 16;
      const idx = stepIndex % totalSteps;
      const bar = Math.floor(idx / 16);
      const s = idx % 16;
      const info = prog24[bar];
      const sec = info.sec;
      const shift = trackKeyScale * (lvl === 2 ? 1.12246 : lvl === 1 ? 1.05946 : 1.0);

      // 1. Colchón Sinfónico Estéreo (Warm Strings/Brass Pad al inicio de cada compás)
      if (s === 0) {
        const padChord = info.chord.map((c) => c * shift);
        this.schedWarmPad(when, padChord, stepSec * 15.5, sec === 'chorus' ? 0.072 : 0.052);
      }

      // 2. Power Chords sincopados
      const hitChord =
        sec === 'pre'
          ? s === 0 || s === 6 || s === 12
          : sec === 'chorus'
            ? s === 0 || s === 3 || s === 6 || s === 10
            : s === 0 || s === 6 || s === 10;
      if (hitChord) {
        this.schedPowerChord(when, info.root * 2 * shift, sec === 'pre' ? 0.28 : 0.22, sec === 'chorus' ? 0.095 : 0.072);
      }

      // 3. Arpegio Cristalino FM estéreo en Pre-Estribillo, Estribillo o pistas 2 y 3
      if (sec === 'pre' || (sec === 'chorus' && lvl >= 1) || (selectedTrack >= 2 && s % 2 === 0)) {
        const arp = info.chord[s % info.chord.length] * (s % 4 === 3 ? 2 : 1) * shift;
        this.schedCrystalArp(when, arp, 0.14, 0.072, (s % 3 - 1) * 0.25);
      }

      // 4. Bajo Eléctrico FM con groove preciso
      const bassMask =
        sec === 'pre' ? s % 2 === 0 : s === 0 || s === 3 || s === 6 || s === 8 || s === 10 || s === 14;
      if (bassMask) {
        const oct = s === 6 || s === 14 ? 2 : 1;
        this.schedFMBass(when, info.root * oct * shift, stepSec * 1.45, 0.23);
      }

      // 5. Melodía Principal Heroica + Armonía a dos voces en Estribillo / Clímax
      const melNote = allBarsMel[bar][s];
      if (melNote > 0) {
        const isLong = s + 2 < 16 && allBarsMel[bar][s + 1] === 0 && allBarsMel[bar][s + 2] === 0;
        const dur = isLong ? stepSec * 3.1 : stepSec * 1.55;
        const slide = s % 8 === 0 ? melNote * shift * 0.94 : 0;
        this.schedHeroLead(when, melNote * shift, dur, sec === 'chorus' ? 0.155 : 0.13, slide, 0.08);
        if (sec === 'chorus' || lvl >= 1) {
          this.schedCrystalArp(when, melNote * shift * 1.5, dur * 0.8, 0.052, -0.24);
        }
      }

      // 6. Batería de Estudio Multicapa
      if (s === 0 && (bar === 0 || bar === 4 || bar === 12 || bar === 16 || bar === 20)) {
        this.schedStudioDrum(when, 'crash', 0.24);
      }
      const isFill = (bar === 3 || bar === 11 || bar === 15 || bar === 23) && s >= 12;
      if (isFill) {
        this.schedStudioDrum(when, s % 2 === 0 ? 'snare' : 'tom', 0.23);
      } else {
        if (s === 0 || s === 6 || s === 10 || (sec === 'chorus' && s === 8)) {
          this.schedStudioDrum(when, 'kick', 0.24);
        }
        if (s === 4 || s === 12) {
          this.schedStudioDrum(when, 'snare', sec === 'chorus' ? 0.23 : 0.2);
        }
        if (s % 2 === 1 || sec === 'chorus') {
          this.schedStudioDrum(when, 'hat', s % 4 === 2 ? 0.16 : 0.1);
        }
      }
    };

    // Secuenciador Lookahead (programa 140ms por adelantado sobre AudioContext.currentTime: 0ms jitter)
    const scheduler = () => {
      if (!this.musicRunning || !this.musicEnabled || !this.ctx) return;
      if (this.ctx.state === 'running') {
        const lvl = this.battleIntensity;
        const stepSec = lvl === 2 ? trackBaseStepSec * 0.86 : lvl === 1 ? trackBaseStepSec * 0.92 : trackBaseStepSec;
        if (this.nextNoteTime < this.ctx.currentTime - 0.1) {
          this.nextNoteTime = this.ctx.currentTime + 0.02;
        }
        while (this.nextNoteTime < this.ctx.currentTime + 0.14) {
          scheduleStep(this.musicStep, this.nextNoteTime, stepSec);
          this.nextNoteTime += stepSec;
          this.musicStep++;
        }
      }
      this.musicTimer = setTimeout(scheduler, 25);
    };

    scheduler();
  }

  stopMusic() {
    this.musicRunning = false;
    if (this.musicTimer) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const audio = new ArcadeAudio();
