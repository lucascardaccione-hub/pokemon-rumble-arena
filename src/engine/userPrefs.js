// Preferencias del jugador que deben sobrevivir a recargar la página (el audio guarda las suyas en audio.js)

const KEY = 'pba_prefs_v1';

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

const prefs = load();

export function getPref(name, fallback) {
  return prefs[name] === undefined ? fallback : prefs[name];
}

export function setPref(name, value) {
  prefs[name] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // almacenamiento no disponible
  }
}

// Enlaza un <select> o checkbox: recupera su último valor y lo guarda al cambiar
export function bindPref(el, name) {
  const prop = el.type === 'checkbox' ? 'checked' : 'value';
  const saved = getPref(name);
  if (saved !== undefined) {
    const valid = prop === 'checked' || [...el.options].some((o) => o.value === saved);
    if (valid) el[prop] = saved;
  }
  el.addEventListener('change', () => setPref(name, el[prop]));
}
