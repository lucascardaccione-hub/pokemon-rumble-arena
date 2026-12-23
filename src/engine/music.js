// Motor musical de Poke-BattleArena: composiciones 100% originales, sintetizadas en vivo.
//
// Las canciones son datos. Cada compás de melodía son 16 semicorcheas separadas por espacio:
//   número = grado de la escala (1 = tónica, 8 = tónica una octava arriba) | '-' = sostener | '.' = silencio
// Los acordes son grados de la escala; el sufijo 'M' fuerza tercera mayor (dominante).

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const HARMONIC = [0, 2, 3, 5, 7, 8, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

const REST = '. . . . . . . . . . . . . . . .';

export const SONGS = {
  // Portada: himno orquestal lento
  menu: {
    bpm: 88, root: 50, scale: MINOR, kit: 'epic', bass: 'long', pad: 0.1, choir: true, arp: 'slow',
    form: ['intro', 'a', 'b', 'a2', 'b'],
    sections: {
      intro: { drums: 'none', chords: ['1', '6', '3', '7'], lead: [REST, REST, REST, REST] },
      a: {
        drums: 'half', chords: ['1', '6', '4', '5M'],
        lead: [
          '5 - - - 3 - 4 - 5 - - - - - . .',
          '6 - - - 5 - 3 - 1 - - - - - . .',
          '4 - - - 6 - 5 - 4 - - - 2 - - -',
          '2 - - - - - 3 - 2 - - - . . . .',
        ],
      },
      a2: {
        drums: 'half', chords: ['1', '3', '4', '5M'],
        lead: [
          '8 - - - 7 - 5 - 5 - - - 3 - 4 -',
          '5 - - - 7 - 9 - 7 - - - - - . .',
          '8 - 6 - 4 - 6 - 8 - - - 9 - - -',
          '9 - - - - - - - 7 - - - . . . .',
        ],
      },
      b: {
        drums: 'full', chords: ['6', '7', '1', '3', '6', '7', '5', '5M'],
        lead: [
          '8 - - - - - 7 - 6 - - - 8 - - -',
          '9 - - - - - 8 - 7 - - - 5 - - -',
          '10 - - - 9 - 8 - 8 - - - - - . .',
          '7 - - - 5 - 7 - 10 - - - - - . .',
          '10 - - - - - 9 - 8 - - - 6 - - -',
          '9 - - - 11 - - - 9 - - - 7 - - -',
          '9 - - - - - 7 - 5 - - - 7 - - -',
          '9 - - - - - - - - - - - . . . .',
        ],
      },
    },
  },

  // Selección: groove tenso y liviano
  select: {
    bpm: 112, root: 52, scale: DORIAN, kit: 'club', bass: 'groove', pad: 0.055, arp: 'pluck', leadVol: 0.07,
    form: ['a', 'a', 'b'],
    sections: {
      a: {
        drums: 'groove', chords: ['1', '1', '4', '7'],
        lead: [
          '. . . . 5 - 7 . 8 - . 7 . 5 - .',
          REST,
          '. . . . 6 - 8 . 9 - . 8 . 6 - .',
          '. . 7 - . 5 . 4 - . 2 - . . . .',
        ],
      },
      b: {
        drums: 'groove', chords: ['3', '4', '1', '7'],
        lead: [
          '10 - - . 9 - . 7 - - . . 5 - 7 .',
          '8 - - . 9 - . 8 - - . . 6 - . .',
          '5 - - . 7 - . 8 - - - - . . . .',
          '7 - . 9 - . 7 - . 4 - - . . . .',
        ],
      },
    },
  },

  // Batalla 1: rock de estadio
  battle1: {
    bpm: 150, root: 52, scale: MINOR, kit: 'rock', bass: 'drive', guitar: 'gallop', pad: 0.04, arp: 'high',
    form: ['riff', 'a', 'a', 'b', 'riff', 'a', 'c', 'b'],
    sections: {
      riff: {
        drums: 'rock', chords: ['1', '1', '6', '7'],
        lead: [
          '1 . 1 3 . 1 . 5 - . 4 . 3 . 2 .',
          '1 . 1 3 . 1 . 7 - . 5 . 4 . 3 .',
          '3 . 3 5 . 3 . 8 - . 7 . 5 . 3 .',
          '4 . 4 6 . 4 . 9 - - - . 7 . 9 .',
        ],
      },
      a: {
        drums: 'rock', chords: ['1', '3', '4', '7'],
        lead: [
          '8 - - 7 - - 5 - - - 7 - 8 - . .',
          '10 - - 9 - - 7 - - - - - 5 - 7 -',
          '8 - - 6 - - 8 - 11 - - - 10 - 8 -',
          '9 - - - - - 7 - 4 - 7 - 9 - . .',
        ],
      },
      b: {
        drums: 'chorus', chords: ['6', '7', '1', '1', '6', '7', '5M', '5M'],
        lead: [
          '10 - - - 8 - 10 - 13 - - - 12 - 10 -',
          '11 - - - 9 - 11 - 14 - - - 11 - - -',
          '12 - - - - - 10 - 8 - 10 - 12 - - -',
          '12 - 11 - 10 - 8 - 7 - 8 - . . . .',
          '10 - - - 8 - 10 - 13 - - - 15 - 13 -',
          '14 - - - 11 - 14 - 16 - - - 14 - - -',
          '12 - - - 9 - 12 - 16 - - - - - - -',
          '9 . 9 . 12 . 12 . 14 . 14 . 16 - - .',
        ],
      },
      c: {
        drums: 'half', chords: ['6', '3', '4', '5M'],
        lead: [
          '8 - - - - - - - 10 - - - 8 - - -',
          '7 - - - - - - - 5 - - - 7 - - -',
          '8 - - - - - 6 - 11 - - - 10 - - -',
          '9 - - - - - - - - - - - 9 . 9 .',
        ],
      },
    },
  },

  // Batalla 2: electrónica veloz
  battle2: {
    bpm: 164, root: 48, scale: DORIAN, kit: 'club', bass: 'octave', guitar: 'stab', pad: 0.05, arp: 'run',
    form: ['riff', 'a', 'b', 'a', 'b', 'c'],
    sections: {
      riff: {
        drums: 'build', chords: ['1', '1', '7', '4'],
        lead: [
          '8 . . 8 . . 7 . 8 . 10 . 7 . 5 .',
          '8 . . 8 . . 7 . 8 . 12 . 10 . 8 .',
          '7 . . 7 . . 5 . 7 . 9 . 7 . 4 .',
          '6 . . 8 . . 11 . - . 10 . 8 . 6 .',
        ],
      },
      a: {
        drums: 'four', chords: ['1', '7', '4', '1'],
        lead: [
          '5 - 8 - - 7 - 8 10 - - - 8 - 7 -',
          '9 - 7 - - 4 - 7 9 - - - - - . .',
          '8 - 11 - - 10 - 8 6 - - - 8 - 10 -',
          '12 - - - 10 - 8 - 7 - 5 - - - . .',
        ],
      },
      b: {
        drums: 'four', chords: ['3', '7', '1', '4', '3', '7', '4', '5'],
        lead: [
          '14 - - - 12 - - 10 - - 12 - 14 - - -',
          '11 - - - 9 - - 7 - - 9 - 11 - - -',
          '12 - - 10 - - 8 - 10 - - - - - . .',
          '13 - - 11 - - 8 - 11 - - - 10 - 8 -',
          '14 - - - 12 - - 10 - - 12 - 14 - - -',
          '16 - - - 14 - - 11 - - 14 - 16 - - -',
          '15 - - - 13 - 11 - 10 - 11 - 13 - - -',
          '14 - - - 12 - - - 9 - 11 - 12 - - .',
        ],
      },
      c: {
        drums: 'build', chords: ['4', '4', '5', '5'],
        lead: [
          '4 - - - - - - - 6 - - - 8 - - -',
          '11 - - - - - - - 10 - - - 8 - - -',
          '9 - - - - - - - 7 - - - 5 - - -',
          '9 . 9 . 9 . 9 . 11 . 11 . 12 . 12 .',
        ],
      },
    },
  },

  // Batalla 3: marcha heroica
  battle3: {
    bpm: 140, root: 54, scale: MINOR, kit: 'rock', bass: 'drive', guitar: 'power', pad: 0.07, choir: true, arp: 'high',
    form: ['a', 'a', 'b', 'c', 'a', 'b'],
    sections: {
      a: {
        drums: 'rock', chords: ['1', '7', '6', '5M'],
        lead: [
          '1 - 3 - 5 - - 8 - - - - 7 - 5 -',
          '4 - 7 - 9 - - 7 - - - - 5 - 4 -',
          '3 - 6 - 8 - - 10 - - - - 9 - 8 -',
          '9 - - 7 - - 5 - 9 - - - - - . .',
        ],
      },
      b: {
        drums: 'chorus', chords: ['3', '7', '4', '1', '6', '3', '4', '5M'],
        lead: [
          '12 - - - - 10 - 12 14 - - - 12 - 10 -',
          '11 - - - - 9 - 11 14 - - - - - . .',
          '13 - - - - 11 - 13 15 - - - 13 - 11 -',
          '12 - - - 10 - - - 8 - - - - - . .',
          '10 - - - - 8 - 10 13 - - - 15 - 13 -',
          '14 - - - - 12 - 10 12 - - - - - . .',
          '11 - 13 - 15 - - - 13 - 11 - 15 - - -',
          '16 - - - - - 14 - 12 - - - 9 - - -',
        ],
      },
      c: {
        drums: 'half', chords: ['1', '1', '6', '7'],
        lead: [
          '5 - - - - - 4 - 3 - - - 1 - - -',
          '5 - - - - - 7 - 8 - - - - - . .',
          '6 - - - - - 8 - 10 - - - 8 - - -',
          '9 - - - 7 - 9 - 11 - - - 11 . 11 .',
        ],
      },
    },
  },

  // Jefe: coro oscuro y metal
  boss: {
    bpm: 134, root: 50, scale: HARMONIC, kit: 'epic', bass: 'drive', guitar: 'gallop', pad: 0.08, choir: true, arp: 'run',
    form: ['riff', 'riff', 'a', 'b', 'riff', 'a', 'b'],
    sections: {
      riff: {
        drums: 'war', chords: ['1', '1', '6', '5M'],
        lead: [
          '1 . 1 . 2 . 1 . 3 . 1 . 2 . 1 .',
          '1 . 1 . 2 . 1 . 5 . 4 . 3 . 2 .',
          '3 . 3 . 4 . 3 . 6 . 3 . 4 . 3 .',
          '2 . 2 . 4 . 2 . 7 - - - 5 . 4 .',
        ],
      },
      a: {
        drums: 'war', chords: ['1', '4', '6', '5M'],
        lead: [
          '8 - - - - - - - 9 - - - 10 - - -',
          '11 - - - - - 10 - 8 - - - 6 - - -',
          '10 - - - - - 8 - 6 - - - 10 - - -',
          '9 - - - 7 - - - 9 - - - 12 - - -',
        ],
      },
      b: {
        drums: 'chorus', chords: ['1', '6', '4', '5M', '1', '6', '4', '5M'],
        lead: [
          '15 - - 14 - - 12 - 10 - - - 12 - - -',
          '13 - - 12 - - 10 - 8 - - - - - . .',
          '11 - - 10 - - 8 - 11 - - - 13 - - -',
          '12 - - - 9 - - - 14 - - - - - . .',
          '15 - - 14 - - 15 - 17 - - - 15 - - -',
          '13 - - 15 - - 13 - 10 - - - - - . .',
          '11 - 13 - 15 - - - 13 - 11 - 10 - 8 -',
          '9 . 9 . 9 . 9 . 12 . 12 . 14 - - .',
        ],
      },
    },
  },

  // Victoria: fanfarria y descanso
  victory: {
    bpm: 116, root: 55, scale: MAJOR, kit: 'epic', bass: 'long', pad: 0.09, choir: true, arp: 'slow',
    form: ['fan', 'a', 'a'], loopFrom: 1,
    sections: {
      fan: {
        drums: 'full', chords: ['1', '4', '5', '1'],
        lead: [
          '5 . 5 5 8 - - - 7 . 8 . 10 - - -',
          '11 - - 10 - - 8 - 6 - - - 8 - - -',
          '9 - - - 9 . 9 . 11 - - - 9 - - -',
          '10 - - - - - - - - - - - . . . .',
        ],
      },
      a: {
        drums: 'half', chords: ['4', '5', '3', '6', '4', '5', '1', '1'],
        lead: [
          '6 - - - 8 - - - 10 - - - 8 - - -',
          '9 - - - - - 7 - 5 - - - - - . .',
          '7 - - - 10 - - - 9 - - - 7 - - -',
          '8 - - - - - - - 6 - - - . . . .',
          '6 - - - 8 - - - 11 - - - 10 - - -',
          '9 - - - 11 - - - 12 - - - - - . .',
          '10 - - - 8 - - - 8 - - - - - - -',
          REST,
        ],
      },
    },
  },

  // Derrota: breve y sobria
  defeat: {
    bpm: 72, root: 45, scale: MINOR, kit: 'epic', bass: 'long', pad: 0.12, choir: true, arp: 'slow',
    form: ['a'],
    sections: {
      a: {
        drums: 'none', chords: ['1', '6', '4', '5'],
        lead: [
          '8 - - - 7 - - - 5 - - - - - . .',
          '6 - - - 5 - - - 3 - - - - - . .',
          '4 - - - 6 - - - 8 - - - 7 - - -',
          '5 - - - - - - - - - - - . . . .',
        ],
      },
    },
  },
};

SONGS.battle4 = {
  bpm: 140, root: 55, scale: DORIAN, kit: 'rock', bass: 'groove', guitar: 'gallop', pad: 0.05, arp: 'pluck',
  form: ['a', 'a', 'b', 'a', 'b'],
  sections: {
    a: {
      drums: 'four', chords: ['1', '4', '7', '3'],
      lead: [
        '5 - 8 - . 7 5 . 4 - 5 - . . 1 .',
        '6 - 9 - . 8 6 . 4 - 6 - . . 4 .',
        '7 - 9 - . 11 9 . 7 - 5 - . . 4 .',
        '5 - 7 - 10 - - - 9 - 7 - 5 . . .',
      ],
    },
    b: {
      drums: 'chorus', chords: ['6', '7', '1', '1'],
      lead: [
        '10 - - 8 - - 6 - 8 - 10 - 11 - - -',
        '11 - - 9 - - 7 - 9 - 11 - 12 - - -',
        '12 - - - - - 11 - 8 - - - - - . .',
        '8 . 8 . 11 . 8 . 12 - - - . . . .',
      ],
    },
  },
};

SONGS.secret = {
  bpm: 168, root: 49, scale: HARMONIC, kit: 'rock', bass: 'drive', guitar: 'gallop', pad: 0.07, choir: true, arp: 'high',
  form: ['riff', 'a', 'b', 'a', 'b'],
  sections: {
    riff: {
      drums: 'war', chords: ['1', '1', '6', '5M'],
      lead: [
        '1 1 . 8 1 1 . 7 1 1 . 8 7 . 5 .',
        '1 1 . 8 1 1 . 9 1 1 . 8 7 . 5 .',
        '6 6 . 10 6 6 . 9 6 6 . 10 9 . 8 .',
        '5 5 . 9 5 5 . 8 7 - - - - - . .',
      ],
    },
    a: {
      drums: 'rock', chords: ['1', '6', '4', '5M'],
      lead: [
        '8 - - - - - 7 - 8 - 10 - 12 - - -',
        '13 - - - 12 - 10 - 8 - - - - - . .',
        '11 - - - - - 10 - 11 - 13 - 15 - - -',
        '14 - - - - - - - 12 - - - 9 - - -',
      ],
    },
    b: {
      drums: 'chorus', chords: ['4', '1', '6', '5M'],
      lead: [
        '15 - - 13 - - 11 - 13 - - - 11 - - -',
        '12 - - 10 - - 8 - 10 - - - 8 - - -',
        '13 - - 10 - - 8 - 13 - 15 - 17 - - -',
        '16 - - - - - - - 14 - 12 - 9 - . .',
      ],
    },
  },
};

export const BATTLE_THEMES = ['battle1', 'battle2', 'battle3', 'battle4'];

// Patrones de batería: cada carácter es una semicorchea ('x' golpe, 'o' suave, '.' nada)
const DRUMS = {
  none: {},
  half: { kick: 'x.........x.....', snare: '........x.......', hat: 'o...o...o...o...' },
  full: { kick: 'x.....x...x.....', snare: '....x.......x...', hat: 'o.o.o.o.o.o.o.o.', tom: '..............xx' },
  groove: { kick: 'x.....x...x.....', snare: '....x.......x..o', hat: 'o.xoo.xoo.xoo.xo' },
  rock: { kick: 'x..x..x.x..x..x.', snare: '....x.......x...', hat: 'x.o.x.o.x.o.x.o.' },
  chorus: { kick: 'x.x...x.x.x...x.', snare: '....x.......x...', hat: 'xoxoxoxoxoxoxoxo' },
  four: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.' },
  build: { kick: 'x...x...x...x.x.', snare: '............x.x.', hat: 'o.o.o.o.o.o.o.o.' },
  war: { kick: 'x...x.x.x...x.x.', snare: '....x.......x...', tom: 'x..x..x...x..x..', hat: 'o...o...o...o...' },
};

const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

function degreeToMidi(song, degree, base = 0) {
  const idx = degree - 1;
  const oct = Math.floor(idx / 7);
  return song.root + base + song.scale[((idx % 7) + 7) % 7] + oct * 12;
}

function chordMidis(song, spec) {
  const deg = parseInt(spec, 10);
  const notes = [deg, deg + 2, deg + 4].map((d) => degreeToMidi(song, d));
  if (spec.endsWith('M')) notes[1] = notes[0] + 4;
  return notes;
}

function parseLead(bar) {
  const tokens = bar.trim().split(/\s+/);
  const notes = [];
  tokens.forEach((tk, step) => {
    if (tk === '.') return;
    if (tk === '-') {
      const last = notes[notes.length - 1];
      if (last && last.step + last.len === step) last.len++;
      return;
    }
    notes.push({ step, len: 1, degree: Number(tk) });
  });
  return notes;
}

// Expande la forma (secciones) a una lista plana de compases lista para programar
export function compileSong(name) {
  const song = SONGS[name];
  const bars = [];
  let loopBar = 0;
  song.form.forEach((key, i) => {
    if (i === (song.loopFrom || 0)) loopBar = bars.length;
    const sec = song.sections[key];
    sec.chords.forEach((ch, b) => {
      bars.push({
        drums: DRUMS[sec.drums],
        drumsKey: sec.drums,
        chord: chordMidis(song, ch),
        lead: parseLead(sec.lead[b % sec.lead.length]),
        first: b === 0,
        last: b === sec.chords.length - 1,
      });
    });
  });
  return { song, bars, loopBar };
}

function driveCurve(amount) {
  const c = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) c[i] = Math.tanh(((i * 2) / 1023 - 1) * amount);
  return c;
}

