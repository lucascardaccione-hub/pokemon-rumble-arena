import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { pickHost, cleanReport } from './hostElection.js';
import {
  SECURITY_HEADERS, cleanId, cleanName, cleanSignal, contentPolicy, isPublicFile, linkMode, refreshTurn, sameOrigin,
  serveMedia, turnServers,
} from './netPrivacy.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 5173;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
};

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);
const TEXT_TYPES = new Set(['.html', '.css', '.js', '.json', '.svg']);
const textCache = new Map(); // ruta -> { stamp, etag, raw, br, gz }

// Versión de todo assets/: cambia solo si cambia algún archivo, y permite guardarlo para siempre en el navegador
function computeAssetVersion() {
  const h = crypto.createHash('sha1');
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else h.update(e.name).update(fs.readFileSync(full));
    }
  };
  walk(path.join(__dirname, 'assets'));
  return h.digest('hex').slice(0, 10);
}
const ASSET_VERSION = computeAssetVersion();

// Módulos que usa el juego, para que el navegador los pida todos juntos y no en cadena
function listModules(entry) {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file) || !fs.existsSync(file)) return;
    seen.add(file);
    for (const m of fs.readFileSync(file, 'utf8').matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      visit(path.join(path.dirname(file), m[1]));
    }
  };
  visit(path.join(__dirname, entry));
  return [...seen].map((f) => './' + path.relative(__dirname, f).replace(/\\/g, '/'));
}

function renderIndex(html) {
  const preload = [...listModules('src/main.js'), ...listModules('node_modules/three/build/three.module.js')]
    .map((m) => `<link rel="modulepreload" href="${m}" />`)
    .join('\n    ');
  return html.replace(
    '</head>',
    `  <meta name="asset-version" content="${ASSET_VERSION}" />\n    ${preload}\n  </head>`
  );
}

async function loadText(filePath, stats) {
  const stamp = `${stats.mtimeMs}-${stats.size}`;
  const hit = textCache.get(filePath);
  if (hit && hit.stamp === stamp) return hit;
  let raw = await fs.promises.readFile(filePath);
  if (filePath === path.join(__dirname, 'index.html')) raw = Buffer.from(renderIndex(raw.toString('utf8')));
  const [br, gz] = await Promise.all([
    brotli(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 } }),
    gzip(raw, { level: 6 }),
  ]);
  const entry = { stamp, etag: `"${crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16)}"`, raw, br, gz };
  // index.html depende de otros archivos: en desarrollo se rearma siempre
  if (!filePath.endsWith('index.html') || process.env.NODE_ENV === 'production') textCache.set(filePath, entry);
  return entry;
}

