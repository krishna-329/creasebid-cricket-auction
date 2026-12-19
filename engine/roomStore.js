const fs = require('fs');
const path = require('path');
const { AuctionRoom } = require('./auctionRoom');
const { runMigrations } = require('./migrate');

const DEFAULT_SNAPSHOT_PATH = path.join(__dirname, '..', 'data', 'rooms.snapshot.json');

class RoomStore {
  constructor(options = {}) {
    // Support passing snapshotPath string directly for backward compatibility with existing tests
    const opts = typeof options === 'string' ? { snapshotPath: options } : options;
    this.snapshotPath = opts.snapshotPath || process.env.ROOMS_SNAPSHOT_PATH || DEFAULT_SNAPSHOT_PATH;
    this.disabled = process.env.DISABLE_SNAPSHOT === 'true';
    this.databaseUrl = opts.databaseUrl ?? process.env.DATABASE_URL ?? null;
    this.pool = null;
    this.mode = this.databaseUrl ? 'postgres' : 'file';
  }

  async init(onBroadcast) {
    if (!this.databaseUrl) {
      if (!this.disabled) {
        console.log('[RoomStore] DATABASE_URL not set — using local FileSnapshotAdapter (non-durable on ephemeral hosts).');
      }
      return this.loadRooms(onBroadcast);
    }

    const { Pool } = require('pg');
    this.pool = new Pool({
      connectionString: this.databaseUrl,
      max: Number(process.env.PG_POOL_MAX) || 10,
      idleTimeoutMillis: 30000,
      ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false }
    });