export class MusicEngine {
  constructor(ctx, output, noiseBuffer) {
    this.ctx = ctx;
    this.noise = noiseBuffer;
    this.current = null;
    this.intensity = 0;
    this.timer = null;

    // La batería va directo; lo armónico pasa por un bus que "respira" con el bombo (sidechain)
    this.master = ctx.createGain();
    this.master.connect(output);
    this.drumBus = ctx.createGain();
    this.drumBus.connect(this.master);
    this.pump = ctx.createGain();
    this.pump.connect(this.master);

    // Las guitarras comparten distorsión y "gabinete"
    this.guitarIn = ctx.createGain();
    this.guitarIn.gain.value = 0.8;
    const shaper = ctx.createWaveShaper();
    shaper.curve = driveCurve(5);
    shaper.oversample = '2x';
    const cabHi = ctx.createBiquadFilter();
    cabHi.type = 'highpass';
    cabHi.frequency.value = 95;
    const cabLo = ctx.createBiquadFilter();
    cabLo.type = 'lowpass';
    cabLo.frequency.value = 3300;
    this.guitarIn.connect(shaper).connect(cabHi).connect(cabLo).connect(this.pump);

    // Eco sincronizado para la melodía
    this.delay = ctx.createDelay(1.5);
    this.delayFb = ctx.createGain();
    this.delayFb.gain.value = 0.32;
    const delayTone = ctx.createBiquadFilter();
    delayTone.type = 'lowpass';
    delayTone.frequency.value = 2600;
    const delayOut = ctx.createGain();
    delayOut.gain.value = 0.3;
    this.delay.connect(delayTone).connect(this.delayFb).connect(this.delay);
    delayTone.connect(delayOut).connect(this.pump);
  }

