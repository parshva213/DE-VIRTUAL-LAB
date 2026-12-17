-- DE Virtual Lab - PostgreSQL 18 Schema
-- Database: digital_electronics

-- ============================================================================
-- DROP TABLES (reverse dependency order)
-- ============================================================================
DROP TABLE IF EXISTS learning_activity CASCADE;
DROP TABLE IF EXISTS qa_reports CASCADE;
DROP TABLE IF EXISTS qa_replies CASCADE;
DROP TABLE IF EXISTS qa_questions CASCADE;
DROP TABLE IF EXISTS quiz_questions CASCADE;
DROP TABLE IF EXISTS quiz_attempts CASCADE;
DROP TABLE IF EXISTS saved_circuits CASCADE;
DROP TABLE IF EXISTS experiment_progress CASCADE;
DROP TABLE IF EXISTS experiments CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TABLE IF EXISTS university CASCADE;
DROP TABLE IF EXISTS migrations CASCADE;

-- ============================================================================
-- CREATE TABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS migrations (
    id              SERIAL PRIMARY KEY,
    migration       VARCHAR(255) NOT NULL UNIQUE,
    applied_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS university (
    id              SERIAL PRIMARY KEY,
    name            VARCHAR(200) NOT NULL UNIQUE,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
    id              SERIAL PRIMARY KEY,
    username        VARCHAR(50) NOT NULL UNIQUE,
    email           VARCHAR(255) NOT NULL UNIQUE,
    password_hash   TEXT NOT NULL,
    full_name       VARCHAR(120),
    avatar_url      TEXT NOT NULL DEFAULT '/assets/icons/profile_avatar.png',
    role            VARCHAR(20) NOT NULL DEFAULT 'student'
                    CHECK (role IN ('student', 'instructor', 'hod', 'tester', 'admin')),
    is_active       VARCHAR(30) NOT NULL DEFAULT 'active'
                    CHECK (is_active IN ('active', 'inactive', 'university_inactive', 'university_access_revork')),
    university_id   INTEGER DEFAULT NULL REFERENCES university(id) ON DELETE SET NULL,
    "isUpdate"      BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
        (role IN ('admin', 'tester') AND university_id IS NULL)
        OR (role IN ('student', 'instructor', 'hod'))
    )
);

CREATE TABLE IF NOT EXISTS experiments (
    id              SERIAL PRIMARY KEY,
    slug            VARCHAR(80) NOT NULL UNIQUE,
    title           VARCHAR(200) NOT NULL,
    category        VARCHAR(80) NOT NULL,
    description     TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS experiment_progress (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    experiment_id   INTEGER NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
    status          VARCHAR(20) NOT NULL DEFAULT 'completed'
                    CHECK (status IN ('in_progress', 'completed')),
    score           INTEGER NOT NULL DEFAULT 100 CHECK (score >= 0 AND score <= 100),
    notes           TEXT,
    completed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, experiment_id)
);

CREATE TABLE IF NOT EXISTS saved_circuits (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title           VARCHAR(150) NOT NULL,
    description     TEXT,
    circuit_json    JSONB NOT NULL,
    is_public       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic           VARCHAR(100) NOT NULL,
    score           INTEGER NOT NULL CHECK (score >= 0),
    total_questions INTEGER NOT NULL CHECK (total_questions > 0),
    answers_json    JSONB,
    attempted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quiz_questions (
    id              SERIAL PRIMARY KEY,
    question        TEXT NOT NULL,
    option_a        TEXT NOT NULL,
    option_b        TEXT NOT NULL,
    option_c        TEXT NOT NULL,
    option_d        TEXT NOT NULL,
    correct_option  CHAR(1) NOT NULL CHECK (correct_option IN ('A', 'B', 'C', 'D')),
    topic           VARCHAR(100) NOT NULL DEFAULT 'general',
    explanation     TEXT,
    created_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS qa_questions (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title           VARCHAR(200) NOT NULL,
    body            TEXT NOT NULL,
    topic           VARCHAR(80) NOT NULL DEFAULT 'general',
    is_resolved     BOOLEAN NOT NULL DEFAULT FALSE,
    upvotes         INTEGER NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS qa_replies (
    id              SERIAL PRIMARY KEY,
    question_id     INTEGER NOT NULL REFERENCES qa_questions(id) ON DELETE CASCADE,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_reply_id INTEGER REFERENCES qa_replies(id) ON DELETE CASCADE,
    body            TEXT NOT NULL,
    is_accepted     BOOLEAN NOT NULL DEFAULT FALSE,
    upvotes         INTEGER NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS qa_reports (
    id              SERIAL PRIMARY KEY,
    reporter_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question_id     INTEGER REFERENCES qa_questions(id) ON DELETE CASCADE,
    reply_id        INTEGER REFERENCES qa_replies(id) ON DELETE CASCADE,
    reason          TEXT NOT NULL,
    status          VARCHAR(20) NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open', 'reviewed', 'dismissed')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (question_id IS NOT NULL OR reply_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS learning_activity (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    module          VARCHAR(60) NOT NULL,
    action          VARCHAR(80) NOT NULL,
    metadata_json   JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_users_university ON users(university_id);
CREATE INDEX IF NOT EXISTS idx_experiment_progress_user ON experiment_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_circuits_user ON saved_circuits(user_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user ON quiz_attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_quiz_questions_created_by ON quiz_questions(created_by);
CREATE INDEX IF NOT EXISTS idx_quiz_questions_topic ON quiz_questions(topic);
CREATE INDEX IF NOT EXISTS idx_qa_questions_user ON qa_questions(user_id);
CREATE INDEX IF NOT EXISTS idx_qa_questions_topic ON qa_questions(topic);
CREATE INDEX IF NOT EXISTS idx_qa_replies_question ON qa_replies(question_id);
CREATE INDEX IF NOT EXISTS idx_qa_replies_parent ON qa_replies(parent_reply_id);
CREATE INDEX IF NOT EXISTS idx_learning_activity_user ON learning_activity(user_id);
