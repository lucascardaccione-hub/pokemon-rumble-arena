import { assetUrl } from '../assetUrl.js';
// Motor de Audio Estudio Web Audio API de Alta Fidelidad para Poke-BattleArena:
// - Cadena Master con Compresor Dinámico, Saturación Analógica Suave y Reverb Estéreo Real (Convolver IR de Estadio)
// - Gritos oficiales de cada Pokémon (44 formas vía PokéAPI Cries + sintetizador vocal formante instantáneo de respaldo)
// - SFX Anime Multicapa con paneo estéreo y escalado progresivo en combos físicos de 4 golpes
// - Música original por pantalla (menú, selección, batalla, jefe, victoria y derrota) en ./music.js

import { getPokemonById } from '../data/pokemon.js';
import { MusicEngine, BATTLE_THEMES } from './music.js';

const VOLUME_KEY = 'pba_audio_v1';
const MUSIC_BASE = 0.62;
const SFX_BASE = 0.9;
const VOICE_BASE = 1.15;

// Sin bajar el tono: la voz suena tal como se grabó, para que se entienda cada palabra
const NARRATOR_RATE = 1;

function loadAudioPrefs() {
  const prefs = { music: 0.5, sfx: 0.7, voice: 1, musicOn: true, sfxOn: true, levels: 2 };
  try {
    const saved = JSON.parse(localStorage.getItem(VOLUME_KEY) || '{}');
    // Partidas anteriores guardaron los valores viejos sin que nadie los tocara: pasan a los nuevos
    if (!saved.levels) {
      if (saved.music === 0.7) delete saved.music;
      if (saved.sfx === 0.8) delete saved.sfx;
      delete saved.levels;
    }
    return { ...prefs, ...saved };
  } catch {
    return prefs;
  }
}

function createSoftClipCurve(amount = 1.6) {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * amount);
  }
  return curve;
}

// Ambiente continuo de cada estadio: capas de ruido filtrado [tipo, Hz, Q, volumen, vaivén, Hz del vaivén]
// y zumbidos [onda, Hz, volumen]
const AMBIENCES = {
  indigo: { noise: [['bandpass', 520, 0.7, 0.26, 0.08, 0.13], ['bandpass', 1500, 1.1, 0.05, 0.03, 0.31]], hum: [] },
  volcano: { noise: [['lowpass', 150, 0.8, 0.19, 0.07, 0.17], ['bandpass', 900, 2.5, 0.035, 0.03, 0.9]], hum: [['sine', 41, 0.06]] },
  powerplant: { noise: [['lowpass', 260, 0.8, 0.16, 0.03, 0.4]], hum: [['sawtooth', 50, 0.022], ['sine', 100, 0.05], ['sine', 201, 0.014]] },
  rockcanyon: { noise: [['bandpass', 380, 1.6, 0.17, 0.12, 0.09], ['bandpass', 1100, 4, 0.03, 0.028, 0.14]], hum: [] },
  skypillar: { noise: [['bandpass', 620, 1.3, 0.16, 0.11, 0.12], ['highpass', 3800, 0.7, 0.012, 0.01, 0.23]], hum: [] },
  seafoam: { noise: [['lowpass', 420, 0.7, 0.2, 0.14, 0.11], ['highpass', 3000, 0.7, 0.016, 0.014, 0.19]], hum: [] },
  moonlight: { noise: [['bandpass', 300, 2, 0.1, 0.06, 0.06]], hum: [['sine', 66, 0.04], ['sine', 99.3, 0.022]] },
  safari: { noise: [['bandpass', 700, 1.1, 0.09, 0.05, 0.14], ['highpass', 4600, 3, 0.014, 0.013, 0.8]], hum: [] },
  beach: { noise: [['lowpass', 520, 0.6, 0.22, 0.18, 0.09]], hum: [] },
  distortion: { noise: [['bandpass', 240, 3, 0.2, 0.12, 0.07]], hum: [['sine', 55, 0.06], ['sine', 82.9, 0.035], ['triangle', 164.4, 0.012]] },
};

