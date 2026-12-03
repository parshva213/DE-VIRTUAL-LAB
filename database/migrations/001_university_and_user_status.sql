-- Migration: Create university table and update users table (role, is_active, university_id)

BEGIN;

CREATE TABLE IF NOT EXISTS university (
    id              SERIAL PRIMARY KEY,
    name            VARCHAR(200) NOT NULL UNIQUE,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Update role CHECK constraint to include 'hod'
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
    ADD CONSTRAINT users_role_check
    CHECK (role IN ('student', 'instructor', 'hod', 'tester', 'admin'));

-- Convert is_active from boolean to status string if it is currently boolean
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'users'
          AND column_name = 'is_active'
          AND data_type = 'boolean'
    ) THEN
        ALTER TABLE users ALTER COLUMN is_active DROP DEFAULT;
        ALTER TABLE users
            ALTER COLUMN is_active TYPE VARCHAR(30)
            USING CASE WHEN is_active THEN 'active' ELSE 'inactive' END;
    END IF;
END $$;

ALTER TABLE users ALTER COLUMN is_active SET DEFAULT 'active';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_is_active_check;
ALTER TABLE users
    ADD CONSTRAINT users_is_active_check
    CHECK (is_active IN ('active', 'inactive', 'university_inactive', 'university_access_revork'));

-- Add university_id foreign key (NULL for admin and tester)
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS university_id INTEGER DEFAULT NULL REFERENCES university(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_users_university ON users(university_id);

COMMIT;