  play(name, { restart = false } = {}) {
    if (!SONGS[name]) return;
    if (this.current === name && this.timer && !restart) return;
    const wasPlaying = Boolean(this.timer);
    this.stop(0.25);
    this.current = name;
    this.compiled = compileSong(name);
    this.step = 0;
    this.stepSec = 60 / this.compiled.song.bpm / 4;
    this.delay.delayTime.setTargetAtTime(Math.min(1.4, this.stepSec * 6), this.ctx.currentTime, 0.02);
    this.nextTime = this.ctx.currentTime + (wasPlaying ? 0.32 : 0.06);
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setTargetAtTime(1, this.nextTime - 0.02, 0.01);
    const tick = () => {
      if (this.ctx.state === 'running') {
        const now = this.ctx.currentTime;
        if (this.nextTime < now - 0.1) this.nextTime = now + 0.03;
        while (this.nextTime < now + 0.18) {
          this.scheduleStep(this.nextTime);
          this.nextTime += this.stepSec;
          this.step++;
        }
      }
      this.timer = setTimeout(tick, 30);
    };
    tick();
  }

  stop(fade = 0.4) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.current = null;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0.0001, now, fade / 4);
  }

  setIntensity(level) {
    this.intensity = level;
  }

  scheduleStep(when) {
    const { song, bars, loopBar } = this.compiled;
    let barIdx = Math.floor(this.step / 16);
    if (barIdx >= bars.length) barIdx = loopBar + ((barIdx - loopBar) % (bars.length - loopBar));
    const s = this.step % 16;
    const bar = bars[barIdx];
    const sec = this.stepSec;
    const lvl = this.intensity;
    const [n1, n2, n3] = bar.chord;

    // Batería
    const hit = (part) => (bar.drums[part] ? bar.drums[part][s] : '.');
    const fill = bar.last && s >= 12 && bar.drumsKey !== 'none' && bar.drumsKey !== 'half';
    if (fill) {
      this.drum(when, s % 2 ? 'tom' : 'snare', 0.5 + (s - 12) * 0.1, 150 - (s - 12) * 18);
      if (s === 12) this.drum(when, 'kick', 0.8);
    } else {
      if (hit('kick') !== '.') this.drum(when, song.kit === 'epic' ? 'taiko' : 'kick', 0.85);
      if (hit('snare') !== '.') this.drum(when, song.kit === 'club' ? 'clap' : 'snare', hit('snare') === 'o' ? 0.22 : 0.6);
      if (hit('tom') !== '.') this.drum(when, 'tom', 0.42, 105);
    }
    if (hit('hat') !== '.') this.drum(when, 'hat', hit('hat') === 'o' ? 0.1 : 0.17);
    else if (lvl >= 1 && bar.drumsKey !== 'none') this.drum(when, 'hat', 0.07);
    if (s === 0 && bar.first && bar.drumsKey !== 'none') this.drum(when, 'crash', 0.32);
    if (lvl === 2 && s % 8 === 0 && bar.drumsKey !== 'none') this.drum(when, 'taiko', 0.5);

    // Colchón y coro
    if (s === 0) {
      const len = sec * 16;
      this.pad(when, bar.chord.map((n) => n + 12), len, song.pad || 0.05);
      if (song.choir || lvl === 2) this.choir(when, [n1 + 12, n3 + 12], len, 0.05);
    }

    // Bajo
    const low = n1 - 12 >= 40 ? n1 - 24 : n1 - 12;
    const bassHits = {
      long: () => s % 8 === 0 && this.bass(when, low, sec * 7.6, 0.3),
      groove: () => 'x..x..x...x..x..'[s] === 'x' && this.bass(when, s === 13 ? low + 12 : low, sec * 1.8, 0.3),
      drive: () => s % 2 === 0 && this.bass(when, s === 14 ? low + 7 : low, sec * 1.8, 0.27),
      octave: () => s % 2 === 0 && this.bass(when, s % 4 === 2 ? low + 12 : low, sec * 1.6, 0.27),
    };
    bassHits[song.bass]();

    // Guitarras
    if (song.guitar === 'gallop' && s % 4 !== 1) this.guitar(when, n1 - 12, sec * (s % 4 === 0 ? 1.7 : 0.8), s % 4 === 0 ? 0.2 : 0.12);
    if (song.guitar === 'power' && s % 8 === 0) this.guitar(when, n1 - 12, sec * 7.4, 0.17);
    if (song.guitar === 'stab' && 'x..x..x.........'[s] === 'x') this.guitar(when, n1 - 12, sec * 1.4, 0.16);

    // Arpegio
    const tones = [n1, n2, n3, n1 + 12, n3, n2];
    if (song.arp === 'slow' && s % 4 === 0) this.bell(when, tones[(s / 4) % 4] + 24, sec * 6, 0.055, s % 8 ? 0.35 : -0.35);
    if (song.arp === 'pluck' && s % 2 === 0) this.bell(when, tones[(s / 2) % 6] + 12, sec * 3, 0.06, s % 4 ? 0.3 : -0.3);
    if (song.arp === 'run') this.bell(when, tones[s % 6] + 12, sec * 1.6, 0.04 + lvl * 0.01, s % 2 ? 0.4 : -0.4);
    if (song.arp === 'high' && lvl >= 1) this.bell(when, tones[s % 6] + 24, sec * 1.6, 0.03, s % 2 ? 0.4 : -0.4);

    // Melodía, con segunda voz una tercera arriba en el clímax
    for (const note of bar.lead) {
      if (note.step !== s) continue;
      const dur = sec * note.len * 0.96;
      const vol = song.leadVol || 0.12;
      this.lead(when, degreeToMidi(song, note.degree, 12), dur, vol, -0.08);
      if (lvl === 2 && note.len > 1) this.lead(when, degreeToMidi(song, note.degree + 2, 12), dur, vol * 0.45, 0.3);
    }
  }

  // ---------------------------------------------------------------- instrumentos
  env(node, when, attack, dur, vol, release = 0.08) {
    const g = this.ctx.createGain();
    const hold = Math.max(attack + 0.005, dur - release);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(vol, when + attack);
    g.gain.linearRampToValueAtTime(vol * 0.8, when + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, when + hold + release);
    node.connect(g);
    return g;
  }

  osc(type, hz, when, dur, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(hz, when);
    o.detune.value = detune;
    o.start(when);
    o.stop(when + dur + 0.3);
    return o;
  }

  panTo(node, pan, dest) {
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    node.connect(p);
    p.connect(dest);
    return p;
  }

  lead(when, midi, dur, vol, pan) {
    const hz = midiHz(midi);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(Math.min(7500, hz * 7), when);
    f.frequency.exponentialRampToValueAtTime(Math.min(5000, hz * 3.4), when + Math.max(0.08, dur));
    const oscs = [
      this.osc('sawtooth', hz, when, dur, -8),
      this.osc('sawtooth', hz, when, dur, 8),
      this.osc('square', hz / 2, when, dur, 0),
    ];
    const mixes = [0.5, 0.5, 0.22];
    oscs.forEach((o, i) => {
      const g = this.ctx.createGain();
      g.gain.value = mixes[i];
      o.connect(g).connect(f);
    });
    if (dur > 0.3) {
      const lfo = this.osc('sine', 5.4, when, dur);
      const depth = this.ctx.createGain();
      depth.gain.setValueAtTime(0, when + 0.14);
      depth.gain.linearRampToValueAtTime(14, when + 0.4);
      lfo.connect(depth);
      oscs.forEach((o) => depth.connect(o.detune));
    }
    const out = this.panTo(this.env(f, when, 0.012, dur, vol, 0.07), pan, this.pump);
    out.connect(this.delay);
  }

  pad(when, midis, dur, vol) {
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, when);
    f.frequency.linearRampToValueAtTime(2000, when + dur * 0.5);
    f.frequency.linearRampToValueAtTime(1000, when + dur);
    midis.forEach((m, i) => {
      [-9, 9].forEach((d) => {
        this.panTo(this.osc('sawtooth', midiHz(m), when, dur, d + i), d < 0 ? -0.6 : 0.6, f);
      });
    });
    this.env(f, when, Math.min(0.12, dur * 0.2), dur, vol * 0.32, 0.2).connect(this.pump);
  }

  // Coro "ah": sierra filtrada por dos formantes
  choir(when, midis, dur, vol) {
    const sum = this.ctx.createGain();
    midis.forEach((m) => [-13, 0, 12].forEach((d) => this.osc('sawtooth', midiHz(m), when, dur, d).connect(sum)));
    const mix = this.ctx.createGain();
    [[720, 1], [1150, 0.6], [2700, 0.16]].forEach(([hz, amt]) => {
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = hz;
      bp.Q.value = 7;
      const g = this.ctx.createGain();
      g.gain.value = amt;
      sum.connect(bp).connect(g).connect(mix);
    });
    this.env(mix, when, Math.min(0.25, dur * 0.3), dur, vol, 0.25).connect(this.pump);
  }

  bass(when, midi, dur, vol) {
    const hz = midiHz(midi);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(1300, when);
    f.frequency.exponentialRampToValueAtTime(320, when + Math.min(0.18, dur));
    this.osc('sawtooth', hz, when, dur).connect(f);
    const sub = this.ctx.createGain();
    sub.gain.value = 0.8;
    this.osc('sine', hz, when, dur).connect(sub).connect(f);
    this.env(f, when, 0.005, dur, vol, 0.04).connect(this.pump);
  }

  guitar(when, midi, dur, vol) {
    const g = this.ctx.createGain();
    [0, 7, 12].forEach((iv, i) => this.osc('sawtooth', midiHz(midi + iv), when, dur, (i - 1) * 7).connect(g));
    this.env(g, when, 0.004, dur, vol, 0.03).connect(this.guitarIn);
  }

  bell(when, midi, dur, vol, pan) {
    const hz = midiHz(midi);
    const car = this.osc('sine', hz, when, dur);
    const mod = this.osc('sine', hz * 2, when, dur);
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(hz * 1.4, when);
    depth.gain.exponentialRampToValueAtTime(1, when + dur);
    mod.connect(depth).connect(car.frequency);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    car.connect(g);
    this.panTo(g, pan, this.pump);
  }

  noiseHit(when, dur, vol, type, hz, q = 0.8, pan = 0) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(f).connect(g);
    this.panTo(g, pan, this.drumBus);
    src.start(when, Math.random() * 0.5);
    src.stop(when + dur + 0.02);
  }

  thump(when, from, to, dur, vol, type = 'sine') {
    const o = this.osc(type, from, when, dur);
    o.frequency.exponentialRampToValueAtTime(to, when + dur * 0.45);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g).connect(this.drumBus);
  }

  drum(when, kind, vol, hz = 120) {
    switch (kind) {
      case 'kick':
        this.thump(when, 170, 44, 0.2, vol * 0.75);
        this.noiseHit(when, 0.015, vol * 0.3, 'highpass', 2500);
        this.duck(when);
        break;
      case 'taiko':
        this.thump(when, 125, 46, 0.42, vol * 0.8);
        this.noiseHit(when, 0.07, vol * 0.35, 'lowpass', 900);
        this.duck(when);
        break;
      case 'snare':
        this.thump(when, 250, 170, 0.11, vol * 0.4, 'triangle');
        this.noiseHit(when, 0.17, vol * 0.55, 'bandpass', 2300, 0.6);
        this.noiseHit(when, 0.09, vol * 0.25, 'highpass', 5500);
        break;
      case 'clap':
        [0, 0.011, 0.023].forEach((d) => this.noiseHit(when + d, d ? 0.13 : 0.02, vol * 0.45, 'bandpass', 1700, 1.1));
        break;
      case 'tom':
        this.thump(when, hz * 1.6, hz * 0.8, 0.24, vol * 0.6);
        break;
      case 'hat':
        this.noiseHit(when, 0.04, vol, 'highpass', 8200, 0.8, 0.2);
        break;
      case 'crash':
        this.noiseHit(when, 1.4, vol * 0.5, 'highpass', 4600, 0.5, -0.25);
        break;
    }
  }

  duck(when) {
    this.pump.gain.setValueAtTime(0.68, when);
    this.pump.gain.linearRampToValueAtTime(1, when + 0.16);
  }
}
