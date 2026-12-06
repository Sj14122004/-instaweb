-- Upgrade an existing database (created before publishing existed).
-- New installs get these columns from schema.sql.
ALTER TABLE sites
    ADD COLUMN answers           JSON NULL AFTER content,
    ADD COLUMN published_content JSON NULL AFTER answers,
    ADD COLUMN slug              VARCHAR(80) NULL UNIQUE AFTER published_content,
    ADD COLUMN published_at      TIMESTAMP NULL AFTER slug;
