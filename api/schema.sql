CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  district TEXT,
  location_text TEXT NOT NULL,
  latitude REAL,
  longitude REAL,
  incident_at TEXT NOT NULL,
  contact_name TEXT,
  contact_phone TEXT,
  photo_keys TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  is_private INTEGER NOT NULL DEFAULT 0 CHECK(is_private IN (0,1)),
  review_note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_public ON reports(status, is_private, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_review ON reports(status, created_at ASC);
CREATE TABLE IF NOT EXISTS rate_limits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_limits_ip_time ON rate_limits(ip_hash, created_at);
