CREATE TABLE IF NOT EXISTS claims(
 user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 shop INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')), contact TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS single_owner ON claims(shop) WHERE status='approved';
CREATE TABLE IF NOT EXISTS codes(code TEXT PRIMARY KEY,node TEXT UNIQUE REFERENCES nodes(code) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,kind TEXT,subject TEXT,ts INTEGER);
CREATE INDEX IF NOT EXISTS event_target ON events(kind,subject);
INSERT OR IGNORE INTO codes SELECT 'ZX:'||code,code FROM nodes;