const rooms = new Map();
const PROBE_MS = 1500;

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[crypto.randomInt(chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function generateClientId() {
  return crypto.randomBytes(6).toString('hex');
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function serializeRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId, // quien creó la sala: configura e inicia
    simId: simOf(room), // en qué equipo corre el combate
    roomMode: room.roomMode || 'versus',
    bossId: room.bossId || 'rayquaza',
    teamSize: room.teamSize,
    stageId: room.stageId,
    roundsToWin: room.roundsToWin,
    timeLimit: room.timeLimit,
    itemsEnabled: room.itemsEnabled,
    started: room.started,
    members: room.members.map((m) => ({
      clientId: m.clientId,
      name: m.name,
      team: m.team,
      pokeId: m.pokeId,
      isShiny: m.isShiny,
      altSkin: m.altSkin || null,
      physical: m.physical || null,
      special: m.special || null,
      altUlt: m.altUlt || null,
      isHost: m.clientId === room.hostId,
    })),
  };
}

const cleanLoadout = (msg) => ({
  physical: cleanId(msg.physical || ''),
  special: cleanId(msg.special || ''),
  altUlt: cleanId(msg.altUlt || ''),
});

function simOf(room) {
  return room.members.some((m) => m.clientId === room.simId) ? room.simId : room.hostId;
}

// Reelige al anfitrión del combate con las últimas mediciones. Durante una pelea no cambia
function electHost(room) {
  if (room.started) return;
  for (const m of room.members) m.rtt = m.ws.rtt;
  room.simId = pickHost(room.members, room.hostId, simOf(room));
}

function broadcastHostPick(room) {
  for (const m of room.members) sendJson(m.ws, { type: 'host_pick', simId: simOf(room) });
}

// Se fue quien hacía correr el combate: la sala sigue y todos vuelven al lobby
function abortMatch(room, name) {
  room.started = false;
  electHost(room);
  broadcastRoomState(room);
  for (const m of room.members) sendJson(m.ws, { type: 'match_aborted', name });
}

// Mide la ida y vuelta hasta el juego del jugador. No sirve el ping propio de WebSocket: puede contestarlo un proxy
// A cada jugador solo se le dice con quién se conecta y cómo, y solo si hostea o es invitado de esta pelea
function peersFor(room, member) {
  const sim = room.members.find((m) => m.clientId === simOf(room));
  const others = member === sim ? room.members.filter((m) => m !== sim) : [sim];
  return others.map((m) => ({ id: m.clientId, mode: linkMode(member, m) })).filter((p) => p.mode);
}

function probe(ws) {
  sendJson(ws, { type: 'probe', t: performance.now() });
}

function recordProbe(ws, sent) {
  const ms = performance.now() - sent;
  if (!(ms >= 0 && ms < 10000)) return;
  ws.rttSamples.push(ms);
  if (ws.rttSamples.length > 9) ws.rttSamples.shift();
  // Percentil 75: una conexión inestable cuenta como peor que una pareja
  const sorted = [...ws.rttSamples].sort((a, b) => a - b);
  ws.rtt = Math.round(sorted[Math.floor((sorted.length - 1) * 0.75)]);
}

function broadcastRoomState(room) {
  const pkt = { type: 'room_state', room: serializeRoom(room) };
  for (const m of room.members) {
    sendJson(m.ws, pkt);
  }
}

function clampSize(roomMode, value) {
  return roomMode === 'ffa' ? Math.min(4, Math.max(2, Number(value) || 4)) : Math.min(3, Math.max(1, Number(value) || 1));
}

function pickBalancedTeam(room) {
  if (room.roomMode === 'raid' || room.roomMode === 'ffa') return 0;
  const c0 = room.members.filter((m) => m.team === 0).length;
  const c1 = room.members.filter((m) => m.team === 1).length;
  if (c1 < room.teamSize && c1 <= c0) return 1;
  if (c0 < room.teamSize) return 0;
  return c1 <= c0 ? 1 : 0;
}

function leaveCurrentRoom(ws) {
  const code = ws.roomCode;
  if (!code || !rooms.has(code)) return;
  const room = rooms.get(code);
  const wasSim = simOf(room) === ws.clientId;
  const name = room.members.find((m) => m.clientId === ws.clientId)?.name;
  room.members = room.members.filter((m) => m.clientId !== ws.clientId);
  if (room.started && !wasSim) notifySim(room, { type: 'player_left', clientId: ws.clientId });

  ws.roomCode = null;
  if (room.members.length === 0) {
    rooms.delete(code);
    return;
  }

  if (room.hostId === ws.clientId) {
    // Si la pelea seguía en el equipo del creador anterior, abortMatch elige de nuevo
    room.hostId = room.members[0].clientId;
  }
  if (room.started && wasSim) {
    abortMatch(room, name);
    return;
  }
  electHost(room);
  broadcastRoomState(room);
}

function notifySim(room, payload) {
  const sim = room.members.find((m) => m.clientId === simOf(room));
  if (sim) sendJson(sim.ws, payload);
}

const server = http.createServer((req, res) => {
  const [rawPath, query = ''] = (req.url || '/').split('?');
  let cleanUrl;
  try {
    cleanUrl = decodeURIComponent(rawPath);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  if (cleanUrl === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, uptime: Math.round(process.uptime()) }));
    return;
  }

  if (serveMedia(cleanUrl, res)) return;

  const filePath = path.join(__dirname, cleanUrl === '/' ? 'index.html' : cleanUrl);
  // Solo lo que usa el juego: ni el código del servidor, ni la configuración, ni archivos ocultos
  if (!isPublicFile(path.relative(__dirname, filePath))) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
    return;
  }

  fs.stat(filePath, async (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': contentType,
      // Con versión en la dirección se guarda para siempre; sin ella se pregunta si cambió (304)
      'Cache-Control': query === `v=${ASSET_VERSION}` ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...SECURITY_HEADERS,
    };

    let text = null;
    if (TEXT_TYPES.has(ext)) {
      try {
        text = await loadText(filePath, stats);
      } catch {
        res.writeHead(500);
        res.end();
        return;
      }
      headers.Vary = 'Accept-Encoding';
      if (ext === '.html') {
        const inline = [...text.raw.toString('utf8').matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)];
        headers['Content-Security-Policy'] = contentPolicy(
          req.headers.host,
          inline.map((m) => crypto.createHash('sha256').update(m[1]).digest('base64'))
        );
      }
    }
    headers.ETag = text ? text.etag : `"${stats.size.toString(36)}-${Math.round(stats.mtimeMs).toString(36)}"`;
    // Un proxy que recomprime puede devolver la etiqueta como débil (W/)
    const known = String(req.headers['if-none-match'] || '').split(',').map((t) => t.trim().replace(/^W\//, ''));
    if (known.includes(headers.ETag)) {
      res.writeHead(304, headers);
      res.end();
      return;
    }

    if (text) {
      const accept = String(req.headers['accept-encoding'] || '');
      let body = text.raw;
      if (/\bbr\b/.test(accept)) {
        body = text.br;
        headers['Content-Encoding'] = 'br';
      } else if (/\bgzip\b/.test(accept)) {
        body = text.gz;
        headers['Content-Encoding'] = 'gzip';
      }
      headers['Content-Length'] = body.length;
      res.writeHead(200, headers);
      res.end(body);
      return;
    }
    headers['Content-Length'] = stats.size;
    res.writeHead(200, headers);
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  });
});

