CREATE TABLE IF NOT EXISTS reports (
 id TEXT PRIMARY KEY,
 category TEXT NOT NULL CHECK(category IN ('inundacion','via_bloqueada','riesgo','servicio','informacion','ayuda_privada')),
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
 source_type TEXT NOT NULL DEFAULT 'citizen' CHECK(source_type IN ('citizen','official','admin')),
 review_note TEXT,
 confirmations_count INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_public ON reports(status,is_private,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_review ON reports(status,created_at ASC);
CREATE INDEX IF NOT EXISTS idx_reports_location ON reports(latitude,longitude);

CREATE TABLE IF NOT EXISTS rate_limits (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 ip_hash TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_limits_ip_time ON rate_limits(ip_hash,created_at);

CREATE TABLE IF NOT EXISTS report_confirmations (
 id TEXT PRIMARY KEY,
 report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
 confirmation TEXT NOT NULL CHECK(confirmation IN ('continua','resuelto','incorrecto')),
 voter_hash TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 UNIQUE(report_id,voter_hash)
);
CREATE INDEX IF NOT EXISTS idx_confirmations_report ON report_confirmations(report_id,created_at DESC);

CREATE TABLE IF NOT EXISTS official_alerts (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL,
 message TEXT NOT NULL,
 authority TEXT NOT NULL,
 source_url TEXT NOT NULL,
 severity TEXT NOT NULL CHECK(severity IN ('informativa','moderada','alta','extrema')),
 district TEXT,
 area_text TEXT,
 starts_at INTEGER NOT NULL,
 ends_at INTEGER,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','expired')),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_official_alerts_status_dates ON official_alerts(status,starts_at DESC,ends_at);

CREATE TABLE IF NOT EXISTS help_requests (
 id TEXT PRIMARY KEY,
 report_id TEXT NOT NULL UNIQUE REFERENCES reports(id) ON DELETE CASCADE,
 contact_name TEXT,
 contact_phone TEXT,
 precise_location TEXT,
 assistance_type TEXT,
 assigned_status TEXT NOT NULL DEFAULT 'pending' CHECK(assigned_status IN ('pending','contacted','in_progress','resolved','closed')),
 internal_notes TEXT,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_help_requests_status ON help_requests(assigned_status,created_at ASC);

CREATE TABLE IF NOT EXISTS emergency_directory (
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 category TEXT NOT NULL CHECK(category IN ('hospital','health_center','firefighters','police','shelter','support_point','other')),
 address TEXT NOT NULL,
 district TEXT,
 phone TEXT,
 latitude REAL,
 longitude REAL,
 source_name TEXT NOT NULL,
 source_url TEXT NOT NULL,
 verified_at INTEGER NOT NULL,
 is_active INTEGER NOT NULL DEFAULT 1,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_directory_active_category ON emergency_directory(is_active,category,district);

CREATE TABLE IF NOT EXISTS road_status (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL,
 description TEXT NOT NULL,
 district TEXT,
 location_text TEXT NOT NULL,
 latitude REAL,
 longitude REAL,
 status TEXT NOT NULL CHECK(status IN ('blocked','affected','passable','unknown')),
 source_type TEXT NOT NULL CHECK(source_type IN ('citizen','official','admin')),
 source_name TEXT,
 source_url TEXT,
 observed_at INTEGER NOT NULL,
 expires_at INTEGER,
 review_status TEXT NOT NULL DEFAULT 'pending' CHECK(review_status IN ('pending','approved','rejected')),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_road_status_current ON road_status(review_status,status,observed_at DESC,expires_at);

CREATE TABLE IF NOT EXISTS admin_audit_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 admin_label TEXT NOT NULL,
 action TEXT NOT NULL,
 entity_type TEXT NOT NULL,
 entity_id TEXT,
 details TEXT,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_log(created_at DESC);


CREATE TABLE IF NOT EXISTS report_images (
 id TEXT PRIMARY KEY,
 report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
 original_name TEXT NOT NULL,
 mime_type TEXT NOT NULL CHECK(mime_type IN ('image/jpeg','image/png','image/webp')),
 public_path TEXT NOT NULL UNIQUE,
 byte_size INTEGER NOT NULL CHECK(byte_size > 0 AND byte_size <= 614400),
 image_data BLOB NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_report_images_report ON report_images(report_id,created_at);
