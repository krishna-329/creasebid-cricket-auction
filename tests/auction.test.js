const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');
const { AuctionRoom, validateSettings, computePlayerFit } = require('../engine/auctionRoom');
const { RoomStore } = require('../engine/roomStore');
const { PLAYERS, getEligiblePlayers, buildAuctionPool } = require('../data/players');

// ==================== 1. UNIT & DOMAIN TESTS ====================

test('Pool filtering respects filters without silent fallback and deduplicates', () => {
  const domestic = getEligiblePlayers({ categoryFilter: 'DOMESTIC_ONLY', roleFilter: 'ALL' });
  assert.ok(domestic.every(p => !p.isOverseas));

  const pool = buildAuctionPool(20, { categoryFilter: 'DOMESTIC_ONLY' });
  assert.ok(pool.length <= 20);
  assert.ok(pool.every(p => !p.isOverseas));
  const ids = new Set(pool.map(p => p.id));
  assert.equal(ids.size, pool.length);

  // Narrow filter producing < 12 players must fail validation instead of falling back
  const narrow = validateSettings({ categoryFilter: 'DOMESTIC_ONLY', roleFilter: 'BOWL_AR', minSquad: 11 });
  // Verify eligible count check matches actual filtered count
  const eligibleCount = getEligiblePlayers({ categoryFilter: 'DOMESTIC_ONLY', roleFilter: 'BOWL_AR' }).length;
  if (eligibleCount < 12) {
    assert.equal(narrow.ok, false);
  } else {
    assert.equal(narrow.ok, true);
  }
});

test('Auction formats (STANDARD vs MEGA) enforce distinct rules', () => {
  const mega = validateSettings({ format: 'MEGA', minSquad: 8, maxSquad: 11, poolSize: 24 });
  assert.equal(mega.ok, true);
  assert.ok(mega.settings.minSquad >= 12);
  assert.ok(mega.settings.maxSquad >= 15);
  assert.ok(mega.settings.poolSize >= 40);

  const std = validateSettings({ format: 'STANDARD', minSquad: 8, maxSquad: 11, poolSize: 24 });
  assert.equal(std.ok, true);
  assert.equal(std.settings.minSquad, 8);
  assert.equal(std.settings.maxSquad, 11);
  assert.equal(std.settings.poolSize, 24);
});

test('Financial validation: purse, minSquad reserve, maxSquad, and overseas cap', () => {
  const room = new AuctionRoom('FIN001', 'Host', 'Team A', {
    purse: 40, minSquad: 11, maxSquad: 12, maxOverseas: 2, poolSize: 24
  });
  const t1 = room.addTeam({ teamId: 't1', ownerName: 'Host', teamName: 'Team A' });
  room.addTeam({ teamId: 't2', ownerName: 'Rival', teamName: 'Team B' });
  room.startAuction();

  // Reserve is dynamically computed from cheapest eligible remaining players in pool
  const maxBid = room.getMaxBidAllowed(t1);
  assert.ok(maxBid <= 35 && maxBid >= 20, `Expected dynamic maxBid in [20, 35], got ${maxBid}`);
  const p = room.lot.player;
  assert.equal(room.placeBid('t1', maxBid + 0.5, p.id).ok, false);
  assert.equal(room.placeBid('t1', 2.0, p.id).ok, true);
  room.closeCurrentLot();
  assert.equal(t1.purseRemaining, 38);
  assert.equal(t1.squad.length, 1);

  // Double close must not double sell
  room.closeCurrentLot();
  assert.equal(t1.squad.length, 1);
  room.clearTimers();
});

test('Pause and Resume preserves pending SOLD/UNSOLD transition without restarting timer', async () => {
  const room = new AuctionRoom('PAUS01', 'Host', 'Team A', { purse: 100, poolSize: 24 });
  room.addTeam({ teamId: 't1', ownerName: 'Host', teamName: 'Team A' });
  room.addTeam({ teamId: 't2', ownerName: 'Rival', teamName: 'Team B' });
  room.startAuction();

  const firstPlayerId = room.lot.player.id;
  room.placeBid('t1', room.lot.player.basePrice, firstPlayerId);
  room.closeCurrentLot();
  assert.equal(room.lot.phase, 'SOLD');
  assert.equal(room.pendingTransition, true);

  // Pause immediately after SOLD
  room.togglePause();
  assert.equal(room.status, 'PAUSED');
  assert.equal(room.pendingTransition, true);

  // Resume should advance to Lot 2, NOT restart bidding on Lot 1
  room.togglePause();
  assert.equal(room.status, 'LIVE');
  await new Promise(r => setTimeout(r, 950));
  assert.equal(room.progress?.current ?? room.currentIndex + 1, 2);
  assert.notEqual(room.lot.player.id, firstPlayerId);
  room.clearTimers();
});

