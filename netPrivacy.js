// Todo lo que protege a los jugadores en la red.
// Regla: la IP de un jugador solo llega a otro si LOS DOS activaron la conexión directa.

// --- Puente rápido (TURN de Cloudflare): los datos pasan por un intermediario cercano que oculta las IP.
// Se activa con TURN_KEY_ID y TURN_KEY_API_TOKEN en las variables de entorno; la clave nunca sale del servidor.
const TTL_S = 4 * 3600;
const REFRESH_MS = 3600 * 1000;
const turn = { servers: null, at: 0, busy: false, retryAt: 0 };

export function refreshTurn() {
  const id = process.env.TURN_KEY_ID;
  const token = process.env.TURN_KEY_API_TOKEN;
  const now = Date.now();
  if (!id || !token || turn.busy || now < turn.retryAt || (turn.servers && now - turn.at < REFRESH_MS)) return;
  turn.busy = true;
  fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl: TTL_S }),
    signal: AbortSignal.timeout(5000),
  })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((data) => {
      turn.servers = data.iceServers;
      turn.at = Date.now();
    })
    .catch((err) => {
      turn.retryAt = Date.now() + 60000;
      console.warn(`TURN no disponible: ${err.message}`);
    })
    .finally(() => {
      turn.busy = false;
    });
}

export function turnServers() {
  return turn.servers && Date.now() - turn.at < (TTL_S * 1000) / 2 ? turn.servers : null;
}

// 'direct': se conectan entre ellos (se ven la IP). 'relay': por el puente. null: por este servidor
export function linkMode(a, b) {
  if (a.net?.direct && b.net?.direct) return 'direct';
  return turnServers() ? 'relay' : null;
}

// --- Presentación entre dos jugadores. En modo 'relay' se borra cualquier dirección que no sea la del puente,
// aunque el navegador del jugador la haya incluido por error
const isRelay = (line) => /\styp relay(\s|$)/.test(line);
const scrubCandidate = (line) => line.replace(/ raddr \S+ rport \d+/, ' raddr 0.0.0.0 rport 0');

function scrubSdp(sdp) {
  return sdp
    .split(/\r?\n/)
    .filter((l) => !l.startsWith('a=candidate:') || isRelay(l))
    .map((l) => {
      if (l.startsWith('a=candidate:')) return scrubCandidate(l);
      if (l.startsWith('c=IN ')) return 'c=IN IP4 0.0.0.0';
      if (l.startsWith('o=')) return l.replace(/ IN IP[46] \S+$/, ' IN IP4 0.0.0.0');
      if (l.startsWith('a=rtcp:')) return 'a=rtcp:9 IN IP4 0.0.0.0';
      return l;
    })
    .join('\r\n');
}

export function cleanSignal(data, mode) {
  if (!data || !mode) return null;
  const sid = String(data.sid || '').slice(0, 16);
  if (data.sdp && ['offer', 'answer'].includes(data.sdp.type) && typeof data.sdp.sdp === 'string') {
    return { sid, sdp: { type: data.sdp.type, sdp: mode === 'relay' ? scrubSdp(data.sdp.sdp) : data.sdp.sdp } };
  }
  const c = data.candidate;
  if (c && typeof c.candidate === 'string') {
    if (mode === 'relay' && c.candidate && !isRelay(c.candidate)) return null;
    return {
      sid,
      candidate: {
        candidate: mode === 'relay' ? scrubCandidate(c.candidate) : c.candidate,
        sdpMid: c.sdpMid ?? null,
        sdpMLineIndex: c.sdpMLineIndex ?? null,
        usernameFragment: c.usernameFragment ?? null,
      },
    };
  }
  return null;
}

// --- Lo que escribe un jugador se muestra en la pantalla de los demás
export function cleanName(name, fallback) {
  const text = String(name || '').replace(/[<>&"'`\\\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '').trim();
  return text.slice(0, 14) || fallback;
}

export const cleanId = (id) => (/^[a-z0-9_-]{1,40}$/i.test(String(id)) ? String(id) : null);

// --- Dibujos y gritos de PokeAPI: los pide este servidor, así GitHub no ve la IP de los jugadores
const MEDIA = {
  cry: { re: /^\/media\/cry\/(\d{1,5})\.ogg$/, type: 'audio/ogg', url: (m) => `cries/main/cries/pokemon/latest/${m[1]}.ogg` },
  art: {
    re: /^\/media\/art\/(shiny\/)?(\d{1,5})\.png$/,
    type: 'image/png',
    url: (m) => `sprites/master/sprites/pokemon/other/official-artwork/${m[1] || ''}${m[2]}.png`,
  },
};
const MEDIA_MAX = 48 * 1024 * 1024;
const mediaCache = new Map(); // ruta -> promesa de Buffer (o null si no existe)
let mediaBytes = 0;

function loadMedia(url) {
  if (mediaCache.has(url)) return mediaCache.get(url);
  const p = fetch(`https://raw.githubusercontent.com/PokeAPI/${url}`, { signal: AbortSignal.timeout(8000) }).then(async (r) => {
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(String(r.status));
    const body = Buffer.from(await r.arrayBuffer());
    mediaBytes += body.length;
    for (const [key, old] of mediaCache) {
      if (mediaBytes <= MEDIA_MAX) break;
      if (key === url) continue;
      mediaCache.delete(key);
      old.then((b) => (mediaBytes -= b?.length || 0), () => {});
    }
    return body;
  });
  mediaCache.set(url, p);
  p.catch(() => mediaCache.delete(url));
  return p;
}

// Devuelve true si la dirección era de /media
export function serveMedia(pathname, res) {
  if (!pathname.startsWith('/media/')) return false;
  const kind = Object.values(MEDIA).find((k) => k.re.test(pathname));
  const fail = (code) => {
    res.writeHead(code);
    res.end();
  };
  if (!kind) {
    fail(404);
    return true;
  }
  loadMedia(kind.url(kind.re.exec(pathname))).then(
    (body) => {
      if (!body) return fail(404);
      res.writeHead(200, {
        'Content-Type': kind.type,
        'Content-Length': body.length,
        'Cache-Control': 'public, max-age=2592000',
        ...SECURITY_HEADERS,
      });
      res.end(body);
    },
    () => fail(502)
  );
  return true;
}

// --- Encabezados y archivos públicos
export const SECURITY_HEADERS = {
  'Referrer-Policy': 'no-referrer', // el link de invitación lleva el código de la sala
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

// El juego solo puede cargar y enviar datos a su propio sitio
export function contentPolicy(host, scriptHashes) {
  return [
    "default-src 'self'",
    `script-src 'self' ${scriptHashes.map((h) => `'sha256-${h}'`).join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    'worker-src blob:',
    `connect-src 'self' ws://${host} wss://${host}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

const PUBLIC_FILES = new Set(['index.html', 'styles.css', 'menus.css', 'theme.css', 'favicon.ico']);
const PUBLIC_DIRS = ['src/', 'assets/', 'node_modules/three/build/'];

export function isPublicFile(relPath) {
  const rel = relPath.replace(/\\/g, '/');
  if (rel.split('/').some((part) => part.startsWith('.'))) return false;
  return PUBLIC_FILES.has(rel) || PUBLIC_DIRS.some((d) => rel.startsWith(d));
}

// Otra página no puede usar el navegador de un jugador para entrar a las salas
export function sameOrigin(req) {
  const { origin, host } = req.headers;
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
