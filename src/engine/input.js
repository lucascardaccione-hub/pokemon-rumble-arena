// Gestor de controles para Teclado y Joystick / Gamepad:
// - Presets instantáneos de teclado (Flechas + Z,X,C,Espacio | WASD + C,V,B,N)
// - Soporte completo de Joystick USB/Bluetooth (Xbox, PlayStation, Switch, genéricos)
// - Mapeo libre botón por botón y eje/stick por acción tanto en Teclado como en Joystick (J1 y J2).

const STORAGE_KEY = 'pokemon_rumble_controls_v8';
const LEGACY_STORAGE_KEYS = [
  'pokemon_rumble_controls_v7',
  'pokemon_rumble_controls_v6',
  'pokemon_rumble_controls_v5',
  'pokemon_rumble_controls_v4',
];

export const PRESET_ARROWS = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  physical: 'KeyX',
  special: 'KeyZ',
  signature: 'KeyA',
  grab: 'KeyC',
  guard: 'KeyV',
  transform: 'KeyS',
  ultimate: 'Space',
};

export const PRESET_WASD = {
  up: 'KeyW',
  down: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  physical: 'KeyC',
  special: 'KeyF',
  signature: 'KeyG',
  grab: 'KeyB',
  guard: 'KeyV',
  transform: 'KeyR',
  ultimate: 'KeyN',
};

export const DEFAULT_P2 = {
  up: 'KeyI',
  down: 'KeyK',
  left: 'KeyJ',
  right: 'KeyL',
  physical: 'KeyU',
  special: 'KeyO',
  signature: 'KeyY',
  guard: 'KeyP',
  grab: 'KeyH',
  transform: 'KeyT',
  ultimate: 'Enter',
};

export const DEFAULT_GAMEPAD = {
  up: { type: 'button', index: 12 }, // D-Pad ↑
  down: { type: 'button', index: 13 }, // D-Pad ↓
  left: { type: 'button', index: 14 }, // D-Pad ←
  right: { type: 'button', index: 15 }, // D-Pad →
  physical: { type: 'button', index: 2 }, // X / □
  special: { type: 'button', index: 1 }, // B / ○
  signature: { type: 'button', index: 3 }, // Y / △ (Habilidad Característica 30s)
  guard: { type: 'button', index: 7 }, // RT / R2
  grab: { type: 'button', index: 0 }, // A / ✕
  transform: { type: 'button', index: 5 }, // RB / R1 (Mega / Gigamax / Dinamax)
  ultimate: { type: 'button', index: 6 }, // LT / L2
};

// Los mandos que guardaron la distribución original anterior (sin tocarla) pasan a la nueva
const OLD_DEFAULT_BUTTONS = {
  up: 0, down: 13, left: 14, right: 15, physical: 2, special: 1, signature: 6, guard: 4, grab: 3, transform: 10, ultimate: 5,
};
function savedGamepadMap(saved) {
  const untouched = saved && Object.entries(OLD_DEFAULT_BUTTONS).every(([k, i]) => saved[k]?.type === 'button' && saved[k].index === i);
  return untouched ? {} : saved || {};
}

export const ACTION_LABELS = [
  { action: 'up', label: 'Saltar / Arriba' },
  { action: 'down', label: 'Agacharse / Bajar' },
  { action: 'left', label: 'Izquierda (2x = Dash)' },
  { action: 'right', label: 'Derecha (2x = Dash)' },
  { action: 'physical', label: 'Físico (Mantener = Cargar)' },
  { action: 'special', label: 'Especial (Mantener = Cargar)' },
  { action: 'signature', label: 'Habilidad Característica (30s CD)' },
  { action: 'guard', label: 'Cubrirse (Escudo)' },
  { action: 'grab', label: 'Agarrar y Revolear (Mantener)' },
  { action: 'transform', label: 'Mega / Gigamax / Dinamax' },
  { action: 'ultimate', label: 'Ultimate (a 1/4 HP)' },
];