test('Unsold round only runs after COMPLETED and preserves sold history', () => {
  const room = new AuctionRoom('UNSL01', 'Host', 'Team A', { purse: 100, poolSize: 24 });
  const t1 = room.addTeam({ teamId: 't1', ownerName: 'Host', teamName: 'Team A' });
  room.addTeam({ teamId: 't2', ownerName: 'Rival', teamName: 'Team B' });
  room.startAuction();

  // Lot 1 sold
  room.placeBid('t1', room.lot.player.basePrice, room.lot.player.id);
  room.closeCurrentLot();
  // Lot 2 unsold
  room.nextLot();
  const unsoldPlayer = room.lot.player;
  room.closeCurrentLot();

  // Cannot start unsold round while LIVE
  assert.equal(room.startUnsoldRound(), false);

  room.endAuction();
  assert.equal(room.status, 'COMPLETED');
  assert.equal(room.soldHistory.length, 1);

  assert.equal(room.startUnsoldRound(), true);
  assert.equal(room.status, 'LIVE');
  assert.equal(room.lot.player.id, unsoldPlayer.id);
  assert.equal(room.soldHistory.length, 1);
  room.clearTimers();
});

test('Cricket-aware Best XI and strength calculations include pace, spin, WK, and AR weight', () => {
  const room = new AuctionRoom('XI0001', 'Host', 'Team A', { purse: 100, maxOverseas: 4, minSquad: 11 });
  const t1 = room.addTeam({ teamId: 't1', ownerName: 'Host', teamName: 'Team A' });
  // Pick a realistic 13-player squad from PLAYERS
  const sample = [
    PLAYERS.find(p => p.role === 'WK' && !p.isOverseas),
    ...PLAYERS.filter(p => p.role === 'BAT' && !p.isOverseas).slice(0, 4),
    ...PLAYERS.filter(p => p.role === 'AR' && !p.isOverseas).slice(0, 2),
    ...PLAYERS.filter(p => p.role === 'BOWL' && !p.isOverseas).slice(0, 4),
    ...PLAYERS.filter(p => p.isOverseas).slice(0, 2)
  ].filter(Boolean);

  t1.squad = sample.map(p => ({ ...p, soldPrice: p.basePrice }));
  t1.purseRemaining = 80;
  const state = room.getPublicState();
  const a = state.teams[0].analysis;

  assert.equal(a.xiCount, 11);
  assert.equal(a.hasWK, true);
  assert.ok(a.xiOverseas <= 4);
  assert.ok(a.paceScore > 0);
  assert.ok(a.spinScore > 0);
  assert.ok(a.allRoundScore > 0);
  assert.ok(a.overallScore > 0);
  assert.equal(a.benchIds.length, sample.length - 11);
});

// ==================== 2. SECURITY & 4-CLIENT MULTIPLAYER INTEGRATION ====================

