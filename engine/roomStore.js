const fs = require('fs');
const path = require('path');
const { AuctionRoom } = require('./auctionRoom');

const DEFAULT_SNAPSHOT_PATH = path.join(__dirname, '..', 'data', 'rooms.snapshot.json');

class RoomStore {
  constructor(snapshotPath = process.env.ROOMS_SNAPSHOT_PATH || DEFAULT_SNAPSHOT_PATH) {
    this.snapshotPath = snapshotPath;
    this.disabled = process.env.DISABLE_SNAPSHOT === 'true';
  }

  saveRooms(roomsMap) {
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
      // Read-only filesystems (e.g., serverless) safely ignore snapshot writes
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
      // Corrupted or unreadable snapshot falls back cleanly to empty map
    }
    return map;
  }
}

module.exports = { RoomStore };
