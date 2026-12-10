CREATE TABLE comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT NOT NULL,
    parent_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
    nickname TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    status TEXT NOT NULL CHECK (status IN ('pending', 'approved')),
    is_owner INTEGER NOT NULL DEFAULT 0 CHECK (is_owner IN (0, 1)),
    rate_key TEXT
);
--> statement-breakpoint
CREATE INDEX comments_thread ON comments(path, status, id);
--> statement-breakpoint
CREATE INDEX comments_parent ON comments(parent_id);
--> statement-breakpoint
CREATE INDEX comments_rate ON comments(rate_key, created_at);
--> statement-breakpoint
CREATE INDEX comments_recent ON comments(created_at);
--> statement-breakpoint
CREATE TABLE rate_salts (
    day TEXT PRIMARY KEY,
    salt TEXT NOT NULL
);