function connectClient(port) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${port}`);
    const queue = [];
    const waiters = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (waiters.length > 0) {
        const { predicate, res } = waiters[0];
        if (!predicate || predicate(msg)) {
          waiters.shift();
          return res(msg);
        }
      }
      queue.push(msg);
    });

    ws.nextMsg = (predicate, timeoutMs = 4000) => {
      const idx = queue.findIndex(m => !predicate || predicate(m));
      if (idx !== -1) {
        return Promise.resolve(queue.splice(idx, 1)[0]);
      }
      return new Promise((res, rej) => {
        const timer = setTimeout(() => rej(new Error('Timed out waiting for WS message')), timeoutMs);
        waiters.push({
          predicate,
          res: (m) => { clearTimeout(timer); res(m); }
        });
      });
    };

    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}

test('Security & 4-client multiplayer: token auth, host auth, simultaneous bids, and reconnect', async () => {
  const PORT = 3094;
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT) } });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Server start timeout')), 5000);
    srv.stdout.on('data', (d) => {
      if (d.toString().includes(String(PORT))) { clearTimeout(t); resolve(); }
    });
  });

  try {
    const c1 = await connectClient(PORT);
    const c2 = await connectClient(PORT);
    const c3 = await connectClient(PORT);
    const c4 = await connectClient(PORT);

    // 1. Host creates room
    c1.send(JSON.stringify({ type: 'CREATE_ROOM', ownerName: 'Aarav', teamName: 'Mumbai Mavericks' }));
    const joined1 = await c1.nextMsg(m => m.type === 'JOINED_ROOM');
    const { code, teamId: t1, reconnectToken: tok1 } = joined1;
    assert.ok(tok1 && tok1.length >= 32);

    // Verify reconnectToken is NEVER leaked in public ROOM_STATE
    const stateStr = JSON.stringify(joined1.state);
    assert.equal(stateStr.includes(tok1), false);

    // 2. Friends 2, 3, 4 join
    c2.send(JSON.stringify({ type: 'JOIN_ROOM', code, ownerName: 'Riya', teamName: 'Delhi Dynamos' }));
    const joined2 = await c2.nextMsg(m => m.type === 'JOINED_ROOM');
    const { teamId: t2, reconnectToken: tok2 } = joined2;

    c3.send(JSON.stringify({ type: 'JOIN_ROOM', code, ownerName: 'Kabir', teamName: 'Chennai Challengers' }));
    await c3.nextMsg(m => m.type === 'JOINED_ROOM');

    c4.send(JSON.stringify({ type: 'JOIN_ROOM', code, ownerName: 'Zara', teamName: 'Bengaluru Blasters' }));
    await c4.nextMsg(m => m.type === 'JOINED_ROOM');

    // 3. Security: attacker tries to reconnect as host using only teamId or bad token
    const attacker = await connectClient(PORT);
    attacker.send(JSON.stringify({ type: 'JOIN_ROOM', code, teamId: t1 }));
    const errNoTok = await attacker.nextMsg(m => m.type === 'ERROR');
    assert.match(errNoTok.message, /Unauthorized/i);

    attacker.send(JSON.stringify({ type: 'JOIN_ROOM', code, teamId: t1, reconnectToken: 'wrong_token_1234567890' }));
    const errBadTok = await attacker.nextMsg(m => m.type === 'ERROR');
    assert.match(errBadTok.message, /Unauthorized/i);
    attacker.close();

    // 4. Security: non-host c2 tries START_AUCTION (should be ignored)
    c2.send(JSON.stringify({ type: 'START_AUCTION' }));
    await new Promise(r => setTimeout(r, 150));

    // 5. Host starts auction
    c1.send(JSON.stringify({ type: 'START_AUCTION' }));
    const liveStateMsg = await c1.nextMsg(m => m.type === 'ROOM_STATE' && m.state.status === 'LIVE');
    const lot = liveStateMsg.state.lot;

    // 6. Simultaneous bids from c2 and c3 at exact same price -> only 1 succeeds
    c2.send(JSON.stringify({ type: 'PLACE_BID', amount: lot.nextBidAmount, playerId: lot.player.id }));
    c3.send(JSON.stringify({ type: 'PLACE_BID', amount: lot.nextBidAmount, playerId: lot.player.id }));

    const errSimul = await c3.nextMsg(m => m.type === 'ERROR');
    assert.match(errSimul.message, /Bid too low|highest bid/i);

    // 7. c2 disconnects and reconnects with valid token -> succeeds & restores state
    c2.close();
    const c2Re = await connectClient(PORT);
    c2Re.send(JSON.stringify({ type: 'JOIN_ROOM', code, teamId: t2, reconnectToken: tok2 }));
    const reJoined2 = await c2Re.nextMsg(m => m.type === 'JOINED_ROOM');
    assert.equal(reJoined2.teamId, t2);
    assert.equal(reJoined2.state.lot.highestBidderId, t2);

    // 8. Host hammers & ends auction
    c1.send(JSON.stringify({ type: 'FORCE_HAMMER' }));
    await c1.nextMsg(m => m.type === 'ROOM_STATE' && m.state.lot?.phase === 'SOLD');

    c1.send(JSON.stringify({ type: 'END_AUCTION' }));
    await c1.nextMsg(m => m.type === 'ROOM_STATE' && m.state.status === 'COMPLETED');

    // 9. Host and participant leave completed room (Back to Home)
    c1.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
    await c1.nextMsg(m => m.type === 'LEFT_ROOM');

    c2Re.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
    await c2Re.nextMsg(m => m.type === 'LEFT_ROOM');

    // Old credentials must be rejected on completed room after leaving
    c2Re.send(JSON.stringify({ type: 'JOIN_ROOM', code, teamId: t2, reconnectToken: tok2 }));
    const errAfterLeave = await c2Re.nextMsg(m => m.type === 'ERROR');
    assert.match(errAfterLeave.message, /Unauthorized/i);

    // 10. Host & participant immediately create/join a fresh new room with new code & token
    c1.send(JSON.stringify({ type: 'CREATE_ROOM', ownerName: 'Aarav', teamName: 'Mumbai Mavericks' }));
    const newRoomJoined = await c1.nextMsg(m => m.type === 'JOINED_ROOM');
    assert.notEqual(newRoomJoined.code, code);
    assert.notEqual(newRoomJoined.reconnectToken, tok1);

    c2Re.send(JSON.stringify({ type: 'JOIN_ROOM', code: newRoomJoined.code, ownerName: 'Riya', teamName: 'Delhi Dynamos' }));
    const newGuestJoined = await c2Re.nextMsg(m => m.type === 'JOINED_ROOM');
    assert.equal(newGuestJoined.code, newRoomJoined.code);

    c1.close(); c2Re.close(); c3.close(); c4.close();
  } finally {
    srv.kill('SIGKILL');
  }
});

test('AI rivals have distinct personalities and place valid bids within purse/squad limits', async () => {
  const room = new AuctionRoom('AI0001', 'Host', 'Team A', { purse: 100, poolSize: 24 });
  room.addTeam({ teamId: 't1', ownerName: 'Host', teamName: 'Team A' });
  const ai1 = room.addAITeam();
  const ai2 = room.addAITeam();
  assert.notEqual(ai1.aiPersonality.id, ai2.aiPersonality.id);

  room.startAuction();
  // Wait up to 2.7s for AI to place an opening bid
  await new Promise(r => setTimeout(r, 2700));
  assert.ok(room.lot.highestBidderId === ai1.id || room.lot.highestBidderId === ai2.id, 'AI should place a bid');
  const bidder = room.teams.get(room.lot.highestBidderId);
  assert.ok(room.lot.currentBid <= room.getMaxBidAllowed(bidder));
  room.clearTimers();
});

test('Dynamic max-bid reserve accounts for cheapest eligible remaining pool prices & separated Best XI vs Full Squad', () => {
  const room = new AuctionRoom('DYN001', 'Host', 'Team A', {
    purse: 40, minSquad: 11, maxSquad: 15, maxOverseas: 4, categoryFilter: 'ELITE', poolSize: 24
  });
  const t1 = room.addTeam({ teamId: 't1', ownerName: 'Host', teamName: 'Team A' });
  room.addTeam({ teamId: 't2', ownerName: 'Rival', teamName: 'Team B' });
  room.startAuction();

  // In ELITE pool, all players have basePrice >= 1.0 Cr, so 10 mandatory slots must reserve >= 10 Cr (maxBid <= 30 Cr)
  const maxBid = room.getMaxBidAllowed(t1);
  assert.ok(maxBid <= 30, `Expected maxBid <= 30 for ELITE pool, got ${maxBid}`);

  // Verify separated Best XI vs Full Squad analytics structure
  const sample = PLAYERS.slice(0, 12).map(p => ({ ...p, soldPrice: p.basePrice }));
  t1.squad = sample;
  const analysis = room.getPublicState().teams[0].analysis;
  assert.ok(analysis.bestXI && typeof analysis.bestXI.avgRating === 'number');
  assert.ok(analysis.fullSquad && analysis.fullSquad.count === 12);
  assert.equal(analysis.fullSquad.benchCount, 12 - analysis.bestXI.count);
  room.clearTimers();
});

test('WebSocket origin validation, schema validation, and failed join rate limiting', async () => {
  const PORT = 3093;
  const srv = spawn('node', ['server.js'], {
    env: { ...process.env, PORT: String(PORT), MAX_FAILED_JOINS_PER_MIN: '3' }
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Server start timeout')), 5000);
    srv.stdout.on('data', (d) => {
      if (d.toString().includes(String(PORT))) { clearTimeout(t); resolve(); }
    });
  });

  try {
    // 1. Unauthorized browser origin must be rejected
    await assert.rejects(
      new Promise((resolve, reject) => {
        const badWs = new WebSocket(`ws://localhost:${PORT}`, { headers: { Origin: 'https://evil.example.com' } });
        badWs.on('open', () => { badWs.close(); resolve(); });
        badWs.on('unexpected-response', (_req, res) => reject(new Error(`HTTP_${res.statusCode}`)));
        badWs.on('error', reject);
      }),
      /HTTP_403/
    );

    // 2. Authorized localhost origin succeeds and rejects malformed schema
    const ws = new WebSocket(`ws://localhost:${PORT}`, { headers: { Origin: `http://localhost:${PORT}` } });
    await new Promise(r => ws.on('open', r));

    const nextMsg = () => new Promise(r => ws.once('message', raw => r(JSON.parse(raw.toString()))));

    ws.send(JSON.stringify({ type: 12345 }));
    const schemaErr = await nextMsg();
    assert.match(schemaErr.message, /Malformed message schema/i);

    // 3. Repeated failed JOIN_ROOM triggers IP-level rate limit
    for (let i = 0; i < 3; i++) {
      ws.send(JSON.stringify({ type: 'JOIN_ROOM', code: 'NOPE99', ownerName: 'A', teamName: 'B' }));
      const e = await nextMsg();
      assert.match(e.message, /not found/i);
    }
    ws.send(JSON.stringify({ type: 'JOIN_ROOM', code: 'NOPE99', ownerName: 'A', teamName: 'B' }));
    const rateErr = await nextMsg();
    assert.match(rateErr.message, /Too many failed room join attempts/i);

    ws.close();
  } finally {
    srv.kill('SIGKILL');
  }
});