export function cloneGamepadMap(mapObj) {
  const out = {};
  for (const [k, v] of Object.entries(mapObj)) {
    out[k] = v ? { ...v } : { ...DEFAULT_GAMEPAD[k] };
  }
  return out;
}

export function sameGamepadBinding(a, b) {
  if (!a || !b || a.type !== b.type) return false;
  if (a.type === 'button') return a.index === b.index;
  if (a.type === 'axis') return a.index === b.index && a.dir === b.dir;
  return false;
}

export function formatKeyCode(code) {
  if (!code) return '---';
  const map = {
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Space: 'Espacio',
    Enter: 'Enter',
    NumpadEnter: 'Num Enter',
    ShiftLeft: 'Shift Izq',
    ShiftRight: 'Shift Der',
    ControlLeft: 'Ctrl Izq',
    ControlRight: 'Ctrl Der',
    AltLeft: 'Alt Izq',
    AltRight: 'Alt Der',
    Backspace: 'Borrar',
    Tab: 'Tab',
    Semicolon: 'Ñ / ;',
    Quote: '´',
    Comma: ',',
    Period: '.',
    Slash: '-',
  };
  if (map[code]) return map[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}

export function formatGamepadBinding(binding) {
  if (!binding) return '---';
  if (binding.type === 'button') {
    const btnNames = {
      0: 'A / ✕',
      1: 'B / ○',
      2: 'X / □',
      3: 'Y / △',
      4: 'LB / L1',
      5: 'RB / R1',
      6: 'LT / L2',
      7: 'RT / R2',
      8: 'Select',
      9: 'Start',
      10: 'L3',
      11: 'R3',
      12: 'D-Pad ↑',
      13: 'D-Pad ↓',
      14: 'D-Pad ←',
      15: 'D-Pad →',
    };
    return btnNames[binding.index] || `Botón ${binding.index}`;
  }
  if (binding.type === 'axis') {
    const { index, dir } = binding;
    if (index === 0) return dir < 0 ? 'Stick Izq ←' : 'Stick Izq →';
    if (index === 1) return dir < 0 ? 'Stick Izq ↑' : 'Stick Izq ↓';
    if (index === 2) return dir < 0 ? 'Stick Der ←' : 'Stick Der →';
    if (index === 3) return dir < 0 ? 'Stick Der ↑' : 'Stick Der ↓';
    return `Eje ${index} ${dir < 0 ? '-' : '+'}`;
  }
  return '---';
}

export class InputManager {
  constructor() {
    const loaded = this.loadControls();
    this.controls = loaded.controls;
    this.gpControls = loaded.gpControls;
    this.activePreset = loaded.preset; // 'arrows' | 'wasd' | 'custom'

    this.keysDown = new Set();
    this.justPressed = new Set();
    this.touchDown = new Set();
    this.touchJustPressed = new Set();
    this.isListeningForRemap = false;
    this.gpRemapRaf = null;

    this.onPausePressed = null;
    this.gamepadListeners = new Set();

    // Hasta cuatro jugadores locales en Todos contra todos (J3 y J4 solo con mando)
    const four = (make) => Array.from({ length: 4 }, make);
    this.buffers = four(() => ({ jump: 0, physical: 0, special: 0, signature: 0, grab: 0, transform: 0, ultimate: 0, dashDir: 0, dashBuffer: 0 }));
    this.padMap = null;
    this.keyMap = null; // Sala local: qué jugador usa el teclado
    this.lastTapTime = four(() => ({ left: -1, right: -1 }));
    this.lastGpTapTime = four(() => ({ left: -1, right: -1 }));
    this.prevGpActions = four(() => ({}));
    this.prevGpPause = [false, false, false, false];

    window.addEventListener('keydown', (e) => {
      if (this.isListeningForRemap) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

      if (this.isBoundCode(e.code) && activeTag !== 'SELECT') {
        e.preventDefault();
      }

      if (!this.keysDown.has(e.code)) {
        this.justPressed.add(e.code);
        this.registerTapAndBuffer(e.code);
      }
      this.keysDown.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.justPressed.clear();
      this.touchDown.clear();
      this.touchJustPressed.clear();
    });

    window.addEventListener('gamepadconnected', () => this.notifyGamepadStatus());
    window.addEventListener('gamepaddisconnected', () => this.notifyGamepadStatus());
  }

  onGamepadChange(fn) {
    this.gamepadListeners.add(fn);
    return () => this.gamepadListeners.delete(fn);
  }

  notifyGamepadStatus() {
    const info = this.getConnectedGamepads();
    for (const fn of this.gamepadListeners) {
      fn(info);
    }
  }

  // Vibración al recibir un golpe: mando del jugador y, en pantallas táctiles, el teléfono
  rumble(playerIndex, strength = 0.5) {
    if (localStorage.getItem('pokearena_rumble') === '0') return;
    const k = Math.min(1, Math.max(0.15, strength));
    const actuator = this.resolvePlayerGamepad(playerIndex)?.vibrationActuator;
    actuator?.playEffect?.('dual-rumble', { duration: 90 + k * 160, strongMagnitude: k, weakMagnitude: k * 0.7 })?.catch(() => {});
    if (playerIndex === 0 && navigator.userActivation?.hasBeenActive && matchMedia('(pointer: coarse)').matches) {
      navigator.vibrate?.(Math.round(25 + k * 60));
    }
  }

  getConnectedGamepads() {
    if (!navigator.getGamepads) return [];
    const list = navigator.getGamepads() || [];
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const gp = list[i];
      if (gp && gp.connected) {
        out.push({
          index: gp.index,
          id: gp.id || `Joystick ${i + 1}`,
          shortName: this.shortenGamepadName(gp.id, i),
          buttons: gp.buttons?.length || 0,
          axes: gp.axes?.length || 0,
        });
      }
    }
    return out;
  }

  shortenGamepadName(rawId = '', idx = 0) {
    const clean = rawId.replace(/\([^)]*\)/g, '').trim();
    if (!clean) return `Joystick ${idx + 1}`;
    return clean.length > 28 ? `${clean.slice(0, 28)}…` : clean;
  }

  loadControls() {
    try {
      let raw = localStorage.getItem(STORAGE_KEY);
      let isLegacy = false;
      if (!raw) {
        for (const k of LEGACY_STORAGE_KEYS) {
          raw = localStorage.getItem(k);
          if (raw) {
            isLegacy = true;
            break;
          }
        }
      }
      if (raw) {
        const parsed = JSON.parse(raw);
        const preset = parsed.preset || 'arrows';
        const baseP1 = preset === 'wasd' ? PRESET_WASD : PRESET_ARROWS;
        const p1Merged = { ...baseP1, ...(parsed.p1 || {}) };
        if (isLegacy) {
          if (preset === 'arrows') {
            p1Merged.special = 'KeyZ';
            p1Merged.physical = 'KeyX';
            p1Merged.grab = 'KeyC';
            p1Merged.guard = 'KeyV';
            p1Merged.signature = 'KeyA';
            p1Merged.transform = 'KeyS';
          } else if (preset === 'wasd') {
            p1Merged.special = 'KeyF';
            p1Merged.grab = 'KeyB';
            p1Merged.guard = 'KeyV';
            p1Merged.signature = 'KeyG';
            p1Merged.transform = 'KeyR';
          }
        }
        const coreUsed = new Set([
          p1Merged.up,
          p1Merged.down,
          p1Merged.left,
          p1Merged.right,
          p1Merged.physical,
          p1Merged.special,
          p1Merged.grab,
          p1Merged.guard,
          p1Merged.ultimate,
        ]);
        if (!p1Merged.signature || coreUsed.has(p1Merged.signature)) {
          p1Merged.signature = coreUsed.has('KeyA') ? 'KeyG' : 'KeyA';
        }
        coreUsed.add(p1Merged.signature);
        if (!p1Merged.transform || coreUsed.has(p1Merged.transform)) {
          p1Merged.transform = coreUsed.has('KeyS') ? 'KeyR' : 'KeyS';
        }
        return {
          preset,
          controls: {
            p1: p1Merged,
            p2: { ...DEFAULT_P2, ...(parsed.p2 || {}) },
          },
          gpControls: {
            p1: { ...cloneGamepadMap(DEFAULT_GAMEPAD), ...savedGamepadMap(parsed.gp1) },
            p2: { ...cloneGamepadMap(DEFAULT_GAMEPAD), ...savedGamepadMap(parsed.gp2) },
          },
        };
      }
    } catch {
      // fallback
    }
    return {
      preset: 'arrows',
      controls: {
        p1: { ...PRESET_ARROWS },
        p2: { ...DEFAULT_P2 },
      },
      gpControls: {
        p1: cloneGamepadMap(DEFAULT_GAMEPAD),
        p2: cloneGamepadMap(DEFAULT_GAMEPAD),
      },
    };
  }

  saveControls() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          preset: this.activePreset,
          p1: this.controls.p1,
          p2: this.controls.p2,
          gp1: this.gpControls.p1,
          gp2: this.gpControls.p2,
        })
      );
    } catch {
      // ignorar
    }
  }

  applyPresetP1(presetName) {
    if (presetName === 'wasd') {
      this.controls.p1 = { ...PRESET_WASD };
      this.activePreset = 'wasd';
    } else {
      this.controls.p1 = { ...PRESET_ARROWS };
      this.activePreset = 'arrows';
    }
    this.saveControls();
  }

  resetDefaults() {
    this.controls = {
      p1: { ...PRESET_ARROWS },
      p2: { ...DEFAULT_P2 },
    };
    this.gpControls = {
      p1: cloneGamepadMap(DEFAULT_GAMEPAD),
      p2: cloneGamepadMap(DEFAULT_GAMEPAD),
    };
    this.activePreset = 'arrows';
    this.saveControls();
  }

  resetGamepadDefaults() {
    this.gpControls = {
      p1: cloneGamepadMap(DEFAULT_GAMEPAD),
      p2: cloneGamepadMap(DEFAULT_GAMEPAD),
    };
    this.saveControls();
  }

  setBinding(playerKey, action, newCode) {
    const slot = this.controls[playerKey];
    if (!slot) return;

    for (const [act, existingCode] of Object.entries(slot)) {
      if (existingCode === newCode && act !== action) {
        slot[act] = slot[action];
      }
    }
    slot[action] = newCode;
    if (playerKey === 'p1') {
      this.activePreset = 'custom';
    }
    this.saveControls();
  }

  setGamepadBinding(playerKey, action, newBinding) {
    const slot = this.gpControls[playerKey];
    if (!slot || !newBinding) return;

    for (const [act, existingBinding] of Object.entries(slot)) {
      if (act !== action && sameGamepadBinding(existingBinding, newBinding)) {
        slot[act] = { ...slot[action] };
      }
    }
    slot[action] = { ...newBinding };
    this.saveControls();
  }

  cancelGamepadRemap() {
    if (this.gpRemapRaf) {
      cancelAnimationFrame(this.gpRemapRaf);
      this.gpRemapRaf = null;
    }
    this.isListeningForRemap = false;
  }

  // Escucha interactivamente cualquier botón o movimiento de stick/cruceta de un Joystick para mapearlo
  startGamepadRemap(playerKey, onCaptured) {
    this.cancelGamepadRemap();
    this.isListeningForRemap = true;

    const targetIndex = playerKey === 'p2' ? 1 : 0;
    const baselineButtons = new Map();
    const baselineAxes = new Map();
    let baselineCaptured = false;

    const snapshotPads = () => {
      const rawPads = navigator.getGamepads ? navigator.getGamepads() : [];
      const candidates = [];
      if (rawPads[targetIndex] && rawPads[targetIndex].connected) {
        candidates.push(rawPads[targetIndex]);
      }
      for (let i = 0; i < rawPads.length; i++) {
        if (i !== targetIndex && rawPads[i] && rawPads[i].connected) {
          candidates.push(rawPads[i]);
        }
      }
      return candidates;
    };

    const poll = () => {
      if (!this.isListeningForRemap) return;
      const pads = snapshotPads();

      if (!baselineCaptured && pads.length > 0) {
        for (const gp of pads) {
          baselineButtons.set(
            gp.index,
            gp.buttons.map((b) => Boolean(b?.pressed || (b?.value || 0) > 0.5))
          );
          baselineAxes.set(gp.index, [...gp.axes]);
        }
        baselineCaptured = true;
      }

      for (const gp of pads) {
        const baseBtns = baselineButtons.get(gp.index) || [];
        for (let b = 0; b < gp.buttons.length; b++) {
          // Ignorar botón Start (9) sólo si queremos reservar pausa, o permitir cualquiera salvo si ya estaba apretado
          const pressed = Boolean(gp.buttons[b]?.pressed || (gp.buttons[b]?.value || 0) > 0.55);
          if (!pressed && baseBtns[b]) {
            baseBtns[b] = false;
          } else if (pressed && !baseBtns[b]) {
            this.cancelGamepadRemap();
            onCaptured({ type: 'button', index: b });
            return;
          }
        }

        const baseAx = baselineAxes.get(gp.index) || [];
        for (let a = 0; a < Math.min(gp.axes.length, 6); a++) {
          const val = gp.axes[a] || 0;
          const rest = baseAx[a] || 0;
          if (Math.abs(val) < 0.3 && Math.abs(rest) > 0.45) {
            baseAx[a] = val;
          } else if (Math.abs(val) > 0.68 && Math.abs(val - (baseAx[a] || 0)) > 0.45) {
            this.cancelGamepadRemap();
            onCaptured({ type: 'axis', index: a, dir: val < 0 ? -1 : 1 });
            return;
          }
        }
      }

      this.gpRemapRaf = requestAnimationFrame(poll);
    };

    this.gpRemapRaf = requestAnimationFrame(poll);
  }

  isBoundCode(code) {
    return (
      Object.values(this.controls.p1).includes(code) ||
      Object.values(this.controls.p2).includes(code) ||
      code === 'Space' ||
      code.startsWith('Arrow')
    );
  }

  registerTapAndBuffer(code) {
    const now = performance.now() / 1000;
    const seats = this.keyMap ? this.keyMap.flatMap((keys, i) => (keys ? [['p1', i]] : [])) : [['p1', 0], ['p2', 1]];
    seats.forEach(([pk, idx]) => {
      const cfg = this.controls[pk];
      const buf = this.buffers[idx];
      const taps = this.lastTapTime[idx];

      if (code === cfg.up) buf.jump = 0.14;
      if (code === cfg.physical) buf.physical = 0.15;
      if (code === cfg.special) buf.special = 0.15;
      if (code === cfg.signature) buf.signature = 0.18;
      if (code === cfg.grab) buf.grab = 0.16;
      if (code === cfg.transform) buf.transform = 0.2;
      if (code === cfg.ultimate) buf.ultimate = 0.18;

      if (code === cfg.left) {
        if (now - taps.left < 0.24) {
          buf.dashDir = -1;
          buf.dashBuffer = 0.14;
          taps.left = -1;
        } else {
          taps.left = now;
        }
      } else if (code === cfg.right) {
        if (now - taps.right < 0.24) {
          buf.dashDir = 1;
          buf.dashBuffer = 0.14;
          taps.right = -1;
        } else {
          taps.right = now;
        }
      }
    });
  }

  tickBuffers(dt) {
    for (const buf of this.buffers) {
      if (buf.jump > 0) buf.jump = Math.max(0, buf.jump - dt);
      if (buf.physical > 0) buf.physical = Math.max(0, buf.physical - dt);
      if (buf.special > 0) buf.special = Math.max(0, buf.special - dt);
      if (buf.signature > 0) buf.signature = Math.max(0, buf.signature - dt);
      if (buf.grab > 0) buf.grab = Math.max(0, buf.grab - dt);
      if (buf.transform > 0) buf.transform = Math.max(0, buf.transform - dt);
      if (buf.ultimate > 0) buf.ultimate = Math.max(0, buf.ultimate - dt);
      if (buf.dashBuffer > 0) buf.dashBuffer = Math.max(0, buf.dashBuffer - dt);
    }
  }

  consumeBuffer(playerIndex, key) {
    const buf = this.buffers[playerIndex];
    if (buf && buf[key] > 0) {
      buf[key] = 0;
      return true;
    }
    return false;
  }

  setTouchAction(action, isDown) {
    const now = performance.now() / 1000;
    const buf = this.buffers[0];
    const taps = this.lastTapTime[0];

    if (isDown) {
      if (!this.touchDown.has(action)) {
        this.touchJustPressed.add(action);
        if (action === 'up') buf.jump = 0.14;
        if (action === 'physical') buf.physical = 0.15;
        if (action === 'special') buf.special = 0.15;
        if (action === 'signature') buf.signature = 0.18;
        if (action === 'grab') buf.grab = 0.16;
        if (action === 'transform') buf.transform = 0.2;
        if (action === 'ultimate') buf.ultimate = 0.18;
        if (action === 'left') {
          if (now - taps.left < 0.25) {
            buf.dashDir = -1;
            buf.dashBuffer = 0.15;
            taps.left = -1;
          } else {
            taps.left = now;
          }
        } else if (action === 'right') {
          if (now - taps.right < 0.25) {
            buf.dashDir = 1;
            buf.dashBuffer = 0.15;
            taps.right = -1;
          } else {
            taps.right = now;
          }
        }
      }
      this.touchDown.add(action);
    } else {
      this.touchDown.delete(action);
    }
  }

  endFrame() {
    this.justPressed.clear();
    this.touchJustPressed.clear();
  }

  evalGamepadBinding(gp, binding, threshold = 0.42) {
    if (!gp || !binding) return false;
    if (binding.type === 'button') {
      const b = gp.buttons[binding.index];
      return Boolean(b && (b.pressed || b.value > 0.5));
    }
    if (binding.type === 'axis') {
      const val = gp.axes[binding.index] || 0;
      return binding.dir < 0 ? val < -threshold : val > threshold;
    }
    return false;
  }

  // Reparte los mandos entre los jugadores locales. Si no alcanzan, J2 (y luego J1) quedan solo con teclado
  assignPads(humans) {
    this.keyMap = null;
    if (!humans) {
      this.padMap = null;
      return;
    }
    const pads = this.getConnectedGamepads().map((p) => p.index);
    const missing = Math.max(0, humans - pads.length);
    const keyboardOnly = missing >= 2 ? [0, 1] : missing === 1 && humans > 1 ? [1] : [];
    let next = 0;
    this.padMap = Array.from({ length: humans }, (_, i) => (keyboardOnly.includes(i) ? null : (pads[next++] ?? null)));
  }

  // Sala local: cada jugador queda con el mando con el que se sumó, o con el teclado
  assignSeats(seats) {
    this.padMap = seats.map((s) => (s.type === 'pad' ? s.index : null));
    this.keyMap = seats.map((s) => s.type === 'keys');
  }

  anyGamepad() {
    return [...(navigator.getGamepads?.() || [])].find((p) => p?.connected) || null;
  }

  resolvePlayerGamepad(playerIndex) {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads() || [];
    if (this.padMap) {
      const index = this.padMap[playerIndex];
      return index != null && pads[index]?.connected ? pads[index] : null;
    }
    if (pads[playerIndex] && pads[playerIndex].connected) return pads[playerIndex];
    // Si es Jugador 1 y el único mando conectado quedó en otro índice del navegador, usarlo automáticamente
    if (playerIndex === 0) {
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) return pads[i];
      }
    }
    return null;
  }

  getPlayerInput(playerIndex) {
    const pk = playerIndex === 1 ? 'p2' : 'p1';
    const cfg = this.keyMap
      ? this.keyMap[playerIndex] ? this.controls.p1 : {}
      : playerIndex < 2 ? this.controls[pk] : {};
    const gpCfg = this.gpControls[pk];
    const buf = this.buffers[playerIndex];

    const out = {
      left: this.keysDown.has(cfg.left) || (playerIndex === 0 && this.touchDown.has('left')),
      right: this.keysDown.has(cfg.right) || (playerIndex === 0 && this.touchDown.has('right')),
      up: this.keysDown.has(cfg.up) || (playerIndex === 0 && this.touchDown.has('up')),
      down: this.keysDown.has(cfg.down) || (playerIndex === 0 && this.touchDown.has('down')),
      guardDown: this.keysDown.has(cfg.guard) || (playerIndex === 0 && this.touchDown.has('guard')),
      physicalDown: this.keysDown.has(cfg.physical) || (playerIndex === 0 && this.touchDown.has('physical')),
      specialDown: this.keysDown.has(cfg.special) || (playerIndex === 0 && this.touchDown.has('special')),
      grabDown: this.keysDown.has(cfg.grab) || (playerIndex === 0 && this.touchDown.has('grab')),
      downPressed: this.justPressed.has(cfg.down) || (playerIndex === 0 && this.touchJustPressed.has('down')),
      jumpBuffered: buf.jump > 0,
      physicalBuffered: buf.physical > 0,
      specialBuffered: buf.special > 0,
      signatureBuffered: buf.signature > 0,
      grabBuffered: buf.grab > 0,
      transformBuffered: buf.transform > 0,
      ultimateBuffered: buf.ultimate > 0,
      dashDir: buf.dashBuffer > 0 ? buf.dashDir : 0,
      consume: (actionName) => this.consumeBuffer(playerIndex, actionName),
    };

    const gp = this.resolvePlayerGamepad(playerIndex);
    if (gp && !this.isListeningForRemap) {
      const prev = this.prevGpActions[playerIndex];
      const now = performance.now() / 1000;
      const gpTaps = this.lastGpTapTime[playerIndex];

      // Evaluar bindings configurados por el usuario + soporte ergonómico del Stick Izquierdo si mantiene los defaults
      const axX = gp.axes[0] || 0;
      const axY = gp.axes[1] || 0;

      // El stick izquierdo siempre mueve, sin importar qué botones se hayan remapeado,
      // salvo que esa misma dirección del stick esté asignada a otra acción
      const stickFree = (index, dir, action) =>
        !Object.entries(gpCfg).some(([a, b]) => a !== action && b?.type === 'axis' && b.index === index && b.dir === dir);
      const isDefaultLeft = stickFree(0, -1, 'left');
      const isDefaultRight = stickFree(0, 1, 'right');
      const isDefaultDown = stickFree(1, 1, 'down');

      const gpLeft = this.evalGamepadBinding(gp, gpCfg.left, 0.38) || (isDefaultLeft && axX < -0.38);
      const gpRight = this.evalGamepadBinding(gp, gpCfg.right, 0.38) || (isDefaultRight && axX > 0.38);
      const gpDown = this.evalGamepadBinding(gp, gpCfg.down, 0.45) || (isDefaultDown && axY > 0.48);
      const dpadUpFree = !Object.entries(gpCfg).some(([a, b]) => a !== 'up' && b?.type === 'button' && b.index === 12);
      const upButton =
        this.evalGamepadBinding(gp, gpCfg.up, 0.52) || (dpadUpFree && Boolean(gp.buttons[12]?.pressed));
      // Arriba con el stick: se suelta más abajo de donde se activa, para que un temblor no salte dos veces,
      // y caminar con el stick apenas inclinado no cuenta como salto
      const upStick =
        stickFree(1, -1, 'up') && axY < (prev.upStick ? -0.32 : -0.5) && (prev.upStick || -axY > Math.abs(axX) * 0.6);
      const gpUp = upButton || upStick;
      const gpGuard = this.evalGamepadBinding(gp, gpCfg.guard, 0.45);
      const gpPhysical = this.evalGamepadBinding(gp, gpCfg.physical, 0.45);
      const gpSpecial = this.evalGamepadBinding(gp, gpCfg.special, 0.45);
      const gpSignature = this.evalGamepadBinding(gp, gpCfg.signature, 0.45);
      const gpGrab = this.evalGamepadBinding(gp, gpCfg.grab, 0.45);
      const gpTransform =
        this.evalGamepadBinding(gp, gpCfg.transform, 0.45) ||
        (sameGamepadBinding(gpCfg.transform, DEFAULT_GAMEPAD.transform) && Boolean(gp.buttons[8]?.pressed));
      const gpUltimate = this.evalGamepadBinding(gp, gpCfg.ultimate, 0.45);

      if (gpLeft) out.left = true;
      if (gpRight) out.right = true;
      if (gpDown) out.down = true;
      if (gpUp) out.up = true;
      if (gpGuard) out.guardDown = true;
      if (gpPhysical) out.physicalDown = true;
      if (gpSpecial) out.specialDown = true;
      if (gpGrab) out.grabDown = true;

      // Detección de flanco ascendente (justPressed) para saltos, ataques y doble toque de Dash en Joystick
      if ((upButton && !prev.upButton) || (upStick && !prev.upStick)) {
        buf.jump = 0.14;
        out.jumpBuffered = true;
      }
      if (gpDown && !prev.down) {
        out.downPressed = true;
      }
      if (gpPhysical && !prev.physical) {
        buf.physical = 0.15;
        out.physicalBuffered = true;
      }
      if (gpSpecial && !prev.special) {
        buf.special = 0.15;
        out.specialBuffered = true;
      }
      if (gpSignature && !prev.signature) {
        buf.signature = 0.18;
        out.signatureBuffered = true;
      }
      if (gpGrab && !prev.grab) {
        buf.grab = 0.16;
        out.grabBuffered = true;
      }
      if (gpTransform && !prev.transform) {
        buf.transform = 0.2;
        out.transformBuffered = true;
      }
      if (gpUltimate && !prev.ultimate) {
        buf.ultimate = 0.18;
        out.ultimateBuffered = true;
      }

      // Dash con doble toque en cruceta o stick (←← / →→)
      const dashLeftTrigger = this.evalGamepadBinding(gp, gpCfg.left, 0.56) || (isDefaultLeft && axX < -0.58);
      const dashRightTrigger = this.evalGamepadBinding(gp, gpCfg.right, 0.56) || (isDefaultRight && axX > 0.58);

      if (dashLeftTrigger && !prev.dashLeft) {
        if (now - gpTaps.left < 0.27) {
          buf.dashDir = -1;
          buf.dashBuffer = 0.15;
          out.dashDir = -1;
          gpTaps.left = -1;
        } else {
          gpTaps.left = now;
        }
      }
      if (dashRightTrigger && !prev.dashRight) {
        if (now - gpTaps.right < 0.27) {
          buf.dashDir = 1;
          buf.dashBuffer = 0.15;
          out.dashDir = 1;
          gpTaps.right = -1;
        } else {
          gpTaps.right = now;
        }
      }

      // Pausa con botón Start (9) si no fue remapeado a una acción de pelea
      const startBound = Object.values(gpCfg).some((b) => b?.type === 'button' && b.index === 9);
      const pausePressed = !startBound && Boolean(gp.buttons[9]?.pressed);
      if (pausePressed && !this.prevGpPause[playerIndex] && this.onPausePressed) {
        this.onPausePressed();
      }
      this.prevGpPause[playerIndex] = pausePressed;

      prev.left = gpLeft;
      prev.right = gpRight;
      prev.up = gpUp;
      prev.upButton = upButton;
      prev.upStick = upStick;
      prev.down = gpDown;
      prev.physical = gpPhysical;
      prev.special = gpSpecial;
      prev.signature = gpSignature;
      prev.grab = gpGrab;
      prev.transform = gpTransform;
      prev.ultimate = gpUltimate;
      prev.dashLeft = dashLeftTrigger;
      prev.dashRight = dashRightTrigger;
    }

    return out;
  }
}
