# Persistence & Deployment Architecture

## 1. Current State & Persistence Plan
Currently, `server.js` stores active `AuctionRoom` instances in an in-memory `Map` (`rooms`). This works cleanly for single-instance live sessions, but rooms do not survive server restarts or horizontal scaling.

### Recommended Production Persistence
- **PostgreSQL** (`migrations/001_initial_schema.sql`): Durable storage for `auction_rooms`, `franchises` (storing `reconnect_token_hash` only), and `auction_purchases` (enforcing `UNIQUE (room_code, player_id)` via atomic transactions when a lot closes).
- **Redis**: Ephemeral live lot countdowns, active socket presence, and Pub/Sub for multi-instance `ROOM_STATE` broadcasts.
- **Backward Compatibility**: Until `DATABASE_URL` and `REDIS_URL` are provisioned, `AuctionRoom` runs in-memory with zero external dependencies.

## 2. Deployment Architecture (Vercel + Render)
- **Backend (`server.js`)**: Deploy on **Render** using `render.yaml` (`npm install`, `npm start`, health check `/api/health`).
- **Frontend (`public/`)**: Can be served directly by Render, or hosted separately on **Vercel**. If hosted on Vercel, pass `?ws=wss://your-render-app.onrender.com` (or set `window.__CREASEBID_WS_URL__`).

### Environment Variables
| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP & WebSocket server port |
| `NODE_ENV` | `development` | Enables strict production WebSocket origin checks when `production` |
| `FRONTEND_URL` | `https://creasebid-cricket-auction.vercel.app` | Primary allowed frontend origin for WebSocket connections |
| `ALLOWED_ORIGIN` | `*` | HTTP CORS `Access-Control-Allow-Origin` header |
| `WS_ALLOWED_ORIGINS` | `""` | Optional comma-separated extra allowed WebSocket origins |
| `WEBSOCKET_URL` | `null` | Explicit `wss://` backend URL returned by `/api/config` for split Vercel+Render deployments |
| `MAX_CONN_PER_MIN` | `60` | IP-level WebSocket connection rate limit per minute |
| `MAX_FAILED_JOINS_PER_MIN` | `12` | IP-level failed `JOIN_ROOM` rate limit per minute (prevents room-code guessing) |
| `ROOM_IDLE_GRACE_MS` | `1800000` (30 min) | Idle grace period before inactive non-LIVE rooms are cleaned up |
