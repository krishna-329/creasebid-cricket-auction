const crypto = require('crypto');
const http = require('http');
const path = require('path');
const express = require('express');
const { WebSocketServer } = require('ws');
const { AuctionRoom, FRANCHISE_PRESETS, validateSettings } = require('./engine/auctionRoom');
const { RoomStore } = require('./engine/roomStore');

const PORT = process.env.PORT || 3000;
const NODE_ENV = process.env.NODE_ENV || 'development';
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';
const FRONTEND_URL = process.env.FRONTEND_URL || 'https://creasebid-cricket-auction.vercel.app';
const WEBSOCKET_URL = process.env.WEBSOCKET_URL || null;
const ROOM_IDLE_GRACE_MS = Number(process.env.ROOM_IDLE_GRACE_MS) || 30 * 60 * 1000;

const EXTRA_WS_ORIGINS = (process.env.WS_ALLOWED_ORIGINS || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

function isAllowedWsOrigin(origin) {
  if (!origin) {
    // Allow non-browser clients (e.g., automated tests/CLI) in non-production
    return NODE_ENV !== 'production' || process.env.ALLOW_NO_ORIGIN === 'true';
  }
  const allowedSet = new Set([
    'https://creasebid-cricket-auction.vercel.app',
    ...(FRONTEND_URL ? [FRONTEND_URL] : []),
    ...EXTRA_WS_ORIGINS
  ]);
  if (allowedSet.has(origin)) return true;
  if (NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    return true;
  }
  return false;
}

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
  res.json({ ok: true, rooms: rooms.size, persistence: roomStore.mode });
});

app.get('/api/presets', (_req, res) => {
  res.json({ presets: FRANCHISE_PRESETS });
});

