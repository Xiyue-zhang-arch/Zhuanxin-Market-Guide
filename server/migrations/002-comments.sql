CREATE TABLE IF NOT EXISTS feedback (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 shop INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
 parent INTEGER REFERENCES feedback(id) ON DELETE CASCADE,
 actor TEXT NOT NULL,
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 300),
 fresh INTEGER, price INTEGER, service INTEGER, clean INTEGER,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
 reason TEXT NOT NULL DEFAULT '',
 created INTEGER NOT NULL,
 CHECK(parent IS NOT NULL OR
   (coalesce(fresh,0) BETWEEN 1 AND 5 AND coalesce(price,0) BETWEEN 1 AND 5
    AND coalesce(service,0) BETWEEN 1 AND 5 AND coalesce(clean,0) BETWEEN 1 AND 5))
);
CREATE UNIQUE INDEX IF NOT EXISTS one_feedback_per_shop ON feedback(shop,actor)
 WHERE parent IS NULL AND state <> 'rejected';
CREATE UNIQUE INDEX IF NOT EXISTS one_reply ON feedback(parent)
 WHERE parent IS NOT NULL AND state <> 'rejected';
CREATE INDEX IF NOT EXISTS feedback_feed ON feedback(shop,state,parent,id);
CREATE INDEX IF NOT EXISTS feedback_parent ON feedback(parent);
CREATE INDEX IF NOT EXISTS feedback_queue ON feedback(state,id);
CREATE TABLE IF NOT EXISTS feedback_likes (
 entry INTEGER NOT NULL REFERENCES feedback(id) ON DELETE CASCADE,
 actor TEXT NOT NULL, PRIMARY KEY(entry,actor)
);
CREATE TABLE IF NOT EXISTS feedback_reports (
 entry INTEGER NOT NULL REFERENCES feedback(id) ON DELETE CASCADE,
 actor TEXT NOT NULL, reason TEXT NOT NULL, created INTEGER NOT NULL,
 resolved INTEGER, PRIMARY KEY(entry,actor)
);
CREATE TABLE IF NOT EXISTS feedback_images (
 key TEXT PRIMARY KEY, actor TEXT NOT NULL, created INTEGER NOT NULL,
 entry INTEGER REFERENCES feedback(id) ON DELETE CASCADE, jpeg BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_image_owner ON feedback_images(entry,actor);

-- Only remember the time and actor for withdrawn reviews until the daily limit expires.
CREATE TABLE IF NOT EXISTS feedback_withdrawals (
 actor TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_withdrawn_actor ON feedback_withdrawals(actor,created);
CREATE INDEX IF NOT EXISTS feedback_actor ON feedback(actor,created) WHERE parent IS NULL;
CREATE TRIGGER IF NOT EXISTS feedback_withdrawn AFTER DELETE ON feedback
 WHEN OLD.parent IS NULL
 BEGIN
  INSERT INTO feedback_withdrawals(actor,created) VALUES(OLD.actor,OLD.created);
 END;