class ArcadeAudio {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.pinkBuffer = null;
    this.driveCurve = createSoftClipCurve(1.85);
    this.prefs = loadAudioPrefs();
    this.sfxEnabled = this.prefs.sfxOn;
    this.musicEnabled = this.prefs.musicOn;
    this.music = null;
    this.wantedTheme = null;
    this.wantedAmbience = null;
    this.ambience = null;
    this.pitchVar = 1;
    this.announcerEndsAt = 0;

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
    this.trackIndex = Math.floor(Math.random() * BATTLE_THEMES.length);
    this.cryBufferCache = new Map();
    this.announcerCache = new Map();
    this.announcerConvolver = null;
    this.announcerBus = null;
    this.activeAnnouncerNodes = [];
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
    this.sfxGain.gain.value = SFX_BASE * this.prefs.sfx;
    this.sfxGain.connect(this.masterComp);

    this.sfxReverbSend = this.ctx.createGain();
    this.sfxReverbSend.gain.value = 0.22 * this.prefs.sfx;
    this.sfxReverbSend.connect(this.reverbConvolver);

    // 5. Buses de Música (filtro cálido + envío espacial estéreo)
    this.musicFilter = this.ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 9500;
    this.musicFilter.Q.value = 0.7;

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this._musicLevel();
    this.musicGain.connect(this.musicFilter);
    this.musicFilter.connect(this.masterComp);

    this.musicReverbSend = this.ctx.createGain();
    this.musicReverbSend.gain.value = 0.2;
    this.musicFilter.connect(this.musicReverbSend);
    this.musicReverbSend.connect(this.reverbConvolver);

