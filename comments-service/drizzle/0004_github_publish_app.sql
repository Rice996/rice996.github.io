CREATE TABLE github_publish_registration (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    state_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE github_publish_app (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    app_id INTEGER NOT NULL,
    slug TEXT NOT NULL,
    sealed_key TEXT NOT NULL,
    installation_id INTEGER,
    repository_id INTEGER,
    verify_until INTEGER NOT NULL DEFAULT 0
);
