const http = require('http');
const path = require('path');
const express = require('express');
const { WebSocketServer } = require('ws');
const { AuctionRoom, FRANCHISE_PRESETS, validateSettings } = require('./engine/auctionRoom');

const PORT = process.env.PORT || 3000;

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

app.get('/api/presets', (_req, res) => {
  res.json({ presets: FRANCHISE_PRESETS });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// roomCode -> AuctionRoom
const rooms = new Map();
// ws -> { roomCode, teamId }
const clientMeta = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function send(ws, type, payload = {}) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify({ type, ...payload }));
  }
}

function broadcastRoomState(room) {
  const state = room.getPublicState();
  for (const [ws, meta] of clientMeta.entries()) {
    if (meta.roomCode === room.code && ws.readyState === ws.OPEN) {
      send(ws, 'ROOM_STATE', { state, yourTeamId: meta.teamId });
    }
  }
}

wss.on('connection', (ws) => {
  clientMeta.set(ws, { roomCode: null, teamId: null });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return send(ws, 'ERROR', { message: 'Invalid JSON payload' });
    }

    const meta = clientMeta.get(ws);

    switch (msg.type) {
      case 'CREATE_ROOM': {
        const check = validateSettings(msg.settings || {});
        if (!check.ok) {
          return send(ws, 'ERROR', { message: check.reason });
        }
        const code = generateRoomCode();
        const room = new AuctionRoom(code, msg.ownerName, msg.teamName, check.settings, broadcastRoomState);
        const teamId = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        room.addTeam({
          teamId,
          ownerName: msg.ownerName || 'Host',
          teamName: msg.teamName,
          color: msg.color,
          logo: msg.logo,
          isAI: false
        });
        rooms.set(code, room);
        meta.roomCode = code;
        meta.teamId = teamId;

        send(ws, 'JOINED_ROOM', { code, teamId, state: room.getPublicState() });
        break;
      }

      case 'JOIN_ROOM': {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          return send(ws, 'ERROR', { message: `Room "${code}" not found.` });
        }

        // Reconnect existing team if teamId provided
        if (msg.teamId && room.teams.has(msg.teamId)) {
          const existing = room.teams.get(msg.teamId);
          existing.connected = true;
          meta.roomCode = code;
          meta.teamId = existing.id;
          send(ws, 'JOINED_ROOM', { code, teamId: existing.id, state: room.getPublicState() });
          room.broadcastState();
          return;
        }

        if (room.status !== 'LOBBY') {
          return send(ws, 'ERROR', { message: 'Auction has already started in this room.' });
        }
        if (room.teams.size >= 10) {
          return send(ws, 'ERROR', { message: 'Room is full (max 10 franchises).' });
        }

        const teamId = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        room.addTeam({
          teamId,
          ownerName: msg.ownerName || 'Player',
          teamName: msg.teamName,
          color: msg.color,
          logo: msg.logo,
          isAI: false
        });
        meta.roomCode = code;
        meta.teamId = teamId;

        room.pushSystemChat(`${msg.ownerName || 'A friend'} joined as ${room.teams.get(teamId).teamName}.`);
        send(ws, 'JOINED_ROOM', { code, teamId, state: room.getPublicState() });
        room.broadcastState();
        break;
      }

      case 'ADD_AI_TEAM': {
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostTeamId !== meta.teamId) return;
        if (room.status !== 'LOBBY') return;
        const ai = room.addAITeam();
        if (ai) {
          room.pushSystemChat(`AI Franchise "${ai.teamName}" added to the auction.`);
          room.broadcastState();
        }
        break;
      }

      case 'REMOVE_TEAM': {
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostTeamId !== meta.teamId) return;
        if (room.removeTeam(msg.targetTeamId)) {
          room.broadcastState();
        }
        break;
      }

      case 'START_AUCTION': {
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostTeamId !== meta.teamId) return;
        if (room.teams.size < 2) {
          return send(ws, 'ERROR', { message: 'Need at least 2 franchises to start. Invite a friend or add an AI rival!' });
        }
        room.startAuction();
        break;
      }

      case 'PLACE_BID': {
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        const res = room.placeBid(meta.teamId, msg.amount ?? null, msg.playerId ?? null);
        if (!res.ok) {
          send(ws, 'ERROR', { message: res.reason });
        }
        break;
      }

      case 'PASS_LOT': {
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        room.passLot(meta.teamId);
        break;
      }

      case 'FORCE_HAMMER': {
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostTeamId !== meta.teamId) return;
        room.forceHammer();
        break;
      }

      case 'TOGGLE_PAUSE': {
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostTeamId !== meta.teamId) return;
        room.togglePause();
        break;
      }

      case 'END_AUCTION': {
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostTeamId !== meta.teamId) return;
        room.endAuction();
        break;
      }

      case 'SEND_CHAT': {
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        room.pushChat(meta.teamId, msg.text);
        break;
      }

      default:
        send(ws, 'ERROR', { message: `Unknown action: ${msg.type}` });
    }
  });

  ws.on('close', () => {
    const meta = clientMeta.get(ws);
    if (meta && meta.roomCode && meta.teamId) {
      const room = rooms.get(meta.roomCode);
      if (room && room.teams.has(meta.teamId)) {
        room.teams.get(meta.teamId).connected = false;
        room.broadcastState();
      }
    }
    clientMeta.delete(ws);
  });
});

server.listen(PORT, () => {
  console.log(`Cricket Auction Arena running at http://localhost:${PORT}`);
});