app.get('/api/config', (_req, res) => {
  res.json({ wsUrl: WEBSOCKET_URL, frontendUrl: FRONTEND_URL, nodeEnv: NODE_ENV });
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

// IP-level rate limiters (connection attempts & failed room joins)
const ipConnAttempts = new Map(); // ip -> number[]
const ipFailedJoins = new Map(); // ip -> number[]
const MAX_CONN_PER_MIN = Number(process.env.MAX_CONN_PER_MIN) || 60;
const MAX_FAILED_JOINS_PER_MIN = Number(process.env.MAX_FAILED_JOINS_PER_MIN) || 12;

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function recordAndCheckRate(map, key, limit, windowMs = 60000) {
  const now = Date.now();
  const list = (map.get(key) || []).filter(ts => now - ts < windowMs);
  if (list.length >= limit) {
    map.set(key, list);
    return false;
  }
  list.push(now);
  map.set(key, list);
  return true;
}

const server = http.createServer(app);
const wss = new WebSocketServer({
  server,
  maxPayload: 16 * 1024, // 16 KB max frame size
  verifyClient: (info, done) => {
    const origin = info.origin || info.req.headers.origin;
    if (!isAllowedWsOrigin(origin)) {
      return done(false, 403, 'Forbidden WebSocket origin');
    }
    const ip = getClientIp(info.req);
    if (!recordAndCheckRate(ipConnAttempts, ip, MAX_CONN_PER_MIN)) {
      return done(false, 429, 'Too many WebSocket connections');
    }
    return done(true);
  }
});

const roomStore = new RoomStore();
// roomCode -> AuctionRoom
const rooms = roomStore.loadRooms(broadcastRoomState);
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
  roomStore.saveRooms(rooms);
  const state = room.getPublicState();
  for (const [ws, meta] of clientMeta.entries()) {
    if (meta.roomCode === room.code && ws.readyState === ws.OPEN) {
      send(ws, 'ROOM_STATE', { state, yourTeamId: meta.teamId });
    }
  }
}

wss.on('connection', (ws, req) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('error', () => {});

  const clientIp = getClientIp(req);
  clientMeta.set(ws, { roomCode: null, teamId: null, ip: clientIp, msgTimestamps: [], lastChatAt: 0 });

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

    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.type !== 'string' || msg.type.length > 32) {
      return send(ws, 'ERROR', { message: 'Malformed message schema' });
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
        roomStore.saveRooms(rooms);
        meta.roomCode = code;
        meta.teamId = teamId;

        send(ws, 'JOINED_ROOM', { code, teamId, reconnectToken, state: room.getPublicState() });
        break;
      }

      case 'JOIN_ROOM': {
        const failedList = (ipFailedJoins.get(meta.ip) || []).filter(ts => now - ts < 60000);
        if (failedList.length >= MAX_FAILED_JOINS_PER_MIN) {
          return send(ws, 'ERROR', { message: 'Too many failed room join attempts. Please wait a minute.' });
        }

        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          recordAndCheckRate(ipFailedJoins, meta.ip, MAX_FAILED_JOINS_PER_MIN);
          return send(ws, 'ERROR', { message: `Room "${code}" not found.` });
        }

        // Reconnect existing team ONLY with valid cryptographic reconnectToken
        if (msg.teamId) {
          if (!room.teams.has(msg.teamId)) {
            recordAndCheckRate(ipFailedJoins, meta.ip, MAX_FAILED_JOINS_PER_MIN);
            return send(ws, 'ERROR', { message: 'Franchise not found in this room.' });
          }
          if (!room.verifyReconnectToken(msg.teamId, msg.reconnectToken)) {
            recordAndCheckRate(ipFailedJoins, meta.ip, MAX_FAILED_JOINS_PER_MIN);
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
        const res = room.passLot(meta.teamId);
        if (res.ok) {
          send(ws, 'PASS_ACK', { lotId: res.lotId, closed: res.closed });
        } else {
          send(ws, 'PASS_REJECTED', { reason: res.reason });
        }
        break;
      }

      case 'FORCE_HAMMER': {
        const room = rooms.get(meta.roomCode);
        if (!room || room.hostTeamId !== meta.teamId) return;
        room.forceHammer();
        break;
      }

      case 'USE_RTM': {
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        const res = room.resolveRTM(meta.teamId, Boolean(msg.accept));
        if (!res.ok) {
          send(ws, 'ERROR', { message: res.reason });
        }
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
      roomStore.deleteExpiredRoom(code).catch(() => {});
    }
  }
}, 5 * 60 * 1000).unref();

let shuttingDown = false;
async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Shutdown] Received ${signal}. Persisting ${rooms.size} rooms...`);

  for (const room of rooms.values()) {
    room.clearTimers();
  }

  try {
    if (roomStore.pool) {
      await Promise.all([...rooms.values()].map(r => roomStore.saveRoom(r)));
    } else {
      roomStore.saveRooms(rooms);
    }
  } catch (err) {
    console.error('[Shutdown] Room persistence error:', err.message);
  }

  for (const ws of wss.clients) {
    try { ws.close(1001, 'Server shutting down'); } catch {}
  }

  server.close(async () => {
    await roomStore.close();
    process.exit(0);
  });

  setTimeout(async () => {
    await roomStore.close();
    process.exit(0);
  }, 3000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

async function bootstrap() {
  if (process.env.DATABASE_URL) {
    const loaded = await roomStore.init(broadcastRoomState);
    for (const [code, r] of loaded.entries()) {
      rooms.set(code, r);
    }
  }
  server.listen(PORT, () => {
    if (NODE_ENV === 'production' && ALLOWED_ORIGIN === '*') {
      console.warn('[WARN] NODE_ENV=production with ALLOWED_ORIGIN=*; consider setting ALLOWED_ORIGIN to your frontend domain.');
    }
    console.log(`Cricket Auction Arena running at http://localhost:${PORT} (env=${NODE_ENV}, persistence=${roomStore.mode}, restoredRooms=${rooms.size})`);
  });
}

bootstrap().catch((err) => {
  console.error('[Bootstrap] Fatal startup error:', err);
  process.exit(1);
});