test('PASS_ACK, PASS_REJECTED, no re-entry after pass, all-pass auto-close, and stale lotId guard', async () => {
  const PORT = 3092;
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT) } });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Server start timeout')), 5000);
    srv.stdout.on('data', (d) => {
      if (d.toString().includes(String(PORT))) { clearTimeout(t); resolve(); }
    });
  });

  try {
    const c1 = await connectClient(PORT);
    const c2 = await connectClient(PORT);
    const c3 = await connectClient(PORT);

    c1.send(JSON.stringify({ type: 'CREATE_ROOM', ownerName: 'Host', teamName: 'Team A' }));
    const j1 = await c1.nextMsg(m => m.type === 'JOINED_ROOM');
    const code = j1.code;

    c2.send(JSON.stringify({ type: 'JOIN_ROOM', code, ownerName: 'P2', teamName: 'Team B' }));
    await c2.nextMsg(m => m.type === 'JOINED_ROOM');
    c3.send(JSON.stringify({ type: 'JOIN_ROOM', code, ownerName: 'P3', teamName: 'Team C' }));
    await c3.nextMsg(m => m.type === 'JOINED_ROOM');

    c1.send(JSON.stringify({ type: 'START_AUCTION' }));
    const live = await c1.nextMsg(m => m.type === 'ROOM_STATE' && m.state.status === 'LIVE');
    const lot = live.state.lot;

    // c1 bids, then tries to pass (must get PASS_REJECTED)
    c1.send(JSON.stringify({ type: 'PLACE_BID', amount: lot.nextBidAmount, playerId: lot.player.id }));
    await c1.nextMsg(m => m.type === 'ROOM_STATE' && m.state.lot?.highestBidderId === j1.teamId);

    c1.send(JSON.stringify({ type: 'PASS_LOT' }));
    const passRej = await c1.nextMsg(m => m.type === 'PASS_REJECTED');
    assert.match(passRej.reason, /Highest bidder cannot pass/i);

    // c2 passes -> gets PASS_ACK, cannot repeat pass, cannot bid again on same lot
    c2.send(JSON.stringify({ type: 'PASS_LOT' }));
    const ack2 = await c2.nextMsg(m => m.type === 'PASS_ACK');
    assert.equal(ack2.closed, false);

    c2.send(JSON.stringify({ type: 'PASS_LOT' }));
    const dupRej = await c2.nextMsg(m => m.type === 'PASS_REJECTED');
    assert.match(dupRej.reason, /already passed/i);

    c2.send(JSON.stringify({ type: 'PLACE_BID', amount: lot.nextBidAmount + 1, playerId: lot.player.id }));
    const bidAfterPassErr = await c2.nextMsg(m => m.type === 'ERROR');
    assert.match(bidAfterPassErr.message, /passed on this lot/i);

    // c3 (last remaining eligible human) passes -> auto-closes lot immediately as SOLD
    c3.send(JSON.stringify({ type: 'PASS_LOT' }));
    const ack3 = await c3.nextMsg(m => m.type === 'PASS_ACK');
    assert.equal(ack3.closed, true);

    const soldState = await c1.nextMsg(m => m.type === 'ROOM_STATE' && m.state.lot?.phase === 'SOLD');
    assert.equal(soldState.state.lot.highestBidderId, j1.teamId);

    c1.close(); c2.close(); c3.close();
  } finally {
    srv.kill('SIGKILL');
  }
});

