const crypto = require('crypto');
const http = require('http');
const path = require('path');
const express = require('express');
const { WebSocketServer } = require('ws');
const { AuctionRoom, FRANCHISE_PRESETS, validateSettings } = require('./engine/auctionRoom');

const PORT = process.env.PORT || 3000;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';
const ROOM_IDLE_GRACE_MS = Number(process.env.ROOM_IDLE_GRACE_MS) || 30 * 60 * 1000;

const app = express();
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

app.get('/api/presets', (_req, res) => {
  res.json({ presets: FRANCHISE_PRESETS });
});

function evictDuplicateSocket(roomCode, teamId, newWs) {
  for (const [otherWs, otherMeta] of clientMeta.entries()) {
    if (otherWs !== newWs && otherMeta.roomCode === roomCode && otherMeta.teamId === teamId) {
      otherMeta.roomCode = null;
      otherMeta.teamId = null;
      if (otherWs.readyState === otherWs.OPEN) {
        send(otherWs, 'ERROR', { message: 'Disconnected: franchise opened in another tab/session.' });
        otherWs.close(4001, 'Replaced by new session');
      }
    }
  }
}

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
    code += chars[crypto.randomInt(0, chars.length)];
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
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('error', () => {});

  clientMeta.set(ws, { roomCode: null, teamId: null, msgTimestamps: [], lastChatAt: 0 });

  ws.on('message', (raw) => {
    const meta = clientMeta.get(ws);
    if (!meta) return;

    // Rate limit: max 20 messages per 2 seconds per socket
    const now = Date.now();
    meta.msgTimestamps = meta.msgTimestamps.filter(ts => now - ts < 2000);
    if (meta.msgTimestamps.length >= 20) {
      return send(ws, 'ERROR', { message: 'Too many requests. Please slow down.' });
    }
    meta.msgTimestamps.push(now);

    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return send(ws, 'ERROR', { message: 'Invalid JSON payload' });
    }

    switch (msg.type) {
      case 'CREATE_ROOM': {
        const ownerName = String(msg.ownerName || '').trim();
        const teamName = String(msg.teamName || '').trim();
        if (!ownerName || !teamName) {
          return send(ws, 'ERROR', { message: 'Owner name and franchise name are required.' });
        }
        const check = validateSettings(msg.settings || {});
        if (!check.ok) {
          return send(ws, 'ERROR', { message: check.reason });
        }
        const code = generateRoomCode();
        const room = new AuctionRoom(code, ownerName, teamName, check.settings, broadcastRoomState);
        room.lastActivityAt = now;
        const teamId = `t_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        room.addTeam({
          teamId,
          ownerName,
          teamName,
          color: msg.color,
          logo: msg.logo,
          isAI: false
        });
        const reconnectToken = room.issueReconnectToken(teamId);
        rooms.set(code, room);
        meta.roomCode = code;
        meta.teamId = teamId;

        send(ws, 'JOINED_ROOM', { code, teamId, reconnectToken, state: room.getPublicState() });
        break;
      }

      case 'JOIN_ROOM': {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          return send(ws, 'ERROR', { message: `Room "${code}" not found.` });
        }

        // Reconnect existing team ONLY with valid cryptographic reconnectToken
        if (msg.teamId) {
          if (!room.teams.has(msg.teamId)) {
            return send(ws, 'ERROR', { message: 'Franchise not found in this room.' });
          }
          if (!room.verifyReconnectToken(msg.teamId, msg.reconnectToken)) {
            return send(ws, 'ERROR', { message: 'Unauthorized: invalid or missing reconnect credentials.' });
          }
          evictDuplicateSocket(code, msg.teamId, ws);
          const existing = room.teams.get(msg.teamId);
          existing.connected = true;
          room.touchActivity();
          meta.roomCode = code;
          meta.teamId = existing.id;
          send(ws, 'JOINED_ROOM', { code, teamId: existing.id, reconnectToken: msg.reconnectToken, state: room.getPublicState() });
          room.broadcastState();
          return;
        }

        if (room.status !== 'LOBBY') {
          return send(ws, 'ERROR', { message: 'Auction has already started in this room.' });
        }
        if (room.teams.size >= 10) {
          return send(ws, 'ERROR', { message: 'Room is full (max 10 franchises).' });
        }

        const ownerName = String(msg.ownerName || '').trim();
        const teamName = String(msg.teamName || '').trim();
        if (!ownerName || !teamName) {
          return send(ws, 'ERROR', { message: 'Owner name and franchise name are required.' });
        }

        const teamId = `t_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        room.addTeam({
          teamId,
          ownerName,
          teamName,
          color: msg.color,
          logo: msg.logo,
          isAI: false
        });
        const reconnectToken = room.issueReconnectToken(teamId);
        meta.roomCode = code;
        meta.teamId = teamId;

        room.pushSystemChat(`${ownerName} joined as ${room.teams.get(teamId).teamName}.`);
        send(ws, 'JOINED_ROOM', { code, teamId, reconnectToken, state: room.getPublicState() });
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

      case 'NEXT_LOT': {
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostTeamId !== meta.teamId) return;
        room.advanceFromClosedLot();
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

      case 'START_UNSOLD_ROUND': {
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostTeamId !== meta.teamId) return;
        if (!room.startUnsoldRound()) {
          send(ws, 'ERROR', { message: 'No unsold players available.' });
        }
        break;
      }

      case 'CLAIM_HOST': {
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        if (!room.claimHost(meta.teamId)) {
          send(ws, 'ERROR', { message: 'Host is currently online.' });
        }
        break;
      }

      case 'SEND_CHAT': {
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        if (now - meta.lastChatAt < 500) return;
        meta.lastChatAt = now;
        room.pushChat(meta.teamId, msg.text);
        break;
      }

      case 'LEAVE_ROOM': {
        const room = rooms.get(meta.roomCode);
        if (room && meta.teamId) {
          if (room.teams.has(meta.teamId)) {
            room.teams.get(meta.teamId).connected = false;
          }
          if (room.status === 'COMPLETED') {
            room.revokeReconnectToken(meta.teamId);
          }
          room.touchActivity();
          room.broadcastState();
        }
        meta.roomCode = null;
        meta.teamId = null;
        send(ws, 'LEFT_ROOM');
        break;
      }

      case 'PING': {
        send(ws, 'PONG');
        break;
      }

      default:
        send(ws, 'ERROR', { message: `Unknown action: ${msg.type}` });
    }
  });

  ws.on('close', () => {
    const meta = clientMeta.get(ws);
    clientMeta.delete(ws);
    if (meta && meta.roomCode && meta.teamId) {
      const stillConnectedElsewhere = [...clientMeta.values()].some(
        m => m.roomCode === meta.roomCode && m.teamId === meta.teamId
      );
      if (!stillConnectedElsewhere) {
        const room = rooms.get(meta.roomCode);
        if (room && room.teams.has(meta.teamId)) {
          room.teams.get(meta.teamId).connected = false;
          room.touchActivity();
          room.broadcastState();
        }
      }
    }
  });
});

// WebSocket heartbeat every 25s to keep connections alive through proxies and clean dead sockets
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 25000).unref();

// Clean up abandoned rooms every 5 minutes (no connected humans for > ROOM_IDLE_GRACE_MS, never during LIVE or pendingTransition)
setInterval(() => {
  const cutoff = Date.now() - ROOM_IDLE_GRACE_MS;
  for (const [code, room] of rooms.entries()) {
    if (room.status === 'LIVE' || room.pendingTransition) continue;
    const anyHumanConnected = [...room.teams.values()].some(t => !t.isAI && t.connected);
    if (!anyHumanConnected && (room.lastActivityAt || 0) < cutoff) {
      room.clearTimers();
      rooms.delete(code);
    }
  }
}, 5 * 60 * 1000).unref();

server.listen(PORT, () => {
  console.log(`Cricket Auction Arena running at http://localhost:${PORT}`);
});