// Unos 200 ms de combate sin entregar
const MAX_QUEUED_STATE_BYTES = 24 * 1024;

const wss = new WebSocketServer({ server, maxPayload: 128 * 1024, verifyClient: ({ req }) => sameOrigin(req) });

wss.on('connection', (ws) => {
  ws.clientId = generateClientId();
  ws.roomCode = null;
  ws.isAlive = true;

  sendJson(ws, { type: 'welcome', clientId: ws.clientId });

  ws.on('pong', () => {
    ws.isAlive = true;
  });
  ws.rttSamples = [];
  probe(ws);

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'probe') {
      recordProbe(ws, msg.t);
      return;
    }

    if (msg.type === 'create_room') {
      leaveCurrentRoom(ws);
      const code = generateRoomCode();
      const roomMode = ['raid', 'ffa'].includes(msg.roomMode) ? msg.roomMode : 'versus';
      // En 'ffa' (todos contra todos) teamSize es la cantidad de luchadores
      const teamSize = roomMode === 'raid' ? 4 : clampSize(roomMode, msg.teamSize);
      const room = {
        code,
        hostId: ws.clientId,
        roomMode,
        bossId: cleanId(msg.bossId) || 'rayquaza',
        teamSize,
        stageId: cleanId(msg.stageId) || (roomMode === 'raid' ? 'skypillar' : 'indigo'),
        roundsToWin: Number(msg.roundsToWin) || (roomMode === 'raid' ? 1 : 2),
        timeLimit: Number(msg.timeLimit) || (roomMode === 'raid' ? 300 : 150),
        itemsEnabled: msg.itemsEnabled !== undefined ? Boolean(msg.itemsEnabled) : true,
        started: false,
        members: [
          {
            clientId: ws.clientId,
            ws,
            name: cleanName(msg.name, 'Anfitrión'),
            team: 0,
            pokeId: cleanId(msg.pokeId) || 'charmander',
            isShiny: Boolean(msg.isShiny),
            altSkin: cleanId(msg.altSkin || ''),
            ...cleanLoadout(msg),
          },
        ],
      };
      rooms.set(code, room);
      ws.roomCode = code;
      broadcastRoomState(room);
      return;
    }

    if (msg.type === 'join_room') {
      const code = String(msg.code || '').trim().toUpperCase().slice(0, 8);
      const room = rooms.get(code);
      if (!room) {
        // Nadie puede ir probando códigos hasta caer en la sala de otros
        ws.badCodes = (ws.badCodes || 0) + 1;
        if (ws.badCodes > 12) {
          ws.close();
          return;
        }
        sendJson(ws, { type: 'room_error', message: `La sala ${cleanName(code, '')} no existe o ya cerró.` });
        return;
      }
      if (room.started) {
        sendJson(ws, { type: 'room_error', message: `La sala ${code} ya está en combate.` });
        return;
      }
      const maxPlayers = room.roomMode === 'raid' || room.roomMode === 'ffa' ? 4 : room.teamSize * 2;
      if (room.members.length >= maxPlayers) {
        sendJson(ws, {
          type: 'room_error',
          message:
            room.roomMode === 'raid'
              ? `La sala Modo Run ${code} está llena (máx. 4 jugadores).`
              : room.roomMode === 'ffa'
                ? `La sala ${code} está llena (máx. 4 jugadores).`
                : `La sala ${code} está llena (${room.teamSize}vs${room.teamSize}).`,
        });
        return;
      }

      leaveCurrentRoom(ws);
      ws.roomCode = code;
      room.members.push({
        clientId: ws.clientId,
        ws,
        name: cleanName(msg.name, `Jugador ${room.members.length + 1}`),
        team: pickBalancedTeam(room),
        pokeId: cleanId(msg.pokeId) || 'squirtle',
        isShiny: Boolean(msg.isShiny),
        altSkin: cleanId(msg.altSkin || ''),
        ...cleanLoadout(msg),
      });
      broadcastRoomState(room);
      return;
    }

    if (msg.type === 'leave_room') {
      leaveCurrentRoom(ws);
      return;
    }

    const room = ws.roomCode ? rooms.get(ws.roomCode) : null;
    if (!room) return;
    const member = room.members.find((m) => m.clientId === ws.clientId);
    if (!member) return;

    if (msg.type === 'update_fighter') {
      if (msg.pokeId) member.pokeId = cleanId(msg.pokeId) || member.pokeId;
      if (msg.isShiny !== undefined) member.isShiny = Boolean(msg.isShiny);
      if (msg.altSkin !== undefined) member.altSkin = cleanId(msg.altSkin || '');
      if (msg.physical !== undefined) Object.assign(member, cleanLoadout(msg));
      if (msg.name) member.name = cleanName(msg.name, member.name);
      broadcastRoomState(room);
    } else if (msg.type === 'set_team') {
      if (room.roomMode === 'raid' || room.roomMode === 'ffa') return;
      const targetTeam = msg.team === 1 ? 1 : 0;
      const countInTarget = room.members.filter((m) => m.team === targetTeam).length;
      if (countInTarget < room.teamSize) {
        member.team = targetTeam;
        broadcastRoomState(room);
      }
    } else if (msg.type === 'update_room_config' && ws.clientId === room.hostId) {
      if (msg.teamSize && room.roomMode !== 'raid') {
        room.teamSize = clampSize(room.roomMode, msg.teamSize);
      }
      if (msg.bossId) room.bossId = cleanId(msg.bossId) || room.bossId;
      if (msg.stageId) room.stageId = cleanId(msg.stageId) || room.stageId;
      if (msg.roundsToWin) room.roundsToWin = Number(msg.roundsToWin);
      if (msg.timeLimit) room.timeLimit = Number(msg.timeLimit);
      if (msg.itemsEnabled !== undefined) room.itemsEnabled = Boolean(msg.itemsEnabled);
      broadcastRoomState(room);
    } else if (msg.type === 'net_report') {
      member.net = cleanReport(msg);
    } else if (msg.type === 'leave_match' && room.started) {
      if (ws.clientId === simOf(room)) abortMatch(room, member.name);
      else notifySim(room, { type: 'player_left', clientId: ws.clientId });
    } else if (msg.type === 'start_match' && ws.clientId === room.hostId) {
      if (room.started) {
        sendJson(ws, { type: 'room_error', message: 'Todavía hay un combate en curso en esta sala.' });
        return;
      }
      if (room.roomMode === 'raid' && room.members.length < 2) {
        sendJson(ws, {
          type: 'room_error',
          message: '¡No puedes ir a pelearle solo al Jefe Legendario! Deben entrar entre 2 y 4 jugadores.',
        });
        return;
      }
      electHost(room);
      room.started = true;
      room.matchId = (room.matchId || 0) + 1;
      const startPkt = {
        type: 'match_started',
        matchId: room.matchId,
        room: serializeRoom(room),
        lineup: msg.lineup,
        settings: msg.settings, // reglas de quien creó la sala, sin importar en qué equipo corra
      };
      const ice = turnServers();
      for (const m of room.members) {
        const peers = peersFor(room, m);
        sendJson(m.ws, { ...startPkt, peers, ice: peers.some((p) => p.mode === 'relay') ? ice : null });
      }
    } else if (msg.type === 'return_to_lobby' && ws.clientId === room.hostId) {
      if (room.started) return;
      electHost(room);
      broadcastRoomState(room);
    } else if (msg.type === 'guest_input') {
      if (ws.clientId !== simOf(room)) {
        notifySim(room, { type: 'guest_input', clientId: ws.clientId, m: msg.m, n: msg.n, pkt: msg.pkt });
      }
    } else if (msg.type === 'host_state' && ws.clientId === simOf(room)) {
      const pktStr = JSON.stringify({ type: 'host_state', m: msg.m, n: msg.n, pkt: msg.pkt });
      const direct = Array.isArray(msg.skip) ? msg.skip : []; // ya lo reciben directo del anfitrión
      for (const m of room.members) {
        if (m !== member && m.ws.readyState === 1 && !direct.includes(m.clientId)) {
          // Si la bajada de un jugador no da abasto se saltean estados hasta el próximo completo,
          // en lugar de encolarlos y que se vea cada vez más atrasado
          if (m.ws.bufferedAmount > MAX_QUEUED_STATE_BYTES) m.ws.stale = true;
          if (m.ws.stale && (!msg.pkt?.kf || m.ws.bufferedAmount > MAX_QUEUED_STATE_BYTES)) continue;
          m.ws.stale = false;
          m.ws.send(pktStr);
        }
      }
    } else if (msg.type === 'rtc') {
      // Presentación entre el que hostea y un invitado, solo durante la pelea y con las direcciones filtradas
      const target = room.members.find((m) => m.clientId === msg.to);
      const sim = simOf(room);
      if (!room.started || !target || target === member || (msg.to !== sim && ws.clientId !== sim)) return;
      const data = raw.length < 20000 && cleanSignal(msg.data, linkMode(member, target));
      if (data) sendJson(target.ws, { type: 'rtc', from: ws.clientId, data });
    } else if (msg.type === 'match_end' && ws.clientId === simOf(room) && room.started) {
      room.started = false;
      const endStr = JSON.stringify({ type: 'match_end', result: msg.result });
      for (const m of room.members) {
        if (m !== member && m.ws.readyState === 1) {
          m.ws.send(endStr);
        }
      }
    }
  });

  ws.on('close', () => {
    leaveCurrentRoom(ws);
  });
});