test('Stale lotId guard prevents old timer/close calls from affecting newer lots', () => {
  const room = new AuctionRoom('LOT001', 'Host', 'Team A', { purse: 100, poolSize: 24 });
  room.addTeam({ teamId: 't1', ownerName: 'Host', teamName: 'Team A' });
  room.addTeam({ teamId: 't2', ownerName: 'Rival', teamName: 'Team B' });
  room.startAuction();

  const firstLotId = room.lot.lotId;
  room.nextLot();
  assert.notEqual(room.lot.lotId, firstLotId);

  // Calling closeCurrentLot with stale lotId must be a complete no-op
  room.closeCurrentLot(firstLotId);
  assert.equal(room.lot.phase, 'BIDDING');
  room.clearTimers();
});

test('RoomStore snapshot persistence restores active/completed rooms, purses, squads, and reconnect tokens', () => {
  const tmpFile = path.join(os.tmpdir(), `creasebid-test-${Date.now()}.json`);
  const store = new RoomStore(tmpFile);
  const roomsMap = new Map();

  const room = new AuctionRoom('PERS01', 'Host', 'Team A', { purse: 100, poolSize: 24 });
  room.addTeam({ teamId: 't1', ownerName: 'Host', teamName: 'Team A' });
  room.addTeam({ teamId: 't2', ownerName: 'Friend', teamName: 'Team B' });
  const tok1 = room.issueReconnectToken('t1');
  room.startAuction();
  room.placeBid('t1', 3.0, room.lot.player.id);
  room.closeCurrentLot();
  room.clearTimers();

  roomsMap.set('PERS01', room);
  assert.equal(store.saveRooms(roomsMap), true);

  const restoredMap = store.loadRooms(null);
  assert.equal(restoredMap.size, 1);
  const r2 = restoredMap.get('PERS01');
  assert.equal(r2.teams.get('t1').purseRemaining, 97);
  assert.equal(r2.teams.get('t1').squad.length, 1);
  assert.equal(r2.verifyReconnectToken('t1', tok1), true);
  assert.equal(r2.verifyReconnectToken('t1', 'bad_token_1234567890'), false);
  assert.equal(r2.status, 'PAUSED');

  try { fs.unlinkSync(tmpFile); } catch {}
});

