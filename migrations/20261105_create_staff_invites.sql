-- One-time invitations for PFRE staff account activation.
-- Invitation tokens are stored only as SHA-256 hashes.
BEGIN;

CREATE TABLE IF NOT EXISTS pfre_staff_invites (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  team_member_id BIGINT NOT NULL
    REFERENCES pfre_team_members(id) ON DELETE CASCADE,
  email VARCHAR(254) NOT NULL,
  role_key VARCHAR(20) NOT NULL DEFAULT 'agent'
    CHECK (role_key IN ('agent', 'admin')),
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(254) NOT NULL
);

CREATE INDEX IF NOT EXISTS pfre_staff_invites_member_created_idx
  ON pfre_staff_invites (team_member_id, created_at DESC);

CREATE INDEX IF NOT EXISTS pfre_staff_invites_expiry_idx
  ON pfre_staff_invites (expires_at)
  WHERE used_at IS NULL AND revoked_at IS NULL;

COMMIT;
