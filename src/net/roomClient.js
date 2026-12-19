// Cliente WebSocket para Salas Online (1v1, 2v2, 3v3) con reconexión automática e invitaciones por código/URL.

export class RoomClient {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.ws = null;
    this.clientId = null;
    this.room = null;
    this.connected = false;
    this.pendingQueue = [];
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}`;
    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      this.connected = true;
      while (this.pendingQueue.length > 0) {
        this.ws.send(JSON.stringify(this.pendingQueue.shift()));
      }
      if (this.handlers.onConnectionChange) this.handlers.onConnectionChange(true);
    };

    this.ws.onclose = () => {
      this.connected = false;
      if (this.handlers.onConnectionChange) this.handlers.onConnectionChange(false);
    };

    this.ws.onerror = () => {
      this.connected = false;
    };

    this.ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === 'welcome') {
        this.clientId = msg.clientId;
      } else if (msg.type === 'room_state') {
        this.room = msg.room;
        if (this.handlers.onRoomState) this.handlers.onRoomState(msg.room);
      } else if (msg.type === 'room_error') {
        if (this.handlers.onRoomError) this.handlers.onRoomError(msg.message);
      } else if (msg.type === 'match_started') {
        this.room = msg.room;
        if (this.handlers.onMatchStarted) this.handlers.onMatchStarted(msg.room, msg.lineup);
      } else if (msg.type === 'guest_input') {
        if (this.handlers.onGuestInput) this.handlers.onGuestInput(msg.clientId, msg.pkt);
      } else if (msg.type === 'host_state') {
        if (this.handlers.onHostState) this.handlers.onHostState(msg.pkt);
      } else if (msg.type === 'match_end') {
        if (this.handlers.onMatchEnd) this.handlers.onMatchEnd(msg.result);
      } else if (msg.type === 'player_left') {
        if (this.handlers.onPlayerLeft) this.handlers.onPlayerLeft(msg.clientId);
      } else if (msg.type === 'host_disconnected') {
        if (this.handlers.onHostDisconnected) this.handlers.onHostDisconnected();
      }
    };
  }

  send(payload) {
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
      this.connect();
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    } else {
      this.pendingQueue.push(payload);
    }
  }

  isHost() {
    return Boolean(this.room && this.clientId && this.room.hostId === this.clientId);
  }

  createRoom(opts) {
    this.send({ type: 'create_room', ...opts });
  }

  joinRoom(code, opts = {}) {
    this.send({ type: 'join_room', code, ...opts });
  }

  leaveRoom() {
    this.room = null;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave_room' }));
    }
  }

  updateFighter(data) {
    if (this.room) this.send({ type: 'update_fighter', ...data });
  }

  setTeam(team) {
    if (this.room) this.send({ type: 'set_team', team });
  }

  updateRoomConfig(cfg) {
    if (this.room && this.isHost()) this.send({ type: 'update_room_config', ...cfg });
  }

  startMatch(lineup) {
    if (this.room && this.isHost()) this.send({ type: 'start_match', lineup });
  }

  returnToLobby() {
    if (this.room && this.isHost()) this.send({ type: 'return_to_lobby' });
  }

  sendGuestInput(pkt) {
    this.send({ type: 'guest_input', pkt });
  }

  sendHostState(pkt) {
    this.send({ type: 'host_state', pkt });
  }

  sendMatchEnd(result) {
    this.send({ type: 'match_end', result });
  }
}