    // 6. Narrador: la voz va limpia y adelante; la reverb y el eco son cortos y no llevan graves, así no la tapan
    const annIrLen = Math.floor(sr * 1.1);
    const annIrBuf = this.ctx.createBuffer(2, annIrLen, sr);
    const preDelay = sr * 0.03;
    for (let ch = 0; ch < 2; ch++) {
      const chData = annIrBuf.getChannelData(ch);
      for (let i = Math.floor(preDelay); i < annIrLen; i++) {
        chData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / annIrLen, 3.4) * 0.42;
      }
    }

    const filter = (type, freq, gain = 0, q = 0.8) => {
      const f = this.ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.gain.value = gain;
      f.Q.value = q;
      return f;
    };

    this.announcerConvolver = this.ctx.createConvolver();
    this.announcerConvolver.buffer = annIrBuf;
    const wetCut = filter('highpass', 420);
    const revGain = this.ctx.createGain();
    revGain.gain.value = 1.5;
    wetCut.connect(this.announcerConvolver);
    this.announcerConvolver.connect(revGain);
    revGain.connect(this.masterComp);

    const slapDelay = this.ctx.createDelay(0.5);
    slapDelay.delayTime.value = 0.14;
    const slapOut = this.ctx.createGain();
    slapOut.gain.value = 0.14;
    wetCut.connect(slapDelay);
    slapDelay.connect(slapOut);
    slapOut.connect(this.masterComp);

    // Sin retumbe, con algo de cuerpo, menos "caja" y más definición en las consonantes
    const chain = [
      filter('highpass', 130),
      filter('peaking', 170, -2),
      filter('peaking', 420, -3),
      filter('peaking', 3000, 5),
      filter('highshelf', 6500, 3),
    ];
    chain.reduce((a, b) => (a.connect(b), b));
    const voiceOut = chain[chain.length - 1];
    voiceOut.connect(this.masterComp);
    voiceOut.connect(wetCut);

    this.announcerBus = this.ctx.createGain();
    this.announcerBus.gain.value = VOICE_BASE * this.prefs.voice;
    this.announcerBus.connect(chain[0]);

    this.music = new MusicEngine(this.ctx, this.musicGain, this.noiseBuffer);
  }

  _musicLevel() {
    return MUSIC_BASE * this.prefs.music;
  }

  _savePrefs() {
    this.prefs.musicOn = this.musicEnabled;
    this.prefs.sfxOn = this.sfxEnabled;
    try {
      localStorage.setItem(VOLUME_KEY, JSON.stringify(this.prefs));
    } catch {
      // almacenamiento no disponible
    }
  }

  // channel: 'music' | 'sfx' | 'voice' • value: 0..1
  setVolume(channel, value) {
    this.prefs[channel] = Math.max(0, Math.min(1, value));
    this._savePrefs();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (channel === 'music') {
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(this._musicLevel(), now, 0.03);
    } else if (channel === 'sfx') {
      this.sfxGain.gain.setTargetAtTime(SFX_BASE * this.prefs.sfx, now, 0.03);
      this.sfxReverbSend.gain.setTargetAtTime(0.22 * this.prefs.sfx, now, 0.03);
    } else {
      this.announcerBus.gain.setTargetAtTime(VOICE_BASE * this.prefs.voice, now, 0.03);
    }
  }

  // Baja la música un instante para que respiren la voz o un golpe importante
  duckMusic(amount, hold, recover = 0.35) {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const level = this._musicLevel();
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(level * amount, now, 0.05);
    this.musicGain.gain.setTargetAtTime(level, now + hold, recover);
  }

  setBattleIntensity(level = 0) {
    const clamped = Math.max(0, Math.min(2, level));
    if (this.battleIntensity === clamped) return;
    this.battleIntensity = clamped;
    if (this.music) this.music.setIntensity(clamped);
  }

  toggleMusic() {
    this.init();
    this.musicEnabled = !this.musicEnabled;
    this._savePrefs();
    if (!this.musicEnabled) {
      if (this.music) this.music.stop(0.2);
    } else if (this.wantedTheme) {
      this.playTheme(this.wantedTheme);
    }
    return this.musicEnabled;
  }

  toggleSfx() {
    this.init();
    this.sfxEnabled = !this.sfxEnabled;
    if (!this.sfxEnabled) {
      this.stopAnnouncer();
      this._fadeAmbience(0.2);
    } else if (this.wantedAmbience) {
      this.startAmbience(this.wantedAmbience);
    }
    this._savePrefs();
    return this.sfxEnabled;
  }

  // Precarga asíncrona de los clips del Narrador Épico Grave
  preloadAnnouncer() {
    this.init();
    if (!this.ctx) return;
    const clips = [
      'intro_contenders',
      'intro_boss',
      'round_1',
      'round_2',
      'round_final',
      'fight',
      'ko',
      'ko_finish',
      'time_up',
      'draw',
      'win_player',
      'win_blue',
      'win_red',
      'win_champion',
      'win_raid',
      'lose_match',
    ];
    for (const key of clips) {
      this._ensureAnnouncerBuffer(key);
    }
  }

  _ensureAnnouncerBuffer(clipKey, onLoaded = null) {
    if (!this.ctx || !clipKey) return null;
    if (this.announcerCache.has(clipKey)) {
      const entry = this.announcerCache.get(clipKey);
      if (entry.buffer) return entry.buffer;
      if (onLoaded && !entry.failed) entry.waiters.push(onLoaded);
      return null;
    }
    const entry = { buffer: null, failed: false, waiters: onLoaded ? [onLoaded] : [] };
    this.announcerCache.set(clipKey, entry);
    // Las voces de ganador (win/<id>) son MP3; el resto, WAV
    fetch(assetUrl(`announcer/${clipKey}.${clipKey.startsWith('win/') ? 'mp3' : 'wav'}`))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('404'))))
      .then((ab) => this.ctx.decodeAudioData(ab))
      .then((buf) => {
        entry.buffer = buf;
        const ws = entry.waiters.splice(0, entry.waiters.length);
        ws.forEach((fn) => fn(buf));
      })
      .catch(() => {
        entry.failed = true;
        entry.waiters.length = 0;
      });
    return null;
  }

  stopAnnouncer() {
    this.announcerEndsAt = 0;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    while (this.activeAnnouncerNodes.length > 0) {
      const { src, gain } = this.activeAnnouncerNodes.pop();
      try {
        // Fundido corto: la reverb sigue sonando y no se oye un corte seco
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0.0001, now, 0.03);
        src.stop(now + 0.15);
      } catch {
        // ya detenido
      }
    }
  }

  // Segundos que le faltan al narrador para terminar lo que está diciendo
  announcerRemaining() {
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxEnabled) return 0;
    return Math.max(0, this.announcerEndsAt - this.ctx.currentTime);
  }

  // queue: espera a que termine la frase anterior en vez de interrumpirla
  playAnnouncer(clipKey, { queue = false } = {}) {
    if (!this.sfxEnabled || !clipKey) return;
    this.init();
    if (!this.ctx || !this.announcerBus) return;

    const triggerPlayback = (audioBuf) => {
      if (!audioBuf || !this.sfxEnabled || !this.ctx) return;
      const wait = queue ? this.announcerRemaining() : 0;
      if (wait === 0) this.stopAnnouncer();
      const start = this.ctx.currentTime + wait;
      const duration = audioBuf.duration / NARRATOR_RATE;
      this.announcerEndsAt = start + duration;
      this.duckMusic(0.2, wait + duration * 0.95);

      const src = this.ctx.createBufferSource();
      src.buffer = audioBuf;
      src.playbackRate.value = NARRATOR_RATE;
      const gain = this.ctx.createGain();
      src.connect(gain);
      gain.connect(this.announcerBus);
      src.start(start);
      this.activeAnnouncerNodes.push({ src, gain });
      src.onended = () => {
        this.activeAnnouncerNodes = this.activeAnnouncerNodes.filter((n) => n.src !== src);
      };
    };

    const cached = this._ensureAnnouncerBuffer(clipKey, (loadedBuf) => triggerPlayback(loadedBuf));
    if (cached) triggerPlayback(cached);
  }

  // Precarga asíncrona de los gritos oficiales (OGG) de los Pokémon presentes en el combate
  preloadCries(fighters = []) {
    this.init();
    if (!this.ctx) return;
    for (const f of fighters) {
      const pokeId = f?.data?.id || f?.id;
      if (pokeId) {
        this._ensureCryBuffer(pokeId);
        this._ensureAnnouncerBuffer(`win/${pokeId}`);
      }
    }
  }

  _ensureCryBuffer(idOrLineId) {
    if (!this.ctx) return null;
    const poke = getPokemonById(idOrLineId);
    const dexNum = Number(String(poke?.dex || '').replace(/\D/g, '')) || 0;
    if (!dexNum || poke.exclusive) return null; // los personajes de código no tienen grito

    if (this.cryBufferCache.has(dexNum)) {
      const entry = this.cryBufferCache.get(dexNum);
      return entry.buffer || null;
    }

    const entry = { buffer: null, failed: false };
    this.cryBufferCache.set(dexNum, entry);
    const url = `./media/cry/${dexNum}.ogg`;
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
    freq *= this.pitchVar;
    if (endFreq) endFreq *= this.pitchVar;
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
    carrierFreq *= this.pitchVar;
    if (endCarrier) endCarrier *= this.pitchVar;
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
    filterFreq *= this.pitchVar;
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

    this.pitchVar = 0.95 + Math.random() * 0.1;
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
    this.pitchVar = name.startsWith('ui') ? 1 : 0.94 + Math.random() * 0.12;

    switch (name) {
      case 'uiMove':
        this.playTone(1180, 1320, 0.035, 'sine', 0.07, 0, { reverb: 0.05 });
        break;
      case 'uiConfirm':
        this.playFM(587.33, 587.33, 2, 0.8, 0.12, 0.13, 0, { reverb: 0.2 });
        this.playFM(880, 880, 2, 0.8, 0.22, 0.13, 0.055, { reverb: 0.25 });
        break;
      case 'uiBack':
        this.playFM(660, 640, 2, 0.6, 0.09, 0.1, 0, { reverb: 0.15 });
        this.playFM(440, 420, 2, 0.6, 0.14, 0.1, 0.05, { reverb: 0.15 });
        break;
      case 'uiError':
        this.playTone(170, 150, 0.09, 'square', 0.08);
        this.playTone(170, 140, 0.13, 'square', 0.08, 0.11);
        break;
      case 'uiStart':
        // Entrada al combate: barrido + golpe orquestal
        this.playNoise(0.4, 500, 0.2, 'bandpass', 0, 5200, 1.4, { pink: true, reverb: 0.3 });
        this.playTone(110, 40, 0.7, 'sine', 0.45, 0.32, { reverb: 0.4 });
        [146.83, 220, 293.66].forEach((n) => this.playTone(n, n, 0.6, 'sawtooth', 0.09, 0.32, { drive: true, reverb: 0.45 }));
        break;
      case 'coin':
        this.playFM(987.77, 987.77, 2, 0.7, 0.08, 0.13);
        this.playFM(1318.5, 1318.5, 2, 0.7, 0.3, 0.13, 0.07, { reverb: 0.25 });
        break;
      case 'koImpact':
        // K.O.: golpe seco, caída sub-grave larga y cola de estadio
        this.duckMusic(0.15, 0.9, 0.5);
        this.playNoise(0.06, 5200, 0.45, 'highpass', 0, 1600);
        this.playTone(210, 28, 0.95, 'sine', 0.6, 0, { reverb: 0.5 });
        this.playTone(140, 34, 0.45, 'sawtooth', 0.4, 0, { drive: true });
        this.playNoise(1.3, 1500, 0.36, 'lowpass', 0.02, 110, 1, { pink: true, reverb: 0.55 });
        this.crowdRoar();
        break;
      // --- Estadios
      case 'stageAlarm':
        [0, 0.22, 0.44].forEach((d) => this.playTone(466, 440, 0.17, 'square', 0.19, d, { reverb: 0.35 }));
        break;
      case 'lavaRise':
        this.playNoise(1.9, 130, 0.55, 'lowpass', 0, 420, 1, { pink: true, attack: 0.5, reverb: 0.35 });
        this.playTone(38, 62, 1.7, 'sawtooth', 0.22, 0, { drive: true });
        [0.3, 0.65, 0.95, 1.3].forEach((d) => this.playFM(190 + Math.random() * 120, 70, 1.4, 1.2, 0.12, 0.13, d));
        break;
      case 'thunder':
        this.playNoise(0.07, 6800, 0.5, 'highpass', 0, 2200);
        this.playNoise(1.5, 2400, 0.5, 'lowpass', 0.03, 90, 1, { pink: true, reverb: 0.55 });
        this.playTone(120, 30, 0.7, 'sawtooth', 0.36, 0.02, { drive: true, reverb: 0.4 });
        break;
      case 'overload':
        this.playFM(110, 880, 2.01, 2.6, 0.95, 0.2, 0, { attack: 0.3, reverb: 0.3 });
        this.playNoise(0.95, 700, 0.18, 'bandpass', 0, 5200, 3, { attack: 0.4 });
        break;
      case 'rockSnap':
        this.playNoise(0.08, 2600, 0.8, 'bandpass', 0, 900, 1.2);
        this.playTone(210, 70, 0.16, 'triangle', 0.34, 0, { drive: true });
        this.playNoise(0.45, 500, 0.5, 'bandpass', 0.05, 1500, 1.4, { pink: true });
        break;
      case 'rockCrash':
        this.playTone(95, 27, 0.55, 'sine', 0.55, 0, { reverb: 0.35 });
        this.playNoise(0.6, 1300, 0.5, 'lowpass', 0, 140, 1, { pink: true, reverb: 0.4 });
        [0.1, 0.19, 0.3, 0.44].forEach((d, i) => this.playNoise(0.07, 1900 - i * 260, 0.2, 'bandpass', d, 500, 2.4, { pan: i % 2 ? 0.4 : -0.4 }));
        break;
      case 'bell':
        // Parciales de campana real: subarmónico, fundamental, tercera menor, quinta y nominal
        [[0.5, 3.2, 0.16], [1, 2.8, 0.2], [1.19, 2, 0.12], [1.5, 1.6, 0.09], [2, 2.2, 0.13], [2.74, 0.9, 0.06], [4.07, 0.5, 0.04]].forEach(([r, len, vol]) =>
          this.playTone(311 * r, 310 * r, len, 'sine', vol, 0, { reverb: 0.55 })
        );
        this.playNoise(0.04, 5200, 0.16, 'highpass');
        break;
      case 'gust':
        this.playNoise(1.5, 420, 1.0, 'bandpass', 0, 1500, 1.2, { pink: true, attack: 0.35, reverb: 0.3 });
        break;
      case 'gravityWell':
        this.playFM(260, 48, 1.5, 3, 1.4, 0.26, 0, { attack: 0.12, reverb: 0.5 });
        this.playNoise(1.3, 2600, 0.2, 'bandpass', 0, 180, 3, { attack: 0.4, reverb: 0.45 });
        break;
      case 'gravityBlast':
        this.playTone(60, 240, 0.12, 'sine', 0.3);
        this.playTone(180, 26, 0.85, 'sine', 0.52, 0.1, { reverb: 0.5 });
        this.playNoise(0.7, 3200, 0.32, 'bandpass', 0.1, 300, 1.2, { pink: true, reverb: 0.5 });
        break;
      case 'ballKick':
        this.playTone(320, 75, 0.2, 'sine', 0.5, 0, { reverb: 0.25 });
        this.playFM(880, 620, 1.41, 1.4, 0.3, 0.12, 0, { reverb: 0.35 });
        this.playNoise(0.06, 2400, 0.3, 'bandpass', 0, 700, 1.5);
        break;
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
        this.playTone(150, 32, 0.55, 'sine', 0.42, 0.03);
        break;
      case 'energyRay':
        this.duckMusic(0.4, 0.5);
        this.playFM(220, 1400, 1.5, 3.2, 0.42, 0.42, 0, { reverb: 0.3 });
        this.playTone(330, 1250, 0.4, 'sawtooth', 0.26, 0, { drive: true });
        this.playNoise(0.45, 900, 0.48, 'bandpass', 0.04, 5200, 1.6, { pink: true });
        break;
      case 'blackFlame':
        this.duckMusic(0.4, 0.6);
        this.playNoise(0.7, 420, 0.67, 'lowpass', 0, 1500, 1.1, { pink: true, reverb: 0.3 });
        this.playTone(74, 41, 0.6, 'sawtooth', 0.48, 0, { drive: true });
        this.playFM(160, 90, 0.5, 5, 0.45, 0.32, 0.05, { reverb: 0.4 });
        break;
      case 'kirin':
        this.duckMusic(0.15, 1.3, 0.6);
        this.playNoise(0.07, 6800, 0.46, 'highpass', 0, 2400);
        this.playNoise(0.06, 5200, 0.34, 'highpass', 0.1, 1800);
        this.playTone(1800, 90, 0.22, 'sawtooth', 0.3, 0.02, { drive: true });
        this.playTone(68, 24, 1.1, 'sine', 0.55, 0.12);
        this.playNoise(1.2, 1100, 0.44, 'lowpass', 0.12, 90, 1, { pink: true, reverb: 0.5 });
        break;
      case 'ghosts':
        this.duckMusic(0.35, 0.8);
        [0, 0.09, 0.18].forEach((d, i) => this.playFM(520 + i * 130, 880 + i * 160, 1.01, 1.4, 0.34, 0.32, d, { pan: (i - 1) * 0.5, reverb: 0.45 }));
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
    this.pitchVar = 0.92 + Math.random() * 0.16;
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

  // ------------------------------------------------------------------- ambiente
  startAmbience(stageId) {
    this.wantedAmbience = stageId;
    this._fadeAmbience(0.4);
    const def = AMBIENCES[stageId];
    if (!def || !this.sfxEnabled) return;
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const bus = this.ctx.createGain();
    bus.gain.setValueAtTime(0.0001, now);
    bus.gain.linearRampToValueAtTime(1, now + 1.6);
    bus.connect(this.sfxGain);
    const sources = [];
    const start = (node, offset = 0) => {
      if (offset) node.start(now, offset);
      else node.start(now);
      sources.push(node);
    };
    for (const [type, freq, q, vol, sway, rate] of def.noise) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkBuffer;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = this.ctx.createGain();
      gain.gain.value = vol;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = rate;
      const depth = this.ctx.createGain();
      depth.gain.value = sway;
      lfo.connect(depth);
      depth.connect(gain.gain);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      start(src, Math.random());
      start(lfo);
    }
    for (const [type, freq, vol] of def.hum) {
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      const gain = this.ctx.createGain();
      gain.gain.value = vol;
      osc.connect(gain);
      gain.connect(bus);
      start(osc);
    }
    this.ambience = { bus, sources };
  }

  _fadeAmbience(fade) {
    if (!this.ambience) return;
    const { bus, sources } = this.ambience;
    const now = this.ctx.currentTime;
    this.ambience = null;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setTargetAtTime(0, now, fade / 3);
    for (const s of sources) s.stop(now + fade + 0.1);
    sources[0].onended = () => bus.disconnect();
  }

  stopAmbience() {
    this.wantedAmbience = null;
    this._fadeAmbience(0.4);
  }

  // Ovación del público humano (solo hay en la Liga Índigo)
  crowdRoar() {
    if (this.wantedAmbience !== 'indigo') return;
    this.playNoise(2.6, 700, 0.3, 'bandpass', 0.12, 1050, 0.8, { pink: true, attack: 0.45, reverb: 0.4 });
    this.playNoise(2.1, 1700, 0.11, 'bandpass', 0.2, 2100, 1.4, { pink: true, attack: 0.5, reverb: 0.4 });
  }

  // --------------------------------------------------------------------- música
  playTheme(name, opts) {
    this.wantedTheme = name;
    if (!this.musicEnabled) return;
    this.init();
    if (this.music) this.music.play(name, opts);
  }

  startBattleMusic({ boss = false, secret = false } = {}) {
    this.setBattleIntensity(0);
    if (secret) {
      this.playTheme('secret', { restart: true });
      return;
    }
    if (boss) {
      this.playTheme('boss', { restart: true });
      return;
    }
    this.trackIndex = (this.trackIndex + 1) % BATTLE_THEMES.length;
    this.playTheme(BATTLE_THEMES[this.trackIndex], { restart: true });
  }

  stopMusic(fade = 0.4) {
    this.wantedTheme = null;
    if (this.music) this.music.stop(fade);
  }
}

export const audio = new ArcadeAudio();
