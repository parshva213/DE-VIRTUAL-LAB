-- Migration: Create quiz_questions table for MCQ questions with 4 options and 1 correct answer

BEGIN;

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

CREATE INDEX IF NOT EXISTS idx_quiz_questions_created_by ON quiz_questions(created_by);
CREATE INDEX IF NOT EXISTS idx_quiz_questions_topic ON quiz_questions(topic);

COMMIT;
