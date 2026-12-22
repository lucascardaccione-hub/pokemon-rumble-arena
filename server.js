import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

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

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function generateClientId() {
  return Math.random().toString(36).slice(2, 10);
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function serializeRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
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
      isHost: m.clientId === room.hostId,
    })),
  };
}

function broadcastRoomState(room) {
  const pkt = { type: 'room_state', room: serializeRoom(room) };
  for (const m of room.members) {
    sendJson(m.ws, pkt);
  }
}

function pickBalancedTeam(room) {
  if (room.roomMode === 'raid') return 0;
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
  room.members = room.members.filter((m) => m.clientId !== ws.clientId);

  if (room.started && ws.clientId !== room.hostId) {
    const hostMember = room.members.find((m) => m.clientId === room.hostId);
    if (hostMember) {
      sendJson(hostMember.ws, { type: 'player_left', clientId: ws.clientId });
    }
  }

  ws.roomCode = null;
  if (room.members.length === 0) {
    rooms.delete(code);
    return;
  }

  if (room.hostId === ws.clientId) {
    room.hostId = room.members[0].clientId;
    if (room.started) {
      room.started = false;
      for (const m of room.members) {
        sendJson(m.ws, { type: 'host_disconnected' });
      }
    }
  }
  broadcastRoomState(room);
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

  const filePath = path.join(__dirname, cleanUrl === '/' ? 'index.html' : cleanUrl);
  // Nada fuera del proyecto ni archivos ocultos (.git, .env)
  const hidden = path.relative(__dirname, filePath).split(path.sep).some((part) => part.startsWith('.'));
  if (hidden) {
    res.writeHead(403);
    res.end('Forbidden');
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

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  ws.clientId = generateClientId();
  ws.roomCode = null;
  ws.isAlive = true;

  sendJson(ws, { type: 'welcome', clientId: ws.clientId });

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'create_room') {
      leaveCurrentRoom(ws);
      const code = generateRoomCode();
      const roomMode = msg.roomMode === 'raid' ? 'raid' : 'versus';
      const teamSize = roomMode === 'raid' ? 4 : Math.min(3, Math.max(1, Number(msg.teamSize) || 1));
      const room = {
        code,
        hostId: ws.clientId,
        roomMode,
        bossId: msg.bossId || 'rayquaza',
        teamSize,
        stageId: msg.stageId || (roomMode === 'raid' ? 'skypillar' : 'indigo'),
        roundsToWin: Number(msg.roundsToWin) || (roomMode === 'raid' ? 1 : 2),
        timeLimit: Number(msg.timeLimit) || (roomMode === 'raid' ? 300 : 150),
        itemsEnabled: msg.itemsEnabled !== undefined ? Boolean(msg.itemsEnabled) : true,
        started: false,
        members: [
          {
            clientId: ws.clientId,
            ws,
            name: String(msg.name || 'Anfitrión').slice(0, 14),
            team: 0,
            pokeId: msg.pokeId || 'charmander',
            isShiny: Boolean(msg.isShiny),
            altSkin: msg.altSkin || null,
          },
        ],
      };
      rooms.set(code, room);
      ws.roomCode = code;
      broadcastRoomState(room);
      return;
    }

    if (msg.type === 'join_room') {
      const code = String(msg.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        sendJson(ws, { type: 'room_error', message: `La sala "${code}" no existe o ya cerró.` });
        return;
      }
      if (room.started) {
        sendJson(ws, { type: 'room_error', message: `La sala ${code} ya está en combate.` });
        return;
      }
      const maxPlayers = room.roomMode === 'raid' ? 4 : room.teamSize * 2;
      if (room.members.length >= maxPlayers) {
        sendJson(ws, {
          type: 'room_error',
          message:
            room.roomMode === 'raid'
              ? `La sala Modo Run ${code} está llena (máx. 4 jugadores).`
              : `La sala ${code} está llena (${room.teamSize}vs${room.teamSize}).`,
        });
        return;
      }

      leaveCurrentRoom(ws);
      ws.roomCode = code;
      room.members.push({
        clientId: ws.clientId,
        ws,
        name: String(msg.name || `Jugador ${room.members.length + 1}`).slice(0, 14),
        team: pickBalancedTeam(room),
        pokeId: msg.pokeId || 'squirtle',
        isShiny: Boolean(msg.isShiny),
        altSkin: msg.altSkin || null,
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
      if (msg.pokeId) member.pokeId = msg.pokeId;
      if (msg.isShiny !== undefined) member.isShiny = Boolean(msg.isShiny);
      if (msg.altSkin !== undefined) member.altSkin = msg.altSkin || null;
      if (msg.name) member.name = String(msg.name).slice(0, 14);
      broadcastRoomState(room);
    } else if (msg.type === 'set_team') {
      if (room.roomMode === 'raid') return;
      const targetTeam = msg.team === 1 ? 1 : 0;
      const countInTarget = room.members.filter((m) => m.team === targetTeam).length;
      if (countInTarget < room.teamSize) {
        member.team = targetTeam;
        broadcastRoomState(room);
      }
    } else if (msg.type === 'update_room_config' && ws.clientId === room.hostId) {
      if (msg.teamSize && room.roomMode !== 'raid') {
        room.teamSize = Math.min(3, Math.max(1, Number(msg.teamSize)));
      }
      if (msg.bossId) room.bossId = String(msg.bossId);
      if (msg.stageId) room.stageId = msg.stageId;
      if (msg.roundsToWin) room.roundsToWin = Number(msg.roundsToWin);
      if (msg.timeLimit) room.timeLimit = Number(msg.timeLimit);
      if (msg.itemsEnabled !== undefined) room.itemsEnabled = Boolean(msg.itemsEnabled);
      broadcastRoomState(room);
    } else if (msg.type === 'start_match' && ws.clientId === room.hostId) {
      if (room.roomMode === 'raid' && room.members.length < 2) {
        sendJson(ws, {
          type: 'room_error',
          message: '¡No puedes ir a pelearle solo al Jefe Legendario! Deben entrar entre 2 y 4 jugadores.',
        });
        return;
      }
      room.started = true;
      room.matchId = (room.matchId || 0) + 1;
      const startPkt = {
        type: 'match_started',
        matchId: room.matchId,
        room: serializeRoom(room),
        lineup: msg.lineup,
      };
      for (const m of room.members) {
        sendJson(m.ws, startPkt);
      }
    } else if (msg.type === 'return_to_lobby' && ws.clientId === room.hostId) {
      room.started = false;
      broadcastRoomState(room);
    } else if (msg.type === 'guest_input') {
      const hostMember = room.members.find((m) => m.clientId === room.hostId);
      if (hostMember && hostMember.clientId !== ws.clientId) {
        sendJson(hostMember.ws, {
          type: 'guest_input',
          clientId: ws.clientId,
          m: msg.m,
          n: msg.n,
          pkt: msg.pkt,
        });
      }
    } else if (msg.type === 'host_state' && ws.clientId === room.hostId) {
      const pktStr = JSON.stringify({ type: 'host_state', m: msg.m, n: msg.n, pkt: msg.pkt });
      const direct = Array.isArray(msg.skip) ? msg.skip : []; // ya lo reciben directo del anfitrión
      for (const m of room.members) {
        if (m.clientId !== room.hostId && m.ws.readyState === 1 && !direct.includes(m.clientId)) {
          m.ws.send(pktStr);
        }
      }
    } else if (msg.type === 'rtc') {
      // Presentación para la conexión directa: solo entre el anfitrión y un invitado de la misma sala
      const target = room.members.find((m) => m.clientId === msg.to);
      const withHost = ws.clientId === room.hostId || msg.to === room.hostId;
      if (target && target !== member && withHost && raw.length < 20000) {
        sendJson(target.ws, { type: 'rtc', from: ws.clientId, data: msg.data });
      }
    } else if (msg.type === 'match_end' && ws.clientId === room.hostId) {
      room.started = false;
      const endStr = JSON.stringify({ type: 'match_end', result: msg.result });
      for (const m of room.members) {
        if (m.clientId !== room.hostId && m.ws.readyState === 1) {
          m.ws.send(endStr);
        }
      }
    }
  });

  ws.on('close', () => {
    leaveCurrentRoom(ws);
  });
});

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