    await runMigrations(this.pool);
    return this.getAllActiveRooms(onBroadcast);
  }

  async saveRoom(room) {
    if (!this.pool || !room) return false;
    const snap = room.toSnapshot();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO auction_rooms (code, status, host_team_id, settings, is_unsold_round, state_version, snapshot, last_activity_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, to_timestamp($8 / 1000.0), NOW())
         ON CONFLICT (code) DO UPDATE SET
           status = EXCLUDED.status,
           host_team_id = EXCLUDED.host_team_id,
           settings = EXCLUDED.settings,
           is_unsold_round = EXCLUDED.is_unsold_round,
           state_version = auction_rooms.state_version + 1,
           snapshot = EXCLUDED.snapshot,
           last_activity_at = EXCLUDED.last_activity_at,
           updated_at = NOW()`,
        [
          snap.code,
          snap.status,
          snap.hostTeamId,
          JSON.stringify(snap.settings),
          snap.isUnsoldRound,
          snap.stateVersion || 1,
          JSON.stringify(snap),
          snap.lastActivityAt || Date.now()
        ]
      );

      for (const team of snap.teams) {
        const tokenHash = room.teamSecrets.get(team.id) || null;
        await client.query(
          `INSERT INTO franchises (id, room_code, owner_name, team_name, short_code, color, logo, is_ai, ai_personality, reconnect_token_hash, purse_remaining)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (id) DO UPDATE SET
             purse_remaining = EXCLUDED.purse_remaining,
             reconnect_token_hash = COALESCE(EXCLUDED.reconnect_token_hash, franchises.reconnect_token_hash)`,
          [
            team.id,
            snap.code,
            team.ownerName,
            team.teamName,
            team.short,
            team.color,
            team.logo || '',
            Boolean(team.isAI),
            team.aiPersonality ? JSON.stringify(team.aiPersonality) : null,
            tokenHash,
            team.purseRemaining
          ]
        );
      }

      for (const sale of snap.soldHistory || []) {
        await client.query(
          `INSERT INTO auction_purchases (room_code, franchise_id, player_id, player_name, player_role, is_overseas, sold_price)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (room_code, player_id) DO NOTHING`,
          [
            snap.code,
            sale.teamId,
            sale.player.id,
            sale.player.name,
            sale.player.role,
            Boolean(sale.player.isOverseas),
            sale.soldPrice
          ]
        );
      }

      if (snap.status === 'COMPLETED') {
        await this.saveCompletedAuctionWithClient(client, room);
      }

      await client.query('COMMIT');
      return true;
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('[RoomStore] saveRoom failed:', err.message);
      return false;
    } finally {
      client.release();
    }
  }

  async saveCompletedAuctionWithClient(client, room) {
    const pub = room.getPublicState();
    const squads = {};
    const purses = {};
    for (const t of pub.teams) {
      squads[t.id] = { teamName: t.teamName, ownerName: t.ownerName, squad: t.squad, analysis: t.analysis };
      purses[t.id] = t.purseRemaining;
    }
    await client.query(
      `INSERT INTO completed_auctions (room_code, final_squads, final_purses, summary)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (room_code) DO UPDATE SET
         final_squads = EXCLUDED.final_squads,
         final_purses = EXCLUDED.final_purses,
         summary = EXCLUDED.summary,
         completed_at = NOW()`,
      [room.code, JSON.stringify(squads), JSON.stringify(purses), JSON.stringify(pub.analytics)]
    );
  }

  async saveCompletedAuction(room) {
    if (!this.pool || !room) return false;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.saveCompletedAuctionWithClient(client, room);
      await client.query('COMMIT');
      return true;
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('[RoomStore] saveCompletedAuction failed:', err.message);
      return false;
    } finally {
      client.release();
    }
  }

  async getRoom(code, onBroadcast) {
    if (!this.pool) return null;
    const res = await this.pool.query('SELECT snapshot FROM auction_rooms WHERE code = $1', [code]);
    if (res.rowCount === 0 || !res.rows[0].snapshot) return null;
    return AuctionRoom.fromSnapshot(res.rows[0].snapshot, onBroadcast);
  }

  async getAllActiveRooms(onBroadcast) {
    const map = new Map();
    if (!this.pool) return map;
    const res = await this.pool.query(
      `SELECT snapshot FROM auction_rooms WHERE status IN ('LOBBY', 'LIVE', 'PAUSED', 'COMPLETED')`
    );
    for (const row of res.rows) {
      if (!row.snapshot) continue;
      const room = AuctionRoom.fromSnapshot(row.snapshot, onBroadcast);
      if (room) map.set(room.code, room);
    }
    return map;
  }

  async deleteExpiredRoom(code) {
    if (!this.pool) return false;
    // Preserve completed auction records; only delete non-completed expired rooms
    const res = await this.pool.query(
      `DELETE FROM auction_rooms WHERE code = $1 AND status <> 'COMPLETED'`,
      [code]
    );
    return res.rowCount > 0;
  }

  saveAuctionSnapshot(roomsMap) {
    return this.saveRooms(roomsMap);
  }

  restoreAuctionSnapshot(onBroadcast) {
    return this.loadRooms(onBroadcast);
  }

  saveRooms(roomsMap) {
    if (this.pool) {
      // Async fire-and-forget per-room persist; errors logged safely without crashing
      for (const room of roomsMap.values()) {
        this.saveRoom(room).catch(() => {});
      }
      return true;
    }
    if (this.disabled) return false;
    try {
      const dir = path.dirname(this.snapshotPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      const payload = {
        savedAt: Date.now(),
        rooms: [...roomsMap.values()].map(r => r.toSnapshot())
      };
      const tmpPath = `${this.snapshotPath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(payload), 'utf8');
      fs.renameSync(tmpPath, this.snapshotPath);
      return true;
    } catch {
      return false;
    }
  }

  loadRooms(onBroadcast) {
    const map = new Map();
    if (this.disabled) return map;
    try {
      if (!fs.existsSync(this.snapshotPath)) return map;
      const raw = fs.readFileSync(this.snapshotPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.rooms)) return map;

      for (const snap of parsed.rooms) {
        const room = AuctionRoom.fromSnapshot(snap, onBroadcast);
        if (room) map.set(room.code, room);
      }
    } catch {
      // Corrupted or unreadable snapshot falls back cleanly
    }
    return map;
  }

  async close() {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}

module.exports = { RoomStore };