test('getAuctionAnalytics computes accurate sales totals, top buy, bargain, and unsold count', () => {
  const room = new AuctionRoom('ANA001', 'Host', 'Team A', { purse: 100, poolSize: 24 });
  room.addTeam({ teamId: 't1', ownerName: 'Host', teamName: 'Team A' });
  room.addTeam({ teamId: 't2', ownerName: 'Friend', teamName: 'Team B' });
  room.startAuction();

  room.placeBid('t1', 5.0, room.lot.player.id);
  room.closeCurrentLot();
  room.nextLot();
  room.closeCurrentLot();

  const an = room.getAuctionAnalytics();
  assert.equal(an.totalSold, 1);
  assert.equal(an.totalUnsold, 1);
  assert.equal(an.totalSpending, 5);
  assert.equal(an.avgPurchasePrice, 5);
  assert.equal(an.highestPurchase.soldPrice, 5);
  assert.equal(an.mostPurchasesTeam.count, 1);
  room.clearTimers();
});

test('Oversized WebSocket payload (>16KB) is rejected safely', async () => {
  const PORT = 3091;
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT), DISABLE_SNAPSHOT: 'true' } });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Server start timeout')), 5000);
    srv.stdout.on('data', (d) => {
      if (d.toString().includes(String(PORT))) { clearTimeout(t); resolve(); }
    });
  });

  try {
    const ws = new WebSocket(`ws://localhost:${PORT}`);
    await new Promise(r => ws.on('open', r));
    const huge = JSON.stringify({ type: 'SEND_CHAT', text: 'x'.repeat(20000) });
    const closePromise = new Promise(r => ws.on('close', (code) => r(code)));
    ws.send(huge);
    const closeCode = await closePromise;
    assert.equal(closeCode, 1009);
  } finally {
    srv.kill('SIGKILL');
  }
});

test('Natural timer expiration auto-closes lot as UNSOLD', async () => {
  const room = new AuctionRoom('TIME01', 'Host', 'Team A', { purse: 100, poolSize: 24 });
  room.addTeam({ teamId: 't1', ownerName: 'Host', teamName: 'Team A' });
  room.addTeam({ teamId: 't2', ownerName: 'Friend', teamName: 'Team B' });
  room.startAuction();

  // Fast-forward timeLeft to 1s and wait for natural server tick to hit 0
  room.lot.timeLeft = 1;
  await new Promise(r => setTimeout(r, 1200));
  assert.equal(room.lot.phase, 'UNSOLD');
  assert.equal(room.unsoldQueue.length, 1);
  room.clearTimers();
});

test('Host disconnection allows connected participant to CLAIM_HOST and control auction', async () => {
  const PORT = 3090;
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT), DISABLE_SNAPSHOT: 'true' } });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Server start timeout')), 5000);
    srv.stdout.on('data', (d) => {
      if (d.toString().includes(String(PORT))) { clearTimeout(t); resolve(); }
    });
  });

  try {
    const c1 = await connectClient(PORT);
    const c2 = await connectClient(PORT);

    c1.send(JSON.stringify({ type: 'CREATE_ROOM', ownerName: 'Host', teamName: 'Team A' }));
    const j1 = await c1.nextMsg(m => m.type === 'JOINED_ROOM');

    c2.send(JSON.stringify({ type: 'JOIN_ROOM', code: j1.code, ownerName: 'Guest', teamName: 'Team B' }));
    const j2 = await c2.nextMsg(m => m.type === 'JOINED_ROOM');

    c1.send(JSON.stringify({ type: 'START_AUCTION' }));
    await c2.nextMsg(m => m.type === 'ROOM_STATE' && m.state.status === 'LIVE');

    // Host disconnects
    c1.close();
    await c2.nextMsg(m => m.type === 'ROOM_STATE' && m.state.teams.find(t => t.id === j1.teamId)?.connected === false);

    // Guest claims host and successfully hammers
    c2.send(JSON.stringify({ type: 'CLAIM_HOST' }));
    const claimedState = await c2.nextMsg(m => m.type === 'ROOM_STATE' && m.state.hostTeamId === j2.teamId);
    assert.equal(claimedState.state.hostTeamId, j2.teamId);

    c2.send(JSON.stringify({ type: 'FORCE_HAMMER' }));
    const unsoldState = await c2.nextMsg(m => m.type === 'ROOM_STATE' && m.state.lot?.phase === 'UNSOLD');
    assert.equal(unsoldState.state.lot.phase, 'UNSOLD');

    c2.close();
  } finally {
    srv.kill('SIGKILL');
  }
});

