BEGIN;
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS mfa_secret text,
  ADD COLUMN IF NOT EXISTS mfa_codes text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS mfa_step bigint NOT NULL DEFAULT -1,
  ADD COLUMN IF NOT EXISTS mfa_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS mfa_until timestamptz,
  ADD COLUMN IF NOT EXISTS mfa_reset text,
  ADD COLUMN IF NOT EXISTS mfa_reset_until timestamptz,
  ADD COLUMN IF NOT EXISTS mfa_required boolean NOT NULL DEFAULT false;
-- Revoke old password-only sessions once per enrolled investigator.
UPDATE users u SET mfa_required=true,session_version=session_version+1
WHERE NOT u.mfa_required AND u.role='investigator' AND EXISTS
 (SELECT 1 FROM investigator_registry r WHERE r.enrolled_at IS NOT NULL
  AND r.official_email=lower(trim(u.email)));
COMMIT;
