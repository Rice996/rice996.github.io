CREATE TABLE studio_drafts (
    id TEXT PRIMARY KEY,
    revision INTEGER NOT NULL,
    doc TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
--> statement-breakpoint
CREATE TABLE studio_publications (
    id TEXT PRIMARY KEY REFERENCES studio_drafts(id),
    revision INTEGER NOT NULL,
    markdown TEXT NOT NULL,
    assets TEXT NOT NULL,
    base_sha256 TEXT
);
--> statement-breakpoint
CREATE TABLE studio_images (
    article_id TEXT NOT NULL REFERENCES studio_drafts(id),
    filename TEXT NOT NULL,
    size INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    mime TEXT NOT NULL,
    PRIMARY KEY(article_id, filename)
);
--> statement-breakpoint
CREATE TABLE studio_terms (
    kind TEXT NOT NULL CHECK(kind IN ('categories','tags')),
    name TEXT NOT NULL,
    PRIMARY KEY(kind,name)
);
