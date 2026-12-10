ALTER TABLE studio_drafts ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1));
--> statement-breakpoint
ALTER TABLE studio_terms ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1));
--> statement-breakpoint
ALTER TABLE studio_publications ADD COLUMN taxonomy TEXT;