// Mientras esperan en la sala se mide a cada jugador y se elige quién hace correr el combate
setInterval(() => {
  if (rooms.size) refreshTurn();
  for (const room of rooms.values()) {
    if (room.started) continue;
    for (const m of room.members) probe(m.ws);
    electHost(room);
    broadcastHostPick(room);
  }
}, PROBE_MS);

// Latido para limpiar conexiones muertas en producción
setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) {
      ws.terminate();
      return;
    }
    ws.isAlive = false;
    ws.ping();
  });
}, 25000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`⚡ Poke-BattleArena (HTTP + WebSocket) corriendo en http://localhost:${PORT}`);

  // Deja comprimido lo que pide la primera visita
  const first = ['index.html', 'styles.css', 'menus.css', 'assets/pmd/manifest.json'];
  for (const rel of [...first, ...listModules('src/main.js'), ...listModules('node_modules/three/build/three.module.js')]) {
    const file = path.join(__dirname, rel);
    fs.promises.stat(file).then((st) => loadText(file, st)).catch(() => {});
  }

  const externalUrl = process.env.RENDER_EXTERNAL_URL;
  if (externalUrl) {
    const healthUrl = `${externalUrl.replace(/\/$/, '')}/api/health`;
    const timer = setInterval(() => {
      fetch(healthUrl).catch(() => {});
    }, 9 * 60 * 1000);
    if (timer.unref) timer.unref();
  }
});
