-- InstaWeb: sign up / login schema (MySQL 8)

CREATE TABLE IF NOT EXISTS users (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(255) NOT NULL,
    email       VARCHAR(255) NOT NULL UNIQUE,
    password    VARCHAR(255) NOT NULL,          -- bcrypt hash, never plain text
    remember_token VARCHAR(100) NULL,           -- for "Remember me"
    settings    JSON NULL,                      -- preferences (default city, animations, ...)
    created_at  TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- Website builds ----------

CREATE TABLE IF NOT EXISTS sites (
    id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id        BIGINT UNSIGNED NOT NULL,
    business_name  VARCHAR(255) NULL,
    city           VARCHAR(255) NULL,
    google_url     VARCHAR(2048) NULL,
    social_links   JSON NULL,
    ai_model       VARCHAR(60) NULL,                       -- Gemini model chosen on the build form (NULL = default)
    status         VARCHAR(20) NOT NULL DEFAULT 'queued',  -- queued | running | needs_input | done | failed
    progress       TINYINT UNSIGNED NOT NULL DEFAULT 0,    -- 0..100
    current_step   VARCHAR(255) NULL,
    questions      JSON NULL,                              -- things the owner must confirm (never guess)
    content        JSON NULL,                              -- the generated website
    answers        JSON NULL,                              -- the owner's answers to questions (kept across rebuilds)
    published_content JSON NULL,                           -- snapshot served at the public URL
    slug           VARCHAR(80) NULL UNIQUE,                -- public URL: /s/{slug}
    published_at   TIMESTAMP NULL,                         -- NULL = not public
    error          TEXT NULL,
    created_at     TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_sites_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_sites_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS site_files (
    id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    site_id        BIGINT UNSIGNED NOT NULL,
    original_name  VARCHAR(255) NOT NULL,
    path           VARCHAR(512) NOT NULL,
    mime           VARCHAR(127) NULL,
    size           INT UNSIGNED NOT NULL DEFAULT 0,
    created_at     TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_site_files_site FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Every fact on a website must come from a source.
CREATE TABLE IF NOT EXISTS facts (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    site_id     BIGINT UNSIGNED NOT NULL,
    field       VARCHAR(100) NOT NULL,
    value       TEXT NOT NULL,
    source      VARCHAR(255) NOT NULL,
    created_at  TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_facts_site FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE,
    INDEX idx_facts_site_field (site_id, field)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS build_logs (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    site_id     BIGINT UNSIGNED NOT NULL,
    level       VARCHAR(10) NOT NULL DEFAULT 'info',     -- info | success | warn | error
    message     TEXT NOT NULL,
    progress    TINYINT UNSIGNED NOT NULL DEFAULT 0,
    created_at  TIMESTAMP(3) NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT fk_build_logs_site FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE,
    INDEX idx_build_logs_site (site_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- Help & support ----------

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

-- ---------- Laravel queue (builds run in the background worker) ----------

CREATE TABLE IF NOT EXISTS jobs (
    id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    queue         VARCHAR(255) NOT NULL,
    payload       LONGTEXT NOT NULL,
    attempts      TINYINT UNSIGNED NOT NULL,
    reserved_at   INT UNSIGNED NULL,
    available_at  INT UNSIGNED NOT NULL,
    created_at    INT UNSIGNED NOT NULL,
    INDEX jobs_queue_index (queue)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS failed_jobs (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uuid        VARCHAR(255) NOT NULL UNIQUE,
    connection  TEXT NOT NULL,
    queue       TEXT NOT NULL,
    payload     LONGTEXT NOT NULL,
    exception   LONGTEXT NOT NULL,
    failed_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