test('End-to-end server restart recovery preserves room, purse, squad, and reconnects participant', async () => {
  const PORT = 3089;
  const snapFile = path.join(os.tmpdir(), `creasebid-e2e-restart-${Date.now()}.json`);

  const startSrv = () => {
    const s = spawn('node', ['server.js'], {
      env: { ...process.env, PORT: String(PORT), ROOMS_SNAPSHOT_PATH: snapFile }
    });
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Server start timeout')), 5000);
      s.stdout.on('data', (d) => {
        if (d.toString().includes(String(PORT))) { clearTimeout(t); resolve(s); }
      });
    });
  };

  let srv1 = await startSrv();
  let code, t1, tok1;
  try {
    const c1 = await connectClient(PORT);
    const c2 = await connectClient(PORT);
    c1.send(JSON.stringify({ type: 'CREATE_ROOM', ownerName: 'Host', teamName: 'Team A' }));
    const j1 = await c1.nextMsg(m => m.type === 'JOINED_ROOM');
    code = j1.code; t1 = j1.teamId; tok1 = j1.reconnectToken;

    c2.send(JSON.stringify({ type: 'JOIN_ROOM', code, ownerName: 'Guest', teamName: 'Team B' }));
    await c2.nextMsg(m => m.type === 'JOINED_ROOM');

    c1.send(JSON.stringify({ type: 'START_AUCTION' }));
    const live = await c1.nextMsg(m => m.type === 'ROOM_STATE' && m.state.status === 'LIVE');
    c1.send(JSON.stringify({ type: 'PLACE_BID', amount: 4.0, playerId: live.state.lot.player.id }));
    await c1.nextMsg(m => m.type === 'ROOM_STATE' && m.state.lot?.highestBidderId === t1);
    c1.send(JSON.stringify({ type: 'FORCE_HAMMER' }));
    await c1.nextMsg(m => m.type === 'ROOM_STATE' && m.state.lot?.phase === 'SOLD');

    c1.close(); c2.close();
  } finally {
    srv1.kill('SIGKILL');
    await new Promise(r => setTimeout(r, 250));
  }

  // Start fresh server instance pointing at same snapshot
  let srv2 = await startSrv();
  try {
    const c1Re = await connectClient(PORT);
    c1Re.send(JSON.stringify({ type: 'JOIN_ROOM', code, teamId: t1, reconnectToken: tok1 }));
    const reJoined = await c1Re.nextMsg(m => m.type === 'JOINED_ROOM');
    const restoredTeam = reJoined.state.teams.find(t => t.id === t1);
    assert.equal(restoredTeam.purseRemaining, 96);
    assert.equal(restoredTeam.squad.length, 1);
    assert.equal(reJoined.state.status, 'PAUSED');

    // Host resumes restored auction cleanly
    c1Re.send(JSON.stringify({ type: 'TOGGLE_PAUSE' }));
    const resumed = await c1Re.nextMsg(m => m.type === 'ROOM_STATE' && m.state.status === 'LIVE');
    assert.equal(resumed.state.status, 'LIVE');
    c1Re.close();
  } finally {
    srv2.kill('SIGKILL');
    try { fs.unlinkSync(snapFile); } catch {}
  }
});

test('RoomStore PostgreSQL adapter executes atomic BEGIN/COMMIT and handles ROLLBACK safely', async () => {
  const queries = [];
  let shouldFail = false;
  const mockClient = {
    query: async (sql, params) => {
      queries.push({ sql: sql.trim().split('\n')[0], params });
      if (shouldFail && sql.includes('INSERT INTO franchises')) {
        throw new Error('Simulated DB constraint failure');
      }
      return { rowCount: 1, rows: [] };
    },
    release: () => {}
  };
  const mockPool = {
    connect: async () => mockClient,
    query: async (sql) => {
      queries.push({ sql: sql.trim().split('\n')[0] });
      return { rowCount: 0, rows: [] };
    },
    end: async () => {}
  };

  const store = new RoomStore({ databaseUrl: 'postgresql://mock/test' });
  store.pool = mockPool;

  const room = new AuctionRoom('PG0001', 'Host', 'Team A', { purse: 100, poolSize: 24 });
  room.addTeam({ teamId: 't1', ownerName: 'Host', teamName: 'Team A' });
  room.addTeam({ teamId: 't2', ownerName: 'Friend', teamName: 'Team B' });
  room.issueReconnectToken('t1');
  room.startAuction();
  room.placeBid('t1', 3.0, room.lot.player.id);
  room.closeCurrentLot();
  room.clearTimers();

  const ok = await store.saveRoom(room);
  assert.equal(ok, true);
  assert.equal(queries[0].sql, 'BEGIN');
  assert.ok(queries.some(q => q.sql.startsWith('INSERT INTO auction_rooms')));
  assert.ok(queries.some(q => q.sql.startsWith('INSERT INTO franchises')));
  assert.ok(queries.some(q => q.sql.startsWith('INSERT INTO auction_purchases')));
  assert.equal(queries[queries.length - 1].sql, 'COMMIT');

  // Verify ROLLBACK on error without crashing
  queries.length = 0;
  shouldFail = true;
  const okFail = await store.saveRoom(room);
  assert.equal(okFail, false);
  assert.equal(queries[queries.length - 1].sql, 'ROLLBACK');
});

