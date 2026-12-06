-- Upgrade an existing database: the AI model chosen for each website.
-- New installs get this column from schema.sql.
ALTER TABLE sites ADD COLUMN ai_model VARCHAR(60) NULL AFTER social_links;
