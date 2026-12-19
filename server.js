import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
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
};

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
  const cleanUrl = (req.url || '/').split('?')[0];

  if (cleanUrl === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, uptime: Math.round(process.uptime()) }));
    return;
  }

  const filePath = path.join(__dirname, cleanUrl === '/' ? 'index.html' : cleanUrl);
  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(filePath).pipe(res);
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
      const teamSize = Math.min(3, Math.max(1, Number(msg.teamSize) || 1));
      const room = {
        code,
        hostId: ws.clientId,
        teamSize,
        stageId: msg.stageId || 'indigo',
        roundsToWin: Number(msg.roundsToWin) || 2,
        timeLimit: Number(msg.timeLimit) || 150,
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
      if (room.members.length >= room.teamSize * 2) {
        sendJson(ws, {
          type: 'room_error',
          message: `La sala ${code} está llena (${room.teamSize}vs${room.teamSize}).`,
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
      if (msg.name) member.name = String(msg.name).slice(0, 14);
      broadcastRoomState(room);
    } else if (msg.type === 'set_team') {
      const targetTeam = msg.team === 1 ? 1 : 0;
      const countInTarget = room.members.filter((m) => m.team === targetTeam).length;
      if (countInTarget < room.teamSize) {
        member.team = targetTeam;
        broadcastRoomState(room);
      }
    } else if (msg.type === 'update_room_config' && ws.clientId === room.hostId) {
      if (msg.teamSize) {
        room.teamSize = Math.min(3, Math.max(1, Number(msg.teamSize)));
      }
      if (msg.stageId) room.stageId = msg.stageId;
      if (msg.roundsToWin) room.roundsToWin = Number(msg.roundsToWin);
      if (msg.timeLimit) room.timeLimit = Number(msg.timeLimit);
      if (msg.itemsEnabled !== undefined) room.itemsEnabled = Boolean(msg.itemsEnabled);
      broadcastRoomState(room);
    } else if (msg.type === 'start_match' && ws.clientId === room.hostId) {
      room.started = true;
      const startPkt = {
        type: 'match_started',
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
          pkt: msg.pkt,
        });
      }
    } else if (msg.type === 'host_state' && ws.clientId === room.hostId) {
      const pktStr = JSON.stringify({ type: 'host_state', pkt: msg.pkt });
      for (const m of room.members) {
        if (m.clientId !== room.hostId && m.ws.readyState === 1) {
          m.ws.send(pktStr);
        }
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

  const externalUrl = process.env.RENDER_EXTERNAL_URL;
  if (externalUrl) {
    const healthUrl = `${externalUrl.replace(/\/$/, '')}/api/health`;
    const timer = setInterval(() => {
      fetch(healthUrl).catch(() => {});
    }, 9 * 60 * 1000);
    if (timer.unref) timer.unref();
  }
});
