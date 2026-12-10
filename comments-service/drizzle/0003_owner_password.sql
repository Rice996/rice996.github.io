CREATE TABLE owner_credentials (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    username TEXT NOT NULL,
    salt TEXT NOT NULL,
    iterations INTEGER NOT NULL CHECK (iterations >= 600000),
    verifier TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE owner_sessions (
    token_hash TEXT PRIMARY KEY,
    owner_id INTEGER NOT NULL REFERENCES owner_credentials(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX owner_session_expiry ON owner_sessions(expires_at);
--> statement-breakpoint
CREATE TABLE owner_login_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_key TEXT NOT NULL,
    attempted_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX owner_login_recent ON owner_login_attempts(attempted_at);
--> statement-breakpoint
CREATE INDEX owner_login_client ON owner_login_attempts(client_key,attempted_at);
