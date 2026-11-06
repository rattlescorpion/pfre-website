-- PFRE staff authentication foundation.
-- Additive only: existing team members and owner login remain unchanged.
-- Passwords must be stored as scrypt hashes by the future staff-account API;
-- never store plaintext passwords or expose password_hash through directory APIs.
BEGIN;

CREATE TABLE IF NOT EXISTS pfre_staff_accounts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  team_member_id BIGINT NOT NULL UNIQUE
    REFERENCES pfre_team_members(id) ON DELETE CASCADE,
  email VARCHAR(254) NOT NULL,
  password_hash TEXT NOT NULL,
  role_key VARCHAR(20) NOT NULL DEFAULT 'agent'
    CHECK (role_key IN ('agent', 'admin')),
  status VARCHAR(20) NOT NULL DEFAULT 'inactive'
    CHECK (status IN ('active', 'inactive')),
  password_changed_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  failed_login_count INTEGER NOT NULL DEFAULT 0
    CHECK (failed_login_count >= 0),
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(254),
  updated_by VARCHAR(254)
);

CREATE UNIQUE INDEX IF NOT EXISTS pfre_staff_accounts_email_unique
  ON pfre_staff_accounts (LOWER(BTRIM(email)));

CREATE INDEX IF NOT EXISTS pfre_staff_accounts_status_role_idx
  ON pfre_staff_accounts (status, role_key);

COMMIT;
