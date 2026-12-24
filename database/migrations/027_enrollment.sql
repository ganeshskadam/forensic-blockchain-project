ALTER TABLE investigator_registry
  ADD COLUMN IF NOT EXISTS verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS decision text CHECK(decision IN ('approve','reject')),
  ADD COLUMN IF NOT EXISTS enrolled_at timestamptz,
  ADD COLUMN IF NOT EXISTS code_mac text,
  ADD COLUMN IF NOT EXISTS sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS failures integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS blocked_until timestamptz;
CREATE TABLE IF NOT EXISTS investigator_decisions (
  employee_id varchar(40) PRIMARY KEY REFERENCES investigator_registry(employee_id),
  actor integer NOT NULL REFERENCES users(user_id),
  decision text NOT NULL CHECK(decision IN ('approve','reject')),
  reason text NOT NULL,
  decided_at timestamptz NOT NULL DEFAULT now()
);
