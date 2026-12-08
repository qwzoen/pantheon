-- Pantheon Sync v1 — Cloudflare D1 (SQLite) Şeması
-- Ücretsiz 5 GB depolama, kredi kartı gerektirmez.

CREATE TABLE IF NOT EXISTS sync_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  rev INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0,
  device_id TEXT NOT NULL DEFAULT '',
  payload TEXT NOT NULL DEFAULT '',
  blob_keys TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS sync_blobs (
  blob_key TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_sync_blobs_updated ON sync_blobs(updated_at);
