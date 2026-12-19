-- CreaseBid PostgreSQL Migration (002)
-- Non-destructive extension for state versioning, full room snapshots, event ledger,
-- completed auction summaries, and player catalog metadata.

ALTER TABLE auction_rooms
  ADD COLUMN IF NOT EXISTS state_version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS snapshot JSONB,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS players_catalog (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  country VARCHAR(16) NOT NULL,
  is_overseas BOOLEAN NOT NULL DEFAULT FALSE,
  role VARCHAR(8) NOT NULL,
  rating INTEGER NOT NULL,
  base_price NUMERIC(6, 2) NOT NULL,
  stats JSONB NOT NULL,
  image_url TEXT,
  source VARCHAR(80),
  last_updated DATE
);

CREATE TABLE IF NOT EXISTS auction_events (
  id BIGSERIAL PRIMARY KEY,
  room_code VARCHAR(8) NOT NULL REFERENCES auction_rooms(code) ON DELETE CASCADE,
  lot_id VARCHAR(64),
  player_id VARCHAR(32),
  event_type VARCHAR(24) NOT NULL, -- BID | PASS | SOLD | UNSOLD | PAUSE | RESUME | COMPLETE
  bid_amount NUMERIC(6, 2),
  franchise_id VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auction_events_room_code ON auction_events(room_code, created_at DESC);

CREATE TABLE IF NOT EXISTS completed_auctions (
  room_code VARCHAR(8) PRIMARY KEY REFERENCES auction_rooms(code) ON DELETE CASCADE,
  final_squads JSONB NOT NULL,
  final_purses JSONB NOT NULL,
  summary JSONB NOT NULL,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