test('Stage 6: Franchise Fit Score, Smart Recommendations, AI Purchase Explanation, & Pool Catalog', () => {
  const room = new AuctionRoom('STG601', 'Host', 'Team A', { purse: 100, maxOverseas: 1, minSquad: 11, poolSize: 24 });
  const t1 = room.addTeam({ teamId: 't1', ownerName: 'Host', teamName: 'Team A' });
  const ai = room.addAITeam();
  room.startAuction();

  const wk = PLAYERS.find(p => p.role === 'WK' && !p.isOverseas);
  const os = PLAYERS.find(p => p.isOverseas);
  const fitWK = computePlayerFit(t1, wk, room.settings);
  assert.ok(fitWK.score >= 80 && fitWK.reason.includes('wicketkeeper'));

  // Fill overseas cap (min 2 enforced by validateSettings) and verify another overseas player gets fit 0
  t1.squad.push({ ...os, soldPrice: 2 }, { ...os, id: 'os2', soldPrice: 2 });
  const fitOSBlocked = computePlayerFit(t1, os, room.settings);
  assert.equal(fitOSBlocked.score, 0);

  // Verify recommendations clear WK warning once WK is added
  t1.squad.push({ ...wk, soldPrice: 2 });
  const pub = room.getPublicState();
  const teamPub = pub.teams.find(t => t.id === 't1');
  assert.ok(!teamPub.analysis.recommendations.some(r => r.includes('needs a wicketkeeper')));
  assert.ok(Array.isArray(pub.poolCatalog) && pub.poolCatalog.length === 24);
  assert.equal(pub.poolCatalog[0].status, 'LIVE');

  // Verify AI win produces deterministic aiReason
  room.placeBid(ai.id, room.lot.player.basePrice, room.lot.player.id);
  room.closeCurrentLot();
  assert.ok(room.soldHistory[0].aiReason && room.soldHistory[0].aiReason.includes('signed'));
  room.clearTimers();
});

test('Phase 18: RTM Card acceptance, decline, unauthorized guard, and zero duplicate ownership', () => {
  const room = new AuctionRoom('RTM001', 'Host', 'Team A', { purse: 100, rtmCount: 1, poolSize: 24 });
  const t1 = room.addTeam({ teamId: 't1', ownerName: 'Host', teamName: 'Team A' });
  const t2 = room.addTeam({ teamId: 't2', ownerName: 'Friend', teamName: 'Team B' });
  room.startAuction();

  // Force Lot 1 previousTeamId = t2 and t1 wins the bidding
  room.lot.player.previousTeamId = 't2';
  room.placeBid('t1', 4.0, room.lot.player.id);
  room.closeCurrentLot();

  assert.equal(room.lot.phase, 'RTM_PENDING');
  assert.equal(room.lot.rtmTeamId, 't2');
  assert.equal(room.resolveRTM('t1', true).ok, false); // Unauthorized team cannot use RTM

  // t2 accepts RTM
  const res = room.resolveRTM('t2', true);
  assert.equal(res.ok, true);
  assert.equal(res.accepted, true);
  assert.equal(room.lot.phase, 'SOLD');
  assert.equal(t2.rtmRemaining, 0);
  assert.equal(t2.purseRemaining, 96);
  assert.equal(t2.squad.length, 1);
  assert.equal(t1.squad.length, 0);

  // Lot 2: t2 has 0 RTM left -> goes straight to SOLD without RTM_PENDING
  room.nextLot();
  room.lot.player.previousTeamId = 't2';
  room.placeBid('t1', 3.0, room.lot.player.id);
  room.closeCurrentLot();
  assert.equal(room.lot.phase, 'SOLD');
  assert.equal(t1.squad.length, 1);

  // Lot 3: t1 has 1 RTM left and declines -> original winner t2 gets player
  room.nextLot();
  room.lot.player.previousTeamId = 't1';
  room.placeBid('t2', 3.0, room.lot.player.id);
  room.closeCurrentLot();
  assert.equal(room.lot.phase, 'RTM_PENDING');
  const dec = room.resolveRTM('t1', false);
  assert.equal(dec.ok, true);
  assert.equal(dec.accepted, false);
  assert.equal(t1.rtmRemaining, 1);
  assert.equal(t2.squad.length, 2);
  room.clearTimers();
});

test('Phase 18: AI Difficulty settings & Advisory Strategy Assistant (available targets only)', () => {
  const cfg = validateSettings({ aiDifficulty: 'EXPERT', rtmCount: 2, poolSize: 24 });
  assert.equal(cfg.ok, true);
  assert.equal(cfg.settings.aiDifficulty, 'EXPERT');
  assert.equal(cfg.settings.rtmCount, 2);

  const room = new AuctionRoom('STRAT1', 'Host', 'Team A', cfg.settings);
  const t1 = room.addTeam({ teamId: 't1', ownerName: 'Host', teamName: 'Team A' });
  room.addTeam({ teamId: 't2', ownerName: 'Friend', teamName: 'Team B' });
  room.startAuction();

  // Buy Lot 1 so it's no longer available
  const firstPlayer = room.lot.player;
  room.placeBid('t1', 2.0, firstPlayer.id);
  room.closeCurrentLot();
  room.nextLot();

  const pub = room.getPublicState();
  const sa = pub.teams.find(t => t.id === 't1').strategyAdvice;
  assert.ok(sa && sa.suggestedMin <= sa.suggestedMax);
  assert.ok(sa.maxSafeBid > 0);
  assert.ok(Array.isArray(sa.recommendedTargets));
  // Already-bought player must never appear in recommendedTargets
  assert.ok(sa.recommendedTargets.every(rt => rt.id !== firstPlayer.id));
  room.clearTimers();
});
