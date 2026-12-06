-- Upgrade an existing database: account settings + help & support requests.
-- New installs get these from schema.sql.
ALTER TABLE users ADD COLUMN settings JSON NULL AFTER remember_token;

CREATE TABLE IF NOT EXISTS support_tickets (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id     BIGINT UNSIGNED NOT NULL,
    site_id     BIGINT UNSIGNED NULL,                    -- the website it is about (optional)
    category    VARCHAR(30) NOT NULL DEFAULT 'question', -- question | problem | feedback | account
    subject     VARCHAR(150) NOT NULL,
    message     TEXT NOT NULL,
    status      VARCHAR(20) NOT NULL DEFAULT 'open',     -- open | answered | closed
    created_at  TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_support_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_support_site FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE SET NULL,
    INDEX idx_support_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
