ALTER TABLE studio_publications ADD COLUMN sync_generation INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE studio_publication_dispatch (
    id INTEGER PRIMARY KEY CHECK(id=1),
    wanted INTEGER NOT NULL,
    accepted INTEGER NOT NULL DEFAULT 0,
    lease TEXT,
    lease_until INTEGER NOT NULL DEFAULT 0,
    retry_after INTEGER NOT NULL DEFAULT 0
);
