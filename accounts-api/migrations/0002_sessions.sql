-- Existing students continue to use their access codes until the owner issues a pair.
CREATE TABLE IF NOT EXISTS student_logins (
    student_id TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
    login TEXT NOT NULL UNIQUE
);

-- A null student_id represents the single owner, never a user-selected role.
CREATE TABLE IF NOT EXISTS account_sessions (
    token_hash TEXT PRIMARY KEY,
    student_id TEXT REFERENCES students(id) ON DELETE CASCADE,
    credential_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_by_student ON account_sessions(student_id);
CREATE INDEX IF NOT EXISTS sessions_by_expiry ON account_sessions(expires_at);
