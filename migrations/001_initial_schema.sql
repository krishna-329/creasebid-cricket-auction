-- CreaseBid PostgreSQL Persistence Migration (001)
-- Evaluates durable storage for rooms, franchises, purchases, and auction history.

CREATE TABLE IF NOT EXISTS auction_rooms (
  code VARCHAR(8) PRIMARY KEY,
  status VARCHAR(16) NOT NULL CHECK (status IN ('LOBBY', 'LIVE', 'PAUSED', 'COMPLETED')),
  host_team_id VARCHAR(64),
  settings JSONB NOT NULL,
  is_unsold_round BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS franchises (
  id VARCHAR(64) PRIMARY KEY,
  room_code VARCHAR(8) NOT NULL REFERENCES auction_rooms(code) ON DELETE CASCADE,
  owner_name VARCHAR(32) NOT NULL,
  team_name VARCHAR(40) NOT NULL,
  short_code VARCHAR(4) NOT NULL,
  color VARCHAR(7) NOT NULL,
  logo VARCHAR(8) DEFAULT '',
  is_ai BOOLEAN NOT NULL DEFAULT FALSE,
  ai_personality JSONB,
  reconnect_token_hash VARCHAR(64), -- SHA-256 hex; never returned in public room queries
  purse_remaining NUMERIC(6, 2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_franchises_room_code ON franchises(room_code);

CREATE TABLE IF NOT EXISTS auction_purchases (
  id BIGSERIAL PRIMARY KEY,
  room_code VARCHAR(8) NOT NULL REFERENCES auction_rooms(code) ON DELETE CASCADE,
  franchise_id VARCHAR(64) NOT NULL REFERENCES franchises(id) ON DELETE CASCADE,
  player_id VARCHAR(32) NOT NULL,
  player_name VARCHAR(80) NOT NULL,
  player_role VARCHAR(8) NOT NULL,
  is_overseas BOOLEAN NOT NULL DEFAULT FALSE,
  sold_price NUMERIC(6, 2) NOT NULL,
  sold_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (room_code, player_id)
);

CREATE INDEX IF NOT EXISTS idx_purchases_room_code ON auction_purchases(room_code);
CREATE INDEX IF NOT EXISTS idx_purchases_franchise_id ON auction_purchases(franchise_id);
